import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { cinemaRooms } from './cinema-rooms';
import { cinemaDanmakuPositionEnum } from './enums';
import { users } from './users';

export const cinemaChatMessages = pgTable(
  'cinema_chat_messages',
  {
    // Internal UUIDv7 primary key; never expose in APIs or URLs.
    id: uuid('id').primaryKey(),
    publicId: varchar('public_id', { length: 36 }).notNull().unique(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => cinemaRooms.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    body: varchar('body', { length: 300 }).notNull(),
    flyAsDanmaku: boolean('fly_as_danmaku').notNull().default(true),
    danmakuColor: varchar('danmaku_color', { length: 7 }).notNull().default('#FFFFFF'),
    danmakuPosition: cinemaDanmakuPositionEnum('danmaku_position').notNull().default('scroll'),
    videoTimeSec: doublePrecision('video_time_sec'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('uq_cinema_chat_messages_room_seq').on(table.roomId, table.seq),
    index('idx_cinema_chat_messages_room_seq_desc').on(table.roomId, sql`${table.seq} DESC`),
    check('chk_cinema_chat_messages_seq_positive', sql`${table.seq} >= 1`),
    check(
      'chk_cinema_chat_messages_body_range',
      sql`char_length(${table.body}) >= 1 AND char_length(${table.body}) <= 300`,
    ),
    check(
      'chk_cinema_chat_messages_video_time_range',
      sql`${table.videoTimeSec} IS NULL OR (${table.videoTimeSec} >= 0 AND ${table.videoTimeSec} <= 86400)`,
    ),
  ],
);

export type CinemaChatMessageRow = typeof cinemaChatMessages.$inferSelect;
export type NewCinemaChatMessageRow = typeof cinemaChatMessages.$inferInsert;
