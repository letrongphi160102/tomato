import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { flappyOrbsMapEnum, flappyOrbsSkinEnum } from './enums';
import { flappyOrbsRuns } from './flappy-orbs-runs';
import { users } from './users';

export const flappyOrbsRecords = pgTable(
  'flappy_orbs_records',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bestScore: integer('best_score').notNull(),
    bestObstacles: integer('best_obstacles').notNull().default(0),
    bestStars: integer('best_stars').notNull().default(0),
    bestMapId: flappyOrbsMapEnum('best_map_id').notNull(),
    bestSkinId: flappyOrbsSkinEnum('best_skin_id').notNull(),
    gamesPlayed: integer('games_played').notNull().default(1),
    totalStarsCollected: integer('total_stars_collected').notNull().default(0),
    bestRunId: uuid('best_run_id').references(() => flappyOrbsRuns.id, { onDelete: 'set null' }),
    achievedAt: timestamp('achieved_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_flappy_orbs_records_user').on(table.userId),
    index('idx_flappy_orbs_records_leaderboard').on(table.bestScore.desc(), table.achievedAt.asc()),
    check('chk_flappy_orbs_records_best_score_non_negative', sql`${table.bestScore} >= 0`),
    check('chk_flappy_orbs_records_best_obstacles_non_negative', sql`${table.bestObstacles} >= 0`),
    check('chk_flappy_orbs_records_best_stars_non_negative', sql`${table.bestStars} >= 0`),
    check(
      'chk_flappy_orbs_records_best_score_sum',
      sql`${table.bestScore} = ${table.bestObstacles} + ${table.bestStars}`,
    ),
    check('chk_flappy_orbs_records_games_played_positive', sql`${table.gamesPlayed} >= 1`),
    check(
      'chk_flappy_orbs_records_total_stars_non_negative',
      sql`${table.totalStarsCollected} >= 0`,
    ),
  ],
);

export type FlappyOrbsRecordRow = typeof flappyOrbsRecords.$inferSelect;
export type NewFlappyOrbsRecordRow = typeof flappyOrbsRecords.$inferInsert;
