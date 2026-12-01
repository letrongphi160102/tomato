import { foreignKey, index, pgTable, primaryKey, timestamp, uuid } from 'drizzle-orm/pg-core';

import { conversations } from './conversations';
import { messages } from './messages';
import { users } from './users';

/**
 * Pinned messages per conversation (M13):
 * - Kept separate from `messages` to preserve the strict `rls_messages_update` RLS policy
 *   (only `sender_id` may edit or recall a message) while allowing both participants to pin/unpin.
 * - Composite foreign key `(conversation_id, message_id) REFERENCES messages(conversation_id, id) ON DELETE CASCADE`
 *   prevents cross-conversation `conversation_id` spoofing at the PostgreSQL layer.
 * - Maximum of 5 pinned messages per conversation is enforced atomically under `FOR UPDATE` on `conversations`.
 */
export const messagePins = pgTable(
  'message_pins',
  {
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    messageId: uuid('message_id').notNull(),
    pinnedByUserId: uuid('pinned_by_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    pinnedAt: timestamp('pinned_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({
      name: 'message_pins_pkey',
      columns: [table.conversationId, table.messageId],
    }),
    foreignKey({
      name: 'fk_message_pins_conv_message',
      columns: [table.conversationId, table.messageId],
      foreignColumns: [messages.conversationId, messages.id],
    }).onDelete('cascade'),
    index('idx_message_pins_conv_pinned_at').on(table.conversationId, table.pinnedAt.desc()),
  ],
);

export type MessagePinRow = typeof messagePins.$inferSelect;
export type NewMessagePinRow = typeof messagePins.$inferInsert;
