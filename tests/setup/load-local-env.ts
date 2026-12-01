import { existsSync } from 'node:fs';
import path from 'node:path';

// Load `.env.local` for local integration tests when env vars are not provided by CI.
// Node 24's `process.loadEnvFile` does NOT overwrite existing variables (such as Vitest's `NODE_ENV=test`).
const envLocalPath = path.resolve(process.cwd(), '.env.local');
if (!process.env.DATABASE_URL && existsSync(envLocalPath)) {
  process.loadEnvFile(envLocalPath);
}
