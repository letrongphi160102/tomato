import 'server-only';

import { and, asc, desc, eq, gt, isNull, sql } from 'drizzle-orm';

import { generatePublicId, generateUuidV7 } from '@/core/crypto/id';
import {
  getDb,
  withRlsContext,
  type Database,
  type DatabaseTransaction,
  type DbExecutor,
} from '@/core/db';
import {
  blocks,
  flappyOrbsRecords,
  flappyOrbsRuns,
  users,
  type FlappyOrbsMapValue,
  type FlappyOrbsRecordRow,
  type FlappyOrbsRunRow,
  type FlappyOrbsSkinValue,
} from '@/core/db/schema';

export interface FlappyOrbsLeaderboardRowRecord {
  readonly userId: string;
  readonly publicId: string;
  readonly handle: string;
  readonly fullName: string;
  readonly avatarUrl: string | null;
  readonly bestScore: number;
  readonly bestObstacles: number;
  readonly bestStars: number;
  readonly bestMapId: FlappyOrbsMapValue;
  readonly bestSkinId: FlappyOrbsSkinValue;
  readonly achievedAt: Date;
}

export class FlappyOrbsRepository {
  private readonly db: Database | undefined;

  constructor(db?: Database) {
    this.db = db;
  }

  getDefaultDb(): Database {
    return this.db ?? getDb();
  }

  async runInRlsTx<T>(
    actorUserId: string,
    callback: (tx: DatabaseTransaction) => Promise<T>,
  ): Promise<T> {
    return withRlsContext(actorUserId, callback, this.getDefaultDb());
  }

  async getDatabaseNow(executor: DbExecutor = this.getDefaultDb()): Promise<Date> {
    const res = await executor.execute(sql`SELECT NOW() AS now`);
    const raw = (res.rows[0] as { readonly now?: string | Date } | undefined)?.now;
    if (raw instanceof Date) {
      return raw;
    }
    if (typeof raw === 'string') {
      const parsed = new Date(raw);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed;
      }
    }
    return new Date();
  }

  async abandonInProgressRunsForUser(
    userId: string,
    now: Date,
    tx: DatabaseTransaction,
  ): Promise<void> {
    await tx
      .update(flappyOrbsRuns)
      .set({
        status: 'abandoned',
        completedAt: now,
      })
      .where(and(eq(flappyOrbsRuns.userId, userId), eq(flappyOrbsRuns.status, 'in_progress')));
  }

  async insertRun(
    params: {
      readonly userId: string;
      readonly mapId: FlappyOrbsMapValue;
      readonly skinId: FlappyOrbsSkinValue;
      readonly seed: number;
      readonly now: Date;
    },
    tx: DatabaseTransaction,
  ): Promise<FlappyOrbsRunRow> {
    const rows = await tx
      .insert(flappyOrbsRuns)
      .values({
        id: generateUuidV7(),
        publicId: generatePublicId(),
        userId: params.userId,
        mapId: params.mapId,
        skinId: params.skinId,
        seed: params.seed,
        status: 'in_progress',
        score: null,
        obstaclesPassed: null,
        starsCollected: null,
        durationMs: null,
        startedAt: params.now,
        completedAt: null,
      })
      .returning();

    const created = rows[0];
    if (!created) {
      throw new Error('Không thể khởi tạo lượt chơi Flappy Orbs.');
    }
    return created;
  }

  async lockRunByPublicId(
    publicId: string,
    tx: DatabaseTransaction,
  ): Promise<FlappyOrbsRunRow | null> {
    const rows = await tx
      .select()
      .from(flappyOrbsRuns)
      .where(eq(flappyOrbsRuns.publicId, publicId))
      .limit(1)
      .for('update');
    return rows[0] ?? null;
  }

  async markRunAbandoned(
    runId: string,
    now: Date,
    tx: DatabaseTransaction,
  ): Promise<FlappyOrbsRunRow | null> {
    const rows = await tx
      .update(flappyOrbsRuns)
      .set({
        status: 'abandoned',
        completedAt: now,
      })
      .where(eq(flappyOrbsRuns.id, runId))
      .returning();
    return rows[0] ?? null;
  }

  async completeRun(
    params: {
      readonly runId: string;
      readonly mapId: FlappyOrbsMapValue;
      readonly skinId: FlappyOrbsSkinValue;
      readonly score: number;
      readonly obstaclesPassed: number;
      readonly starsCollected: number;
      readonly durationMs: number;
      readonly completedAt: Date;
    },
    tx: DatabaseTransaction,
  ): Promise<FlappyOrbsRunRow | null> {
    const rows = await tx
      .update(flappyOrbsRuns)
      .set({
        mapId: params.mapId,
        skinId: params.skinId,
        status: 'completed',
        score: params.score,
        obstaclesPassed: params.obstaclesPassed,
        starsCollected: params.starsCollected,
        durationMs: params.durationMs,
        completedAt: params.completedAt,
      })
      .where(eq(flappyOrbsRuns.id, params.runId))
      .returning();
    return rows[0] ?? null;
  }

  async upsertPersonalBestRecord(
    params: {
      readonly userId: string;
      readonly score: number;
      readonly obstaclesPassed: number;
      readonly starsCollected: number;
      readonly mapId: FlappyOrbsMapValue;
      readonly skinId: FlappyOrbsSkinValue;
      readonly runId: string;
      readonly now: Date;
    },
    tx: DatabaseTransaction,
  ): Promise<{ readonly record: FlappyOrbsRecordRow; readonly previousBestScore: number | null }> {
    const existingRows = await tx
      .select()
      .from(flappyOrbsRecords)
      .where(eq(flappyOrbsRecords.userId, params.userId))
      .limit(1)
      .for('update');

    const previousBestScore = existingRows[0]?.bestScore ?? null;

    const upsertedRows = await tx
      .insert(flappyOrbsRecords)
      .values({
        id: generateUuidV7(),
        userId: params.userId,
        bestScore: params.score,
        bestObstacles: params.obstaclesPassed,
        bestStars: params.starsCollected,
        bestMapId: params.mapId,
        bestSkinId: params.skinId,
        gamesPlayed: 1,
        totalStarsCollected: params.starsCollected,
        bestRunId: params.runId,
        achievedAt: params.now,
        updatedAt: params.now,
      })
      .onConflictDoUpdate({
        target: [flappyOrbsRecords.userId],
        set: {
          bestScore: sql`GREATEST(${flappyOrbsRecords.bestScore}, EXCLUDED.best_score)`,
          bestObstacles: sql`CASE WHEN EXCLUDED.best_score > ${flappyOrbsRecords.bestScore} THEN EXCLUDED.best_obstacles ELSE ${flappyOrbsRecords.bestObstacles} END`,
          bestStars: sql`CASE WHEN EXCLUDED.best_score > ${flappyOrbsRecords.bestScore} THEN EXCLUDED.best_stars ELSE ${flappyOrbsRecords.bestStars} END`,
          bestMapId: sql`CASE WHEN EXCLUDED.best_score > ${flappyOrbsRecords.bestScore} THEN EXCLUDED.best_map_id ELSE ${flappyOrbsRecords.bestMapId} END`,
          bestSkinId: sql`CASE WHEN EXCLUDED.best_score > ${flappyOrbsRecords.bestScore} THEN EXCLUDED.best_skin_id ELSE ${flappyOrbsRecords.bestSkinId} END`,
          bestRunId: sql`CASE WHEN EXCLUDED.best_score > ${flappyOrbsRecords.bestScore} THEN EXCLUDED.best_run_id ELSE ${flappyOrbsRecords.bestRunId} END`,
          achievedAt: sql`CASE WHEN EXCLUDED.best_score > ${flappyOrbsRecords.bestScore} THEN EXCLUDED.achieved_at ELSE ${flappyOrbsRecords.achievedAt} END`,
          gamesPlayed: sql`${flappyOrbsRecords.gamesPlayed} + 1`,
          totalStarsCollected: sql`${flappyOrbsRecords.totalStarsCollected} + EXCLUDED.total_stars_collected`,
          updatedAt: params.now,
        },
      })
      .returning();

    const record = upsertedRows[0];
    if (!record) {
      throw new Error('Không thể cập nhật kỉ lục Flappy Orbs.');
    }

    return { record, previousBestScore };
  }

  async getPersonalRecordForUser(
    userId: string,
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<FlappyOrbsRecordRow | null> {
    const rows = await executor
      .select()
      .from(flappyOrbsRecords)
      .where(eq(flappyOrbsRecords.userId, userId))
      .limit(1);
    return rows[0] ?? null;
  }

  async listLeaderboard(
    params: {
      readonly viewerUserId: string;
      readonly limit: number;
    },
    executor: DbExecutor = this.getDefaultDb(),
  ): Promise<{
    readonly topRows: FlappyOrbsLeaderboardRowRecord[];
    readonly viewerRank: number | null;
    readonly viewerRecord: FlappyOrbsRecordRow | null;
  }> {
    const visibleUserCondition = and(
      gt(flappyOrbsRecords.bestScore, 0),
      eq(users.status, 'active'),
      isNull(users.deletedAt),
      sql`NOT EXISTS (
        SELECT 1 FROM ${blocks} b
        WHERE (b.blocker_id = ${params.viewerUserId} AND b.blocked_id = ${users.id})
           OR (b.blocker_id = ${users.id} AND b.blocked_id = ${params.viewerUserId})
      )`,
    );

    const topRows = await executor
      .select({
        userId: users.id,
        publicId: users.publicId,
        handle: users.handle,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl,
        bestScore: flappyOrbsRecords.bestScore,
        bestObstacles: flappyOrbsRecords.bestObstacles,
        bestStars: flappyOrbsRecords.bestStars,
        bestMapId: flappyOrbsRecords.bestMapId,
        bestSkinId: flappyOrbsRecords.bestSkinId,
        achievedAt: flappyOrbsRecords.achievedAt,
      })
      .from(flappyOrbsRecords)
      .innerJoin(users, eq(flappyOrbsRecords.userId, users.id))
      .where(visibleUserCondition)
      .orderBy(
        desc(flappyOrbsRecords.bestScore),
        asc(flappyOrbsRecords.achievedAt),
        asc(users.publicId),
      )
      .limit(params.limit);

    const viewerRecord = await this.getPersonalRecordForUser(params.viewerUserId, executor);
    if (!viewerRecord || viewerRecord.bestScore <= 0) {
      return {
        topRows,
        viewerRank: null,
        viewerRecord,
      };
    }

    const indexInTop = topRows.findIndex((row) => row.userId === params.viewerUserId);
    if (indexInTop !== -1) {
      return {
        topRows,
        viewerRank: indexInTop + 1,
        viewerRecord,
      };
    }

    const aheadCountRows = await executor
      .select({
        count: sql<number>`count(*)::int`,
      })
      .from(flappyOrbsRecords)
      .innerJoin(users, eq(flappyOrbsRecords.userId, users.id))
      .where(
        and(
          visibleUserCondition,
          sql`(
            ${flappyOrbsRecords.bestScore} > ${viewerRecord.bestScore}
            OR (
              ${flappyOrbsRecords.bestScore} = ${viewerRecord.bestScore}
              AND ${flappyOrbsRecords.achievedAt} < ${viewerRecord.achievedAt}
            )
          )`,
        ),
      );

    const aheadCount = Number(aheadCountRows[0]?.count ?? 0);
    return {
      topRows,
      viewerRank: aheadCount + 1,
      viewerRecord,
    };
  }
}
