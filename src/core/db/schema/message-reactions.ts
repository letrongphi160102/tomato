import {
  foreignKey,
  index,
  pgTable,
  primaryKey,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { conversations } from './conversations';
import { messages } from './messages';
import { users } from './users';

/**
 * Per-message reactions table (M13):
 * - At most one reaction per user per message (`PRIMARY KEY (message_id, user_id)`).
 * - Composite foreign key `(conversation_id, message_id) REFERENCES messages(conversation_id, id) ON DELETE CASCADE`
 *   prevents cross-conversation references directly at the PostgreSQL layer.
 * - Enables non-recursive PostgreSQL RLS keyed directly on `conversation_id`.
 */
export const messageReactions = pgTable(
  'message_reactions',
  {
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    messageId: uuid('message_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    emoji: varchar('emoji', { length: 32 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({
      name: 'message_reactions_pkey',
      columns: [table.messageId, table.userId],
    }),
    foreignKey({
      name: 'fk_message_reactions_conv_message',
      columns: [table.conversationId, table.messageId],
      foreignColumns: [messages.conversationId, messages.id],
    }).onDelete('cascade'),
    index('idx_message_reactions_conv_msg').on(table.conversationId, table.messageId),
  ],
);

export type MessageReactionRow = typeof messageReactions.$inferSelect;
export type NewMessageReactionRow = typeof messageReactions.$inferInsert;
