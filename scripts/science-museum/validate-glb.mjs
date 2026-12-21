import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { performance } from 'node:perf_hooks';

import { REPO_ROOT, registerSrcTsHooks } from './_ts-loader.mjs';

registerSrcTsHooks();

const { ASSET_WEBP_LIMITS, extractStageIdFromAssetFilename, validateGlbContract } =
  await import('../../src/lib/science-museum/assets/glb-contract.ts');
const { CREDITS_MANIFEST_RELATIVE_PATH, creditsManifestSchema, validateCreditsCoverage } =
  await import('../../src/lib/science-museum/assets/credits-schema.ts');
const { HUMAN_STAGES } = await import('../../src/lib/science-museum/exhibits/human/stages.ts');

const PUBLIC_DIR = join(REPO_ROOT, 'public');
const MUSEUM_PUBLIC_DIR = join(PUBLIC_DIR, 'science-museum');
const CREDITS_FILE_PATH = join(PUBLIC_DIR, CREDITS_MANIFEST_RELATIVE_PATH);

function toPosixPath(filePath) {
  return filePath.replace(/\\/g, '/');
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function collectAllFiles(dir) {
  if (!existsSync(dir)) {
    return [];
  }
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectAllFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  results.sort();
  return results;
}

function main() {
  const startedAt = performance.now();
  const errors = [];
  const warnings = [];

  if (!existsSync(MUSEUM_PUBLIC_DIR)) {
    console.error(`[museum:validate] Missing directory: ${MUSEUM_PUBLIC_DIR}`);
    process.exitCode = 1;
    return;
  }

  const allFiles = collectAllFiles(MUSEUM_PUBLIC_DIR);
  const publicRelativeFiles = allFiles.map((filePath) =>
    toPosixPath(relative(PUBLIC_DIR, filePath)),
  );

  // 1. Validate credits.json schema and 100% file coverage
  let creditsEntryCount = 0;
  if (!existsSync(CREDITS_FILE_PATH)) {
    errors.push(`Missing credits manifest: public/${CREDITS_MANIFEST_RELATIVE_PATH}`);
  } else {
    try {
      const rawCredits = JSON.parse(readFileSync(CREDITS_FILE_PATH, 'utf8'));
      const parsed = creditsManifestSchema.safeParse(rawCredits);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const pathLabel = issue.path.length > 0 ? issue.path.join('.') : 'root';
          errors.push(`[credits.json] ${pathLabel}: ${issue.message}`);
        }
      } else {
        creditsEntryCount = parsed.data.entries.length;
        const coverage = validateCreditsCoverage(parsed.data, publicRelativeFiles);
        for (const missingFile of coverage.missingEntries) {
          errors.push(`[credits.json] Uncovered asset missing from credits.json: ${missingFile}`);
        }
        for (const staleFile of coverage.staleEntries) {
          errors.push(`[credits.json] Stale entry pointing to missing file: ${staleFile}`);
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push(`[credits.json] Failed to parse JSON: ${message}`);
    }
  }

  // 2. Build stage -> expected hotspot IDs map from HUMAN_STAGES
  const stageHotspotsById = new Map(
    HUMAN_STAGES.map((stage) => [stage.id, stage.hotspots.map((hotspot) => hotspot.id)]),
  );

  // 3. Validate every .glb and .webp file under public/science-museum/
  let glbCount = 0;
  let posterCount = 0;
  let textureCount = 0;
  let maxGlbBytes = 0;
  let maxGlbTriangles = 0;
  let maxGlbPrimitives = 0;

  for (const fullPath of allFiles) {
    const relPath = toPosixPath(relative(PUBLIC_DIR, fullPath));
    const lowerRel = relPath.toLowerCase();

    if (lowerRel.endsWith('.glb')) {
      glbCount += 1;
      const bytes = readFileSync(fullPath);
      const stageId = extractStageIdFromAssetFilename(relPath);
      const expectedHotspotIds = stageId ? stageHotspotsById.get(stageId) : undefined;

      if (stageId && !expectedHotspotIds) {
        warnings.push(`[${relPath}] Stage ID "${stageId}" is not registered in HUMAN_STAGES.`);
      }

      const result = validateGlbContract(
        bytes,
        expectedHotspotIds ? { expectedHotspotIds } : undefined,
      );

      maxGlbBytes = Math.max(maxGlbBytes, result.stats.bytes);
      maxGlbTriangles = Math.max(maxGlbTriangles, result.stats.triangles);
      maxGlbPrimitives = Math.max(maxGlbPrimitives, result.stats.primitives);

      for (const warn of result.warnings) {
        warnings.push(`[${relPath}] ${warn}`);
      }
      for (const err of result.errors) {
        errors.push(`[${relPath}] ${err}`);
      }
    } else if (lowerRel.endsWith('.webp')) {
      const sizeBytes = statSync(fullPath).size;
      if (lowerRel.includes('/posters/')) {
        posterCount += 1;
        if (sizeBytes > ASSET_WEBP_LIMITS.maxPosterBytes) {
          errors.push(
            `[${relPath}] Poster size ${formatKb(sizeBytes)} exceeds limit ${formatKb(ASSET_WEBP_LIMITS.maxPosterBytes)}.`,
          );
        }
      } else if (lowerRel.includes('/textures/')) {
        textureCount += 1;
        if (sizeBytes > ASSET_WEBP_LIMITS.maxTextureBytes) {
          errors.push(
            `[${relPath}] Texture size ${formatKb(sizeBytes)} exceeds limit ${formatKb(ASSET_WEBP_LIMITS.maxTextureBytes)}.`,
          );
        }
      }
    }
  }

  const elapsedMs = Math.round(performance.now() - startedAt);

  if (warnings.length > 0) {
    console.warn(`[museum:validate] Warnings (${warnings.length}):`);
    for (const warning of warnings) {
      console.warn(`  - ${warning}`);
    }
  }

  if (errors.length > 0) {
    console.error(`[museum:validate] FAILED with ${errors.length} error(s) in ${elapsedMs}ms:`);
    for (const error of errors) {
      console.error(`  - ${error}`);
    }
    process.exitCode = 1;
    return;
  }

  const glbSummary =
    glbCount > 0
      ? `${glbCount} GLB (max ${formatKb(maxGlbBytes)}, ${maxGlbTriangles.toLocaleString('en-US')} tris, ${maxGlbPrimitives} prims)`
      : '0 GLB';

  console.log(
    `[museum:validate] OK in ${elapsedMs}ms — ${glbSummary}, ${posterCount} posters, ${textureCount} textures, ${creditsEntryCount} credits entries (100% coverage).`,
  );
}

main();
