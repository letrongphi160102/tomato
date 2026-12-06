import { createHash } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as loginPost } from '@/app/api/v1/auth/login/route';
import { GET as calendarGet } from '@/app/api/v1/diary/calendar/route';
import {
  DELETE as entryDelete,
  GET as entryGet,
  PATCH as entryPatch,
} from '@/app/api/v1/diary/entries/[entryPublicId]/route';
import { POST as entriesCreatePost } from '@/app/api/v1/diary/entries/route';
import { GET as imageDownloadGet } from '@/app/api/v1/diary/images/[imagePublicId]/route';
import { POST as imageUploadTokenPost } from '@/app/api/v1/diary/images/upload-token/route';
import { GET as todayGet } from '@/app/api/v1/diary/today/route';
import { PUT as localDiaryMediaPut } from '@/app/api/v1/media/local/diary/[imagePublicId]/route';
import { PATCH as timezonePatch } from '@/app/api/v1/users/me/timezone/route';
import { getEnv } from '@/core/config/env';
import { generatePublicId, generateUuidV7 } from '@/core/crypto/id';
import { hashPassword } from '@/core/crypto/password';
import { closeDatabasePool, getDb } from '@/core/db';
import {
  authIdentities,
  diaryEntries,
  diaryImages,
  diaryStorageDeletions,
  users,
  type DiaryCryptoHeaderRecord,
} from '@/core/db/schema';
import type { EmailMessage, EmailProvider } from '@/core/email';
import { LoginBruteForceGuard, RateLimiter, closeRedisClient, getRedisClient } from '@/core/redis';
import { AuditLogService } from '@/core/security/audit-log.service';
import { CSRF_HEADER_NAME } from '@/core/security/csrf';
import { InMemoryMediaStorageAdapter } from '@/core/storage';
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
  DiaryRepository,
  DiaryService,
  resetDiaryServiceForTesting,
  setDiaryServiceForTesting,
} from '@/modules/diary';

const TEST_PASSWORD = 'ci-only-synthetic-Pass#2026';

function getTestOrigin(): string {
  return getEnv().ALLOWED_ORIGINS[0] ?? 'http://127.0.0.1:3000';
}

let ipCounter = 110;
function nextTestIp(): string {
  ipCounter += 1;
  return `198.51.100.${(ipCounter % 150) + 50}`;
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
  options: {
    readonly includeCsrf?: boolean;
    readonly json?: boolean;
    readonly ifMatch?: string;
  } = {},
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
    ...(options.ifMatch ? { 'If-Match': options.ifMatch } : {}),
  };
}

function makeCryptoHeader(): DiaryCryptoHeaderRecord {
  const jwk = {
    kty: 'EC' as const,
    crv: 'P-256' as const,
    x: 'MKBCTNIcKUSDii11ySs3526iDZ8AiTo7Tu6KPAqv7D4',
    y: '4Etl6SRW2YiLUrN5vfvVHuhp7x8PxltmWWlbbM4IFyM',
  };
  const fp = 'a'.repeat(64);
  return {
    v: 1,
    alg: 'ECDH-P256-HKDF-AES256GCM',
    iv: 'AAAAAAAAAAAAAAAA',
    senderDevicePublicId: '11111111-1111-4111-8111-111111111111',
    senderKeyFingerprint: fp,
    senderSigningPublicKeyJwk: jwk,
    signature: 'B'.repeat(86),
    wrappedKeys: {
      [fp]: {
        ephemeralPublicKeyJwk: jwk,
        iv: 'CCCCCCCCCCCCCCCC',
        wrappedKey: 'D'.repeat(64),
      },
    },
  };
}

const createdUserIds: string[] = [];
const createdStorageKeysToClean: string[] = [];

async function seedAndLoginUser(prefix: string, fullName: string) {
  const db = getDb();
  const id = generateUuidV7();
  const publicId = generatePublicId();
  const handle = makeUniqueTag(prefix).toLowerCase();
  const email = `${handle}@diary-test.local`;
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

describe('Integration: Diary PostgreSQL 16 RLS (NOBYPASSRLS), Deferred Slot Reorder, Outbox Trigger & SECURITY DEFINER Maintenance', () => {
  let storageAdapter: InMemoryMediaStorageAdapter;

  beforeEach(() => {
    const redis = getRedisClient();
    const keyPrefix = `tomato:test:diary:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;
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

    storageAdapter = new InMemoryMediaStorageAdapter();
    const diaryService = new DiaryService({
      repository: new DiaryRepository(),
      rateLimiter,
      auditLogService,
      storageProvider: () => storageAdapter,
    });

    setSessionServiceForTesting(sessionService);
    setAuthServiceForTesting(authService);
    setDiaryServiceForTesting(diaryService);
  });

  afterAll(async () => {
    try {
      const db = getDb();
      if (createdUserIds.length > 0) {
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
      if (createdStorageKeysToClean.length > 0) {
        await db
          .delete(diaryStorageDeletions)
          .where(inArray(diaryStorageDeletions.storageKey, createdStorageKeysToClean));
      }
    } finally {
      resetSessionServiceForTesting();
      resetAuthServiceForTesting();
      resetDiaryServiceForTesting();
      await closeRedisClient();
      await closeDatabasePool();
    }
  });

  it('enforces NOBYPASSRLS across diary tables, defers image reorder slot swap, enqueues outbox on user hard-delete, and runs SECURITY DEFINER maintenance', async () => {
    const origin = getTestOrigin();
    const db = getDb();

    const alice = await seedAndLoginUser('dry_rls_a', 'Alice Diary');
    const bob = await seedAndLoginUser('dry_rls_b', 'Bob Diary');
    const charlie = await seedAndLoginUser('dry_rls_c', 'Charlie Diary');

    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(727015)`);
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
        sql`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "diary_entries", "diary_images", "diary_storage_deletions" TO tomato_rls_verify_role`,
      );
      await tx.execute(
        sql`GRANT EXECUTE ON FUNCTION "public"."app_current_user_id"() TO tomato_rls_verify_role`,
      );
      await tx.execute(
        sql`GRANT EXECUTE ON FUNCTION "public"."diary_list_due_storage_deletions"(timestamptz, integer, integer) TO tomato_rls_verify_role`,
      );
      await tx.execute(
        sql`GRANT EXECUTE ON FUNCTION "public"."diary_complete_storage_deletion"(uuid) TO tomato_rls_verify_role`,
      );
      await tx.execute(
        sql`GRANT EXECUTE ON FUNCTION "public"."diary_fail_storage_deletion"(uuid, timestamptz, varchar(256)) TO tomato_rls_verify_role`,
      );
      await tx.execute(
        sql`GRANT EXECUTE ON FUNCTION "public"."diary_list_expired_pending_images"(timestamptz, integer) TO tomato_rls_verify_role`,
      );
      await tx.execute(
        sql`GRANT EXECUTE ON FUNCTION "public"."diary_delete_pending_image_by_id"(uuid) TO tomato_rls_verify_role`,
      );
    });

    // 1. Alice auto-initializes her timezone once.
    const tzRes = await timezonePatch(
      new Request(`${origin}/api/v1/users/me/timezone`, {
        method: 'PATCH',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({ timezone: 'Asia/Ho_Chi_Minh', mode: 'init' }),
      }),
    );
    expect(tzRes.status).toBe(200);

    // Query Alice's authoritative todayDate for expectedEntryDate binding.
    const initialTodayRes = await todayGet(
      new Request(`${origin}/api/v1/diary/today`, {
        method: 'GET',
        headers: createHeaders(alice.jar, alice.ip),
      }),
    );
    expect(initialTodayRes.status).toBe(200);
    const initialTodayJson = (await initialTodayRes.json()) as {
      todayDate: string;
      earliestEntryDate: string | null;
    };
    const aliceTodayDate = initialTodayJson.todayDate;
    expect(initialTodayJson.earliestEntryDate).toBeNull();

    // 2. Alice uploads 2 encrypted diary images via upload-token + local PUT route.
    async function uploadEncryptedPhoto(
      user: typeof alice,
      bytes: Uint8Array,
    ): Promise<{ imagePublicId: string; pathname: string }> {
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      const clientImagePublicId = generatePublicId();
      const tokenRes = await imageUploadTokenPost(
        new Request(`${origin}/api/v1/diary/images/upload-token`, {
          method: 'POST',
          headers: createHeaders(user.jar, user.ip, { includeCsrf: true, json: true }),
          body: JSON.stringify({
            imagePublicId: clientImagePublicId,
            ciphertextSizeBytes: bytes.byteLength,
            ciphertextSha256: sha256,
            width: 640,
            height: 480,
          }),
        }),
      );
      expect(tokenRes.status).toBe(200);
      const tokenJson = (await tokenRes.json()) as {
        imagePublicId: string;
        pathname: string;
        uploadMode: string;
      };
      expect(tokenJson.uploadMode).toBe('direct');
      createdStorageKeysToClean.push(tokenJson.pathname);

      const putRes = await localDiaryMediaPut(
        new Request(`${origin}/api/v1/media/local/diary/${tokenJson.imagePublicId}`, {
          method: 'PUT',
          headers: {
            ...createHeaders(user.jar, user.ip, { includeCsrf: true }),
            'Content-Type': 'application/octet-stream',
          },
          body: Buffer.from(bytes),
        }),
        { params: Promise.resolve({ imagePublicId: tokenJson.imagePublicId }) },
      );
      expect(putRes.status).toBe(200);
      return { imagePublicId: tokenJson.imagePublicId, pathname: tokenJson.pathname };
    }

    const img1 = await uploadEncryptedPhoto(alice, new Uint8Array([10, 20, 30, 40, 50]));
    const img2 = await uploadEncryptedPhoto(alice, new Uint8Array([60, 70, 80, 90, 100]));

    // 3. Alice creates today's entry with both images.
    const createRes = await entriesCreatePost(
      new Request(`${origin}/api/v1/diary/entries`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          entryPublicId: generatePublicId(),
          expectedEntryDate: aliceTodayDate,
          ciphertext: 'U2FsdGVkX19hbGljZV9kYXkx',
          cryptoHeader: makeCryptoHeader(),
          imagePublicIds: [img1.imagePublicId, img2.imagePublicId],
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as {
      entry: {
        publicId: string;
        entryDate: string;
        version: number;
        images: Array<{ imagePublicId: string; displayOrder: number }>;
      };
    };
    expect(createdJson.entry.images.map((i) => i.imagePublicId)).toEqual([
      img1.imagePublicId,
      img2.imagePublicId,
    ]);

    // 4. Duplicate POST on the same day -> 409 DIARY_ENTRY_ALREADY_EXISTS.
    const dupRes = await entriesCreatePost(
      new Request(`${origin}/api/v1/diary/entries`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          entryPublicId: generatePublicId(),
          expectedEntryDate: aliceTodayDate,
          ciphertext: 'U2FsdGVkX19kdXBsaWNhdGU',
          cryptoHeader: makeCryptoHeader(),
          imagePublicIds: [],
        }),
      }),
    );
    expect(dupRes.status).toBe(409);

    // 5. Alice reorders images [img2, img1] via PATCH with If-Match: "v1" -> DEFERRABLE constraint allows clean swap!
    const reorderRes = await entryPatch(
      new Request(`${origin}/api/v1/diary/entries/${createdJson.entry.publicId}`, {
        method: 'PATCH',
        headers: createHeaders(alice.jar, alice.ip, {
          includeCsrf: true,
          json: true,
          ifMatch: '"v1"',
        }),
        body: JSON.stringify({
          ciphertext: 'U2FsdGVkX19hbGljZV9yZW9yZGVyZWQ',
          cryptoHeader: makeCryptoHeader(),
          imagePublicIds: [img2.imagePublicId, img1.imagePublicId],
        }),
      }),
      { params: Promise.resolve({ entryPublicId: createdJson.entry.publicId }) },
    );
    expect(reorderRes.status).toBe(200);
    const reorderedJson = (await reorderRes.json()) as {
      entry: { version: number; images: Array<{ imagePublicId: string; displayOrder: number }> };
    };
    expect(reorderedJson.entry.version).toBe(2);
    expect(reorderedJson.entry.images.map((i) => i.imagePublicId)).toEqual([
      img2.imagePublicId,
      img1.imagePublicId,
    ]);

    // 6. Alice can fetch her today state, calendar, image grant, and local media binary.
    const todayRes = await todayGet(
      new Request(`${origin}/api/v1/diary/today`, {
        method: 'GET',
        headers: createHeaders(alice.jar, alice.ip),
      }),
    );
    expect(todayRes.status).toBe(200);
    const todayJson = (await todayRes.json()) as {
      earliestEntryDate: string | null;
      entry: { isEditable: boolean } | null;
    };
    expect(todayJson.earliestEntryDate).toBe(aliceTodayDate);
    expect(todayJson.entry?.isEditable).toBe(true);

    const [yStr, mStr] = createdJson.entry.entryDate.split('-');
    const calRes = await calendarGet(
      new Request(`${origin}/api/v1/diary/calendar?year=${Number(yStr)}&month=${Number(mStr)}`, {
        method: 'GET',
        headers: createHeaders(alice.jar, alice.ip),
      }),
    );
    expect(calRes.status).toBe(200);
    const calJson = (await calRes.json()) as {
      earliestEntryDate: string | null;
      days: Array<{ entryPublicId: string }>;
    };
    expect(calJson.earliestEntryDate).toBe(aliceTodayDate);
    expect(calJson.days.some((d) => d.entryPublicId === createdJson.entry.publicId)).toBe(true);

    const grantRes = await imageDownloadGet(
      new Request(`${origin}/api/v1/diary/images/${img1.imagePublicId}`, {
        method: 'GET',
        headers: createHeaders(alice.jar, alice.ip),
      }),
      { params: Promise.resolve({ imagePublicId: img1.imagePublicId }) },
    );
    expect(grantRes.status).toBe(200);

    const mediaRes = await imageDownloadGet(
      new Request(`${origin}/api/v1/diary/images/${img1.imagePublicId}?download=1`, {
        method: 'GET',
        headers: createHeaders(alice.jar, alice.ip),
      }),
      { params: Promise.resolve({ imagePublicId: img1.imagePublicId }) },
    );
    expect(mediaRes.status).toBe(200);
    expect(new Uint8Array(await mediaRes.arrayBuffer())).toEqual(
      new Uint8Array([10, 20, 30, 40, 50]),
    );

    // 7. Bob gets uniform 404 on Alice's entry & image.
    const bobEntryRes = await entryGet(
      new Request(`${origin}/api/v1/diary/entries/${createdJson.entry.publicId}`, {
        method: 'GET',
        headers: createHeaders(bob.jar, bob.ip),
      }),
      { params: Promise.resolve({ entryPublicId: createdJson.entry.publicId }) },
    );
    expect(bobEntryRes.status).toBe(404);

    const bobImgRes = await imageDownloadGet(
      new Request(`${origin}/api/v1/diary/images/${img1.imagePublicId}?download=1`, {
        method: 'GET',
        headers: createHeaders(bob.jar, bob.ip),
      }),
      { params: Promise.resolve({ imagePublicId: img1.imagePublicId }) },
    );
    expect(bobImgRes.status).toBe(404);

    // 8. Direct PostgreSQL 16 NOBYPASSRLS verification.
    await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL ROLE tomato_rls_verify_role`);

      // As Bob -> sees 0 of Alice's diary_entries and 0 of Alice's diary_images.
      await tx.execute(sql`SELECT set_config('app.current_user_id', ${bob.id}, true)`);
      const bobVisibleEntries = await tx.select().from(diaryEntries);
      const bobVisibleImages = await tx.select().from(diaryImages);
      expect(bobVisibleEntries.filter((e) => e.userId === alice.id)).toHaveLength(0);
      expect(bobVisibleImages.filter((i) => i.userId === alice.id)).toHaveLength(0);

      // With empty context -> sees 0 rows.
      await tx.execute(sql`SELECT set_config('app.current_user_id', '', true)`);
      const unsetEntries = await tx.select().from(diaryEntries);
      expect(unsetEntries).toHaveLength(0);

      // As Alice -> sees her own entry & 2 images.
      await tx.execute(sql`SELECT set_config('app.current_user_id', ${alice.id}, true)`);
      const aliceVisibleEntries = await tx.select().from(diaryEntries);
      const aliceVisibleImages = await tx.select().from(diaryImages);
      expect(aliceVisibleEntries.some((e) => e.publicId === createdJson.entry.publicId)).toBe(true);
      expect(aliceVisibleImages.filter((i) => i.userId === alice.id)).toHaveLength(2);
    });

    // 9. Account hard-delete trigger test (Charlie): deleting user cascades diary rows AND enqueues storage outbox.
    const charlieTodayRes = await todayGet(
      new Request(`${origin}/api/v1/diary/today`, {
        method: 'GET',
        headers: createHeaders(charlie.jar, charlie.ip),
      }),
    );
    const charlieTodayDate = ((await charlieTodayRes.json()) as { todayDate: string }).todayDate;
    const charlieImg = await uploadEncryptedPhoto(charlie, new Uint8Array([1, 3, 5, 7]));
    const charlieCreateRes = await entriesCreatePost(
      new Request(`${origin}/api/v1/diary/entries`, {
        method: 'POST',
        headers: createHeaders(charlie.jar, charlie.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          entryPublicId: generatePublicId(),
          expectedEntryDate: charlieTodayDate,
          ciphertext: 'U2FsdGVkX19jaGFybGll',
          cryptoHeader: makeCryptoHeader(),
          imagePublicIds: [charlieImg.imagePublicId],
        }),
      }),
    );
    expect(charlieCreateRes.status).toBe(201);

    await db.delete(users).where(eq(users.id, charlie.id));

    // Verify SECURITY DEFINER maintenance query under NOBYPASSRLS sees Charlie's enqueued deletion!
    const foundCharlieOutbox = await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL ROLE tomato_rls_verify_role`);
      await tx.execute(sql`SELECT set_config('app.current_user_id', '', true)`);
      const res = await tx.execute(
        sql`SELECT id, storage_key FROM public.diary_list_due_storage_deletions(now() + interval '1 minute', 10, 100)`,
      );
      return (res.rows as Array<{ id: string; storage_key: string }>).find(
        (row) => row.storage_key === charlieImg.pathname,
      );
    });
    expect(foundCharlieOutbox).toBeDefined();

    // Run maintenance sweep -> drains Charlie's outbox item cleanly.
    const cleanupStats = await new DiaryService({
      repository: new DiaryRepository(),
      storageProvider: () => storageAdapter,
    }).runMaintenanceCleanup();
    expect(cleanupStats.deletedOutboxCount).toBeGreaterThanOrEqual(1);

    // 10. Deleting Alice's today entry frees today's slot so she can create a fresh entry immediately.
    const delRes = await entryDelete(
      new Request(`${origin}/api/v1/diary/entries/${createdJson.entry.publicId}`, {
        method: 'DELETE',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true }),
      }),
      { params: Promise.resolve({ entryPublicId: createdJson.entry.publicId }) },
    );
    expect(delRes.status).toBe(200);

    const recreateRes = await entriesCreatePost(
      new Request(`${origin}/api/v1/diary/entries`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          entryPublicId: generatePublicId(),
          expectedEntryDate: aliceTodayDate,
          ciphertext: 'U2FsdGVkX19yZWNyZWF0ZWQ',
          cryptoHeader: makeCryptoHeader(),
          imagePublicIds: [],
        }),
      }),
    );
    expect(recreateRes.status).toBe(201);
  });
});
