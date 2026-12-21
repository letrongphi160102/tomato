import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(SCRIPT_DIR, '..', '..');
const SRC_ROOT = resolve(REPO_ROOT, 'src');

let hooksRegistered = false;

function resolveCandidateFile(basePath) {
  const candidates = [basePath, `${basePath}.ts`, `${basePath}.mts`, resolve(basePath, 'index.ts')];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function registerSrcTsHooks() {
  if (hooksRegistered) {
    return;
  }
  hooksRegistered = true;

  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith('@/')) {
        const target = resolveCandidateFile(resolve(SRC_ROOT, specifier.slice(2)));
        if (target) {
          return {
            url: pathToFileURL(target).href,
            format: 'module-typescript',
            shortCircuit: true,
          };
        }
      }

      if (
        (specifier.startsWith('./') || specifier.startsWith('../')) &&
        context.parentURL?.startsWith('file:')
      ) {
        const parentDir = dirname(fileURLToPath(context.parentURL));
        const hasExt = /\.[a-z0-9]+$/i.test(specifier);
        const target = hasExt
          ? resolve(parentDir, specifier)
          : resolveCandidateFile(resolve(parentDir, specifier));
        if (target && target.endsWith('.ts') && existsSync(target)) {
          return {
            url: pathToFileURL(target).href,
            format: 'module-typescript',
            shortCircuit: true,
          };
        }
      }

      return nextResolve(specifier, context);
    },
  });
}
