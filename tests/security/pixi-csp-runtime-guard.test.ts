import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_DIR = join(process.cwd(), 'src');
const PIXI_RUNTIME_REL = join('src', 'lib', 'flappy-orbs', 'render', 'pixi-runtime.ts');
const PIXI_IMPORT_REGEX =
  /from\s+['"]pixi\.js(?:\/[^'"]*)?['"]|import\s+['"]pixi\.js(?:\/[^'"]*)?['"]/;

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Security: PixiJS v8 Strict CSP Guard (pixi.js/unsafe-eval ordering)', () => {
  it('loads pixi.js/unsafe-eval BEFORE pixi.js inside pixi-runtime.ts', () => {
    const runtimePath = join(process.cwd(), PIXI_RUNTIME_REL);
    const source = readFileSync(runtimePath, 'utf8');

    const unsafeEvalIdx = source.indexOf("import 'pixi.js/unsafe-eval';");
    const pixiMainIdx = source.search(/from\s+['"]pixi\.js['"]/);

    expect(unsafeEvalIdx).toBeGreaterThanOrEqual(0);
    expect(pixiMainIdx).toBeGreaterThan(unsafeEvalIdx);
  });

  it('prevents any file other than pixi-runtime.ts from importing pixi.js directly', () => {
    const offenders: string[] = [];

    for (const filePath of collectSourceFiles(SRC_DIR)) {
      const rel = relative(process.cwd(), filePath);
      if (rel === PIXI_RUNTIME_REL) {
        continue;
      }
      const source = readFileSync(filePath, 'utf8');
      if (PIXI_IMPORT_REGEX.test(source)) {
        offenders.push(rel);
      }
    }

    expect(offenders).toEqual([]);
  });
});
