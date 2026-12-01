import 'server-only';

import { sql } from 'drizzle-orm';

import { getDb, type Database, type DatabaseTransaction } from '@/core/db';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Sets the transaction-local session variable (`SET LOCAL app.current_user_id`) for PostgreSQL RLS.
 * Passing `true` as the third argument to `set_config(..., true)` scopes the setting to the current transaction
 * and clears it automatically on COMMIT/ROLLBACK, preventing identity leaks across pooled connections.
 */
export async function applyRlsSessionContext(
  tx: DatabaseTransaction,
  actorUserId: string,
): Promise<void> {
  const normalized = actorUserId.trim();
  if (!UUID_REGEX.test(normalized)) {
    throw new Error('Định danh người dùng cho ngữ cảnh RLS không hợp lệ');
  }
  await tx.execute(sql`SELECT set_config('app.current_user_id', ${normalized}, true)`);
}

/**
 * Executes a callback inside a PostgreSQL transaction bound to the RLS context (`app.current_user_id`).
 * Serves as defense-in-depth alongside application-layer ReBAC policies (`chat.policy.ts`).
 */
export async function withRlsContext<T>(
  actorUserId: string,
  callback: (tx: DatabaseTransaction) => Promise<T>,
  db: Database = getDb(),
): Promise<T> {
  return db.transaction(async (tx) => {
    await applyRlsSessionContext(tx, actorUserId);
    return callback(tx);
  });
}
