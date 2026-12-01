import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { conversations } from './conversations';
import { messageTypeEnum } from './enums';
import type { E2eePublicJwkRecord } from './user-e2ee-devices';
import { users } from './users';

export interface WrappedMessageKeyEntry {
  readonly ephemeralPublicKeyJwk: E2eePublicJwkRecord;
  readonly iv: string;
  readonly wrappedKey: string;
}

export interface MessageCryptoHeaderRecord {
  readonly v: 1;
  readonly alg: 'ECDH-P256-HKDF-AES256GCM';
  readonly iv: string;
  readonly senderDevicePublicId: string;
  readonly senderKeyFingerprint: string;
  readonly senderSigningPublicKeyJwk: E2eePublicJwkRecord;
  readonly signature: string;
  readonly ratchetStep?: number;
  readonly wrappedKeys: Readonly<Record<string, WrappedMessageKeyEntry>>;
}

export interface MessageCallEventMetaRecord {
  readonly callPublicId: string;
  readonly callType: 'audio' | 'video';
  readonly status: 'ended' | 'missed' | 'declined' | 'busy';
  readonly callerPublicId: string;
  readonly durationSeconds: number | null;
}

export const messages = pgTable(
  'messages',
  {
    // Internal UUIDv7 primary key; never expose in APIs or URLs.
    id: uuid('id').primaryKey(),
    publicId: varchar('public_id', { length: 36 }).notNull().unique(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    seq: bigint('seq', { mode: 'number' }).notNull(),
    clientMsgId: varchar('client_msg_id', { length: 64 }).notNull(),
    messageType: messageTypeEnum('message_type').notNull(),
    ciphertext: text('ciphertext'),
    cryptoHeader: jsonb('crypto_header').$type<MessageCryptoHeaderRecord>(),
    callEventMeta: jsonb('call_event_meta').$type<MessageCallEventMetaRecord>(),
    attachmentStorageKey: text('attachment_storage_key'),
    replyToMessageId: uuid('reply_to_message_id'),
    isForwarded: boolean('is_forwarded').notNull().default(false),
    editCount: smallint('edit_count').notNull().default(0),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    recalledAt: timestamp('recalled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('uq_messages_conversation_id_pair').on(table.conversationId, table.id),
    uniqueIndex('uq_messages_conversation_seq').on(table.conversationId, table.seq),
    uniqueIndex('uq_messages_conv_sender_client_msg').on(
      table.conversationId,
      table.senderId,
      table.clientMsgId,
    ),
    index('idx_messages_conversation_seq_desc').on(table.conversationId, table.seq.desc()),
    index('idx_messages_conv_sender_seq_desc').on(
      table.conversationId,
      table.senderId,
      table.seq.desc(),
    ),
    index('idx_messages_reply_to')
      .on(table.conversationId, table.replyToMessageId)
      .where(sql`${table.replyToMessageId} IS NOT NULL`),
    foreignKey({
      name: 'fk_messages_reply_to_message',
      columns: [table.replyToMessageId],
      foreignColumns: [table.id],
    }).onDelete('set null'),
    check('chk_messages_seq_positive', sql`${table.seq} >= 1`),
    check('chk_messages_edit_count_non_negative', sql`${table.editCount} >= 0`),
    check('chk_messages_edit_count_max', sql`${table.editCount} <= 5`),
  ],
);

export type MessageRow = typeof messages.$inferSelect;
export type NewMessageRow = typeof messages.$inferInsert;
