import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { flappyOrbsMapEnum, flappyOrbsRunStatusEnum, flappyOrbsSkinEnum } from './enums';
import { users } from './users';

export const flappyOrbsRuns = pgTable(
  'flappy_orbs_runs',
  {
    id: uuid('id').primaryKey(),
    publicId: varchar('public_id', { length: 36 }).notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    mapId: flappyOrbsMapEnum('map_id').notNull(),
    skinId: flappyOrbsSkinEnum('skin_id').notNull(),
    seed: integer('seed').notNull(),
    status: flappyOrbsRunStatusEnum('status').notNull().default('in_progress'),
    score: integer('score'),
    obstaclesPassed: integer('obstacles_passed'),
    starsCollected: integer('stars_collected'),
    durationMs: integer('duration_ms'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [
    index('idx_flappy_orbs_runs_user_started').on(
      table.userId,
      table.status,
      table.startedAt.desc(),
    ),
    check(
      'chk_flappy_orbs_runs_seed_range',
      sql`${table.seed} >= 1 AND ${table.seed} <= 2147483647`,
    ),
    check(
      'chk_flappy_orbs_runs_score_non_negative',
      sql`${table.score} IS NULL OR ${table.score} >= 0`,
    ),
    check(
      'chk_flappy_orbs_runs_obstacles_non_negative',
      sql`${table.obstaclesPassed} IS NULL OR ${table.obstaclesPassed} >= 0`,
    ),
    check(
      'chk_flappy_orbs_runs_stars_non_negative',
      sql`${table.starsCollected} IS NULL OR ${table.starsCollected} >= 0`,
    ),
    check(
      'chk_flappy_orbs_runs_duration_non_negative',
      sql`${table.durationMs} IS NULL OR ${table.durationMs} >= 0`,
    ),
    check(
      'chk_flappy_orbs_runs_score_sum',
      sql`${table.score} IS NULL OR (${table.obstaclesPassed} IS NOT NULL AND ${table.starsCollected} IS NOT NULL AND ${table.score} = ${table.obstaclesPassed} + ${table.starsCollected})`,
    ),
  ],
);

export type FlappyOrbsRunRow = typeof flappyOrbsRuns.$inferSelect;
export type NewFlappyOrbsRunRow = typeof flappyOrbsRuns.$inferInsert;
