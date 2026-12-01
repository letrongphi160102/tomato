import { sql } from 'drizzle-orm';
import {
  char,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { conversations } from './conversations';
import { attachmentMediaKindEnum } from './enums';
import { messages } from './messages';
import { users } from './users';

/**
 * Maximum ciphertext size for encrypted attachments (10 MB source image + 64-byte AES-GCM overhead).
 * Enforced via a PostgreSQL CHECK constraint as defense-in-depth.
 */
export const DB_MAX_ATTACHMENT_CIPHERTEXT_BYTES = 10 * 1024 * 1024 + 64;

export const messageAttachments = pgTable(
  'message_attachments',
  {
    // Internal UUIDv7 primary key; never expose in APIs or URLs.
    id: uuid('id').primaryKey(),
    publicId: varchar('public_id', { length: 36 }).notNull().unique(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    uploaderId: uuid('uploader_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    messageId: uuid('message_id').references(() => messages.id, { onDelete: 'set null' }),
    mediaKind: attachmentMediaKindEnum('media_kind').notNull(),
    storageKey: varchar('storage_key', { length: 128 }).notNull().unique(),
    storageUrl: text('storage_url'),
    ciphertextSizeBytes: integer('ciphertext_size_bytes').notNull(),
    ciphertextSha256: char('ciphertext_sha256', { length: 64 }).notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Enforce strict 1-to-1 binding: at most one attachment per message and one message per attachment.
    uniqueIndex('uq_message_attachments_message_id')
      .on(table.messageId)
      .where(sql`${table.messageId} IS NOT NULL`),
    index('idx_message_attachments_conv_created').on(table.conversationId, table.createdAt.desc()),
    // Optimize index scans for lazy cleanup of the user's expired pending attachment rows.
    index('idx_message_attachments_pending_gc')
      .on(table.uploaderId, table.createdAt)
      .where(sql`${table.messageId} IS NULL AND ${table.deletedAt} IS NULL`),
    check(
      'chk_message_attachments_size_range',
      sql`${table.ciphertextSizeBytes} > 0 AND ${table.ciphertextSizeBytes} <= 10485824`,
    ),
  ],
);

export type MessageAttachmentRow = typeof messageAttachments.$inferSelect;
export type NewMessageAttachmentRow = typeof messageAttachments.$inferInsert;
