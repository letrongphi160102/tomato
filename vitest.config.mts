import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      // Next.js resolves `server-only` via the `react-server` export condition.
      // Alias it to a no-op stub in Vitest (plain Node runtime) so server modules can be tested directly
      // while keeping real `server-only` boundary enforcement intact during Next.js builds.
      'server-only': path.resolve(rootDir, 'tests/setup/server-only-stub.ts'),
    },
  },
  test: {
    pool: 'threads',
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup/load-local-env.ts'],
    clearMocks: true,
    restoreMocks: true,
    testTimeout: 15_000,
    hookTimeout: 15_000,
  },
});
