import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { generatePublicId, generateUuidV7 } from '@/core/crypto/id';
import type {
  DiaryCryptoHeaderRecord,
  DiaryEntryRow,
  DiaryImageRow,
  DiaryStorageDeletionRow,
} from '@/core/db/schema';
import { RateLimiter } from '@/core/redis/rate-limiter';
import type { RedisClient } from '@/core/redis/types';
import type { AuditLogService } from '@/core/security/audit-log.service';
import { InMemoryMediaStorageAdapter } from '@/core/storage/in-memory-adapter';
import type { AuthenticatedPrincipal } from '@/modules/auth/auth.policy';
import { DiaryDomainError } from '@/modules/diary/diary.errors';
import type {
  DiaryEntryWithImagesRecord,
  DiaryRepositoryLike,
} from '@/modules/diary/diary.repository';
import { DiaryService } from '@/modules/diary/diary.service';

// Minimal in-memory Redis client for RateLimiter unit tests (always allows unless quota exceeded).
function createAllowAllRateLimiter(): RateLimiter {
  const fakeRedis = {
    provider: 'local',
    ping: async () => 'PONG',
    get: async () => null,
    set: async () => 'OK',
    del: async () => 0,
    incr: async () => 1,
    expire: async () => 1,
    ttl: async () => -1,
    eval: async () => [1, 100, 60_000],
    close: async () => undefined,
  } as unknown as RedisClient;
  return new RateLimiter(fakeRedis);
}

function makePrincipal(
  overrides: { id?: string; publicId?: string; timezone?: string | null } = {},
): AuthenticatedPrincipal {
  const id = overrides.id ?? generateUuidV7();
  const publicId = overrides.publicId ?? generatePublicId();
  return {
    user: {
      id,
      publicId,
      username: 'user_' + publicId.slice(0, 6),
      handle: 'user_' + publicId.slice(0, 6),
      handleNormalized: 'user_' + publicId.slice(0, 6),
      fullName: 'Test User',
      bio: '',
      avatarUrl: null,
      avatarStorageKey: null,
      isPrivate: false,
      showActiveStatus: true,
      showReadReceipts: true,
      followersCount: 0,
      followingCount: 0,
      handleChangedAt: null,
      timezone: overrides.timezone ?? null,
      timezoneChangedAt: null,
      gender: 'other',
      dateOfBirth: '1998-01-01',
      status: 'active',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      deletedAt: null,
    },
    session: {
      id: generateUuidV7(),
      publicId: generatePublicId(),
      userId: id,
      familyId: generateUuidV7(),
      refreshTokenHash: 'a'.repeat(64),
      deviceInfo: 'Vitest',
      ipAddress: '127.0.0.1',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      lastUsedAt: new Date('2026-01-01T00:00:00.000Z'),
      expiresAt: new Date('2027-01-01T00:00:00.000Z'),
      revokedAt: null,
      revokeReason: null,
    },
  };
}

function makeCryptoHeader(): DiaryCryptoHeaderRecord {
  const jwk = {
    kty: 'EC' as const,
    crv: 'P-256' as const,
    x: 'A'.repeat(43),
    y: 'B'.repeat(43),
    ext: true,
  };
  return {
    v: 1,
    alg: 'ECDH-P256-HKDF-AES256GCM',
    iv: 'C'.repeat(16),
    senderDevicePublicId: generatePublicId(),
    senderKeyFingerprint: 'a'.repeat(64),
    senderSigningPublicKeyJwk: jwk,
    signature: 'D'.repeat(86),
    wrappedKeys: {
      ['a'.repeat(64)]: {
        ephemeralPublicKeyJwk: jwk,
        iv: 'E'.repeat(16),
        wrappedKey: 'F'.repeat(64),
      },
    },
  };
}

class InMemoryDiaryRepository implements DiaryRepositoryLike {
  public readonly userTimezones = new Map<
    string,
    { timezone: string | null; timezoneChangedAt: Date | null }
  >();
  public readonly entries = new Map<string, DiaryEntryRow>();
  public readonly images = new Map<string, DiaryImageRow>();
  public readonly outbox = new Map<string, DiaryStorageDeletionRow>();

  async runInRlsTx<T>(_actorUserId: string, callback: (tx: unknown) => Promise<T>): Promise<T> {
    return callback({});
  }

  async getUserTimezone(userId: string) {
    return this.userTimezones.get(userId) ?? { timezone: null, timezoneChangedAt: null };
  }

  async setUserTimezone(input: {
    readonly userId: string;
    readonly timezone: string;
    readonly timezoneChangedAt: Date | null;
    readonly onlyIfNull?: boolean;
  }) {
    const current = this.userTimezones.get(input.userId) ?? {
      timezone: null,
      timezoneChangedAt: null,
    };
    if (input.onlyIfNull && current.timezone !== null) {
      return {
        updated: false,
        timezone: current.timezone,
        timezoneChangedAt: current.timezoneChangedAt,
      };
    }
    const next = { timezone: input.timezone, timezoneChangedAt: input.timezoneChangedAt };
    this.userTimezones.set(input.userId, next);
    return { updated: true, ...next };
  }

  private attachImages(entry: DiaryEntryRow): DiaryEntryWithImagesRecord {
    const imgs = Array.from(this.images.values())
      .filter((img) => img.entryId === entry.id && img.status === 'committed')
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
    return { entry, images: imgs };
  }

  async findEntryByDateForUser(userId: string, entryDate: string) {
    for (const entry of this.entries.values()) {
      if (entry.userId === userId && entry.entryDate === entryDate) {
        return this.attachImages(entry);
      }
    }
    return null;
  }

  async findEntryByPublicIdForUser(userId: string, entryPublicId: string) {
    for (const entry of this.entries.values()) {
      if (entry.userId === userId && entry.publicId === entryPublicId) {
        return this.attachImages(entry);
      }
    }
    return null;
  }

  async lockEntryByPublicIdForUser(userId: string, entryPublicId: string) {
    for (const entry of this.entries.values()) {
      if (entry.userId === userId && entry.publicId === entryPublicId) {
        return entry;
      }
    }
    return null;
  }

  async findEarliestEntryDateForUser(userId: string) {
    let earliest: string | null = null;
    for (const entry of this.entries.values()) {
      if (entry.userId === userId && (earliest === null || entry.entryDate < earliest)) {
        earliest = entry.entryDate;
      }
    }
    return earliest;
  }

  async listCalendarDaysForMonth(userId: string, startDate: string, endDate: string) {
    return Array.from(this.entries.values())
      .filter((e) => e.userId === userId && e.entryDate >= startDate && e.entryDate <= endDate)
      .sort((a, b) => a.entryDate.localeCompare(b.entryDate))
      .map((e) => ({
        entryDate: e.entryDate,
        publicId: e.publicId,
        imageCount: e.imageCount,
        editableUntil: e.editableUntil,
      }));
  }

  async listEntriesCursor(input: {
    readonly userId: string;
    readonly limit: number;
    readonly cursor?: { readonly entryDate: string; readonly entryPublicId: string } | null;
    readonly monthRange?: { readonly startDate: string; readonly endDate: string } | null;
    readonly includeImages: boolean;
  }) {
    let rows = Array.from(this.entries.values()).filter((e) => e.userId === input.userId);
    if (input.monthRange) {
      rows = rows.filter(
        (e) =>
          e.entryDate >= input.monthRange!.startDate && e.entryDate <= input.monthRange!.endDate,
      );
    }
    rows.sort((a, b) => {
      const cmp = b.entryDate.localeCompare(a.entryDate);
      return cmp !== 0 ? cmp : b.id.localeCompare(a.id);
    });
    if (input.cursor) {
      const cursorRow = Array.from(this.entries.values()).find(
        (e) => e.userId === input.userId && e.publicId === input.cursor!.entryPublicId,
      );
      if (cursorRow) {
        rows = rows.filter(
          (e) =>
            e.entryDate < cursorRow.entryDate ||
            (e.entryDate === cursorRow.entryDate && e.id < cursorRow.id),
        );
      }
    }
    const sliced = rows.slice(0, input.limit + 1);
    return sliced.map((entry) =>
      input.includeImages ? this.attachImages(entry) : { entry, images: [] },
    );
  }

  async insertEntry(
    input: Omit<DiaryEntryRow, 'createdAt' | 'updatedAt'> & { readonly now: Date },
  ) {
    for (const existing of this.entries.values()) {
      if (existing.userId === input.userId && existing.entryDate === input.entryDate) {
        const err = new Error(
          'duplicate key value violates unique constraint "uq_diary_entries_user_date"',
        ) as Error & {
          code?: string;
          constraint?: string;
        };
        err.code = '23505';
        err.constraint = 'uq_diary_entries_user_date';
        throw err;
      }
      if (existing.publicId === input.publicId) {
        const err = new Error('duplicate public_id') as Error & {
          code?: string;
          constraint?: string;
        };
        err.code = '23505';
        err.constraint = 'diary_entries_public_id_unique';
        throw err;
      }
    }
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
    this.entries.set(row.id, row);
    return row;
  }

  async updateEntryContent(input: {
    readonly entryId: string;
    readonly userId: string;
    readonly expectedVersion: number;
    readonly ciphertext: string;
    readonly cryptoHeader: DiaryCryptoHeaderRecord;
    readonly imageCount: number;
    readonly now: Date;
  }) {
    const existing = this.entries.get(input.entryId);
    if (
      !existing ||
      existing.userId !== input.userId ||
      existing.version !== input.expectedVersion
    ) {
      return null;
    }
    const updated: DiaryEntryRow = {
      ...existing,
      ciphertext: input.ciphertext,
      cryptoHeader: input.cryptoHeader,
      imageCount: input.imageCount,
      version: existing.version + 1,
      updatedAt: input.now,
    };
    this.entries.set(updated.id, updated);
    return updated;
  }

  async deleteEntryById(entryId: string, userId: string) {
    const existing = this.entries.get(entryId);
    if (!existing || existing.userId !== userId) {
      return false;
    }
    this.entries.delete(entryId);
    for (const [imgId, img] of this.images.entries()) {
      if (img.entryId === entryId) {
        this.images.delete(imgId);
      }
    }
    return true;
  }

  async countPendingImagesForUser(userId: string) {
    return Array.from(this.images.values()).filter(
      (img) => img.userId === userId && img.status === 'pending',
    ).length;
  }

  async insertPendingImage(
    input: Omit<DiaryImageRow, 'entryId' | 'displayOrder' | 'status' | 'createdAt'> & {
      readonly now: Date;
    },
  ) {
    for (const img of this.images.values()) {
      if (img.publicId === input.publicId) {
        const err = new Error('duplicate image public_id') as Error & {
          code?: string;
          constraint?: string;
        };
        err.code = '23505';
        err.constraint = 'diary_images_public_id_unique';
        throw err;
      }
    }
    const row: DiaryImageRow = {
      id: input.id,
      publicId: input.publicId,
      entryId: null,
      userId: input.userId,
      storageKey: input.storageKey,
      storageUrl: input.storageUrl,
      ciphertextSizeBytes: input.ciphertextSizeBytes,
      ciphertextSha256: input.ciphertextSha256,
      width: input.width,
      height: input.height,
      displayOrder: null,
      status: 'pending',
      createdAt: input.now,
    };
    this.images.set(row.id, row);
    return row;
  }

  async findImageByPublicIdForUser(userId: string, imagePublicId: string) {
    for (const img of this.images.values()) {
      if (img.userId === userId && img.publicId === imagePublicId) {
        return img;
      }
    }
    return null;
  }

  async listImagesByPublicIdsForUser(userId: string, publicIds: readonly string[]) {
    const wanted = new Set(publicIds);
    return Array.from(this.images.values()).filter(
      (img) => img.userId === userId && wanted.has(img.publicId),
    );
  }

  async listCommittedImagesForEntry(entryId: string) {
    return Array.from(this.images.values())
      .filter((img) => img.entryId === entryId && img.status === 'committed')
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  }

  async deleteImagesByIds(imageIds: readonly string[]) {
    for (const id of imageIds) {
      this.images.delete(id);
    }
  }

  async commitAndOrderImagesForEntry(input: {
    readonly entryId: string;
    readonly items: readonly {
      readonly imageId: string;
      readonly displayOrder: number;
      readonly storageUrl?: string | null;
    }[];
  }) {
    if (input.items.length > 6) {
      throw new Error('chk_diary_images_status_binding');
    }
    const seenOrders = new Set<number>();
    const result: DiaryImageRow[] = [];
    for (const item of input.items) {
      if (item.displayOrder < 0 || item.displayOrder > 5 || seenOrders.has(item.displayOrder)) {
        throw new Error('uq_diary_images_entry_slot');
      }
      seenOrders.add(item.displayOrder);
      const img = this.images.get(item.imageId);
      if (!img) {
        throw new Error('missing image');
      }
      const updated: DiaryImageRow = {
        ...img,
        entryId: input.entryId,
        displayOrder: item.displayOrder,
        status: 'committed',
        storageUrl: item.storageUrl !== undefined ? item.storageUrl : img.storageUrl,
      };
      this.images.set(img.id, updated);
      result.push(updated);
    }
    return result.sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  }

  async enqueueStorageDeletions(
    items: readonly {
      readonly id: string;
      readonly userId: string | null;
      readonly storageKey: string;
      readonly storageUrl: string | null;
      readonly now: Date;
    }[],
  ) {
    const rows: DiaryStorageDeletionRow[] = [];
    for (const item of items) {
      const row: DiaryStorageDeletionRow = {
        id: item.id,
        userId: item.userId,
        storageKey: item.storageKey,
        storageUrl: item.storageUrl,
        attempts: 0,
        nextAttemptAt: item.now,
        lastError: null,
        createdAt: item.now,
      };
      this.outbox.set(row.id, row);
      rows.push(row);
    }
    return rows;
  }

  async listExpiredPendingImagesForUser(userId: string, cutoff: Date, limit: number) {
    return Array.from(this.images.values())
      .filter((img) => img.userId === userId && img.status === 'pending' && img.createdAt < cutoff)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .slice(0, limit);
  }

  async deletePendingImageForUser(imageId: string, userId: string) {
    const img = this.images.get(imageId);
    if (img && img.userId === userId && img.status === 'pending') {
      this.images.delete(imageId);
      return true;
    }
    return false;
  }

  async listDueStorageDeletionsForUser(
    userId: string,
    now: Date,
    maxAttempts: number,
    limit: number,
  ) {
    return Array.from(this.outbox.values())
      .filter(
        (row) => row.userId === userId && row.nextAttemptAt <= now && row.attempts < maxAttempts,
      )
      .slice(0, limit);
  }

  async completeStorageDeletionForUser(id: string, userId: string) {
    const row = this.outbox.get(id);
    if (row && row.userId === userId) {
      this.outbox.delete(id);
    }
  }

  async failStorageDeletionForUser(
    id: string,
    userId: string,
    nextAttemptAt: Date,
    lastError: string,
  ) {
    const row = this.outbox.get(id);
    if (row && row.userId === userId) {
      this.outbox.set(id, {
        ...row,
        attempts: Math.min(10, row.attempts + 1),
        nextAttemptAt,
        lastError: lastError.slice(0, 256),
      });
    }
  }

  async listExpiredPendingImagesSystem(cutoff: Date, limit: number) {
    return Array.from(this.images.values())
      .filter((img) => img.status === 'pending' && img.createdAt < cutoff)
      .slice(0, limit)
      .map((img) => ({ id: img.id, storageKey: img.storageKey, storageUrl: img.storageUrl }));
  }

  async deletePendingImageSystem(id: string) {
    const img = this.images.get(id);
    if (img && img.status === 'pending') {
      this.images.delete(id);
      return true;
    }
    return false;
  }

  async listDueStorageDeletionsSystem(now: Date, maxAttempts: number, limit: number) {
    return Array.from(this.outbox.values())
      .filter((row) => row.nextAttemptAt <= now && row.attempts < maxAttempts)
      .slice(0, limit)
      .map((row) => ({
        id: row.id,
        storageKey: row.storageKey,
        storageUrl: row.storageUrl,
        attempts: row.attempts,
      }));
  }

  async completeStorageDeletionSystem(id: string) {
    return this.outbox.delete(id);
  }

  async failStorageDeletionSystem(id: string, nextAttemptAt: Date, lastError: string) {
    const row = this.outbox.get(id);
    if (!row) {
      return false;
    }
    this.outbox.set(id, {
      ...row,
      attempts: Math.min(10, row.attempts + 1),
      nextAttemptAt,
      lastError: lastError.slice(0, 256),
    });
    return true;
  }
}

describe('Unit DiaryService — Timezone Cooldown, Anytime Editing, Calendar Bounds, OCC, Photo Swap & Zero-Orphan Outbox', () => {
  function setup(initialIso = '2026-12-03T10:00:00.000Z') {
    let currentTime = new Date(initialIso);
    const repo = new InMemoryDiaryRepository();
    const storage = new InMemoryMediaStorageAdapter();
    const auditRecords: Array<{ action: string; metadata?: Record<string, unknown> }> = [];
    const audit = {
      record: async (input: { action: string; metadata?: Record<string, unknown> }) => {
        auditRecords.push({ action: input.action, metadata: input.metadata });
        return { id: generateUuidV7() };
      },
    } as unknown as AuditLogService;

    const service = new DiaryService({
      repository: repo,
      storageProvider: () => storage,
      rateLimiter: createAllowAllRateLimiter(),
      auditLogService: audit,
      now: () => new Date(currentTime.getTime()),
      bootstrapFingerprintResolver: async () => 'f'.repeat(64),
    });

    return {
      service,
      repo,
      storage,
      auditRecords,
      setTime: (iso: string) => {
        currentTime = new Date(iso);
      },
    };
  }

  async function uploadPhoto(
    service: DiaryService,
    principal: AuthenticatedPrincipal,
    payloadText: string,
    entryPublicId?: string,
  ) {
    const bytes = Buffer.from(payloadText, 'utf8');
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const imagePublicId = generatePublicId();
    const grant = await service.createImageUploadToken(principal, {
      imagePublicId,
      ciphertextSizeBytes: bytes.byteLength,
      ciphertextSha256: sha256,
      width: 1200,
      height: 800,
      ...(entryPublicId ? { entryPublicId } : {}),
    });
    await service.uploadLocalEncryptedImage(
      principal,
      imagePublicId,
      bytes,
      'application/octet-stream',
    );
    return { imagePublicId, storageKey: grant.pathname, bytes, sha256 };
  }

  it('auto-initializes timezone once without burning cooldown, then enforces 24h cooldown on manual updates', async () => {
    const { service, auditRecords, setTime } = setup('2026-12-03T10:00:00.000Z');
    const userA = makePrincipal();

    const init = await service.updateOwnTimezone(userA, {
      timezone: 'Asia/Ho_Chi_Minh',
      mode: 'init',
    });
    expect(init.timezone).toBe('Asia/Ho_Chi_Minh');
    expect(init.timezoneChangedAt).toBeNull();

    // Second init must be a no-op and must not overwrite existing timezone.
    const secondInit = await service.updateOwnTimezone(userA, {
      timezone: 'Pacific/Niue',
      mode: 'init',
    });
    expect(secondInit.timezone).toBe('Asia/Ho_Chi_Minh');

    // First manual update succeeds immediately and writes audit log.
    const manual1 = await service.updateOwnTimezone(userA, {
      timezone: 'America/New_York',
      mode: 'manual',
    });
    expect(manual1.timezone).toBe('America/New_York');
    expect(manual1.timezoneChangedAt).not.toBeNull();
    expect(auditRecords.some((r) => r.action === 'TIMEZONE_UPDATED')).toBe(true);

    // Manual update 2 hours later is blocked with 429 DIARY_TIMEZONE_COOLDOWN.
    setTime('2026-12-03T12:00:00.000Z');
    await expect(
      service.updateOwnTimezone(userA, { timezone: 'Asia/Ho_Chi_Minh', mode: 'manual' }),
    ).rejects.toMatchObject({ status: 429, code: 'DIARY_TIMEZONE_COOLDOWN' });

    // After 24h + 1s, manual update succeeds again.
    setTime('2026-12-04T10:00:01.000Z');
    const manual2 = await service.updateOwnTimezone(userA, {
      timezone: 'Asia/Ho_Chi_Minh',
      mode: 'manual',
    });
    expect(manual2.timezone).toBe('Asia/Ho_Chi_Minh');
  });

  it('enforces 1 entry/day, allows uploading replacement photo on 6-photo entry, reorders & enqueues removed blob, enforces OCC ETag, tracks earliestEntryDate & allows editing past entries anytime', async () => {
    // 2026-12-03 16:59:50 UTC == 2026-12-03 23:59:50 ICT (10 seconds before midnight!)
    const { service, storage, setTime } = setup('2026-12-03T16:59:50.000Z');
    const userA = makePrincipal();
    await service.updateOwnTimezone(userA, { timezone: 'Asia/Ho_Chi_Minh', mode: 'init' });

    // Before any entry exists, earliestEntryDate is null in both /today and /calendar.
    const emptyToday = await service.getTodayState(userA);
    expect(emptyToday.data.earliestEntryDate).toBeNull();
    const emptyCal = await service.getCalendarMonth(userA, { year: 2026, month: 12 });
    expect(emptyCal.earliestEntryDate).toBeNull();

    const uploaded6 = [];
    for (let i = 0; i < 6; i += 1) {
      uploaded6.push(await uploadPhoto(service, userA, `photo-ciphertext-${i}`));
    }

    const entryPublicId = generatePublicId();
    const created = await service.createEntry(userA, {
      entryPublicId,
      expectedEntryDate: '2026-12-03',
      ciphertext: 'A'.repeat(64),
      cryptoHeader: makeCryptoHeader(),
      imagePublicIds: uploaded6.map((u) => u.imagePublicId),
    });

    expect(created.entry.publicId).toBe(entryPublicId);
    expect('id' in created.entry).toBe(false);
    expect(created.entry.entryDate).toBe('2026-12-03');
    expect(created.entry.editableUntil).toBe('2026-12-03T16:59:59.999Z');
    expect(created.entry.isEditable).toBe(true);
    expect(created.entry.version).toBe(1);
    expect(created.entry.images.length).toBe(6);

    const afterCreateToday = await service.getTodayState(userA);
    expect(afterCreateToday.data.earliestEntryDate).toBe('2026-12-03');
    const afterCreateCal = await service.getCalendarMonth(userA, { year: 2026, month: 12 });
    expect(afterCreateCal.earliestEntryDate).toBe('2026-12-03');

    // Duplicate entry on the same day is rejected with 409 DIARY_ALREADY_EXISTS_TODAY.
    await expect(
      service.createEntry(userA, {
        entryPublicId: generatePublicId(),
        expectedEntryDate: '2026-12-03',
        ciphertext: 'B'.repeat(64),
        cryptoHeader: makeCryptoHeader(),
        imagePublicIds: [],
      }),
    ).rejects.toMatchObject({ status: 409, code: 'DIARY_ALREADY_EXISTS_TODAY' });

    // Replacing 1 photo on a 6-photo entry MUST allow minting upload-token before PATCH commits the swap!
    const replacementPhoto = await uploadPhoto(
      service,
      userA,
      'replacement-photo-7',
      entryPublicId,
    );

    // Same-day PATCH at 23:59:59.500 ICT: swap [0,1] -> [1,0], remove index 5, add replacementPhoto.
    setTime('2026-12-03T16:59:59.500Z');
    const nextOrderIds = [
      uploaded6[1]!.imagePublicId,
      uploaded6[0]!.imagePublicId,
      uploaded6[2]!.imagePublicId,
      uploaded6[3]!.imagePublicId,
      uploaded6[4]!.imagePublicId,
      replacementPhoto.imagePublicId,
    ];
    const updated = await service.updateEntry(
      userA,
      entryPublicId,
      {
        version: 1,
        ciphertext: 'C'.repeat(64),
        cryptoHeader: makeCryptoHeader(),
        imagePublicIds: nextOrderIds,
      },
      '"v1"',
    );
    expect(updated.entry.version).toBe(2);
    expect(updated.etag).toBe('"v2"');
    expect(updated.entry.images.map((img) => img.imagePublicId)).toEqual(nextOrderIds);
    // Removed photo #5 was purged immediately from storage, kept photos remain.
    expect(storage.has(uploaded6[5]!.storageKey)).toBe(false);
    expect(storage.has(replacementPhoto.storageKey)).toBe(true);

    // Stale version OCC conflict returns 409 DIARY_VERSION_CONFLICT + ETag: "v2".
    await expect(
      service.updateEntry(
        userA,
        entryPublicId,
        {
          version: 1,
          ciphertext: 'D'.repeat(64),
          cryptoHeader: makeCryptoHeader(),
          imagePublicIds: nextOrderIds,
        },
        '"v1"',
      ),
    ).rejects.toMatchObject({
      status: 409,
      code: 'DIARY_VERSION_CONFLICT',
      etag: '"v2"',
    });

    // Cross midnight by 1ms (2026-12-03T17:00:00.000Z == 2026-12-04 00:00:00.000 ICT):
    // 1) Creating a new entry bound to yesterday's stale expectedEntryDate STILL rejects with 403 DIARY_ENTRY_LOCKED.
    setTime('2026-12-03T17:00:00.000Z');
    await expect(
      service.createEntry(userA, {
        entryPublicId: generatePublicId(),
        expectedEntryDate: '2026-12-03',
        ciphertext: 'Z'.repeat(64),
        cryptoHeader: makeCryptoHeader(),
        imagePublicIds: [],
      }),
    ).rejects.toMatchObject({ status: 403, code: 'DIARY_ENTRY_LOCKED' });

    // 2) Past-day entries remain editable anytime (both uploading replacement photos and PATCH).
    const pastReplacementPhoto = await uploadPhoto(
      service,
      userA,
      'past-day-replacement-photo-8',
      entryPublicId,
    );
    const pastUpdatedOrder = [...nextOrderIds.slice(0, 5), pastReplacementPhoto.imagePublicId];
    const editedPast = await service.updateEntry(
      userA,
      entryPublicId,
      {
        version: 2,
        ciphertext: 'E'.repeat(64),
        cryptoHeader: makeCryptoHeader(),
        imagePublicIds: pastUpdatedOrder,
      },
      '"v2"',
    );
    expect(editedPast.entry.version).toBe(3);
    expect(editedPast.etag).toBe('"v3"');
    expect(editedPast.entry.isEditable).toBe(true);
    expect(storage.has(replacementPhoto.storageKey)).toBe(false);
    expect(storage.has(pastReplacementPhoto.storageKey)).toBe(true);

    // Creating a second entry on 2026-12-04 keeps earliestEntryDate at 2026-12-03.
    const day2PublicId = generatePublicId();
    await service.createEntry(userA, {
      entryPublicId: day2PublicId,
      expectedEntryDate: '2026-12-04',
      ciphertext: 'F'.repeat(64),
      cryptoHeader: makeCryptoHeader(),
      imagePublicIds: [],
    });
    expect((await service.getTodayState(userA)).data.earliestEntryDate).toBe('2026-12-03');

    // Cross-account BOLA returns uniform 404 NOT_FOUND on read/update/delete/download/upload-token.
    const userB = makePrincipal();
    await expect(service.getEntry(userB, entryPublicId)).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
    await expect(
      service.updateEntry(
        userB,
        entryPublicId,
        {
          version: 3,
          ciphertext: 'X'.repeat(64),
          cryptoHeader: makeCryptoHeader(),
          imagePublicIds: [],
        },
        '"v3"',
      ),
    ).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
    await expect(service.deleteEntry(userB, entryPublicId)).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
    await expect(
      service.getImageDownload(userB, pastReplacementPhoto.imagePublicId, {}),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });

    // Deleting the oldest entry updates earliestEntryDate to 2026-12-04 and cleans up all storage blobs.
    await service.deleteEntry(userA, entryPublicId);
    expect(storage.has(pastReplacementPhoto.storageKey)).toBe(false);
    expect(storage.has(uploaded6[0]!.storageKey)).toBe(false);
    expect(
      (await service.getCalendarMonth(userA, { year: 2026, month: 12 })).earliestEntryDate,
    ).toBe('2026-12-04');

    // Deleting the last remaining entry resets earliestEntryDate back to null.
    await service.deleteEntry(userA, day2PublicId);
    expect((await service.getTodayState(userA)).data.earliestEntryDate).toBeNull();
  });

  it('frees today slot on delete, retries failed outbox deletes, and purges stale pending uploads > 2h', async () => {
    const { service, repo, storage, setTime } = setup('2026-12-03T08:00:00.000Z');
    const userA = makePrincipal();
    await service.updateOwnTimezone(userA, { timezone: 'Asia/Ho_Chi_Minh', mode: 'init' });

    const photo1 = await uploadPhoto(service, userA, 'today-photo-1');
    const orphanPending = await uploadPhoto(service, userA, 'abandoned-pending-photo');

    const firstId = generatePublicId();
    await service.createEntry(userA, {
      entryPublicId: firstId,
      expectedEntryDate: '2026-12-03',
      ciphertext: 'A'.repeat(64),
      cryptoHeader: makeCryptoHeader(),
      imagePublicIds: [photo1.imagePublicId],
    });

    // Simulate transient blob delete failure during deleteEntry -> outbox keeps row for retry!
    storage.failDeleteOnceWithError = new Error('Transient blob timeout');
    await service.deleteEntry(userA, firstId);
    expect(storage.has(photo1.storageKey)).toBe(true);
    expect(repo.outbox.size).toBe(1);

    // Today's slot is immediately freed so user can write a fresh entry for today!
    const secondId = generatePublicId();
    const recreated = await service.createEntry(userA, {
      entryPublicId: secondId,
      expectedEntryDate: '2026-12-03',
      ciphertext: 'B'.repeat(64),
      cryptoHeader: makeCryptoHeader(),
      imagePublicIds: [],
    });
    expect(recreated.entry.publicId).toBe(secondId);

    // Advance 3 hours: runMaintenanceCleanup() drains failed outbox row AND purges >2h orphan pending photo!
    setTime('2026-12-03T11:00:00.000Z');
    const stats = await service.runMaintenanceCleanup();
    expect(stats.deletedOutboxCount).toBe(1);
    expect(stats.deletedOrphanPendingCount).toBe(1);
    expect(storage.has(photo1.storageKey)).toBe(false);
    expect(storage.has(orphanPending.storageKey)).toBe(false);
    expect(repo.outbox.size).toBe(0);
    expect(DiaryDomainError).toBeDefined();
  });

  it('returns 409 DIARY_VERSION_CONFLICT (with ETag) before verifying missing/removed images even after midnight', async () => {
    const { service, setTime } = setup('2026-12-03T10:00:00.000Z');
    const userA = makePrincipal();
    await service.updateOwnTimezone(userA, { timezone: 'Asia/Ho_Chi_Minh', mode: 'init' });

    const photo1 = await uploadPhoto(service, userA, 'img-tab-a');
    const entryPublicId = generatePublicId();
    await service.createEntry(userA, {
      entryPublicId,
      expectedEntryDate: '2026-12-03',
      ciphertext: 'A'.repeat(64),
      cryptoHeader: makeCryptoHeader(),
      imagePublicIds: [photo1.imagePublicId],
    });

    // Tab B updates to v2 and removes photo1 (deleting its row/blob).
    const v2 = await service.updateEntry(
      userA,
      entryPublicId,
      {
        version: 1,
        ciphertext: 'B'.repeat(64),
        cryptoHeader: makeCryptoHeader(),
        imagePublicIds: [],
      },
      '"v1"',
    );
    expect(v2.entry.version).toBe(2);

    // Stale Tab A submits PATCH with If-Match: "v1" still referencing deleted photo1 -> MUST get 409 + ETag "v2" (not 400)!
    await expect(
      service.updateEntry(
        userA,
        entryPublicId,
        {
          version: 1,
          ciphertext: 'C'.repeat(64),
          cryptoHeader: makeCryptoHeader(),
          imagePublicIds: [photo1.imagePublicId],
        },
        '"v1"',
      ),
    ).rejects.toMatchObject({
      status: 409,
      code: 'DIARY_VERSION_CONFLICT',
      etag: '"v2"',
    });

    // Advance past midnight: stale If-Match still gets 409 before validating images, while a valid version
    // referencing an unready/missing image gets 400 VALIDATION_ERROR (since past entries stay editable).
    setTime('2026-12-03T17:00:00.000Z');
    await expect(
      service.updateEntry(
        userA,
        entryPublicId,
        {
          version: 1,
          ciphertext: 'D'.repeat(64),
          cryptoHeader: makeCryptoHeader(),
          imagePublicIds: [generatePublicId()],
        },
        '"v1"',
      ),
    ).rejects.toMatchObject({
      status: 409,
      code: 'DIARY_VERSION_CONFLICT',
      etag: '"v2"',
    });

    await expect(
      service.updateEntry(
        userA,
        entryPublicId,
        {
          version: 2,
          ciphertext: 'E'.repeat(64),
          cryptoHeader: makeCryptoHeader(),
          imagePublicIds: [generatePublicId()],
        },
        '"v2"',
      ),
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  });
});
