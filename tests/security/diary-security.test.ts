import { Writable } from 'node:stream';
import type { ErrorEvent } from '@sentry/nextjs';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { POST as diaryCleanupPost } from '@/app/api/schedules/diary-cleanup/route';
import { GET as calendarGet } from '@/app/api/v1/diary/calendar/route';
import {
  DELETE as entryDelete,
  GET as entryGet,
  PATCH as entryPatch,
} from '@/app/api/v1/diary/entries/[entryPublicId]/route';
import { GET as entriesListGet, POST as entriesCreatePost } from '@/app/api/v1/diary/entries/route';
import { GET as imageDownloadGet } from '@/app/api/v1/diary/images/[imagePublicId]/route';
import { POST as imageUploadTokenPost } from '@/app/api/v1/diary/images/upload-token/route';
import { GET as todayGet } from '@/app/api/v1/diary/today/route';
import { PUT as localDiaryMediaPut } from '@/app/api/v1/media/local/diary/[imagePublicId]/route';
import { GET as timezoneGet, PATCH as timezonePatch } from '@/app/api/v1/users/me/timezone/route';
import { getEnv } from '@/core/config/env';
import { generatePublicId, generateUuidV7 } from '@/core/crypto/id';
import type {
  DiaryCryptoHeaderRecord,
  DiaryEntryRow,
  DiaryImageRow,
  SessionRow,
  UserRow,
} from '@/core/db/schema';
import { createLogger } from '@/core/logger';
import { scrubSentryEvent } from '@/core/monitoring/sentry-scrub';
import type { RateLimiter } from '@/core/redis';
import type { AuditLogService } from '@/core/security/audit-log.service';
import { CSRF_HEADER_NAME } from '@/core/security/csrf';
import { AUTH_CACHE_CONTROL_HEADER } from '@/core/security/http-response';
import { InMemoryMediaStorageAdapter } from '@/core/storage';
import {
  resetSessionServiceForTesting,
  setSessionServiceForTesting,
  type AuthenticatedPrincipal,
  type SessionService,
} from '@/modules/auth';
import {
  DiaryService,
  resetDiaryServiceForTesting,
  setDiaryServiceForTesting,
  type DiaryEntryWithImagesRecord,
  type DiaryRepositoryLike,
} from '@/modules/diary';
import { proxy } from '@/proxy';

const TEST_CSRF = 'synthetic-csrf-token-for-diary-security-tests';

function getTestOrigin(): string {
  return getEnv().ALLOWED_ORIGINS[0] ?? 'http://localhost:3000';
}

function makeAllowRateLimiter(): RateLimiter {
  return {
    consume: vi.fn().mockResolvedValue({
      allowed: true,
      limit: 100,
      remaining: 99,
      resetAt: Date.now() + 60_000,
      retryAfterSeconds: 0,
    }),
  } as unknown as RateLimiter;
}

function makeUserRow(overrides: Partial<UserRow> = {}): UserRow {
  const now = new Date('2026-12-03T10:00:00.000Z');
  return {
    id: generateUuidV7(),
    publicId: generatePublicId(),
    username: 'diary_owner',
    handle: 'diary_owner',
    handleNormalized: 'diary_owner',
    fullName: 'Người Dùng Nhật Ký',
    bio: '',
    avatarUrl: null,
    avatarStorageKey: null,
    isPrivate: false,
    showActiveStatus: true,
    showReadReceipts: true,
    followersCount: 0,
    followingCount: 0,
    handleChangedAt: null,
    timezone: 'Asia/Ho_Chi_Minh',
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
  const now = new Date('2026-12-03T10:00:00.000Z');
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
  token: string,
  options: {
    readonly includeCsrf?: boolean;
    readonly json?: boolean;
    readonly ifMatch?: string;
  } = {},
): Record<string, string> {
  const includeCsrf = options.includeCsrf ?? false;
  return {
    origin: getTestOrigin(),
    'sec-fetch-site': 'same-origin',
    cookie: includeCsrf ? `tomato_at=${token}; tomato_csrf=${TEST_CSRF}` : `tomato_at=${token}`,
    ...(includeCsrf ? { [CSRF_HEADER_NAME]: TEST_CSRF } : {}),
    ...(options.json ? { 'Content-Type': 'application/json' } : {}),
    ...(options.ifMatch ? { 'If-Match': options.ifMatch } : {}),
  };
}

function makeValidCryptoHeader(): DiaryCryptoHeaderRecord {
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

function makeMockRepository(state: {
  entries: Map<string, DiaryEntryWithImagesRecord>;
  images: Map<string, DiaryImageRow>;
  pendingCountByUser: Map<string, number>;
}): DiaryRepositoryLike {
  return {
    runInRlsTx: async <T>(
      _actorUserId: string,
      callback: (tx: unknown) => Promise<T>,
    ): Promise<T> => callback({}),
    getUserTimezone: vi.fn(async () => ({
      timezone: 'Asia/Ho_Chi_Minh',
      timezoneChangedAt: null,
    })),
    setUserTimezone: vi.fn(async ({ timezone, timezoneChangedAt }) => ({
      updated: true,
      timezone,
      timezoneChangedAt,
    })),
    findEntryByDateForUser: vi.fn(async (userId: string, entryDate: string) => {
      for (const rec of state.entries.values()) {
        if (rec.entry.userId === userId && rec.entry.entryDate === entryDate) {
          return rec;
        }
      }
      return null;
    }),
    findEntryByPublicIdForUser: vi.fn(async (userId: string, publicId: string) => {
      const rec = state.entries.get(publicId);
      if (!rec || rec.entry.userId !== userId) {
        return null;
      }
      return rec;
    }),
    lockEntryByPublicIdForUser: vi.fn(async (userId: string, publicId: string) => {
      const rec = state.entries.get(publicId);
      if (!rec || rec.entry.userId !== userId) {
        return null;
      }
      return rec.entry;
    }),
    findEarliestEntryDateForUser: vi.fn(async (userId: string) => {
      let earliest: string | null = null;
      for (const rec of state.entries.values()) {
        if (rec.entry.userId === userId && (earliest === null || rec.entry.entryDate < earliest)) {
          earliest = rec.entry.entryDate;
        }
      }
      return earliest;
    }),
    listCalendarDaysForMonth: vi.fn(async (userId: string) =>
      Array.from(state.entries.values())
        .filter((r) => r.entry.userId === userId)
        .map((r) => ({
          entryDate: r.entry.entryDate,
          publicId: r.entry.publicId,
          imageCount: r.entry.imageCount,
          editableUntil: r.entry.editableUntil,
        })),
    ),
    listEntriesCursor: vi.fn(async ({ userId }) =>
      Array.from(state.entries.values()).filter((r) => r.entry.userId === userId),
    ),
    insertEntry: vi.fn(async (input) => {
      const row: DiaryEntryRow = {
        id: input.id,
        publicId: input.publicId,
        userId: input.userId,
        entryDate: input.entryDate,
        tzIana: input.tzIana,
        editableUntil: input.editableUntil,
        ciphertext: input.ciphertext,
        cryptoHeader: input.cryptoHeader,
        imageCount: input.imageCount,
        version: input.version,
        createdAt: input.now,
        updatedAt: input.now,
      };
      state.entries.set(row.publicId, { entry: row, images: [] });
      return row;
    }),
    updateEntryContent: vi.fn(
      async ({ entryId, userId, expectedVersion, ciphertext, cryptoHeader, imageCount, now }) => {
        for (const rec of state.entries.values()) {
          if (rec.entry.id === entryId && rec.entry.userId === userId) {
            if (rec.entry.version !== expectedVersion) {
              return null;
            }
            const updated: DiaryEntryRow = {
              ...rec.entry,
              ciphertext,
              cryptoHeader,
              imageCount,
              version: rec.entry.version + 1,
              updatedAt: now,
            };
            state.entries.set(updated.publicId, { entry: updated, images: rec.images });
            return updated;
          }
        }
        return null;
      },
    ),
    deleteEntryById: vi.fn(async (entryId: string, userId: string) => {
      for (const [pubId, rec] of state.entries.entries()) {
        if (rec.entry.id === entryId && rec.entry.userId === userId) {
          state.entries.delete(pubId);
          return true;
        }
      }
      return false;
    }),
    countPendingImagesForUser: vi.fn(
      async (userId: string) => state.pendingCountByUser.get(userId) ?? 0,
    ),
    insertPendingImage: vi.fn(async (input) => {
      const row: DiaryImageRow = {
        id: input.id,
        publicId: input.publicId,
        userId: input.userId,
        entryId: null,
        status: 'pending',
        storageKey: input.storageKey,
        storageUrl: input.storageUrl,
        ciphertextSizeBytes: input.ciphertextSizeBytes,
        ciphertextSha256: input.ciphertextSha256,
        width: input.width,
        height: input.height,
        displayOrder: null,
        createdAt: input.now,
      };
      state.images.set(row.publicId, row);
      state.pendingCountByUser.set(
        input.userId,
        (state.pendingCountByUser.get(input.userId) ?? 0) + 1,
      );
      return row;
    }),
    findImageByPublicIdForUser: vi.fn(async (userId: string, imagePublicId: string) => {
      const img = state.images.get(imagePublicId);
      if (!img || img.userId !== userId) {
        return null;
      }
      return img;
    }),
    listImagesByPublicIdsForUser: vi.fn(async (userId: string, imagePublicIds: readonly string[]) =>
      imagePublicIds
        .map((id) => state.images.get(id))
        .filter((img): img is DiaryImageRow => Boolean(img && img.userId === userId)),
    ),
    listCommittedImagesForEntry: vi.fn(async (entryId: string) => {
      for (const rec of state.entries.values()) {
        if (rec.entry.id === entryId) {
          return rec.images;
        }
      }
      return [];
    }),
    deleteImagesByIds: vi.fn(async () => undefined),
    commitAndOrderImagesForEntry: vi.fn(async ({ entryId, items }) => {
      const committed: DiaryImageRow[] = [];
      for (const item of items) {
        for (const [pubId, img] of state.images.entries()) {
          if (img.id === item.imageId) {
            const updated: DiaryImageRow = {
              ...img,
              entryId,
              displayOrder: item.displayOrder,
              status: 'committed',
            };
            state.images.set(pubId, updated);
            committed.push(updated);
          }
        }
      }
      return committed.sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
    }),
    enqueueStorageDeletions: vi.fn(async () => []),
    listExpiredPendingImagesForUser: vi.fn(async () => []),
    deletePendingImageForUser: vi.fn(async () => false),
    listDueStorageDeletionsForUser: vi.fn(async () => []),
    completeStorageDeletionForUser: vi.fn(async () => undefined),
    failStorageDeletionForUser: vi.fn(async () => undefined),
    listDueStorageDeletionsSystem: vi.fn(async () => []),
    completeStorageDeletionSystem: vi.fn(async () => true),
    failStorageDeletionSystem: vi.fn(async () => true),
    listExpiredPendingImagesSystem: vi.fn(async () => []),
    deletePendingImageSystem: vi.fn(async () => false),
  };
}

describe('Diary Security Suite (AuthN, CSRF, BOLA, UUIDv7, Same-Day Lock, OCC, Schedule & Redaction)', () => {
  const originalCronSecret = process.env.CRON_SECRET;
  const originalVercel = process.env.VERCEL;

  afterEach(() => {
    resetSessionServiceForTesting();
    resetDiaryServiceForTesting();
    if (originalCronSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = originalCronSecret;
    }
    if (originalVercel === undefined) {
      delete process.env.VERCEL;
    } else {
      process.env.VERCEL = originalVercel;
    }
  });

  it('rejects unauthenticated requests (401) on all Diary & Timezone endpoints', async () => {
    const origin = getTestOrigin();
    const randomUuid = generatePublicId();

    const responses = await Promise.all([
      timezoneGet(new Request(`${origin}/api/v1/users/me/timezone`, { method: 'GET' })),
      timezonePatch(
        new Request(`${origin}/api/v1/users/me/timezone`, {
          method: 'PATCH',
          headers: {
            origin,
            'sec-fetch-site': 'same-origin',
            cookie: `tomato_csrf=${TEST_CSRF}`,
            [CSRF_HEADER_NAME]: TEST_CSRF,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ timezone: 'UTC', mode: 'manual' }),
        }),
      ),
      todayGet(new Request(`${origin}/api/v1/diary/today`, { method: 'GET' })),
      calendarGet(
        new Request(`${origin}/api/v1/diary/calendar?year=2026&month=12`, { method: 'GET' }),
      ),
      entriesListGet(new Request(`${origin}/api/v1/diary/entries`, { method: 'GET' })),
      entriesCreatePost(
        new Request(`${origin}/api/v1/diary/entries`, {
          method: 'POST',
          headers: {
            origin,
            'sec-fetch-site': 'same-origin',
            cookie: `tomato_csrf=${TEST_CSRF}`,
            [CSRF_HEADER_NAME]: TEST_CSRF,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({}),
        }),
      ),
      entryGet(new Request(`${origin}/api/v1/diary/entries/${randomUuid}`, { method: 'GET' }), {
        params: Promise.resolve({ entryPublicId: randomUuid }),
      }),
      entryPatch(
        new Request(`${origin}/api/v1/diary/entries/${randomUuid}`, {
          method: 'PATCH',
          headers: {
            origin,
            'sec-fetch-site': 'same-origin',
            cookie: `tomato_csrf=${TEST_CSRF}`,
            [CSRF_HEADER_NAME]: TEST_CSRF,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({}),
        }),
        { params: Promise.resolve({ entryPublicId: randomUuid }) },
      ),
      entryDelete(
        new Request(`${origin}/api/v1/diary/entries/${randomUuid}`, {
          method: 'DELETE',
          headers: {
            origin,
            'sec-fetch-site': 'same-origin',
            cookie: `tomato_csrf=${TEST_CSRF}`,
            [CSRF_HEADER_NAME]: TEST_CSRF,
          },
        }),
        { params: Promise.resolve({ entryPublicId: randomUuid }) },
      ),
      imageUploadTokenPost(
        new Request(`${origin}/api/v1/diary/images/upload-token`, {
          method: 'POST',
          headers: {
            origin,
            'sec-fetch-site': 'same-origin',
            cookie: `tomato_csrf=${TEST_CSRF}`,
            [CSRF_HEADER_NAME]: TEST_CSRF,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({}),
        }),
      ),
      imageDownloadGet(
        new Request(`${origin}/api/v1/diary/images/${randomUuid}`, { method: 'GET' }),
        { params: Promise.resolve({ imagePublicId: randomUuid }) },
      ),
      localDiaryMediaPut(
        new Request(`${origin}/api/v1/media/local/diary/${randomUuid}`, {
          method: 'PUT',
          headers: {
            origin,
            'sec-fetch-site': 'same-origin',
            cookie: `tomato_csrf=${TEST_CSRF}`,
            [CSRF_HEADER_NAME]: TEST_CSRF,
            'Content-Type': 'application/octet-stream',
          },
          body: new Uint8Array([1, 2, 3]),
        }),
        { params: Promise.resolve({ imagePublicId: randomUuid }) },
      ),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(res.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
    }
  });

  it('blocks missing/mismatched CSRF tokens (403) on all mutating Diary & Timezone routes', async () => {
    const origin = getTestOrigin();
    const randomUuid = generatePublicId();
    const alice = makePrincipal(makeUserRow());

    setSessionServiceForTesting({
      authenticateAccessToken: vi.fn(async () => alice),
    } as unknown as SessionService);

    const noCsrfHeaders = createAuthHeaders('alice-token', { includeCsrf: false, json: true });

    const mutatingResponses = await Promise.all([
      timezonePatch(
        new Request(`${origin}/api/v1/users/me/timezone`, {
          method: 'PATCH',
          headers: noCsrfHeaders,
          body: JSON.stringify({ timezone: 'UTC', mode: 'manual' }),
        }),
      ),
      entriesCreatePost(
        new Request(`${origin}/api/v1/diary/entries`, {
          method: 'POST',
          headers: noCsrfHeaders,
          body: JSON.stringify({}),
        }),
      ),
      entryPatch(
        new Request(`${origin}/api/v1/diary/entries/${randomUuid}`, {
          method: 'PATCH',
          headers: noCsrfHeaders,
          body: JSON.stringify({}),
        }),
        { params: Promise.resolve({ entryPublicId: randomUuid }) },
      ),
      entryDelete(
        new Request(`${origin}/api/v1/diary/entries/${randomUuid}`, {
          method: 'DELETE',
          headers: noCsrfHeaders,
        }),
        { params: Promise.resolve({ entryPublicId: randomUuid }) },
      ),
      imageUploadTokenPost(
        new Request(`${origin}/api/v1/diary/images/upload-token`, {
          method: 'POST',
          headers: noCsrfHeaders,
          body: JSON.stringify({}),
        }),
      ),
      localDiaryMediaPut(
        new Request(`${origin}/api/v1/media/local/diary/${randomUuid}`, {
          method: 'PUT',
          headers: {
            ...createAuthHeaders('alice-token', { includeCsrf: false }),
            'Content-Type': 'application/octet-stream',
          },
          body: new Uint8Array([1, 2, 3]),
        }),
        { params: Promise.resolve({ imagePublicId: randomUuid }) },
      ),
    ]);

    for (const res of mutatingResponses) {
      expect(res.status).toBe(403);
      const json = (await res.json()) as { error: { code: string } };
      expect(json.error.code).toBe('CSRF_VALIDATION_FAILED');
    }
  });

  it('enforces strict cross-account BOLA (uniform 404), hides UUIDv7, sets no-store, returns earliestEntryDate, allows 6-photo replacement & past-day edits, and blocks stale-date creates', async () => {
    const origin = getTestOrigin();
    const aliceUser = makeUserRow({ username: 'alice_diary' });
    const bobUser = makeUserRow({ username: 'bob_attacker' });
    const alice = makePrincipal(aliceUser);
    const bob = makePrincipal(bobUser);

    const internalEntryId = generateUuidV7();
    const entryPublicId = generatePublicId();
    const internalImageId = generateUuidV7();
    const imagePublicId = generatePublicId();

    const now = new Date('2026-12-03T10:00:00.000Z');
    const todayEditableUntil = new Date('2026-12-03T16:59:59.999Z');

    const aliceEntry: DiaryEntryRow = {
      id: internalEntryId,
      publicId: entryPublicId,
      userId: aliceUser.id,
      entryDate: '2026-12-03',
      tzIana: 'Asia/Ho_Chi_Minh',
      editableUntil: todayEditableUntil,
      ciphertext: 'U2FsdGVkX19kaWFyeQ',
      cryptoHeader: makeValidCryptoHeader(),
      imageCount: 6, // Simulate full 6-photo entry to verify replacement upload-token is allowed!
      version: 2,
      createdAt: now,
      updatedAt: now,
    };

    const aliceImage: DiaryImageRow = {
      id: internalImageId,
      publicId: imagePublicId,
      userId: aliceUser.id,
      entryId: internalEntryId,
      status: 'committed',
      storageKey: `diary-media/${'a'.repeat(32)}.bin`,
      storageUrl: null,
      ciphertextSizeBytes: 128,
      ciphertextSha256: 'e'.repeat(64),
      width: 800,
      height: 600,
      displayOrder: 0,
      createdAt: now,
    };

    const repoState = {
      entries: new Map<string, DiaryEntryWithImagesRecord>([
        [entryPublicId, { entry: aliceEntry, images: [aliceImage] }],
      ]),
      images: new Map<string, DiaryImageRow>([[imagePublicId, aliceImage]]),
      pendingCountByUser: new Map<string, number>(),
    };

    let currentNow = now;
    const storage = new InMemoryMediaStorageAdapter();
    const service = new DiaryService({
      repository: makeMockRepository(repoState),
      rateLimiter: makeAllowRateLimiter(),
      auditLogService: { record: vi.fn() } as unknown as AuditLogService,
      storageProvider: () => storage,
      now: () => currentNow,
    });

    setSessionServiceForTesting({
      authenticateAccessToken: vi.fn(async (token: string | null) => {
        if (token === 'alice-token') return alice;
        if (token === 'bob-token') return bob;
        throw new Error('Unauthorized');
      }),
    } as unknown as SessionService);
    setDiaryServiceForTesting(service);

    // 1. Alice GETs her entry -> 200, ETag present, zero UUIDv7 leakage, no-store Cache-Control.
    const aliceGetRes = await entryGet(
      new Request(`${origin}/api/v1/diary/entries/${entryPublicId}`, {
        method: 'GET',
        headers: createAuthHeaders('alice-token'),
      }),
      { params: Promise.resolve({ entryPublicId }) },
    );
    expect(aliceGetRes.status).toBe(200);
    expect(aliceGetRes.headers.get('ETag')).toBe('"v2"');
    expect(aliceGetRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
    const aliceRaw = await aliceGetRes.text();
    expect(aliceRaw).not.toContain(internalEntryId);
    expect(aliceRaw).not.toContain(internalImageId);
    expect(aliceRaw).not.toContain(aliceUser.id);
    expect(aliceRaw).toContain(entryPublicId);

    // 2. Bob BOLA attempts against Alice's entry & image -> uniform 404 NOT_FOUND.
    const bobGetEntry = await entryGet(
      new Request(`${origin}/api/v1/diary/entries/${entryPublicId}`, {
        method: 'GET',
        headers: createAuthHeaders('bob-token'),
      }),
      { params: Promise.resolve({ entryPublicId }) },
    );
    const bobDeleteEntry = await entryDelete(
      new Request(`${origin}/api/v1/diary/entries/${entryPublicId}`, {
        method: 'DELETE',
        headers: createAuthHeaders('bob-token', { includeCsrf: true }),
      }),
      { params: Promise.resolve({ entryPublicId }) },
    );
    const bobGetImage = await imageDownloadGet(
      new Request(`${origin}/api/v1/diary/images/${imagePublicId}`, {
        method: 'GET',
        headers: createAuthHeaders('bob-token'),
      }),
      { params: Promise.resolve({ imagePublicId }) },
    );
    const bobUploadForAliceEntry = await imageUploadTokenPost(
      new Request(`${origin}/api/v1/diary/images/upload-token`, {
        method: 'POST',
        headers: createAuthHeaders('bob-token', { includeCsrf: true, json: true }),
        body: JSON.stringify({
          imagePublicId: generatePublicId(),
          entryPublicId,
          ciphertextSizeBytes: 1024,
          ciphertextSha256: 'f'.repeat(64),
          width: 800,
          height: 600,
        }),
      }),
    );

    for (const res of [bobGetEntry, bobDeleteEntry, bobGetImage, bobUploadForAliceEntry]) {
      expect(res.status).toBe(404);
      const err = (await res.json()) as { error: { code: string } };
      expect(err.error.code).toBe('NOT_FOUND');
    }

    // 3. Alice CAN request a replacement upload token even when entry.imageCount === 6!
    const replacementTokenRes = await imageUploadTokenPost(
      new Request(`${origin}/api/v1/diary/images/upload-token`, {
        method: 'POST',
        headers: createAuthHeaders('alice-token', { includeCsrf: true, json: true }),
        body: JSON.stringify({
          imagePublicId: generatePublicId(),
          entryPublicId,
          ciphertextSizeBytes: 2048,
          ciphertextSha256: 'c'.repeat(64),
          width: 1024,
          height: 768,
        }),
      }),
    );
    expect(replacementTokenRes.status).toBe(200);

    // 4. Stale If-Match version triggers 409 CONFLICT.
    const occConflictRes = await entryPatch(
      new Request(`${origin}/api/v1/diary/entries/${entryPublicId}`, {
        method: 'PATCH',
        headers: createAuthHeaders('alice-token', {
          includeCsrf: true,
          json: true,
          ifMatch: '"v1"',
        }),
        body: JSON.stringify({
          ciphertext: 'U2FsdGVkX191cGRhdGVk',
          cryptoHeader: makeValidCryptoHeader(),
          imagePublicIds: [imagePublicId],
        }),
      }),
      { params: Promise.resolve({ entryPublicId }) },
    );
    expect(occConflictRes.status).toBe(409);

    // 5. Advance clock past midnight (`editable_until`):
    //    - Alice CAN edit her past entry and request replacement upload tokens anytime (200).
    //    - Bob STILL receives uniform 404 NOT_FOUND on past-entry PATCH & upload-token.
    //    - Creating a new entry with yesterday's stale expectedEntryDate STILL returns 403 DIARY_ENTRY_LOCKED.
    //    - /today and /calendar return earliestEntryDate: '2026-12-03' with zero UUIDv7 leakage.
    currentNow = new Date('2026-12-03T17:00:00.000Z');
    const pastEditPatchRes = await entryPatch(
      new Request(`${origin}/api/v1/diary/entries/${entryPublicId}`, {
        method: 'PATCH',
        headers: createAuthHeaders('alice-token', {
          includeCsrf: true,
          json: true,
          ifMatch: '"v2"',
        }),
        body: JSON.stringify({
          ciphertext: 'U2FsdGVkX19sYXRl',
          cryptoHeader: makeValidCryptoHeader(),
          imagePublicIds: [imagePublicId],
        }),
      }),
      { params: Promise.resolve({ entryPublicId }) },
    );
    expect(pastEditPatchRes.status).toBe(200);
    expect(pastEditPatchRes.headers.get('ETag')).toBe('"v3"');
    const pastEditJson = (await pastEditPatchRes.json()) as {
      entry: { version: number; isEditable: boolean };
    };
    expect(pastEditJson.entry.version).toBe(3);
    expect(pastEditJson.entry.isEditable).toBe(true);

    const pastTokenRes = await imageUploadTokenPost(
      new Request(`${origin}/api/v1/diary/images/upload-token`, {
        method: 'POST',
        headers: createAuthHeaders('alice-token', { includeCsrf: true, json: true }),
        body: JSON.stringify({
          imagePublicId: generatePublicId(),
          entryPublicId,
          ciphertextSizeBytes: 2048,
          ciphertextSha256: 'd'.repeat(64),
          width: 1024,
          height: 768,
        }),
      }),
    );
    expect(pastTokenRes.status).toBe(200);

    const bobPastPatchRes = await entryPatch(
      new Request(`${origin}/api/v1/diary/entries/${entryPublicId}`, {
        method: 'PATCH',
        headers: createAuthHeaders('bob-token', {
          includeCsrf: true,
          json: true,
          ifMatch: '"v3"',
        }),
        body: JSON.stringify({
          ciphertext: 'U2FsdGVkX19ib2JfYXR0YWNr',
          cryptoHeader: makeValidCryptoHeader(),
          imagePublicIds: [],
        }),
      }),
      { params: Promise.resolve({ entryPublicId }) },
    );
    expect(bobPastPatchRes.status).toBe(404);
    expect(((await bobPastPatchRes.json()) as { error: { code: string } }).error.code).toBe(
      'NOT_FOUND',
    );

    const staleCreateRes = await entriesCreatePost(
      new Request(`${origin}/api/v1/diary/entries`, {
        method: 'POST',
        headers: createAuthHeaders('alice-token', { includeCsrf: true, json: true }),
        body: JSON.stringify({
          entryPublicId: generatePublicId(),
          expectedEntryDate: '2026-12-03',
          ciphertext: 'U2FsdGVkX19zdGFsZQ',
          cryptoHeader: makeValidCryptoHeader(),
          imagePublicIds: [],
        }),
      }),
    );
    expect(staleCreateRes.status).toBe(403);
    expect(((await staleCreateRes.json()) as { error: { code: string } }).error.code).toBe(
      'DIARY_ENTRY_LOCKED',
    );

    const [todayRes, calRes] = await Promise.all([
      todayGet(
        new Request(`${origin}/api/v1/diary/today`, {
          method: 'GET',
          headers: createAuthHeaders('alice-token'),
        }),
      ),
      calendarGet(
        new Request(`${origin}/api/v1/diary/calendar?year=2026&month=12`, {
          method: 'GET',
          headers: createAuthHeaders('alice-token'),
        }),
      ),
    ]);
    expect(todayRes.status).toBe(200);
    expect(calRes.status).toBe(200);
    const todayRaw = await todayRes.text();
    const calRaw = await calRes.text();
    expect(todayRaw).not.toContain(internalEntryId);
    expect(calRaw).not.toContain(internalEntryId);
    expect((JSON.parse(todayRaw) as { earliestEntryDate: string | null }).earliestEntryDate).toBe(
      '2026-12-03',
    );
    expect((JSON.parse(calRaw) as { earliestEntryDate: string | null }).earliestEntryDate).toBe(
      '2026-12-03',
    );
  });

  it('hardens POST /api/schedules/diary-cleanup against unauthenticated and forged CloudEvent public requests', async () => {
    const origin = getTestOrigin();
    delete process.env.VERCEL;
    delete process.env.CRON_SECRET;

    const cleanupSpy = vi.fn().mockResolvedValue({
      deletedOutboxCount: 0,
      failedOutboxCount: 0,
      deletedOrphanPendingCount: 0,
      failedOrphanPendingCount: 0,
    });
    setDiaryServiceForTesting({
      runMaintenanceCleanup: cleanupSpy,
    } as unknown as DiaryService);

    // 1. Plain unauthenticated public POST -> 403 FORBIDDEN.
    const unauthRes = await diaryCleanupPost(
      new Request(`${origin}/api/schedules/diary-cleanup`, { method: 'POST' }),
    );
    expect(unauthRes.status).toBe(403);
    expect(cleanupSpy).not.toHaveBeenCalled();

    // 2. Forged CloudEvent `ce-*` headers without valid CRON_SECRET outside Vercel -> still 403 FORBIDDEN!
    const forgedCeRes = await diaryCleanupPost(
      new Request(`${origin}/api/schedules/diary-cleanup`, {
        method: 'POST',
        headers: {
          'ce-specversion': '1.0',
          'ce-type': 'com.vercel.schedule.v1beta',
          'ce-source': '//vercel.com/schedules/diary-cleanup',
          'ce-id': 'forged-event-id-123',
        },
      }),
    );
    expect(forgedCeRes.status).toBe(403);
    expect(cleanupSpy).not.toHaveBeenCalled();

    // 3. Configured CRON_SECRET with wrong Authorization header -> 403 FORBIDDEN.
    process.env.CRON_SECRET = 'super-secret-cron-token-for-testing-only';
    const wrongBearerRes = await diaryCleanupPost(
      new Request(`${origin}/api/schedules/diary-cleanup`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer wrong-secret-value-for-testing-only',
        },
      }),
    );
    expect(wrongBearerRes.status).toBe(403);
    expect(cleanupSpy).not.toHaveBeenCalled();

    // 4. Valid CRON_SECRET but missing CloudEvent headers -> rejected by @vercel/schedules (non-2xx, 400).
    const invalidScheduleRes = await diaryCleanupPost(
      new Request(`${origin}/api/schedules/diary-cleanup`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer super-secret-cron-token-for-testing-only',
        },
      }),
    );
    expect(invalidScheduleRes.status).toBeGreaterThanOrEqual(400);
    expect(cleanupSpy).not.toHaveBeenCalled();
  });

  it('protects /diary in proxy and applies no-store on /api/v1/diary/* and /api/schedules/*', () => {
    const origin = getTestOrigin();

    // Unauthenticated /diary redirects to /login?next=%2Fdiary and includes worker-src CSP
    const diaryPageRes = proxy(new NextRequest(`${origin}/diary`));
    expect(diaryPageRes.status).toBe(307);
    expect(diaryPageRes.headers.get('location')).toContain('/login?next=%2Fdiary');
    expect(diaryPageRes.headers.get('Content-Security-Policy')).toContain(
      "worker-src 'self' blob:",
    );

    // /api/v1/diary/* sets no-store + strict API default-src 'none' CSP
    const apiRes = proxy(new NextRequest(`${origin}/api/v1/diary/today`));
    expect(apiRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
    expect(apiRes.headers.get('Content-Security-Policy')).toContain("default-src 'none'");

    // /api/schedules/* sets no-store
    const schedRes = proxy(new NextRequest(`${origin}/api/schedules/diary-cleanup`));
    expect(schedRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
  });

  it('redacts Diary ciphertext, thumbhash, and file key fields in both Pino logs and Sentry scrubbing', () => {
    const lines: string[] = [];
    const destination = new Writable({
      write(chunk, _enc, cb) {
        lines.push(chunk.toString('utf8'));
        cb();
      },
    });
    const testLogger = createLogger({ level: 'info', pretty: false, destination });
    testLogger.info(
      {
        diaryCiphertext: 'TOP_SECRET_DIARY_CIPHERTEXT',
        contentPayload: 'TOP_SECRET_PLAINTEXT_PAYLOAD',
        thumbhash: 'TOP_SECRET_THUMBHASH_B64',
        fileKey: 'TOP_SECRET_FILE_KEY',
        fileIv: 'TOP_SECRET_FILE_IV',
        ciphertext: 'TOP_SECRET_RAW_CT',
      },
      'diary redaction check',
    );
    const joinedLog = lines.join('\n');
    expect(joinedLog).not.toContain('TOP_SECRET_DIARY_CIPHERTEXT');
    expect(joinedLog).not.toContain('TOP_SECRET_PLAINTEXT_PAYLOAD');
    expect(joinedLog).not.toContain('TOP_SECRET_THUMBHASH_B64');
    expect(joinedLog).not.toContain('TOP_SECRET_FILE_KEY');
    expect(joinedLog).not.toContain('TOP_SECRET_FILE_IV');
    expect(joinedLog).not.toContain('TOP_SECRET_RAW_CT');

    const scrubbed = scrubSentryEvent({
      message:
        'Failed with {"diaryCiphertext":"SECRET_A","thumbhash":"SECRET_B","contentPayload":"SECRET_C"}',
      extra: {
        diaryCiphertext: 'SECRET_D',
        contentPayload: 'SECRET_E',
        thumbhash: 'SECRET_F',
        fileKey: 'SECRET_G',
        fileIv: 'SECRET_H',
      },
    } as unknown as ErrorEvent);

    const serialized = JSON.stringify(scrubbed);
    for (const secret of [
      'SECRET_A',
      'SECRET_B',
      'SECRET_C',
      'SECRET_D',
      'SECRET_E',
      'SECRET_F',
      'SECRET_G',
      'SECRET_H',
    ]) {
      expect(serialized).not.toContain(secret);
    }
  });
});
