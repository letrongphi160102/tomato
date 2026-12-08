import { sql } from 'drizzle-orm';
import { boolean, check, index, pgTable, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

import { cinemaRooms } from './cinema-rooms';
import { users } from './users';

export const cinemaRoomMembers = pgTable(
  'cinema_room_members',
  {
    // Internal UUIDv7 primary key; never expose in APIs or URLs.
    id: uuid('id').primaryKey(),
    roomId: uuid('room_id')
      .notNull()
      .references(() => cinemaRooms.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    leftAt: timestamp('left_at', { withTimezone: true }),
    kickedAt: timestamp('kicked_at', { withTimezone: true }),
    kickedByUserId: uuid('kicked_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    voiceJoined: boolean('voice_joined').notNull().default(false),
    voiceMuted: boolean('voice_muted').notNull().default(false),
    voiceJoinedAt: timestamp('voice_joined_at', { withTimezone: true }),
  },
  (table) => [
    unique('uq_cinema_room_members_room_user').on(table.roomId, table.userId),
    index('idx_cinema_room_members_active_room')
      .on(table.roomId, table.joinedAt)
      .where(sql`${table.leftAt} IS NULL AND ${table.kickedAt} IS NULL`),
    index('idx_cinema_room_members_active_user')
      .on(table.userId)
      .where(sql`${table.leftAt} IS NULL AND ${table.kickedAt} IS NULL`),
    check(
      'chk_cinema_room_members_kick_marks_left',
      sql`${table.kickedAt} IS NULL OR ${table.leftAt} IS NOT NULL`,
    ),
    check(
      'chk_cinema_room_members_voice_requires_active',
      sql`NOT ${table.voiceJoined} OR (${table.leftAt} IS NULL AND ${table.kickedAt} IS NULL)`,
    ),
  ],
);

export type CinemaRoomMemberRow = typeof cinemaRoomMembers.$inferSelect;
export type NewCinemaRoomMemberRow = typeof cinemaRoomMembers.$inferInsert;
