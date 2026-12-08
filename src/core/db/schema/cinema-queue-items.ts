import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { cinemaRooms } from './cinema-rooms';
import { cinemaVideoSourceEnum } from './enums';
import { users } from './users';

export const cinemaQueueItems = pgTable(
  'cinema_queue_items',
  {
    // Internal UUIDv7 primary key; never expose in APIs or URLs.
    id: uuid('id').primaryKey(),
    publicId: varchar('public_id', { length: 36 }).notNull().unique(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => cinemaRooms.id, { onDelete: 'cascade' }),
    addedByUserId: uuid('added_by_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sourceType: cinemaVideoSourceEnum('source_type').notNull().default('youtube'),
    sourceVideoId: varchar('source_video_id', { length: 32 }).notNull(),
    title: varchar('title', { length: 160 }).notNull(),
    channelName: varchar('channel_name', { length: 120 }),
    thumbnailUrl: varchar('thumbnail_url', { length: 300 }),
    durationSec: integer('duration_sec'),
    position: integer('position').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Configured DEFERRABLE INITIALLY DEFERRED in SQL migration 0016 for atomic reordering.
    unique('uq_cinema_queue_items_room_position').on(table.roomId, table.position),
    index('idx_cinema_queue_items_room_position').on(table.roomId, table.position),
    check('chk_cinema_queue_items_position_non_negative', sql`${table.position} >= 0`),
    check(
      'chk_cinema_queue_items_duration_range',
      sql`${table.durationSec} IS NULL OR (${table.durationSec} >= 0 AND ${table.durationSec} <= 86400)`,
    ),
    check(
      'chk_cinema_queue_items_video_id_non_empty',
      sql`char_length(${table.sourceVideoId}) >= 1 AND char_length(${table.sourceVideoId}) <= 32`,
    ),
  ],
);

export type CinemaQueueItemRow = typeof cinemaQueueItems.$inferSelect;
export type NewCinemaQueueItemRow = typeof cinemaQueueItems.$inferInsert;
