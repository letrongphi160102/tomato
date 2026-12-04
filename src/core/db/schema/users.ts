import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { userGenderEnum, userStatusEnum } from './enums';

export const users = pgTable(
  'users',
  {
    // Internal primary key generated via application-layer UUIDv7 to keep B-Tree index writes sequential;
    // never expose this `id` column in public URLs or HTTP responses.
    id: uuid('id').primaryKey(),
    publicId: varchar('public_id', { length: 36 }).notNull().unique(),
    // Phase 1 column kept in 1-to-1 sync with `handle_normalized` to preserve all M0-M5 Auth flows.
    username: varchar('username', { length: 30 }).notNull().unique(),
    // Phase 2 public `@user_id` handle (lowercased display value + unique lookup column).
    handle: varchar('handle', { length: 30 }).notNull(),
    handleNormalized: varchar('handle_normalized', { length: 30 }).notNull(),
    fullName: varchar('full_name', { length: 50 }).notNull(),
    bio: varchar('bio', { length: 160 }).notNull().default(''),
    avatarUrl: text('avatar_url'),
    // Internal storage key used to delete old blobs when changing/removing an avatar; never expose in APIs/DTOs.
    avatarStorageKey: text('avatar_storage_key'),
    isPrivate: boolean('is_private').notNull().default(false),
    showActiveStatus: boolean('show_active_status').notNull().default(true),
    showReadReceipts: boolean('show_read_receipts').notNull().default(true),
    followersCount: integer('followers_count').notNull().default(0),
    followingCount: integer('following_count').notNull().default(0),
    handleChangedAt: timestamp('handle_changed_at', { withTimezone: true }),
    // User's canonical IANA timezone for Diary same-day boundaries (auto-detected once on first Diary visit,
    // manually changeable at most once every 24h via Display Settings).
    timezone: varchar('timezone', { length: 64 }),
    timezoneChangedAt: timestamp('timezone_changed_at', { withTimezone: true }),
    gender: userGenderEnum('gender').notNull(),
    dateOfBirth: date('date_of_birth', { mode: 'string' }).notNull(),
    status: userStatusEnum('status').notNull().default('pending_verification'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('idx_users_handle_norm').on(table.handleNormalized),
    index('idx_users_handle_prefix').on(table.handleNormalized.op('varchar_pattern_ops')),
    index('idx_users_full_name_trgm').using('gin', table.fullName.op('gin_trgm_ops')),
    check('chk_users_followers_count_non_negative', sql`${table.followersCount} >= 0`),
    check('chk_users_following_count_non_negative', sql`${table.followingCount} >= 0`),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
