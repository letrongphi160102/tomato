import { sql } from 'drizzle-orm';
import {
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  real,
  smallint,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

import { cinemaQueueItems } from './cinema-queue-items';
import {
  cinemaPlaybackStateEnum,
  cinemaRoomControlModeEnum,
  cinemaRoomStatusEnum,
  cinemaRoomVisibilityEnum,
} from './enums';
import { users } from './users';

export const cinemaRooms = pgTable(
  'cinema_rooms',
  {
    // Internal UUIDv7 primary key; never expose in APIs or URLs.
    id: uuid('id').primaryKey(),
    publicId: varchar('public_id', { length: 36 }).notNull().unique(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    activeHostId: uuid('active_host_id').references(() => users.id, { onDelete: 'set null' }),
    title: varchar('title', { length: 80 }).notNull(),
    visibility: cinemaRoomVisibilityEnum('visibility').notNull().default('mutual_friends'),
    controlMode: cinemaRoomControlModeEnum('control_mode').notNull().default('host_only'),
    status: cinemaRoomStatusEnum('status').notNull().default('active'),
    inviteCode: varchar('invite_code', { length: 12 }).notNull(),
    maxParticipants: smallint('max_participants').notNull().default(6),
    currentQueueItemId: uuid('current_queue_item_id').references(
      (): AnyPgColumn => cinemaQueueItems.id,
      { onDelete: 'set null' },
    ),
    playbackState: cinemaPlaybackStateEnum('playback_state').notNull().default('idle'),
    playbackAnchorSec: doublePrecision('playback_anchor_sec').notNull().default(0),
    playbackAnchorAt: timestamp('playback_anchor_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    playbackRate: real('playback_rate').notNull().default(1),
    stateVersion: integer('state_version').notNull().default(1),
    nextChatSeq: integer('next_chat_seq').notNull().default(0),
    lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (table) => [
    // Enforces strictly at most ONE active room per owner at any point in time.
    uniqueIndex('uq_cinema_rooms_one_active_per_owner')
      .on(table.ownerId)
      .where(sql`${table.status} = 'active'`),
    // Ensures active 6-char invite codes never collide across active rooms.
    uniqueIndex('uq_cinema_rooms_active_invite_code')
      .on(table.inviteCode)
      .where(sql`${table.status} = 'active'`),
    // Fast Mutual Friends lobby scans & scheduled cleanup sweeps.
    index('idx_cinema_rooms_active_visibility_activity')
      .on(table.visibility, table.lastActivityAt)
      .where(sql`${table.status} = 'active'`),
    index('idx_cinema_rooms_ended_at')
      .on(table.endedAt)
      .where(sql`${table.status} = 'ended'`),
    check(
      'chk_cinema_rooms_title_non_empty',
      sql`char_length(${table.title}) >= 1 AND char_length(${table.title}) <= 80`,
    ),
    check(
      'chk_cinema_rooms_max_participants_range',
      sql`${table.maxParticipants} >= 1 AND ${table.maxParticipants} <= 6`,
    ),
    check(
      'chk_cinema_rooms_anchor_sec_range',
      sql`${table.playbackAnchorSec} >= 0 AND ${table.playbackAnchorSec} <= 86400`,
    ),
    check(
      'chk_cinema_rooms_playback_rate_allowed',
      sql`${table.playbackRate} IN (0.5, 0.75, 1, 1.25, 1.5, 1.75, 2)`,
    ),
    check('chk_cinema_rooms_state_version_positive', sql`${table.stateVersion} >= 1`),
    check('chk_cinema_rooms_next_chat_seq_non_negative', sql`${table.nextChatSeq} >= 0`),
    check(
      'chk_cinema_rooms_ended_binding',
      sql`(${table.status} = 'active' AND ${table.endedAt} IS NULL) OR (${table.status} = 'ended' AND ${table.endedAt} IS NOT NULL)`,
    ),
  ],
);

export type CinemaRoomRow = typeof cinemaRooms.$inferSelect;
export type NewCinemaRoomRow = typeof cinemaRooms.$inferInsert;
