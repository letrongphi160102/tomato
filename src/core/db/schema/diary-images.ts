import { sql } from 'drizzle-orm';
import {
  char,
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { diaryEntries } from './diary-entries';
import { diaryImageStatusEnum } from './enums';
import { users } from './users';

/**
 * Maximum ciphertext size for encrypted diary photos (10 MB source image + 64-byte AES-GCM overhead).
 */
export const DB_MAX_DIARY_IMAGE_CIPHERTEXT_BYTES = 10 * 1024 * 1024 + 64;

export const diaryImages = pgTable(
  'diary_images',
  {
    // Internal UUIDv7 primary key; never expose in APIs or URLs.
    id: uuid('id').primaryKey(),
    publicId: varchar('public_id', { length: 36 }).notNull().unique(),
    // Null while status = 'pending'; bound to parent entry once status = 'committed'.
    entryId: uuid('entry_id').references(() => diaryEntries.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    storageKey: varchar('storage_key', { length: 128 }).notNull().unique(),
    storageUrl: text('storage_url'),
    ciphertextSizeBytes: integer('ciphertext_size_bytes').notNull(),
    ciphertextSha256: char('ciphertext_sha256', { length: 64 }).notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    displayOrder: smallint('display_order'),
    status: diaryImageStatusEnum('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Enforces slot uniqueness (0..5) per entry; configured DEFERRABLE INITIALLY DEFERRED in SQL migration
    // so same-day photo reordering (`[0, 1] -> [1, 0]`) commits atomically inside one transaction.
    unique('uq_diary_images_entry_slot').on(table.entryId, table.displayOrder),
    // Fast scans for lazy GC and scheduled maintenance cleanup of abandoned pending uploads.
    index('idx_diary_images_pending_gc')
      .on(table.userId, table.createdAt)
      .where(sql`${table.status} = 'pending'`),
    // Fast ordered loading of committed photos per entry.
    index('idx_diary_images_entry_order')
      .on(table.entryId, table.displayOrder)
      .where(sql`${table.entryId} IS NOT NULL`),
    check(
      'chk_diary_images_size_range',
      sql`${table.ciphertextSizeBytes} > 0 AND ${table.ciphertextSizeBytes} <= 10485824`,
    ),
    check(
      'chk_diary_images_dimensions_range',
      sql`${table.width} > 0 AND ${table.width} <= 8192 AND ${table.height} > 0 AND ${table.height} <= 8192`,
    ),
    check(
      'chk_diary_images_status_binding',
      sql`(${table.status} = 'pending' AND ${table.entryId} IS NULL AND ${table.displayOrder} IS NULL) OR (${table.status} = 'committed' AND ${table.entryId} IS NOT NULL AND ${table.displayOrder} >= 0 AND ${table.displayOrder} <= 5)`,
    ),
  ],
);

export type DiaryImageRow = typeof diaryImages.$inferSelect;
export type NewDiaryImageRow = typeof diaryImages.$inferInsert;
