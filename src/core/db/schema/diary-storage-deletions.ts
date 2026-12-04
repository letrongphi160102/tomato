import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

/**
 * Transactional Outbox table for zero-orphan diary photo deletion.
 * Intentionally has NO foreign key cascade on `user_id` so hard-deleting an account
 * still drains every encrypted diary photo from object storage.
 */
export const diaryStorageDeletions = pgTable(
  'diary_storage_deletions',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id'),
    storageKey: varchar('storage_key', { length: 128 }).notNull(),
    storageUrl: text('storage_url'),
    attempts: smallint('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    lastError: varchar('last_error', { length: 256 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_diary_storage_deletions_due').on(table.nextAttemptAt, table.createdAt),
    index('idx_diary_storage_deletions_user_due')
      .on(table.userId, table.nextAttemptAt)
      .where(sql`${table.userId} IS NOT NULL`),
    check(
      'chk_diary_storage_deletions_attempts_range',
      sql`${table.attempts} >= 0 AND ${table.attempts} <= 10`,
    ),
  ],
);

export type DiaryStorageDeletionRow = typeof diaryStorageDeletions.$inferSelect;
export type NewDiaryStorageDeletionRow = typeof diaryStorageDeletions.$inferInsert;
