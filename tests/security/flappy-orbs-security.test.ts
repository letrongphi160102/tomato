import { afterEach, describe, expect, it, vi } from 'vitest';

import { GET as leaderboardFlappyGet } from '@/app/api/v1/games/flappy-orbs/leaderboard/route';
import { GET as recordsFlappyGet } from '@/app/api/v1/games/flappy-orbs/records/route';
import { POST as finishFlappyPost } from '@/app/api/v1/games/flappy-orbs/runs/[runPublicId]/finish/route';
import { POST as startFlappyPost } from '@/app/api/v1/games/flappy-orbs/runs/route';
import { getEnv } from '@/core/config/env';
import { generatePublicId, generateUuidV7 } from '@/core/crypto/id';
import type { DatabaseTransaction } from '@/core/db';
import type {
  FlappyOrbsMapValue,
  FlappyOrbsRecordRow,
  FlappyOrbsRunRow,
  FlappyOrbsSkinValue,
  SessionRow,
  UserRow,
} from '@/core/db/schema';
import { CSRF_HEADER_NAME } from '@/core/security/csrf';
import {
  MIN_FLAP_INTERVAL_TICKS,
  ORB_RADIUS,
  ORB_X,
  createSimulationState,
  stepSimulationTick,
} from '@/lib/flappy-orbs/simulation';
import {
  AuthDomainError,
  resetSessionServiceForTesting,
  setSessionServiceForTesting,
  type AuthenticatedPrincipal,
  type SessionService,
} from '@/modules/auth';
import {
  FLAPPY_ORBS_MAX_RUN_AGE_MS,
  FlappyOrbsService,
  resetFlappyOrbsServiceForTesting,
  setFlappyOrbsServiceForTesting,
  type FlappyOrbsLeaderboardRowRecord,
  type FlappyOrbsRepository,
} from '@/modules/games';

const TEST_CSRF = 'ci-only-synthetic-csrf-flappy-security';

function getTestOrigin(): string {
  return getEnv().ALLOWED_ORIGINS[0] ?? 'http://localhost:3000';
}

function makeUserRow(overrides: Partial<UserRow> = {}): UserRow {
  const now = new Date('2026-12-02T10:00:00.000Z');
  return {
    id: generateUuidV7(),
    publicId: generatePublicId(),
    username: 'flappy_player',
    handle: 'flappy_player',
    handleNormalized: 'flappy_player',
    fullName: 'Người Chơi Flappy',
    bio: '',
    avatarUrl: null,
    avatarStorageKey: null,
    isPrivate: false,
    showActiveStatus: true,
    showReadReceipts: true,
    followersCount: 0,
    followingCount: 0,
    handleChangedAt: null,
    timezone: null,
    timezoneChangedAt: null,
    gender: 'other',
    dateOfBirth: '1999-03-12',
    status: 'active',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    ...overrides,
  };
}

function makePrincipal(user: UserRow): AuthenticatedPrincipal {
  const now = new Date('2026-12-02T10:00:00.000Z');
  const session: SessionRow = {
    id: generateUuidV7(),
    publicId: generatePublicId(),
    userId: user.id,
    familyId: generatePublicId(),
    refreshTokenHash: 'ci-only-synthetic-refresh-hash',
    deviceInfo: 'Chrome',
    ipAddress: '127.0.0.1',
    lastUsedAt: now,
    expiresAt: new Date(now.getTime() + 86_400_000),
    revokedAt: null,
    revokeReason: null,
    createdAt: now,
  };
  return { user, session };
}

function createAuthHeaders(
  origin: string,
  token: string | null,
  options: { readonly includeCsrf?: boolean; readonly contentType?: string } = {},
): Record<string, string> {
  const includeCsrf = options.includeCsrf ?? true;
  const cookies = [...(token ? [`tomato_at=${token}`] : []), `tomato_csrf=${TEST_CSRF}`];
  return {
    origin,
    'sec-fetch-site': 'same-origin',
    cookie: cookies.join('; '),
    ...(includeCsrf ? { [CSRF_HEADER_NAME]: TEST_CSRF } : {}),
    ...(options.contentType ? { 'content-type': options.contentType } : {}),
  };
}

function buildRecordedFlight(
  seed: number,
  targetObstacles: number,
): {
  readonly flapDeltas: number[];
  readonly finalTick: number;
  readonly expectedScore: number;
  readonly expectedObstacles: number;
  readonly expectedStars: number;
} {
  const state = createSimulationState(seed);
  const flapDeltas: number[] = [];
  let lastFlapTick = 0;

  stepSimulationTick(state, true);
  while (!state.collided && state.tick < 12_000) {
    let wantFlap = false;
    if (state.obstaclesPassed < targetObstacles) {
      let nextObs = null;
      let minDist = Infinity;
      for (const obs of state.obstacles) {
        if (!obs.active) continue;
        if (obs.x + obs.width >= ORB_X - ORB_RADIUS && obs.x < minDist) {
          minDist = obs.x;
          nextObs = obs;
        }
      }
      const targetY = nextObs ? nextObs.gapY : 280;
      const flapThreshold = nextObs
        ? Math.min(targetY + 26, nextObs.gapBottom - ORB_RADIUS - 14)
        : targetY + 24;
      const maxSafeCeiling = nextObs ? nextObs.gapTop + ORB_RADIUS + 62 : 90;
      const canFlap = state.tick - lastFlapTick >= MIN_FLAP_INTERVAL_TICKS;
      if (canFlap && state.orbY > flapThreshold && state.orbY > maxSafeCeiling) {
        wantFlap = true;
      }
    }
    if (wantFlap) {
      flapDeltas.push(state.tick - lastFlapTick);
      lastFlapTick = state.tick;
    }
    stepSimulationTick(state, wantFlap);
  }

  return {
    flapDeltas,
    finalTick: state.tick,
    expectedScore: state.score,
    expectedObstacles: state.obstaclesPassed,
    expectedStars: state.starsCollected,
  };
}

class InMemoryFlappyOrbsRepository {
  public readonly runsByPublicId = new Map<string, FlappyOrbsRunRow>();
  public readonly recordsByUserId = new Map<string, FlappyOrbsRecordRow>();
  public readonly usersById = new Map<string, UserRow>();
  public readonly blockedPairs = new Set<string>();

  registerUser(user: UserRow): void {
    this.usersById.set(user.id, user);
  }

  addBlock(blockerId: string, blockedId: string): void {
    this.blockedPairs.add(`${blockerId}:${blockedId}`);
  }

  private isBidirectionallyBlocked(a: string, b: string): boolean {
    return this.blockedPairs.has(`${a}:${b}`) || this.blockedPairs.has(`${b}:${a}`);
  }

  async runInRlsTx<T>(
    _actorUserId: string,
    callback: (tx: DatabaseTransaction) => Promise<T>,
  ): Promise<T> {
    return callback({} as DatabaseTransaction);
  }

  async getDatabaseNow(): Promise<Date> {
    return new Date();
  }

  async abandonInProgressRunsForUser(userId: string, now: Date): Promise<void> {
    for (const [key, run] of this.runsByPublicId.entries()) {
      if (run.userId === userId && run.status === 'in_progress') {
        this.runsByPublicId.set(key, { ...run, status: 'abandoned', completedAt: now });
      }
    }
  }

  async insertRun(params: {
    readonly userId: string;
    readonly mapId: FlappyOrbsMapValue;
    readonly skinId: FlappyOrbsSkinValue;
    readonly seed: number;
    readonly now: Date;
  }): Promise<FlappyOrbsRunRow> {
    const row: FlappyOrbsRunRow = {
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
    };
    this.runsByPublicId.set(row.publicId, row);
    return row;
  }

  async lockRunByPublicId(publicId: string): Promise<FlappyOrbsRunRow | null> {
    return this.runsByPublicId.get(publicId) ?? null;
  }

  async markRunAbandoned(runId: string, now: Date): Promise<FlappyOrbsRunRow | null> {
    for (const [key, run] of this.runsByPublicId.entries()) {
      if (run.id === runId) {
        const updated: FlappyOrbsRunRow = { ...run, status: 'abandoned', completedAt: now };
        this.runsByPublicId.set(key, updated);
        return updated;
      }
    }
    return null;
  }

  async completeRun(params: {
    readonly runId: string;
    readonly mapId: FlappyOrbsMapValue;
    readonly skinId: FlappyOrbsSkinValue;
    readonly score: number;
    readonly obstaclesPassed: number;
    readonly starsCollected: number;
    readonly durationMs: number;
    readonly completedAt: Date;
  }): Promise<FlappyOrbsRunRow | null> {
    for (const [key, run] of this.runsByPublicId.entries()) {
      if (run.id === params.runId) {
        const updated: FlappyOrbsRunRow = {
          ...run,
          mapId: params.mapId,
          skinId: params.skinId,
          status: 'completed',
          score: params.score,
          obstaclesPassed: params.obstaclesPassed,
          starsCollected: params.starsCollected,
          durationMs: params.durationMs,
          completedAt: params.completedAt,
        };
        this.runsByPublicId.set(key, updated);
        return updated;
      }
    }
    return null;
  }

  async upsertPersonalBestRecord(params: {
    readonly userId: string;
    readonly score: number;
    readonly obstaclesPassed: number;
    readonly starsCollected: number;
    readonly mapId: FlappyOrbsMapValue;
    readonly skinId: FlappyOrbsSkinValue;
    readonly runId: string;
    readonly now: Date;
  }): Promise<{ readonly record: FlappyOrbsRecordRow; readonly previousBestScore: number | null }> {
    const existing = this.recordsByUserId.get(params.userId) ?? null;
    const previousBestScore = existing?.bestScore ?? null;
    const beatBest = !existing || params.score > existing.bestScore;
    const record: FlappyOrbsRecordRow = existing
      ? {
          ...existing,
          bestScore: beatBest ? params.score : existing.bestScore,
          bestObstacles: beatBest ? params.obstaclesPassed : existing.bestObstacles,
          bestStars: beatBest ? params.starsCollected : existing.bestStars,
          bestMapId: beatBest ? params.mapId : existing.bestMapId,
          bestSkinId: beatBest ? params.skinId : existing.bestSkinId,
          bestRunId: beatBest ? params.runId : existing.bestRunId,
          achievedAt: beatBest ? params.now : existing.achievedAt,
          gamesPlayed: existing.gamesPlayed + 1,
          totalStarsCollected: existing.totalStarsCollected + params.starsCollected,
          updatedAt: params.now,
        }
      : {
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
        };
    this.recordsByUserId.set(params.userId, record);
    return { record, previousBestScore };
  }

  async getPersonalRecordForUser(userId: string): Promise<FlappyOrbsRecordRow | null> {
    return this.recordsByUserId.get(userId) ?? null;
  }

  async listLeaderboard(params: {
    readonly viewerUserId: string;
    readonly limit: number;
  }): Promise<{
    readonly topRows: FlappyOrbsLeaderboardRowRecord[];
    readonly viewerRank: number | null;
    readonly viewerRecord: FlappyOrbsRecordRow | null;
  }> {
    const allVisible: FlappyOrbsLeaderboardRowRecord[] = [];
    for (const rec of this.recordsByUserId.values()) {
      if (rec.bestScore <= 0) continue;
      const user = this.usersById.get(rec.userId);
      if (!user || user.status !== 'active' || user.deletedAt !== null) continue;
      if (this.isBidirectionallyBlocked(params.viewerUserId, user.id)) continue;
      allVisible.push({
        userId: user.id,
        publicId: user.publicId,
        handle: user.handle,
        fullName: user.fullName,
        avatarUrl: user.avatarUrl,
        bestScore: rec.bestScore,
        bestObstacles: rec.bestObstacles,
        bestStars: rec.bestStars,
        bestMapId: rec.bestMapId,
        bestSkinId: rec.bestSkinId,
        achievedAt: rec.achievedAt,
      });
    }

    allVisible.sort((a, b) => {
      if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
      const timeDiff = a.achievedAt.getTime() - b.achievedAt.getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.publicId.localeCompare(b.publicId);
    });

    const topRows = allVisible.slice(0, params.limit);
    const viewerRecord = this.recordsByUserId.get(params.viewerUserId) ?? null;
    const viewerIdx = allVisible.findIndex((r) => r.userId === params.viewerUserId);

    return {
      topRows,
      viewerRank:
        viewerRecord && viewerRecord.bestScore > 0 && viewerIdx !== -1 ? viewerIdx + 1 : null,
      viewerRecord,
    };
  }
}

describe('Security & Anti-Cheat: Flappy Orbs 5-Persona BOLA, Replay Verification & Leaderboard', () => {
  afterEach(() => {
    resetSessionServiceForTesting();
    resetFlappyOrbsServiceForTesting();
  });

  function setupHarness(
    options: {
      readonly clock?: () => Date;
      readonly allowRateLimit?: boolean;
      readonly seedSequence?: number[];
    } = {},
  ) {
    const repo = new InMemoryFlappyOrbsRepository();
    const userA = makeUserRow({
      username: 'user_a',
      handle: 'user_a',
      handleNormalized: 'user_a',
      fullName: 'User A',
    });
    const userB = makeUserRow({
      username: 'user_b',
      handle: 'user_b',
      handleNormalized: 'user_b',
      fullName: 'User B',
    });
    const userC = makeUserRow({
      username: 'user_c',
      handle: 'user_c',
      handleNormalized: 'user_c',
      fullName: 'User C Blocked',
    });
    const userD = makeUserRow({
      username: 'user_d',
      handle: 'user_d',
      handleNormalized: 'user_d',
      fullName: 'User D Stranger',
    });
    const suspendedUser = makeUserRow({
      username: 'user_sus',
      handle: 'user_sus',
      handleNormalized: 'user_sus',
      status: 'suspended',
    });
    const unverifiedUser = makeUserRow({
      username: 'user_unv',
      handle: 'user_unv',
      handleNormalized: 'user_unv',
      status: 'pending_verification',
    });
    const deletedUser = makeUserRow({
      username: 'user_del',
      handle: 'user_del',
      handleNormalized: 'user_del',
      deletedAt: new Date('2026-12-01T00:00:00Z'),
    });

    for (const u of [userA, userB, userC, userD, suspendedUser, unverifiedUser, deletedUser]) {
      repo.registerUser(u);
    }
    repo.addBlock(userA.id, userC.id);

    const tokenToPrincipal = new Map<string, AuthenticatedPrincipal>([
      ['tok_a', makePrincipal(userA)],
      ['tok_b', makePrincipal(userB)],
      ['tok_c', makePrincipal(userC)],
      ['tok_d', makePrincipal(userD)],
    ]);

    setSessionServiceForTesting({
      authenticateAccessToken: vi.fn(async (token: string | undefined) => {
        const found = token ? tokenToPrincipal.get(token) : undefined;
        if (!found) {
          throw new AuthDomainError({
            status: 401,
            code: 'UNAUTHORIZED',
            message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.',
          });
        }
        return found;
      }),
    } as unknown as SessionService);

    let seedCursor = 0;
    const seeds = options.seedSequence ?? [555_111, 555_222, 555_333, 555_444];
    let currentClock = options.clock ?? (() => new Date('2026-12-02T10:00:00.000Z'));

    const service = new FlappyOrbsService({
      repository: repo as unknown as FlappyOrbsRepository,
      rateLimiter: {
        consume: vi.fn(async () => ({
          allowed: options.allowRateLimit ?? true,
          limit: 60,
          remaining: 59,
          resetAt: Date.now() + 60_000,
          retryAfterSeconds: options.allowRateLimit === false ? 15 : 0,
        })),
      },
      seedGenerator: () => {
        const val = seeds[seedCursor % seeds.length]!;
        seedCursor += 1;
        return val;
      },
      now: () => currentClock(),
    });
    setFlappyOrbsServiceForTesting(service);

    return {
      repo,
      userA,
      userB,
      userC,
      userD,
      suspendedUser,
      unverifiedUser,
      deletedUser,
      setClock: (fn: () => Date) => {
        currentClock = fn;
      },
    };
  }

  it('enforces Anon 401/403 CSRF, User D uniform 404 BOLA, and UUIDv7 rejection', async () => {
    const origin = getTestOrigin();
    setupHarness();

    // Anon GET /records -> 401
    const anonRecords = await recordsFlappyGet(
      new Request(`${origin}/api/v1/games/flappy-orbs/records`),
    );
    expect(anonRecords.status).toBe(401);

    // Anon POST /runs without CSRF -> 403
    const noCsrfStart = await startFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs`, {
        method: 'POST',
        headers: { origin, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
        body: JSON.stringify({ mapId: 'city', skinId: 'rainbow_prism' }),
      }),
    );
    expect(noCsrfStart.status).toBe(403);

    // User A starts run
    const startRes = await startFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok_a', { contentType: 'application/json' }),
        body: JSON.stringify({ mapId: 'city', skinId: 'rainbow_prism' }),
      }),
    );
    expect(startRes.status).toBe(201);
    const started = (await startRes.json()) as { runPublicId: string; seed: number };

    // User D (non-owner) attempting to finish User A's run -> uniform 404 NOT_FOUND
    const flight = buildRecordedFlight(started.seed, 0);
    const bolaRes = await finishFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs/${started.runPublicId}/finish`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok_d', { contentType: 'application/json' }),
        body: JSON.stringify({
          mapId: 'city',
          skinId: 'rainbow_prism',
          flapDeltas: flight.flapDeltas,
          finalTick: flight.finalTick,
        }),
      }),
      { params: Promise.resolve({ runPublicId: started.runPublicId }) },
    );
    expect(bolaRes.status).toBe(404);

    // UUIDv7 passed as runPublicId -> 404 NOT_FOUND
    const uuidV7 = generateUuidV7();
    const v7Res = await finishFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs/${uuidV7}/finish`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok_a', { contentType: 'application/json' }),
        body: JSON.stringify({
          mapId: 'city',
          skinId: 'rainbow_prism',
          flapDeltas: [],
          finalTick: flight.finalTick,
        }),
      }),
      { params: Promise.resolve({ runPublicId: uuidV7 }) },
    );
    expect(v7Res.status).toBe(404);
  });

  it('verifies zero-flap crash (flapDeltas: []), multi-obstacle replay with updated map/skin attribution, and atomic nextRun', async () => {
    const origin = getTestOrigin();
    let nowMs = Date.parse('2026-12-02T10:00:00.000Z');
    const { repo, userA, setClock } = setupHarness({ clock: () => new Date(nowMs) });

    // Start run #1 on city + rainbow_prism
    const startRes = await startFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok_a', { contentType: 'application/json' }),
        body: JSON.stringify({ mapId: 'city', skinId: 'rainbow_prism' }),
      }),
    );
    expect(startRes.status).toBe(201);
    const run1 = (await startRes.json()) as { runPublicId: string; seed: number };

    // Crash immediately with flapDeltas: [] (score 0)
    const zeroFlight = buildRecordedFlight(run1.seed, 0);
    nowMs += 3_000;
    setClock(() => new Date(nowMs));

    const finish1Res = await finishFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs/${run1.runPublicId}/finish`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok_a', { contentType: 'application/json' }),
        body: JSON.stringify({
          mapId: 'city',
          skinId: 'rainbow_prism',
          flapDeltas: [],
          finalTick: zeroFlight.finalTick,
        }),
      }),
      { params: Promise.resolve({ runPublicId: run1.runPublicId }) },
    );
    expect(finish1Res.status).toBe(200);
    const finished1 = (await finish1Res.json()) as {
      score: number;
      rank: number | null;
      nextRun: { runPublicId: string; seed: number; startedAt: string };
    };
    expect(finished1.score).toBe(0);
    expect(finished1.rank).toBeNull();
    expect(finished1.nextRun.runPublicId).not.toBe(run1.runPublicId);

    // Re-submitting already completed run1 -> 409 CONFLICT
    const replayDupRes = await finishFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs/${run1.runPublicId}/finish`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok_a', { contentType: 'application/json' }),
        body: JSON.stringify({
          mapId: 'city',
          skinId: 'rainbow_prism',
          flapDeltas: [],
          finalTick: zeroFlight.finalTick,
        }),
      }),
      { params: Promise.resolve({ runPublicId: run1.runPublicId }) },
    );
    expect(replayDupRes.status).toBe(409);

    // Now play atomic nextRun after switching to christmas + holiday_ornament on Ready screen
    const flight2 = buildRecordedFlight(finished1.nextRun.seed, 6);
    nowMs += Math.ceil((flight2.finalTick / 120) * 1000) + 1_000;
    setClock(() => new Date(nowMs));

    const finish2Res = await finishFlappyPost(
      new Request(
        `${origin}/api/v1/games/flappy-orbs/runs/${finished1.nextRun.runPublicId}/finish`,
        {
          method: 'POST',
          headers: createAuthHeaders(origin, 'tok_a', { contentType: 'application/json' }),
          body: JSON.stringify({
            mapId: 'christmas',
            skinId: 'holiday_ornament',
            flapDeltas: flight2.flapDeltas,
            finalTick: flight2.finalTick,
          }),
        },
      ),
      { params: Promise.resolve({ runPublicId: finished1.nextRun.runPublicId }) },
    );
    expect(finish2Res.status).toBe(200);
    const finished2 = (await finish2Res.json()) as {
      score: number;
      obstaclesPassed: number;
      starsCollected: number;
      isNewPersonalBest: boolean;
      rank: number | null;
      nextRun: { runPublicId: string; seed: number };
    };
    expect(finished2.score).toBe(flight2.expectedScore);
    expect(finished2.obstaclesPassed).toBe(flight2.expectedObstacles);
    expect(finished2.starsCollected).toBe(flight2.expectedStars);
    expect(finished2.isNewPersonalBest).toBe(true);
    expect(finished2.rank).toBe(1);

    // Verify completed run & record store the actual played mapId/skinId (christmas + holiday_ornament)
    const savedRun = repo.runsByPublicId.get(finished1.nextRun.runPublicId);
    expect(savedRun?.mapId).toBe('christmas');
    expect(savedRun?.skinId).toBe('holiday_ornament');
    const savedRec = repo.recordsByUserId.get(userA.id);
    expect(savedRec?.bestMapId).toBe('christmas');
    expect(savedRec?.bestSkinId).toBe('holiday_ornament');
    expect(savedRec?.gamesPlayed).toBe(2);
  });

  it('rejects stale >2h runs (409), speed hacks (400), tampered finalTick (400), mass assignment (400), >128KB (413), and rate limits (429)', async () => {
    const origin = getTestOrigin();
    let nowMs = Date.parse('2026-12-02T10:00:00.000Z');
    const { repo, setClock } = setupHarness({ clock: () => new Date(nowMs) });

    // Start run
    const startRes = await startFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok_a', { contentType: 'application/json' }),
        body: JSON.stringify({ mapId: 'ocean', skinId: 'aqua_droplet' }),
      }),
    );
    const run = (await startRes.json()) as { runPublicId: string; seed: number };
    const flight = buildRecordedFlight(run.seed, 5);

    // 1. Mass-assignment extra field -> 400
    const massAssignRes = await finishFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs/${run.runPublicId}/finish`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok_a', { contentType: 'application/json' }),
        body: JSON.stringify({
          mapId: 'ocean',
          skinId: 'aqua_droplet',
          flapDeltas: flight.flapDeltas,
          finalTick: flight.finalTick,
          score: 9999,
        }),
      }),
      { params: Promise.resolve({ runPublicId: run.runPublicId }) },
    );
    expect(massAssignRes.status).toBe(400);

    // 2. Speed hack (submit 10+ second flight only 500ms after start) -> 400
    nowMs += 500;
    setClock(() => new Date(nowMs));
    const speedHackRes = await finishFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs/${run.runPublicId}/finish`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok_a', { contentType: 'application/json' }),
        body: JSON.stringify({
          mapId: 'ocean',
          skinId: 'aqua_droplet',
          flapDeltas: flight.flapDeltas,
          finalTick: flight.finalTick,
        }),
      }),
      { params: Promise.resolve({ runPublicId: run.runPublicId }) },
    );
    expect(speedHackRes.status).toBe(400);

    // 3. Tampered non-colliding finalTick -> 400
    nowMs += 20_000;
    setClock(() => new Date(nowMs));
    const tamperedTickRes = await finishFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs/${run.runPublicId}/finish`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok_a', { contentType: 'application/json' }),
        body: JSON.stringify({
          mapId: 'ocean',
          skinId: 'aqua_droplet',
          flapDeltas: flight.flapDeltas,
          finalTick: flight.finalTick - 15,
        }),
      }),
      { params: Promise.resolve({ runPublicId: run.runPublicId }) },
    );
    expect(tamperedTickRes.status).toBe(400);

    // 4. Oversized >128KB payload -> 413
    const hugeBody = JSON.stringify({
      mapId: 'ocean',
      skinId: 'aqua_droplet',
      flapDeltas: new Array<number>(50_000).fill(12),
      finalTick: 100,
    });
    expect(Buffer.byteLength(hugeBody, 'utf8')).toBeGreaterThan(128 * 1024);
    const hugeRes = await finishFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs/${run.runPublicId}/finish`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok_a', { contentType: 'application/json' }),
        body: hugeBody,
      }),
      { params: Promise.resolve({ runPublicId: run.runPublicId }) },
    );
    expect(hugeRes.status).toBe(413);

    // 5. Marathon ~75KB payload is accepted by the 128KB JSON parser (validated by Zod/replay, not 413)
    const marathonBody = JSON.stringify({
      mapId: 'ocean',
      skinId: 'aqua_droplet',
      flapDeltas: new Array<number>(15_000).fill(1000),
      finalTick: 100,
    });
    expect(Buffer.byteLength(marathonBody, 'utf8')).toBeGreaterThan(64 * 1024);
    expect(Buffer.byteLength(marathonBody, 'utf8')).toBeLessThan(128 * 1024);
    const marathonRes = await finishFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs/${run.runPublicId}/finish`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok_a', { contentType: 'application/json' }),
        body: marathonBody,
      }),
      { params: Promise.resolve({ runPublicId: run.runPublicId }) },
    );
    expect(marathonRes.status).toBe(400);

    // 6. Stale >2h run -> marks abandoned and returns 409 CONFLICT
    nowMs += FLAPPY_ORBS_MAX_RUN_AGE_MS + 60_000;
    setClock(() => new Date(nowMs));
    const expiredRes = await finishFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs/${run.runPublicId}/finish`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok_a', { contentType: 'application/json' }),
        body: JSON.stringify({
          mapId: 'ocean',
          skinId: 'aqua_droplet',
          flapDeltas: flight.flapDeltas,
          finalTick: flight.finalTick,
        }),
      }),
      { params: Promise.resolve({ runPublicId: run.runPublicId }) },
    );
    expect(expiredRes.status).toBe(409);
    expect(repo.runsByPublicId.get(run.runPublicId)?.status).toBe('abandoned');

    // 7. Rate limiter rejection -> 429
    setupHarness({ allowRateLimit: false });
    const rlRes = await startFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok_a', { contentType: 'application/json' }),
        body: JSON.stringify({ mapId: 'city', skinId: 'rainbow_prism' }),
      }),
    );
    expect(rlRes.status).toBe(429);
  });

  it('excludes blocked, suspended, unverified, deleted, and 0-score users from leaderboard and never leaks UUIDv7', async () => {
    const origin = getTestOrigin();
    const { repo, userA, userB, userC, suspendedUser, unverifiedUser, deletedUser } =
      setupHarness();
    const now = new Date('2026-12-02T10:00:00.000Z');

    const seedRecord = (userId: string, score: number) => {
      repo.recordsByUserId.set(userId, {
        id: generateUuidV7(),
        userId,
        bestScore: score,
        bestObstacles: score,
        bestStars: 0,
        bestMapId: 'city',
        bestSkinId: 'rainbow_prism',
        gamesPlayed: 1,
        totalStarsCollected: 0,
        bestRunId: null,
        achievedAt: now,
        updatedAt: now,
      });
    };

    seedRecord(userC.id, 99); // Blocked by A
    seedRecord(suspendedUser.id, 88);
    seedRecord(unverifiedUser.id, 77);
    seedRecord(deletedUser.id, 66);
    seedRecord(userB.id, 42);
    seedRecord(userA.id, 15);

    const lbRes = await leaderboardFlappyGet(
      new Request(`${origin}/api/v1/games/flappy-orbs/leaderboard?limit=50`, {
        headers: createAuthHeaders(origin, 'tok_a', { includeCsrf: false }),
      }),
    );
    expect(lbRes.status).toBe(200);
    const bodyText = await lbRes.text();
    const lb = JSON.parse(bodyText) as {
      items: Array<{
        rank: number;
        user: { public_id: string; handle: string };
        bestScore: number;
      }>;
      myRank: number | null;
      myBestScore: number | null;
    };

    // Only userB (#1, 42) and userA (#2, 15) should be visible to userA
    expect(lb.items.map((i) => i.user.handle)).toEqual(['user_b', 'user_a']);
    expect(lb.myRank).toBe(2);
    expect(lb.myBestScore).toBe(15);

    // Zero internal UUIDv7 user IDs leaked in response payload, and play counts omitted from leaderboard
    expect(bodyText).not.toContain(userA.id);
    expect(bodyText).not.toContain(userB.id);
    expect(bodyText).not.toContain(userC.id);
    expect(bodyText).not.toContain('gamesPlayed');
    expect(bodyText).not.toContain('myGamesPlayed');
  });
});
