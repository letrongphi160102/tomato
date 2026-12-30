import 'server-only';

import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';

import { getEnv, type Env } from '@/core/config/env';
import { normalizePostgresConnectionString } from '@/core/db/connection-string';
import * as schema from '@/core/db/schema';
import { logger } from '@/core/logger';

export type Database = NodePgDatabase<typeof schema>;
export type DatabaseTransaction = Parameters<Parameters<Database['transaction']>[0]>[0];
export type DbExecutor = Database | DatabaseTransaction;

export const DB_POOL_DEFAULTS = Object.freeze({
  idleTimeoutMillis: 30_000,
  // Allow enough headroom for Neon Free Tier scale-to-zero compute cold starts
  // (typically 1-5s, occasionally longer under regional cold-start latency) before aborting TCP/TLS setup.
  connectionTimeoutMillis: 10_000,
  // Cap per-statement execution time to prevent hung queries in Serverless environments.
  statementTimeoutMs: 5_000,
  // Detect silently dropped NAT/PgBouncer sockets on idle connections.
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
  // Unref idle sockets/timers so idle pool connections never block clean process shutdown.
  allowExitOnIdle: true,
});

export { normalizePostgresConnectionString } from '@/core/db/connection-string';
export {
  PG_ERROR_CODES,
  extractPostgresConstraintName,
  extractPostgresErrorCode,
  isPostgresUniqueViolation,
} from '@/core/db/errors';
export { applyRlsSessionContext, withRlsContext } from '@/core/db/rls';

const globalForDb = globalThis as typeof globalThis & {
  __tomatoPgPool?: Pool;
  __tomatoDrizzleDb?: Database;
};

export function buildDatabasePoolConfig(
  env: Pick<Env, 'DATABASE_URL' | 'DB_POOL_MAX'>,
): PoolConfig {
  return {
    connectionString: normalizePostgresConnectionString(env.DATABASE_URL),
    max: env.DB_POOL_MAX,
    idleTimeoutMillis: DB_POOL_DEFAULTS.idleTimeoutMillis,
    connectionTimeoutMillis: DB_POOL_DEFAULTS.connectionTimeoutMillis,
    statement_timeout: DB_POOL_DEFAULTS.statementTimeoutMs,
    keepAlive: DB_POOL_DEFAULTS.keepAlive,
    keepAliveInitialDelayMillis: DB_POOL_DEFAULTS.keepAliveInitialDelayMillis,
    allowExitOnIdle: DB_POOL_DEFAULTS.allowExitOnIdle,
  };
}

function createDatabasePool(): Pool {
  const pool = new Pool(buildDatabasePoolConfig(getEnv()));

  pool.on('error', (error: Error & { code?: string }) => {
    logger.error(
      {
        component: 'database',
        errorCode: error.code ?? 'UNKNOWN',
        errorName: error.name,
      },
      'Lỗi nền trên PostgreSQL connection pool',
    );
  });

  return pool;
}

export function getDatabasePool(): Pool {
  if (!globalForDb.__tomatoPgPool) {
    globalForDb.__tomatoPgPool = createDatabasePool();
  }
  return globalForDb.__tomatoPgPool;
}

export function getDb(): Database {
  if (!globalForDb.__tomatoDrizzleDb) {
    globalForDb.__tomatoDrizzleDb = drizzle(getDatabasePool(), { schema });
  }
  return globalForDb.__tomatoDrizzleDb;
}

export async function checkDatabaseHealth(
  timeoutMs: number = DB_POOL_DEFAULTS.connectionTimeoutMillis,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const pool = getDatabasePool();
    const queryPromise = pool.query('SELECT 1');
    void queryPromise.catch(() => undefined);

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('DATABASE_HEALTHCHECK_TIMEOUT')), timeoutMs);
    });

    await Promise.race([queryPromise, timeoutPromise]);
    return true;
  } catch (error) {
    const errObj =
      typeof error === 'object' && error !== null
        ? (error as { readonly code?: unknown; readonly name?: unknown })
        : null;
    // Never log connection strings or sensitive parameters; log diagnostic error codes only.
    logger.error(
      {
        component: 'database',
        errorCode:
          typeof errObj?.code === 'string' || typeof errObj?.code === 'number'
            ? errObj.code
            : 'HEALTHCHECK_FAILED',
        errorName: typeof errObj?.name === 'string' ? errObj.name : 'Error',
      },
      'Kiểm tra kết nối PostgreSQL thất bại',
    );
    return false;
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export async function closeDatabasePool(): Promise<void> {
  globalForDb.__tomatoDrizzleDb = undefined;
  if (globalForDb.__tomatoPgPool) {
    const pool = globalForDb.__tomatoPgPool;
    globalForDb.__tomatoPgPool = undefined;
    await pool.end();
  }
}
