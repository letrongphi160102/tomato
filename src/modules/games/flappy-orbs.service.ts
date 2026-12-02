import 'server-only';

import { randomInt } from 'node:crypto';

import { GAME_RATE_LIMITS, getRateLimiter, type RateLimiter } from '@/core/redis';
import { formatZodErrorDetails } from '@/core/security/http-response';
import type { FlappyOrbsMapId, FlappyOrbsSkinId } from '@/lib/flappy-orbs/catalog';
import { MAX_SEED, replayFlappyOrbsRun } from '@/lib/flappy-orbs/simulation';
import type { AuthenticatedPrincipal } from '@/modules/auth/auth.policy';
import { FlappyOrbsDomainError } from '@/modules/games/flappy-orbs.errors';
import { FLAPPY_ORBS_MESSAGES } from '@/modules/games/flappy-orbs.messages';
import { assertFlappyOrbsAuthorized } from '@/modules/games/flappy-orbs.policy';
import { FlappyOrbsRepository } from '@/modules/games/flappy-orbs.repository';
import {
  finishFlappyOrbsRunInputSchema,
  flappyOrbsLeaderboardQuerySchema,
  flappyOrbsRunPublicIdParamSchema,
  startFlappyOrbsRunInputSchema,
} from '@/modules/games/flappy-orbs.schemas';

export const FLAPPY_ORBS_MAX_RUN_AGE_MS = 2 * 60 * 60 * 1000;
const WALL_CLOCK_TOLERANCE_MS = 2_000;
const WALL_CLOCK_MIN_RATIO = 0.9;

export interface FlappyOrbsNextRunDto {
  readonly runPublicId: string;
  readonly seed: number;
  readonly startedAt: string;
}

export interface StartFlappyOrbsRunResult {
  readonly runPublicId: string;
  readonly seed: number;
  readonly mapId: FlappyOrbsMapId;
  readonly skinId: FlappyOrbsSkinId;
  readonly startedAt: string;
}

export interface FinishFlappyOrbsRunResult {
  readonly runPublicId: string;
  readonly mapId: FlappyOrbsMapId;
  readonly skinId: FlappyOrbsSkinId;
  readonly score: number;
  readonly obstaclesPassed: number;
  readonly starsCollected: number;
  readonly durationMs: number;
  readonly isNewPersonalBest: boolean;
  readonly personalBestScore: number;
  readonly gamesPlayed: number;
  readonly rank: number | null;
  readonly message: string;
  readonly nextRun: FlappyOrbsNextRunDto;
}

export interface FlappyOrbsPersonalRecordDto {
  readonly bestScore: number;
  readonly bestObstacles: number;
  readonly bestStars: number;
  readonly bestMapId: FlappyOrbsMapId;
  readonly bestSkinId: FlappyOrbsSkinId;
  readonly gamesPlayed: number;
  readonly totalStarsCollected: number;
  readonly achievedAt: string;
  readonly rank: number | null;
}

export interface FlappyOrbsPersonalRecordResult {
  readonly record: FlappyOrbsPersonalRecordDto | null;
}

export interface FlappyOrbsLeaderboardEntryDto {
  readonly rank: number;
  readonly user: {
    readonly public_id: string;
    readonly handle: string;
    readonly fullName: string;
    readonly avatarUrl: string | null;
    readonly isCurrentUser: boolean;
  };
  readonly bestScore: number;
  readonly bestObstacles: number;
  readonly bestStars: number;
  readonly bestMapId: FlappyOrbsMapId;
  readonly bestSkinId: FlappyOrbsSkinId;
  readonly achievedAt: string;
}

export interface FlappyOrbsLeaderboardResult {
  readonly items: readonly FlappyOrbsLeaderboardEntryDto[];
  readonly myRank: number | null;
  readonly myBestScore: number | null;
}

export interface FlappyOrbsServiceOptions {
  readonly repository?: FlappyOrbsRepository;
  readonly rateLimiter?: Pick<RateLimiter, 'consume'>;
  readonly seedGenerator?: () => number;
  readonly now?: () => Date;
  readonly enforceWallClockFloor?: boolean;
}

function defaultSeedGenerator(): number {
  return randomInt(1, MAX_SEED + 1);
}

export class FlappyOrbsService {
  private readonly repository: FlappyOrbsRepository;
  private readonly rateLimiter: Pick<RateLimiter, 'consume'>;
  private readonly seedGenerator: () => number;
  private readonly now: () => Date;
  private readonly hasCustomNow: boolean;
  private readonly enforceWallClockFloor: boolean;

  constructor(options: FlappyOrbsServiceOptions = {}) {
    this.repository = options.repository ?? new FlappyOrbsRepository();
    this.rateLimiter = options.rateLimiter ?? getRateLimiter();
    this.seedGenerator = options.seedGenerator ?? defaultSeedGenerator;
    this.hasCustomNow = typeof options.now === 'function';
    this.now = options.now ?? (() => new Date());
    this.enforceWallClockFloor = options.enforceWallClockFloor ?? true;
  }

  private async consumeRateLimitOrThrow(
    key: string,
    rule: (typeof GAME_RATE_LIMITS)[keyof typeof GAME_RATE_LIMITS],
  ): Promise<void> {
    const result = await this.rateLimiter.consume(key, rule);
    if (!result.allowed) {
      throw new FlappyOrbsDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: FLAPPY_ORBS_MESSAGES.rateLimited(result.retryAfterSeconds),
        retryAfterSeconds: result.retryAfterSeconds,
      });
    }
  }

  private parseRunPublicIdOrThrowNotFound(rawRunPublicId: string): string {
    const parsed = flappyOrbsRunPublicIdParamSchema.safeParse(rawRunPublicId);
    if (!parsed.success) {
      throw new FlappyOrbsDomainError({
        status: 404,
        code: 'NOT_FOUND',
        message: FLAPPY_ORBS_MESSAGES.notFound,
      });
    }
    return parsed.data;
  }

  async startNewRun(
    actor: AuthenticatedPrincipal,
    rawInput: unknown,
  ): Promise<StartFlappyOrbsRunResult> {
    assertFlappyOrbsAuthorized(actor, 'flappy_orbs:run:start');
    await this.consumeRateLimitOrThrow(
      `games:flappy_orbs:start:user:${actor.user.id}`,
      GAME_RATE_LIMITS.startFlappyOrbsByUser,
    );

    const parsed = startFlappyOrbsRunInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new FlappyOrbsDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: FLAPPY_ORBS_MESSAGES.validationFailed,
        details: formatZodErrorDetails(parsed.error),
      });
    }

    const seed = this.seedGenerator();

    const created = await this.repository.runInRlsTx(actor.user.id, async (tx) => {
      const serverNow = this.hasCustomNow ? this.now() : await this.repository.getDatabaseNow(tx);
      await this.repository.abandonInProgressRunsForUser(actor.user.id, serverNow, tx);
      return this.repository.insertRun(
        {
          userId: actor.user.id,
          mapId: parsed.data.mapId,
          skinId: parsed.data.skinId,
          seed,
          now: serverNow,
        },
        tx,
      );
    });

    return {
      runPublicId: created.publicId,
      seed: created.seed,
      mapId: created.mapId,
      skinId: created.skinId,
      startedAt: created.startedAt.toISOString(),
    };
  }

  async finishRun(
    actor: AuthenticatedPrincipal,
    rawRunPublicId: string,
    rawInput: unknown,
  ): Promise<FinishFlappyOrbsRunResult> {
    assertFlappyOrbsAuthorized(actor, 'flappy_orbs:run:start');
    await this.consumeRateLimitOrThrow(
      `games:flappy_orbs:finish:user:${actor.user.id}`,
      GAME_RATE_LIMITS.finishFlappyOrbsByUser,
    );

    const runPublicId = this.parseRunPublicIdOrThrowNotFound(rawRunPublicId);
    const parsed = finishFlappyOrbsRunInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new FlappyOrbsDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: FLAPPY_ORBS_MESSAGES.validationFailed,
        details: formatZodErrorDetails(parsed.error),
      });
    }

    const nextSeed = this.seedGenerator();

    const txOutcome = await this.repository.runInRlsTx(actor.user.id, async (tx) => {
      const lockedRun = await this.repository.lockRunByPublicId(runPublicId, tx);
      assertFlappyOrbsAuthorized(actor, 'flappy_orbs:run:finish', { run: lockedRun });

      if (lockedRun!.status !== 'in_progress') {
        throw new FlappyOrbsDomainError({
          status: 409,
          code: 'CONFLICT',
          message: FLAPPY_ORBS_MESSAGES.alreadyFinished,
        });
      }

      const serverNow = this.hasCustomNow ? this.now() : await this.repository.getDatabaseNow(tx);
      const wallClockElapsedMs = serverNow.getTime() - lockedRun!.startedAt.getTime();

      if (wallClockElapsedMs > FLAPPY_ORBS_MAX_RUN_AGE_MS) {
        await this.repository.markRunAbandoned(lockedRun!.id, serverNow, tx);
        return { kind: 'expired' as const };
      }

      const replay = replayFlappyOrbsRun({
        seed: lockedRun!.seed,
        flapDeltas: parsed.data.flapDeltas,
        finalTick: parsed.data.finalTick,
      });

      if (!replay.valid || !replay.endedByCollision || replay.crashTick !== parsed.data.finalTick) {
        throw new FlappyOrbsDomainError({
          status: 400,
          code: 'VALIDATION_ERROR',
          message: FLAPPY_ORBS_MESSAGES.invalidRunTelemetry,
        });
      }

      if (
        this.enforceWallClockFloor &&
        wallClockElapsedMs + WALL_CLOCK_TOLERANCE_MS < replay.durationMs * WALL_CLOCK_MIN_RATIO
      ) {
        throw new FlappyOrbsDomainError({
          status: 400,
          code: 'VALIDATION_ERROR',
          message: FLAPPY_ORBS_MESSAGES.invalidDuration,
        });
      }

      await this.repository.completeRun(
        {
          runId: lockedRun!.id,
          mapId: parsed.data.mapId,
          skinId: parsed.data.skinId,
          score: replay.score,
          obstaclesPassed: replay.obstaclesPassed,
          starsCollected: replay.starsCollected,
          durationMs: replay.durationMs,
          completedAt: serverNow,
        },
        tx,
      );

      const { record, previousBestScore } = await this.repository.upsertPersonalBestRecord(
        {
          userId: actor.user.id,
          score: replay.score,
          obstaclesPassed: replay.obstaclesPassed,
          starsCollected: replay.starsCollected,
          mapId: parsed.data.mapId,
          skinId: parsed.data.skinId,
          runId: lockedRun!.id,
          now: serverNow,
        },
        tx,
      );

      // Atomically mint the next run inside the same RLS transaction for zero-race 0ms restarts.
      const nextRunRow = await this.repository.insertRun(
        {
          userId: actor.user.id,
          mapId: parsed.data.mapId,
          skinId: parsed.data.skinId,
          seed: nextSeed,
          now: serverNow,
        },
        tx,
      );

      const leaderboardSnapshot = await this.repository.listLeaderboard(
        {
          viewerUserId: actor.user.id,
          limit: 50,
        },
        tx,
      );

      const isNewPersonalBest =
        replay.score > 0 && (previousBestScore === null || replay.score > previousBestScore);

      return {
        kind: 'completed' as const,
        result: {
          runPublicId: lockedRun!.publicId,
          mapId: parsed.data.mapId,
          skinId: parsed.data.skinId,
          score: replay.score,
          obstaclesPassed: replay.obstaclesPassed,
          starsCollected: replay.starsCollected,
          durationMs: replay.durationMs,
          isNewPersonalBest,
          personalBestScore: record.bestScore,
          gamesPlayed: record.gamesPlayed,
          rank: leaderboardSnapshot.viewerRank,
          message: FLAPPY_ORBS_MESSAGES.runCompleted,
          nextRun: {
            runPublicId: nextRunRow.publicId,
            seed: nextRunRow.seed,
            startedAt: nextRunRow.startedAt.toISOString(),
          },
        } satisfies FinishFlappyOrbsRunResult,
      };
    });

    if (txOutcome.kind === 'expired') {
      throw new FlappyOrbsDomainError({
        status: 409,
        code: 'CONFLICT',
        message: FLAPPY_ORBS_MESSAGES.runExpired,
      });
    }

    return txOutcome.result;
  }

  async getPersonalRecord(actor: AuthenticatedPrincipal): Promise<FlappyOrbsPersonalRecordResult> {
    assertFlappyOrbsAuthorized(actor, 'flappy_orbs:records:read');
    await this.consumeRateLimitOrThrow(
      `games:flappy_orbs:read:user:${actor.user.id}`,
      GAME_RATE_LIMITS.readFlappyOrbsByUser,
    );

    const snapshot = await this.repository.runInRlsTx(actor.user.id, async (tx) => {
      return this.repository.listLeaderboard(
        {
          viewerUserId: actor.user.id,
          limit: 1,
        },
        tx,
      );
    });

    if (!snapshot.viewerRecord) {
      return { record: null };
    }

    return {
      record: {
        bestScore: snapshot.viewerRecord.bestScore,
        bestObstacles: snapshot.viewerRecord.bestObstacles,
        bestStars: snapshot.viewerRecord.bestStars,
        bestMapId: snapshot.viewerRecord.bestMapId,
        bestSkinId: snapshot.viewerRecord.bestSkinId,
        gamesPlayed: snapshot.viewerRecord.gamesPlayed,
        totalStarsCollected: snapshot.viewerRecord.totalStarsCollected,
        achievedAt: snapshot.viewerRecord.achievedAt.toISOString(),
        rank: snapshot.viewerRank,
      },
    };
  }

  async getLeaderboard(
    actor: AuthenticatedPrincipal,
    rawQuery: Record<string, unknown>,
  ): Promise<FlappyOrbsLeaderboardResult> {
    assertFlappyOrbsAuthorized(actor, 'flappy_orbs:leaderboard:read');
    await this.consumeRateLimitOrThrow(
      `games:flappy_orbs:read:user:${actor.user.id}`,
      GAME_RATE_LIMITS.readFlappyOrbsByUser,
    );

    const parsed = flappyOrbsLeaderboardQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new FlappyOrbsDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: FLAPPY_ORBS_MESSAGES.validationFailed,
        details: formatZodErrorDetails(parsed.error),
      });
    }

    const data = await this.repository.runInRlsTx(actor.user.id, async (tx) => {
      return this.repository.listLeaderboard(
        {
          viewerUserId: actor.user.id,
          limit: parsed.data.limit,
        },
        tx,
      );
    });

    return {
      items: data.topRows.map((row, index) => ({
        rank: index + 1,
        user: {
          public_id: row.publicId,
          handle: row.handle,
          fullName: row.fullName,
          avatarUrl: row.avatarUrl,
          isCurrentUser: row.userId === actor.user.id,
        },
        bestScore: row.bestScore,
        bestObstacles: row.bestObstacles,
        bestStars: row.bestStars,
        bestMapId: row.bestMapId,
        bestSkinId: row.bestSkinId,
        achievedAt: row.achievedAt.toISOString(),
      })),
      myRank: data.viewerRank,
      myBestScore:
        data.viewerRecord && data.viewerRecord.bestScore > 0 ? data.viewerRecord.bestScore : null,
    };
  }
}
