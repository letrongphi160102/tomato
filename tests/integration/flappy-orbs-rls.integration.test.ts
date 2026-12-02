import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as loginPost } from '@/app/api/v1/auth/login/route';
import { GET as leaderboardFlappyGet } from '@/app/api/v1/games/flappy-orbs/leaderboard/route';
import { GET as recordsFlappyGet } from '@/app/api/v1/games/flappy-orbs/records/route';
import { POST as finishFlappyPost } from '@/app/api/v1/games/flappy-orbs/runs/[runPublicId]/finish/route';
import { POST as startFlappyPost } from '@/app/api/v1/games/flappy-orbs/runs/route';
import { POST as blockPost } from '@/app/api/v1/social/blocks/[userPublicId]/route';
import { getEnv } from '@/core/config/env';
import { generatePublicId, generateUuidV7 } from '@/core/crypto/id';
import { hashPassword } from '@/core/crypto/password';
import { closeDatabasePool, getDb } from '@/core/db';
import { authIdentities, flappyOrbsRuns, users } from '@/core/db/schema';
import type { EmailMessage, EmailProvider } from '@/core/email';
import {
  InMemoryRealtimeAdapter,
  resetRealtimeProviderForTesting,
  setRealtimeProviderForTesting,
} from '@/core/realtime';
import { LoginBruteForceGuard, RateLimiter, closeRedisClient, getRedisClient } from '@/core/redis';
import { AuditLogService } from '@/core/security/audit-log.service';
import { CSRF_HEADER_NAME } from '@/core/security/csrf';
import {
  MIN_FLAP_INTERVAL_TICKS,
  ORB_RADIUS,
  ORB_X,
  createSimulationState,
  stepSimulationTick,
} from '@/lib/flappy-orbs/simulation';
import {
  AuthRepository,
  AuthService,
  SessionService,
  resetAuthServiceForTesting,
  resetSessionServiceForTesting,
  setAuthServiceForTesting,
  setSessionServiceForTesting,
} from '@/modules/auth';
import {
  FlappyOrbsRepository,
  FlappyOrbsService,
  resetFlappyOrbsServiceForTesting,
  setFlappyOrbsServiceForTesting,
} from '@/modules/games';
import {
  NotificationRepository,
  NotificationService,
  resetNotificationServiceForTesting,
  setNotificationServiceForTesting,
} from '@/modules/notifications';
import {
  PresenceRepository,
  PresenceService,
  resetPresenceServiceForTesting,
  setPresenceServiceForTesting,
} from '@/modules/presence';
import {
  SocialRepository,
  SocialService,
  resetSocialServiceForTesting,
  setSocialServiceForTesting,
} from '@/modules/social';

const TEST_PASSWORD = 'ci-only-synthetic-Pass#2026';

function getTestOrigin(): string {
  return getEnv().ALLOWED_ORIGINS[0] ?? 'http://127.0.0.1:3000';
}

let ipCounter = 70;
function nextTestIp(): string {
  ipCounter += 1;
  return `198.51.100.${(ipCounter % 180) + 20}`;
}

function makeUniqueTag(prefix: string): string {
  return `${prefix}_${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 6)}`;
}

class SilentEmailProvider implements EmailProvider {
  public readonly provider = 'memory' as const;
  public readonly sent: EmailMessage[] = [];
  async send(message: EmailMessage): Promise<void> {
    this.sent.push(message);
  }
}

interface CookieJar {
  at?: string;
  rt?: string;
  csrf?: string;
}

function extractCookies(response: Response, previous: CookieJar = {}): CookieJar {
  const next: CookieJar = { ...previous };
  for (const header of response.headers.getSetCookie()) {
    const first = header.split(';')[0] ?? '';
    const eqIdx = first.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = first.slice(0, eqIdx).trim();
    const value = first.slice(eqIdx + 1).trim();
    const isCleared = /Max-Age=0/i.test(header) || value === '';

    if (name === 'tomato_at' || name === '__Host-tomato_at') {
      next.at = isCleared ? undefined : value;
    } else if (name === 'tomato_rt' || name === '__Host-tomato_rt') {
      next.rt = isCleared ? undefined : value;
    } else if (name === 'tomato_csrf' || name === '__Host-tomato_csrf') {
      next.csrf = isCleared ? undefined : value;
    }
  }
  return next;
}

function createHeaders(
  jar: CookieJar,
  ip: string,
  options: { readonly includeCsrf?: boolean; readonly json?: boolean } = {},
): Record<string, string> {
  const includeCsrf = options.includeCsrf ?? false;
  const cookies: string[] = [];
  if (jar.at) cookies.push(`tomato_at=${jar.at}`);
  if (jar.rt) cookies.push(`tomato_rt=${jar.rt}`);
  if (jar.csrf) cookies.push(`tomato_csrf=${jar.csrf}`);

  return {
    origin: getTestOrigin(),
    'sec-fetch-site': 'same-origin',
    'x-forwarded-for': ip,
    cookie: cookies.join('; '),
    ...(options.json ? { 'Content-Type': 'application/json' } : {}),
    ...(includeCsrf && jar.csrf ? { [CSRF_HEADER_NAME]: jar.csrf } : {}),
  };
}

function recordFlight(seed: number, targetObstacles: number) {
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
    score: state.score,
    obstaclesPassed: state.obstaclesPassed,
    starsCollected: state.starsCollected,
  };
}

const createdUserIds: string[] = [];

async function seedAndLoginUser(prefix: string, fullName: string) {
  const db = getDb();
  const id = generateUuidV7();
  const publicId = generatePublicId();
  const handle = makeUniqueTag(prefix).toLowerCase();
  const email = `${handle}@flappy-test.local`;
  const now = new Date();
  const hashed = await hashPassword(TEST_PASSWORD);

  await db.insert(users).values({
    id,
    publicId,
    username: handle,
    handle,
    handleNormalized: handle,
    fullName,
    bio: '',
    isPrivate: false,
    showActiveStatus: true,
    showReadReceipts: true,
    gender: 'other',
    dateOfBirth: '1999-05-15',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(authIdentities).values({
    id: generateUuidV7(),
    userId: id,
    provider: 'email_password',
    identifierNormalized: email.toLowerCase(),
    passwordHash: hashed.hash,
    pepperVersion: hashed.pepperVersion,
    verifiedAt: now,
    createdAt: now,
    updatedAt: now,
  });

  createdUserIds.push(id);

  const ip = nextTestIp();
  const loginRes = await loginPost(
    new Request(`${getTestOrigin()}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        origin: getTestOrigin(),
        'sec-fetch-site': 'same-origin',
        'x-forwarded-for': ip,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password: TEST_PASSWORD }),
    }),
  );
  expect(loginRes.status).toBe(200);
  const jar = extractCookies(loginRes);

  return { id, publicId, handle, ip, jar };
}

describe('Integration: Flappy Orbs PostgreSQL 16 RLS (NOBYPASSRLS), Deterministic Replay & Global Leaderboard', () => {
  beforeEach(() => {
    const redis = getRedisClient();
    const keyPrefix = `tomato:test:flappy:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;
    const rateLimiter = new RateLimiter(redis, { keyPrefix });
    const auditLogService = new AuditLogService();
    const authRepo = new AuthRepository();
    const sessionService = new SessionService({ repository: authRepo, rateLimiter });
    const authService = new AuthService({
      repository: authRepo,
      sessionService,
      rateLimiter,
      loginProtection: new LoginBruteForceGuard(redis, { keyPrefix: `${keyPrefix}:bf` }),
      emailProvider: new SilentEmailProvider(),
      captchaProvider: {
        provider: 'turnstile',
        verify: async () => ({ success: true, errorCodes: [] }),
      },
      auditLogService,
      minLoginFailureResponseMs: 0,
      minResendResponseMs: 0,
    });

    const realtimeAdapter = new InMemoryRealtimeAdapter({ isolated: true });
    const notificationService = new NotificationService({
      repository: new NotificationRepository(),
      rateLimiter,
      realtimeProvider: realtimeAdapter,
    });
    const presenceService = new PresenceService({
      repository: new PresenceRepository(),
      redis,
      rateLimiter,
    });
    const socialService = new SocialService({
      repository: new SocialRepository(),
      rateLimiter,
      auditLogService,
      notificationService,
      presenceService,
    });
    const flappyService = new FlappyOrbsService({
      repository: new FlappyOrbsRepository(),
      rateLimiter,
      enforceWallClockFloor: false,
    });

    setSessionServiceForTesting(sessionService);
    setAuthServiceForTesting(authService);
    setRealtimeProviderForTesting(realtimeAdapter);
    setNotificationServiceForTesting(notificationService);
    setPresenceServiceForTesting(presenceService);
    setSocialServiceForTesting(socialService);
    setFlappyOrbsServiceForTesting(flappyService);
  });

  afterAll(async () => {
    try {
      if (createdUserIds.length > 0) {
        await getDb().delete(users).where(inArray(users.id, createdUserIds));
      }
    } finally {
      resetSessionServiceForTesting();
      resetAuthServiceForTesting();
      resetRealtimeProviderForTesting();
      resetNotificationServiceForTesting();
      resetPresenceServiceForTesting();
      resetSocialServiceForTesting();
      resetFlappyOrbsServiceForTesting();
      await closeRedisClient();
      await closeDatabasePool();
    }
  });

  it('enforces NOBYPASSRLS on flappy_orbs_runs & flappy_orbs_records, atomic nextRun, PB attribution & block filtering', async () => {
    const origin = getTestOrigin();
    const db = getDb();

    const alice = await seedAndLoginUser('flp_rls_a', 'Alice Flappy');
    const bob = await seedAndLoginUser('flp_rls_b', 'Bob Flappy');

    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(727014)`);
      await tx.execute(sql`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tomato_rls_verify_role') THEN
            CREATE ROLE tomato_rls_verify_role NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
          END IF;
        END
        $$;
      `);
      await tx.execute(sql`GRANT USAGE ON SCHEMA public TO tomato_rls_verify_role`);
      await tx.execute(
        sql`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "flappy_orbs_runs", "flappy_orbs_records" TO tomato_rls_verify_role`,
      );
      await tx.execute(
        sql`GRANT EXECUTE ON FUNCTION "public"."app_current_user_id"() TO tomato_rls_verify_role`,
      );
    });

    // 1. Alice starts run #1 and crashes with flapDeltas: [] (score 0)
    const startA1 = await startFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({ mapId: 'city', skinId: 'rainbow_prism' }),
      }),
    );
    expect(startA1.status).toBe(201);
    const runA1 = (await startA1.json()) as { runPublicId: string; seed: number };
    const zeroFlight = recordFlight(runA1.seed, 0);

    const finishA1 = await finishFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs/${runA1.runPublicId}/finish`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          mapId: 'city',
          skinId: 'rainbow_prism',
          flapDeltas: [],
          finalTick: zeroFlight.finalTick,
        }),
      }),
      { params: Promise.resolve({ runPublicId: runA1.runPublicId }) },
    );
    expect(finishA1.status).toBe(200);
    const finishA1Json = (await finishA1.json()) as {
      score: number;
      rank: number | null;
      nextRun: { runPublicId: string; seed: number };
    };
    expect(finishA1Json.score).toBe(0);
    expect(finishA1Json.rank).toBeNull();

    // 2. Alice uses atomic nextRun immediately after switching to snowy_valley + frost_crystal
    const flightA2 = recordFlight(finishA1Json.nextRun.seed, 5);
    const finishA2 = await finishFlappyPost(
      new Request(
        `${origin}/api/v1/games/flappy-orbs/runs/${finishA1Json.nextRun.runPublicId}/finish`,
        {
          method: 'POST',
          headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
          body: JSON.stringify({
            mapId: 'snowy_valley',
            skinId: 'frost_crystal',
            flapDeltas: flightA2.flapDeltas,
            finalTick: flightA2.finalTick,
          }),
        },
      ),
      { params: Promise.resolve({ runPublicId: finishA1Json.nextRun.runPublicId }) },
    );
    expect(finishA2.status).toBe(200);
    const finishA2Json = (await finishA2.json()) as {
      score: number;
      isNewPersonalBest: boolean;
      gamesPlayed: number;
    };
    expect(finishA2Json.score).toBe(flightA2.score);
    expect(finishA2Json.isNewPersonalBest).toBe(true);
    expect(finishA2Json.gamesPlayed).toBe(2);

    const aliceRecordRes = await recordsFlappyGet(
      new Request(`${origin}/api/v1/games/flappy-orbs/records`, {
        headers: createHeaders(alice.jar, alice.ip),
      }),
    );
    expect(aliceRecordRes.status).toBe(200);
    const aliceRecordJson = (await aliceRecordRes.json()) as {
      record: { bestScore: number; bestMapId: string; bestSkinId: string; gamesPlayed: number };
    };
    expect(aliceRecordJson.record.bestScore).toBe(flightA2.score);
    expect(aliceRecordJson.record.bestMapId).toBe('snowy_valley');
    expect(aliceRecordJson.record.bestSkinId).toBe('frost_crystal');

    // Verify completed run row also persisted updated mapId/skinId
    const savedRunRows = await db
      .select()
      .from(flappyOrbsRuns)
      .where(eq(flappyOrbsRuns.publicId, finishA1Json.nextRun.runPublicId))
      .limit(1);
    expect(savedRunRows[0]?.mapId).toBe('snowy_valley');
    expect(savedRunRows[0]?.skinId).toBe('frost_crystal');

    // 3. Direct PostgreSQL NOBYPASSRLS enforcement check as Bob
    await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL ROLE tomato_rls_verify_role`);
      await tx.execute(sql`SELECT set_config('app.current_user_id', ${bob.id}, true)`);

      const bobReadsAliceRuns = await tx.execute(
        sql`SELECT count(*)::int AS cnt FROM "flappy_orbs_runs" WHERE "user_id" = ${alice.id}`,
      );
      expect(Number((bobReadsAliceRuns.rows[0] as { cnt: number }).cnt)).toBe(0);

      const bobUpdatesAliceRecord = await tx.execute(
        sql`UPDATE "flappy_orbs_records" SET "best_score" = 9999 WHERE "user_id" = ${alice.id}`,
      );
      expect(bobUpdatesAliceRecord.rowCount ?? 0).toBe(0);

      await expect(
        tx.execute(sql`
          INSERT INTO "flappy_orbs_records" ("id", "user_id", "best_score", "best_obstacles", "best_stars", "best_map_id", "best_skin_id", "games_played", "total_stars_collected", "achieved_at", "updated_at")
          VALUES (${generateUuidV7()}, ${alice.id}, 500, 500, 0, 'city', 'rainbow_prism', 1, 0, NOW(), NOW())
        `),
      ).rejects.toThrow();
    });

    // 4. Bob scores higher (10 obstacles) -> appears ahead of Alice on leaderboard, then disappears when blocked
    const startBob = await startFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs`, {
        method: 'POST',
        headers: createHeaders(bob.jar, bob.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({ mapId: 'christmas', skinId: 'holiday_ornament' }),
      }),
    );
    const bobRun = (await startBob.json()) as { runPublicId: string; seed: number };
    const bobFlight = recordFlight(bobRun.seed, 10);
    const finishBob = await finishFlappyPost(
      new Request(`${origin}/api/v1/games/flappy-orbs/runs/${bobRun.runPublicId}/finish`, {
        method: 'POST',
        headers: createHeaders(bob.jar, bob.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          mapId: 'christmas',
          skinId: 'holiday_ornament',
          flapDeltas: bobFlight.flapDeltas,
          finalTick: bobFlight.finalTick,
        }),
      }),
      { params: Promise.resolve({ runPublicId: bobRun.runPublicId }) },
    );
    expect(finishBob.status).toBe(200);

    const testUserIds = new Set([alice.publicId, bob.publicId]);
    const lbBefore = (await (
      await leaderboardFlappyGet(
        new Request(`${origin}/api/v1/games/flappy-orbs/leaderboard?limit=50`, {
          headers: createHeaders(alice.jar, alice.ip),
        }),
      )
    ).json()) as {
      items: Array<{ user: { public_id: string } }>;
      myRank: number | null;
    };
    expect(
      lbBefore.items.filter((x) => testUserIds.has(x.user.public_id)).map((x) => x.user.public_id),
    ).toEqual([bob.publicId, alice.publicId]);
    const rankBeforeBlock = lbBefore.myRank!;

    const blockRes = await blockPost(
      new Request(`${origin}/api/v1/social/blocks/${bob.publicId}`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true }),
      }),
      { params: Promise.resolve({ userPublicId: bob.publicId }) },
    );
    expect(blockRes.status).toBe(200);

    const lbAfter = (await (
      await leaderboardFlappyGet(
        new Request(`${origin}/api/v1/games/flappy-orbs/leaderboard?limit=50`, {
          headers: createHeaders(alice.jar, alice.ip),
        }),
      )
    ).json()) as {
      items: Array<{ user: { public_id: string } }>;
      myRank: number | null;
    };
    expect(
      lbAfter.items.filter((x) => testUserIds.has(x.user.public_id)).map((x) => x.user.public_id),
    ).toEqual([alice.publicId]);
    expect(lbAfter.myRank).toBe(rankBeforeBlock - 1);
  });
});
