import { existsSync } from 'node:fs';
import { defineConfig } from 'drizzle-kit';

import { normalizePostgresConnectionString } from './src/core/db/connection-string';

// Use Node 24's native env loader to read .env.local during local CLI runs
// without overriding environment variables already injected by CI/CD or Production.
if (!process.env.DATABASE_URL && existsSync('.env.local')) {
  process.loadEnvFile('.env.local');
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error(
    'Thiếu biến môi trường DATABASE_URL để chạy Drizzle Kit. Hãy kiểm tra .env.local hoặc biến môi trường hệ thống.',
  );
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/core/db/schema/index.ts',
  out: './src/core/db/migrations',
  dbCredentials: {
    url: normalizePostgresConnectionString(databaseUrl),
  },
  strict: true,
  verbose: true,
});
