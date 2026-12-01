import { char, index, inet, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { users } from './users';

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey(),
    publicId: varchar('public_id', { length: 36 }).notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // Groups a Refresh Token rotation chain so the entire family can be revoked upon reuse detection.
    familyId: uuid('family_id').notNull(),
    // Store only the 64-character SHA-256 hex hash of the Refresh Token; never store raw tokens.
    refreshTokenHash: char('refresh_token_hash', { length: 64 }).notNull().unique(),
    deviceInfo: varchar('device_info', { length: 255 }),
    ipAddress: inet('ip_address').notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokeReason: varchar('revoke_reason', { length: 50 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_sessions_user_active').on(table.userId, table.revokedAt),
    index('idx_sessions_family_id').on(table.familyId),
    // Optimizes `SELECT DISTINCT ON (family_id)` queries for per-user active devices and login history.
    index('idx_sessions_user_family_activity').on(table.userId, table.familyId, table.lastUsedAt),
  ],
);

export type SessionRow = typeof sessions.$inferSelect;
export type NewSessionRow = typeof sessions.$inferInsert;
