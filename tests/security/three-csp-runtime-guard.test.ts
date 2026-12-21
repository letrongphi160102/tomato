import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_DIR = join(process.cwd(), 'src');
const ALLOWED_MUSEUM_PREFIXES = ['src/components/science-museum/', 'src/lib/science-museum/'];
const ALLOWED_USE_GLTF_REL = 'src/lib/science-museum/assets/load-museum-gltf.ts';

const MUSEUM_3D_IMPORT_REGEX =
  /(?:from\s+['"]|import\s*\(\s*['"]|import\s+['"])(three(?:\/[^'"]*)?|@react-three\/[^'"]+|gsap(?:\/[^'"]*)?|maath(?:\/[^'"]*)?|zustand(?:\/[^'"]*)?)['"]/;

const BUILD_ONLY_ASSET_TOOL_REGEX =
  /(?:from\s+['"]|import\s*\(\s*['"]|import\s+['"])(@gltf-transform\/[^'"]+|meshoptimizer(?:\/[^'"]*)?)['"]/;

const ALLOWED_MESHOPT_DECODER_SPECIFIER = 'three/examples/jsm/libs/meshopt_decoder.module.js';
const POSTPROCESSING_IMPORT_REGEX =
  /(?:from\s+['"]|import\s*\(\s*['"]|import\s+['"])three\/examples\/jsm\/postprocessing\/[^'"]+['"]/;

const FORBIDDEN_WASM_CDN_HELPERS_REGEX = /\b(DRACOLoader|KTX2Loader|Text3D)\b/;
const MESHOPT_DECODER_IDENTIFIER_REGEX = /\bMeshoptDecoder\b/;
const IMPORT_STATEMENT_REGEX = /^\s*import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]\s*;?/gm;
const FORBIDDEN_ENVIRONMENT_PRESET_REGEX = /<Environment\b[^>]*\bpreset\s*=/;
const DREI_IMPORT_STATEMENT_REGEX = /import\s*\{([\s\S]*?)\}\s*from\s*['"]@react-three\/drei['"]/g;
const FORBIDDEN_DREI_NAMED_IMPORTS = new Set(['Text', 'Text3D', 'Stats', 'Loader']);

const STATIC_LEVA_IMPORT_REGEX = /^\s*import\s+(?:[\s\S]*?\s+from\s+)?['"]leva(?:\/[^'"]*)?['"]/m;
const DYNAMIC_LEVA_IMPORT_REGEX = /import\s*\(\s*['"]leva(?:\/[^'"]*)?['"]\s*\)/g;
const DEV_ENV_GUARD_REGEX = /process\.env\.NODE_ENV\s*===\s*['"]development['"]/;

function toPosixPath(filePath: string): string {
  return filePath.replace(/\\/g, '/');
}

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

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

describe('Security: Three.js & @react-three/drei Strict CSP / Bundle Isolation Guard', () => {
  const sourceFiles = collectSourceFiles(SRC_DIR);

  it('restricts three, @react-three/*, gsap, maath, and zustand imports strictly to science-museum modules', () => {
    const offenders: string[] = [];

    for (const filePath of sourceFiles) {
      const rel = toPosixPath(relative(process.cwd(), filePath));
      if (ALLOWED_MUSEUM_PREFIXES.some((prefix) => rel.startsWith(prefix))) {
        continue;
      }

      const code = stripComments(readFileSync(filePath, 'utf8'));
      if (MUSEUM_3D_IMPORT_REGEX.test(code)) {
        offenders.push(rel);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('forbids importing build-only asset pipeline packages (@gltf-transform/*, meshoptimizer) anywhere in src/', () => {
    const offenders: string[] = [];

    for (const filePath of sourceFiles) {
      const rel = toPosixPath(relative(process.cwd(), filePath));
      const code = stripComments(readFileSync(filePath, 'utf8'));
      if (BUILD_ONLY_ASSET_TOOL_REGEX.test(code)) {
        offenders.push(rel);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('forbids CDN/WASM drei and three helpers (DRACOLoader, KTX2Loader, Environment preset=, Text3D, drei Text/Stats/Loader)', () => {
    const offenders: string[] = [];

    for (const filePath of sourceFiles) {
      const rel = toPosixPath(relative(process.cwd(), filePath));
      const code = stripComments(readFileSync(filePath, 'utf8'));

      if (FORBIDDEN_WASM_CDN_HELPERS_REGEX.test(code)) {
        offenders.push(`${rel}:forbidden-loader-or-text3d`);
      }

      if (FORBIDDEN_ENVIRONMENT_PRESET_REGEX.test(code)) {
        offenders.push(`${rel}:environment-preset`);
      }

      DREI_IMPORT_STATEMENT_REGEX.lastIndex = 0;
      let match: RegExpExecArray | null = DREI_IMPORT_STATEMENT_REGEX.exec(code);
      while (match !== null) {
        const specifiers = (match[1] ?? '')
          .split(',')
          .map((item) =>
            item
              .trim()
              .split(/\s+as\s+/)[0]
              ?.trim(),
          )
          .filter((item): item is string => Boolean(item));

        for (const specifier of specifiers) {
          if (FORBIDDEN_DREI_NAMED_IMPORTS.has(specifier)) {
            offenders.push(`${rel}:drei-${specifier}`);
          }
        }
        match = DREI_IMPORT_STATEMENT_REGEX.exec(code);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('restricts MeshoptDecoder exclusively to load-museum-gltf.ts imported from three/examples/jsm/libs/meshopt_decoder.module.js', () => {
    const offenders: string[] = [];
    let foundValidSelfHostedImport = false;

    for (const filePath of sourceFiles) {
      const rel = toPosixPath(relative(process.cwd(), filePath));
      const code = stripComments(readFileSync(filePath, 'utf8'));
      const referencesMeshoptDecoder = MESHOPT_DECODER_IDENTIFIER_REGEX.test(code);

      if (!referencesMeshoptDecoder) {
        if (rel === ALLOWED_USE_GLTF_REL) {
          offenders.push(`${rel}:missing-self-hosted-MeshoptDecoder`);
        }
        continue;
      }

      if (rel !== ALLOWED_USE_GLTF_REL) {
        offenders.push(`${rel}:disallowed-MeshoptDecoder-location`);
        continue;
      }

      IMPORT_STATEMENT_REGEX.lastIndex = 0;
      let match: RegExpExecArray | null = IMPORT_STATEMENT_REGEX.exec(code);
      while (match !== null) {
        const clause = match[1] ?? '';
        const specifier = match[2] ?? '';
        if (MESHOPT_DECODER_IDENTIFIER_REGEX.test(clause)) {
          if (specifier === ALLOWED_MESHOPT_DECODER_SPECIFIER) {
            foundValidSelfHostedImport = true;
          } else {
            offenders.push(`${rel}:disallowed-MeshoptDecoder-source:${specifier}`);
          }
        }
        match = IMPORT_STATEMENT_REGEX.exec(code);
      }
    }

    if (!foundValidSelfHostedImport) {
      offenders.push(`${ALLOWED_USE_GLTF_REL}:missing-MeshoptDecoder-import-from-three`);
    }

    expect(offenders).toEqual([]);
  });

  it('restricts useGLTF and useGLTF.preload strictly to load-museum-gltf.ts with (false, false, extendLoader) and forbids setDecoderPath', () => {
    const offenders: string[] = [];

    for (const filePath of sourceFiles) {
      const rel = toPosixPath(relative(process.cwd(), filePath));
      const code = stripComments(readFileSync(filePath, 'utf8'));
      const referencesUseGltf = /\buseGLTF\b/.test(code);

      if (!referencesUseGltf) {
        continue;
      }

      if (rel !== ALLOWED_USE_GLTF_REL) {
        offenders.push(`${rel}:disallowed-useGLTF-location`);
        continue;
      }

      if (/\buseGLTF\.setDecoderPath\b/.test(code)) {
        offenders.push(`${rel}:forbidden-useGLTF-setDecoderPath`);
      }

      const callMatches = Array.from(code.matchAll(/\buseGLTF\s*\(([^)]*)\)/g));
      if (callMatches.length === 0) {
        offenders.push(`${rel}:missing-useGLTF-call`);
      }

      for (const callMatch of callMatches) {
        const args = (callMatch[1] ?? '').split(',').map((arg) => arg.trim());
        if (args.length < 4 || args[1] !== 'false' || args[2] !== 'false' || !args[3]) {
          offenders.push(`${rel}:useGLTF-must-pass-false-false-extendLoader`);
        }
      }

      const preloadMatches = Array.from(code.matchAll(/\buseGLTF\.preload\s*\(([^)]*)\)/g));
      if (preloadMatches.length === 0) {
        offenders.push(`${rel}:missing-useGLTF-preload-call`);
      }

      for (const preloadMatch of preloadMatches) {
        const args = (preloadMatch[1] ?? '').split(',').map((arg) => arg.trim());
        if (args.length < 4 || args[1] !== 'false' || args[2] !== 'false' || !args[3]) {
          offenders.push(`${rel}:useGLTF-preload-must-pass-false-false-extendLoader`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });

  it('allows leva only via dynamic import("leva") guarded by process.env.NODE_ENV === "development"', () => {
    const offenders: string[] = [];

    for (const filePath of sourceFiles) {
      const rel = toPosixPath(relative(process.cwd(), filePath));
      const code = stripComments(readFileSync(filePath, 'utf8'));

      if (STATIC_LEVA_IMPORT_REGEX.test(code)) {
        offenders.push(`${rel}:static-leva-import`);
      }

      DYNAMIC_LEVA_IMPORT_REGEX.lastIndex = 0;
      const hasDynamicLeva = DYNAMIC_LEVA_IMPORT_REGEX.test(code);
      if (hasDynamicLeva && !DEV_ENV_GUARD_REGEX.test(code)) {
        offenders.push(`${rel}:unguarded-dynamic-leva-import`);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('restricts three/examples/jsm/postprocessing/* imports strictly to src/components/science-museum/', () => {
    const offenders: string[] = [];
    let foundMuseumPostprocessingImport = false;

    for (const filePath of sourceFiles) {
      const rel = toPosixPath(relative(process.cwd(), filePath));
      const code = stripComments(readFileSync(filePath, 'utf8'));
      if (!POSTPROCESSING_IMPORT_REGEX.test(code)) {
        continue;
      }

      if (rel.startsWith('src/components/science-museum/')) {
        foundMuseumPostprocessingImport = true;
      } else {
        offenders.push(rel);
      }
    }

    expect(foundMuseumPostprocessingImport).toBe(true);
    expect(offenders).toEqual([]);
  });
});
