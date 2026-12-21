import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, quantize, simplify, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

import { registerSrcTsHooks } from './_ts-loader.mjs';

registerSrcTsHooks();

const { FORBIDDEN_GLTF_EXTENSIONS, extractStageIdFromAssetFilename, validateGlbContract } =
  await import('../../src/lib/science-museum/assets/glb-contract.ts');
const { HUMAN_STAGES } = await import('../../src/lib/science-museum/exhibits/human/stages.ts');

const FORBIDDEN_EXTENSION_SET = new Set(FORBIDDEN_GLTF_EXTENSIONS);

function printUsage() {
  console.log(
    [
      'Usage: npm run museum:optimize -- --in <input.glb> --out <output.glb> [options]',
      '',
      'Options:',
      '  --in <path>              Input GLB file path (required)',
      '  --out <path>             Output GLB file path (required)',
      '  --meshopt                Enable EXT_meshopt_compression level=medium (default)',
      '  --no-meshopt             Disable EXT_meshopt_compression and emit quantized-only glTF',
      '  --simplify <0..1>        Optional build-time mesh simplification ratio via MeshoptSimplifier',
      '  --specimen-tex <px>       Max WebP texture dimension for specimen_main (default: 1024; e.g. 2048)',
      '  --other-tex <px>          Max WebP texture dimension for terrain & other nodes (default: 1024)',
      '  --data-tex-near-lossless  Use near-lossless WebP (q=92) instead of strict lossless for data maps',
      '                            (normal, metallicRoughness, occlusion) to reduce size on heavy stages',
      '  --stage <stageId>        Explicit stage ID for hotspot contract validation',
      '  --help, -h               Show this help message',
    ].join('\n'),
  );
}

function parsePositiveInt(flagName, rawValue) {
  const value = Number(rawValue);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(
      `Invalid value for ${flagName}: expected a positive integer, got "${rawValue}".`,
    );
  }
  return value;
}

function parseArgs(argv) {
  const options = {
    inPath: null,
    outPath: null,
    meshopt: true,
    simplify: null,
    specimenTex: 1024,
    otherTex: 1024,
    dataTexNearLossless: false,
    stageId: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }
    if (arg === '--meshopt') {
      options.meshopt = true;
      continue;
    }
    if (arg === '--no-meshopt') {
      options.meshopt = false;
      continue;
    }
    if (arg === '--data-tex-near-lossless') {
      options.dataTexNearLossless = true;
      continue;
    }
    if (arg === '--in') {
      options.inPath = argv[++i] ?? null;
      continue;
    }
    if (arg === '--out') {
      options.outPath = argv[++i] ?? null;
      continue;
    }
    if (arg === '--simplify') {
      const raw = argv[++i];
      const ratio = Number(raw);
      if (!Number.isFinite(ratio) || ratio <= 0 || ratio >= 1) {
        throw new Error(
          `Invalid --simplify ratio "${raw}": expected a number strictly between 0 and 1.`,
        );
      }
      options.simplify = ratio;
      continue;
    }
    if (arg === '--specimen-tex') {
      options.specimenTex = parsePositiveInt('--specimen-tex', argv[++i]);
      continue;
    }
    if (arg === '--other-tex') {
      options.otherTex = parsePositiveInt('--other-tex', argv[++i]);
      continue;
    }
    if (arg === '--stage') {
      options.stageId = argv[++i] ?? null;
      continue;
    }

    throw new Error(`Unknown CLI option: "${arg}". Run with --help for usage.`);
  }

  return options;
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function collectMaterialTextures(material, targetSet) {
  const getters = [
    () => material.getBaseColorTexture(),
    () => material.getNormalTexture(),
    () => material.getOcclusionTexture(),
    () => material.getMetallicRoughnessTexture(),
    () => material.getEmissiveTexture(),
  ];
  for (const getTexture of getters) {
    const texture = getTexture();
    if (texture) {
      targetSet.add(texture);
    }
  }
}

function traverseNodeSubtree(node, visitor) {
  visitor(node);
  for (const child of node.listChildren()) {
    traverseNodeSubtree(child, visitor);
  }
}

async function compressTexturesToWebp(
  document,
  specimenMaxPx,
  otherMaxPx,
  dataTexNearLossless = false,
) {
  const root = document.getRoot();
  const textures = root.listTextures();
  if (textures.length === 0) {
    return { convertedCount: 0, colorCount: 0, dataCount: 0 };
  }

  const specimenTextures = new Set();
  for (const node of root.listNodes()) {
    if (node.getName() === 'specimen_main') {
      traverseNodeSubtree(node, (descendant) => {
        const mesh = descendant.getMesh();
        if (!mesh) {
          return;
        }
        for (const primitive of mesh.listPrimitives()) {
          const material = primitive.getMaterial();
          if (material) {
            collectMaterialTextures(material, specimenTextures);
          }
        }
      });
    }
  }

  // Classify non-color data maps (Normal, ORM = Occlusion/Roughness/Metallic) separately so
  // YUV 4:2:0 lossy WebP never bleeds across R=AO / G=Roughness / B=Metallic channels or bends normals.
  const dataTextures = new Set();
  for (const material of root.listMaterials()) {
    for (const dataTexture of [
      material.getNormalTexture(),
      material.getMetallicRoughnessTexture(),
      material.getOcclusionTexture(),
    ]) {
      if (dataTexture) {
        dataTextures.add(dataTexture);
      }
    }
  }

  let convertedCount = 0;
  let colorCount = 0;
  let dataCount = 0;
  for (const texture of textures) {
    const imageBytes = texture.getImage();
    if (!imageBytes || imageBytes.byteLength === 0) {
      continue;
    }

    const maxPx = specimenTextures.has(texture) ? specimenMaxPx : otherMaxPx;
    const isDataTexture = dataTextures.has(texture);
    const webpOptions = isDataTexture
      ? dataTexNearLossless
        ? { nearLossless: true, quality: 92, effort: 4 }
        : { lossless: true, effort: 4 }
      : { quality: 84, effort: 4 };

    const webpBuffer = await sharp(Buffer.from(imageBytes))
      .resize({
        width: maxPx,
        height: maxPx,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp(webpOptions)
      .toBuffer();

    texture.setImage(new Uint8Array(webpBuffer));
    texture.setMimeType('image/webp');
    convertedCount += 1;
    if (isDataTexture) {
      dataCount += 1;
    } else {
      colorCount += 1;
    }
  }

  if (convertedCount > 0) {
    document.createExtension(EXTTextureWebP).setRequired(true);
  }

  return { convertedCount, colorCount, dataCount };
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[museum:optimize] ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
    return;
  }

  if (options.help) {
    printUsage();
    return;
  }

  if (!options.inPath || !options.outPath) {
    console.error('[museum:optimize] Both --in <input.glb> and --out <output.glb> are required.');
    printUsage();
    process.exitCode = 1;
    return;
  }

  const inputPath = resolve(process.cwd(), options.inPath);
  const outputPath = resolve(process.cwd(), options.outPath);

  if (!existsSync(inputPath)) {
    console.error(`[museum:optimize] Input file not found: ${inputPath}`);
    process.exitCode = 1;
    return;
  }

  const inputBytes = new Uint8Array(readFileSync(inputPath));
  const beforeCheck = validateGlbContract(inputBytes);

  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
  });
  const document = await io.readBinary(inputBytes);

  await document.transform(dedup(), prune(), weld());

  if (options.simplify !== null) {
    await MeshoptSimplifier.ready;
    await document.transform(
      simplify({
        simplifier: MeshoptSimplifier,
        ratio: options.simplify,
        error: 0.001,
      }),
    );
  }

  const webpStats = await compressTexturesToWebp(
    document,
    options.specimenTex,
    options.otherTex,
    options.dataTexNearLossless,
  );

  if (options.meshopt) {
    // Apply Meshopt compression (reorder + quantize + EXT_meshopt_compression).
    await document.transform(
      prune(),
      dedup(),
      meshopt({
        encoder: MeshoptEncoder,
        level: 'medium',
      }),
    );
  } else {
    // Fallback quantized-only mode: remove any inherited EXT_meshopt_compression extension.
    for (const ext of document.getRoot().listExtensionsUsed()) {
      if (ext.extensionName === EXTMeshoptCompression.EXTENSION_NAME) {
        ext.dispose();
      }
    }
    await document.transform(quantize(), prune(), dedup());
  }

  // Strip any forbidden extensions (e.g. Draco, BasisU) defensively before binary serialization.
  for (const ext of document.getRoot().listExtensionsUsed()) {
    if (FORBIDDEN_EXTENSION_SET.has(ext.extensionName)) {
      ext.dispose();
    }
  }

  const outputBytes = await io.writeBinary(document);

  const inferredStageId =
    options.stageId ??
    extractStageIdFromAssetFilename(outputPath) ??
    extractStageIdFromAssetFilename(inputPath);

  const stageHotspotsById = new Map(
    HUMAN_STAGES.map((stage) => [stage.id, stage.hotspots.map((hotspot) => hotspot.id)]),
  );
  const expectedHotspotIds = inferredStageId ? stageHotspotsById.get(inferredStageId) : undefined;

  const afterCheck = validateGlbContract(
    outputBytes,
    expectedHotspotIds ? { expectedHotspotIds } : undefined,
  );

  const sizeDeltaPct =
    beforeCheck.stats.bytes > 0
      ? (
          ((afterCheck.stats.bytes - beforeCheck.stats.bytes) / beforeCheck.stats.bytes) *
          100
        ).toFixed(1)
      : '0.0';

  console.log('[museum:optimize] Report');
  console.log(
    `  Size:       ${formatKb(beforeCheck.stats.bytes)} -> ${formatKb(afterCheck.stats.bytes)} (${sizeDeltaPct}%)`,
  );
  console.log(
    `  Triangles:  ${beforeCheck.stats.triangles.toLocaleString('en-US')} -> ${afterCheck.stats.triangles.toLocaleString('en-US')}`,
  );
  console.log(`  Primitives: ${beforeCheck.stats.primitives} -> ${afterCheck.stats.primitives}`);
  console.log(
    `  Meshopt:    ${options.meshopt ? 'enabled (level=medium)' : 'disabled (quantize-only)'}`,
  );
  console.log(
    `  Extensions: required=[${afterCheck.stats.extensionsRequired.join(', ')}] used=[${afterCheck.stats.extensionsUsed.join(', ')}]`,
  );
  if (afterCheck.stats.boundingBox) {
    const bb = afterCheck.stats.boundingBox;
    console.log(
      `  Bounds:     height=${bb.height.toFixed(3)}m, diameter=${bb.baseDiameter.toFixed(3)}m, minY=${bb.min[1].toFixed(3)}m`,
    );
  }
  if (webpStats.convertedCount > 0) {
    const dataMode = options.dataTexNearLossless ? 'near-lossless q=92' : 'lossless';
    console.log(
      `  Textures:   converted ${webpStats.convertedCount} texture(s) to WebP (${webpStats.colorCount} color q=84, ${webpStats.dataCount} data ${dataMode}; specimen <= ${options.specimenTex}px, other <= ${options.otherTex}px)`,
    );
  }

  if (afterCheck.warnings.length > 0) {
    console.warn('[museum:optimize] Warnings:');
    for (const warning of afterCheck.warnings) {
      console.warn(`  - ${warning}`);
    }
  }

  if (!afterCheck.ok) {
    console.error('[museum:optimize] Contract validation FAILED (output file not written):');
    for (const error of afterCheck.errors) {
      console.error(`  - ${error}`);
    }
    process.exitCode = 1;
    return;
  }

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, outputBytes);
  console.log(`[museum:optimize] Wrote validated GLB: ${outputPath}`);
}

main().catch((err) => {
  console.error(
    `[museum:optimize] Fatal error: ${err instanceof Error ? err.message : String(err)}`,
  );
  process.exitCode = 1;
});
