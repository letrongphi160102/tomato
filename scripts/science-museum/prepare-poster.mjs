import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';

import { registerSrcTsHooks } from './_ts-loader.mjs';

registerSrcTsHooks();

const { ASSET_WEBP_LIMITS } = await import('../../src/lib/science-museum/assets/glb-contract.ts');

const DEFAULT_WIDTH = 1600;
const DEFAULT_HEIGHT = 900;
const DEFAULT_QUALITY = 84;
const QUALITY_FALLBACK_STEPS = [76, 68, 60, 52, 44, 36];

function printUsage() {
  console.log(
    [
      'Usage: npm run museum:prepare-poster -- --in <capture.png> --out <output.webp> [options]',
      '',
      'Options:',
      '  --in <path>        Input PNG/WebP/JPEG capture path (required)',
      '  --out <path>       Output .webp poster path (required)',
      `  --width <px>       Output width in pixels (default: ${DEFAULT_WIDTH})`,
      `  --height <px>      Output height in pixels (default: ${DEFAULT_HEIGHT})`,
      `  --quality <1..100> Starting WebP quality (default: ${DEFAULT_QUALITY}; auto-steps down to fit <= ${Math.round(ASSET_WEBP_LIMITS.maxPosterBytes / 1024)} KB)`,
      '  --help, -h         Show this help message',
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
    width: DEFAULT_WIDTH,
    height: DEFAULT_HEIGHT,
    quality: DEFAULT_QUALITY,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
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
    if (arg === '--width') {
      options.width = parsePositiveInt('--width', argv[++i]);
      continue;
    }
    if (arg === '--height') {
      options.height = parsePositiveInt('--height', argv[++i]);
      continue;
    }
    if (arg === '--quality') {
      const quality = parsePositiveInt('--quality', argv[++i]);
      if (quality < 1 || quality > 100) {
        throw new Error(`Invalid --quality "${quality}": expected integer between 1 and 100.`);
      }
      options.quality = quality;
      continue;
    }

    throw new Error(`Unknown CLI option: "${arg}". Run with --help for usage.`);
  }

  return options;
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

async function encodeWithinBudget(inputBuffer, width, height, startQuality, maxBytes) {
  const candidateQualities = [
    startQuality,
    ...QUALITY_FALLBACK_STEPS.filter((step) => step < startQuality),
  ];

  let lastBuffer = null;
  let lastQuality = startQuality;

  for (const quality of candidateQualities) {
    const buffer = await sharp(inputBuffer)
      .resize(width, height, { fit: 'cover', position: 'centre' })
      .webp({ quality, effort: 5 })
      .toBuffer();

    lastBuffer = buffer;
    lastQuality = quality;
    if (buffer.byteLength <= maxBytes) {
      return { ok: true, buffer, quality };
    }
  }

  return { ok: false, buffer: lastBuffer, quality: lastQuality };
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[museum:prepare-poster] ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
    return;
  }

  if (options.help) {
    printUsage();
    return;
  }

  if (!options.inPath || !options.outPath) {
    console.error(
      '[museum:prepare-poster] Both --in <capture.png> and --out <output.webp> are required.',
    );
    printUsage();
    process.exitCode = 1;
    return;
  }

  const inputPath = resolve(process.cwd(), options.inPath);
  const outputPath = resolve(process.cwd(), options.outPath);

  if (!existsSync(inputPath)) {
    console.error(`[museum:prepare-poster] Input file not found: ${inputPath}`);
    process.exitCode = 1;
    return;
  }

  if (!outputPath.toLowerCase().endsWith('.webp')) {
    console.error(`[museum:prepare-poster] Output file must end with .webp: ${outputPath}`);
    process.exitCode = 1;
    return;
  }

  const inputBytes = statSync(inputPath).size;
  const inputBuffer = readFileSync(inputPath);
  const maxBytes = ASSET_WEBP_LIMITS.maxPosterBytes;
  const result = await encodeWithinBudget(
    inputBuffer,
    options.width,
    options.height,
    options.quality,
    maxBytes,
  );

  if (!result.ok || !result.buffer) {
    const sizeLabel = result.buffer ? formatKb(result.buffer.byteLength) : 'unknown';
    console.error(
      `[museum:prepare-poster] FAILED: output ${sizeLabel} still exceeds ${formatKb(maxBytes)} even at quality ${result.quality} (output not written).`,
    );
    process.exitCode = 1;
    return;
  }

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, result.buffer);

  console.log('[museum:prepare-poster] Report');
  console.log(`  Dimensions: ${options.width}x${options.height} WebP (quality=${result.quality})`);
  console.log(
    `  Size:       ${formatKb(inputBytes)} -> ${formatKb(result.buffer.byteLength)} (limit ${formatKb(maxBytes)})`,
  );
  console.log(`[museum:prepare-poster] Wrote poster: ${outputPath}`);
}

main().catch((err) => {
  console.error(
    `[museum:prepare-poster] Fatal error: ${err instanceof Error ? err.message : String(err)}`,
  );
  process.exitCode = 1;
});
