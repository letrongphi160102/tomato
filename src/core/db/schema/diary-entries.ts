import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import type { WrappedMessageKeyEntry } from './messages';
import type { E2eePublicJwkRecord } from './user-e2ee-devices';
import { users } from './users';

/**
 * Maximum base64url ciphertext length for an encrypted diary entry envelope (~128 KB).
 * Holds up to 20,000 characters of prose + encrypted metadata/ThumbHashes for up to 6 images.
 */
export const DB_MAX_DIARY_CIPHERTEXT_LENGTH = 131_072;

export interface DiaryCryptoHeaderRecord {
  readonly v: 1;
  readonly alg: 'ECDH-P256-HKDF-AES256GCM';
  readonly iv: string;
  readonly senderDevicePublicId: string;
  readonly senderKeyFingerprint: string;
  readonly senderSigningPublicKeyJwk: E2eePublicJwkRecord;
  readonly signature: string;
  readonly wrappedKeys: Readonly<Record<string, WrappedMessageKeyEntry>>;
}

export const diaryEntries = pgTable(
  'diary_entries',
  {
    // Internal UUIDv7 primary key; never expose in APIs, URLs, or cursors.
    id: uuid('id').primaryKey(),
    publicId: varchar('public_id', { length: 36 }).notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // Logical calendar date in the user's IANA timezone at creation time (YYYY-MM-DD).
    entryDate: date('entry_date', { mode: 'string' }).notNull(),
    // Frozen IANA timezone recorded on creation; prevents retroactive unlock via timezone changes.
    tzIana: varchar('tz_iana', { length: 64 }).notNull(),
    // Frozen lock boundary (23:59:59.999 local time on entry_date converted to UTC).
    editableUntil: timestamp('editable_until', { withTimezone: true }).notNull(),
    // Zero-Knowledge AES-256-GCM ciphertext (base64url) of `{ v: 1, text, images[] }`.
    ciphertext: text('ciphertext').notNull(),
    cryptoHeader: jsonb('crypto_header').$type<DiaryCryptoHeaderRecord>().notNull(),
    imageCount: smallint('image_count').notNull().default(0),
    // Optimistic Concurrency Control (OCC) version counter preventing same-day lost updates across tabs/devices.
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Mathematically enforces 1 diary entry per user per calendar day.
    uniqueIndex('uq_diary_entries_user_date').on(table.userId, table.entryDate),
    // Optimal index for cursor-based pagination `(entry_date DESC, id DESC)` and monthly calendar scans.
    index('idx_diary_entries_user_date_desc').on(
      table.userId,
      table.entryDate.desc(),
      table.id.desc(),
    ),
    check(
      'chk_diary_entries_image_count_range',
      sql`${table.imageCount} >= 0 AND ${table.imageCount} <= 6`,
    ),
    check('chk_diary_entries_version_positive', sql`${table.version} >= 1`),
    check(
      'chk_diary_entries_ciphertext_length',
      sql`char_length(${table.ciphertext}) > 0 AND char_length(${table.ciphertext}) <= 131072`,
    ),
  ],
);

export type DiaryEntryRow = typeof diaryEntries.$inferSelect;
export type NewDiaryEntryRow = typeof diaryEntries.$inferInsert;
