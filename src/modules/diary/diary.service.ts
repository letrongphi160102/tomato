import 'server-only';

import { createHash } from 'node:crypto';

import { generateUuidV7 } from '@/core/crypto/id';
import { isPostgresUniqueViolation } from '@/core/db/errors';
import type {
  DiaryCryptoHeaderRecord,
  DiaryImageRow,
  DiaryStorageDeletionRow,
} from '@/core/db/schema';
import { logger } from '@/core/logger';
import {
  DIARY_RATE_LIMITS,
  getRateLimiter,
  type RateLimitRule,
  type RateLimiter,
} from '@/core/redis';
import { getAuditLogService, type AuditLogService } from '@/core/security/audit-log.service';
import type { RequestClientContext } from '@/core/security/client-context';
import { formatZodErrorDetails } from '@/core/security/http-response';
import {
  generateDiaryMediaStorageKey,
  getMediaStorageProvider,
  type MediaStorageProvider,
} from '@/core/storage';
import type { AuthenticatedPrincipal } from '@/modules/auth/auth.policy';
import { deriveUserBootstrapKeyPairBundle } from '@/modules/chat/e2ee-bootstrap';
import {
  DEFAULT_DIARY_TIMEZONE,
  TIMEZONE_CHANGE_COOLDOWN_MS,
  getDiaryDayWindow,
} from '@/modules/diary/diary-time';
import { DiaryDomainError } from '@/modules/diary/diary.errors';
import { DIARY_MESSAGES } from '@/modules/diary/diary.messages';
import { assertDiaryAuthorized } from '@/modules/diary/diary.policy';
import {
  DiaryRepository,
  type DiaryEntryWithImagesRecord,
  type DiaryRepositoryLike,
} from '@/modules/diary/diary.repository';
import {
  DIARY_LAZY_GC_BATCH_LIMIT,
  DIARY_MAINTENANCE_BATCH_LIMIT,
  DIARY_OUTBOX_MAX_ATTEMPTS,
  DIARY_PENDING_IMAGE_ORPHAN_EXPIRY_MS,
  DIARY_UPLOAD_TOKEN_TTL_MS,
  MAX_ACTIVE_PENDING_DIARY_IMAGES_PER_USER,
  MAX_DIARY_IMAGES_PER_ENTRY,
  MAX_DIARY_IMAGE_CIPHERTEXT_BYTES,
  createDiaryEntryInputSchema,
  createDiaryImageUploadTokenInputSchema,
  decodeDiaryCursor,
  diaryCalendarQuerySchema,
  diaryImageDownloadQuerySchema,
  diaryListEntriesQuerySchema,
  diaryPublicIdParamSchema,
  encodeDiaryCursor,
  formatDiaryVersionEtag,
  parseIfMatchVersionHeader,
  updateDiaryEntryInputSchema,
  updateUserTimezoneInputSchema,
} from '@/modules/diary/diary.schemas';

// ============================================================================
// Public DTOs (Strictly expose UUIDv4 publicId; NEVER expose internal UUIDv7 id)
// ============================================================================

export interface DiaryImageDto {
  readonly imagePublicId: string;
  readonly width: number;
  readonly height: number;
  readonly displayOrder: number;
  readonly ciphertextSizeBytes: number;
  readonly ciphertextSha256: string;
}

export interface DiaryEntryDto {
  readonly publicId: string;
  readonly entryDate: string;
  readonly tzIana: string;
  readonly editableUntil: string;
  readonly isEditable: boolean;
  readonly ciphertext: string;
  readonly cryptoHeader: DiaryCryptoHeaderRecord;
  readonly imageCount: number;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly images: readonly DiaryImageDto[];
}

export interface DiaryTodayStateDto {
  readonly serverNow: string;
  readonly timezone: string | null;
  readonly effectiveTimezone: string;
  readonly timezoneChangedAt: string | null;
  readonly canChangeTimezoneAt: string | null;
  readonly todayDate: string;
  readonly todayEditableUntil: string;
  readonly excludedBootstrapKeyFingerprint: string;
  readonly entry: DiaryEntryDto | null;
}

export interface DiaryTimezoneDto {
  readonly timezone: string | null;
  readonly effectiveTimezone: string;
  readonly timezoneChangedAt: string | null;
  readonly canChangeTimezoneAt: string | null;
}

export interface DiaryCalendarDayDto {
  readonly entryDate: string;
  readonly entryPublicId: string;
  readonly imageCount: number;
  readonly editableUntil: string;
}

export interface DiaryCalendarMonthDto {
  readonly year: number;
  readonly month: number;
  readonly days: readonly DiaryCalendarDayDto[];
}

export interface DiaryEntryListDto {
  readonly entries: readonly DiaryEntryDto[];
  readonly nextCursor: string | null;
}

export interface CreateDiaryImageUploadTokenResult {
  readonly imagePublicId: string;
  readonly uploadMode: 'vercel_blob' | 'direct';
  readonly pathname: string;
  readonly clientToken?: string;
  readonly uploadUrl?: string;
  readonly expiresAt: string;
  readonly maxBytes: number;
}

export interface DiaryImageDownloadGrantDto {
  readonly imagePublicId: string;
  readonly downloadUrl: string;
  readonly ciphertextSha256: string;
  readonly ciphertextSizeBytes: number;
  readonly width: number;
  readonly height: number;
}

export type GetDiaryImageDownloadResult =
  | {
      readonly kind: 'grant';
      readonly image: DiaryImageDownloadGrantDto;
    }
  | {
      readonly kind: 'binary';
      readonly body: Buffer;
      readonly contentType: string;
    };

export interface DiaryMaintenanceCleanupStats {
  readonly deletedOutboxCount: number;
  readonly failedOutboxCount: number;
  readonly deletedOrphanPendingCount: number;
  readonly failedOrphanPendingCount: number;
}

const OUTBOX_BACKOFF_MS = [
  5 * 60 * 1000,
  30 * 60 * 1000,
  2 * 60 * 60 * 1000,
  6 * 60 * 60 * 1000,
  24 * 60 * 60 * 1000,
] as const;

function computeNextOutboxAttempt(now: Date, currentAttempts: number): Date {
  const idx = Math.max(0, Math.min(OUTBOX_BACKOFF_MS.length - 1, currentAttempts));
  return new Date(now.getTime() + (OUTBOX_BACKOFF_MS[idx] ?? 24 * 60 * 60 * 1000));
}

function getMonthDateBounds(
  year: number,
  month: number,
): {
  readonly startDate: string;
  readonly endDate: string;
} {
  const paddedMonth = String(month).padStart(2, '0');
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startDate: `${String(year).padStart(4, '0')}-${paddedMonth}-01`,
    endDate: `${String(year).padStart(4, '0')}-${paddedMonth}-${String(lastDay).padStart(2, '0')}`,
  };
}

function toDiaryImageDto(row: DiaryImageRow): DiaryImageDto {
  return {
    imagePublicId: row.publicId,
    width: row.width,
    height: row.height,
    displayOrder: row.displayOrder ?? 0,
    ciphertextSizeBytes: row.ciphertextSizeBytes,
    ciphertextSha256: row.ciphertextSha256,
  };
}

function toDiaryEntryDto(record: DiaryEntryWithImagesRecord, now: Date): DiaryEntryDto {
  return {
    publicId: record.entry.publicId,
    entryDate: record.entry.entryDate,
    tzIana: record.entry.tzIana,
    editableUntil: record.entry.editableUntil.toISOString(),
    isEditable: now.getTime() <= record.entry.editableUntil.getTime(),
    ciphertext: record.entry.ciphertext,
    cryptoHeader: record.entry.cryptoHeader,
    imageCount: record.entry.imageCount,
    version: record.entry.version,
    createdAt: record.entry.createdAt.toISOString(),
    updatedAt: record.entry.updatedAt.toISOString(),
    images: record.images.map(toDiaryImageDto),
  };
}

export interface DiaryServiceOptions {
  readonly repository?: DiaryRepositoryLike;
  readonly storageProvider?: () => MediaStorageProvider;
  readonly rateLimiter?: RateLimiter;
  readonly auditLogService?: AuditLogService;
  readonly now?: () => Date;
  readonly bootstrapFingerprintResolver?: (userId: string) => Promise<string>;
}

export class DiaryService {
  private readonly repository: DiaryRepositoryLike;
  private readonly resolveStorage: () => MediaStorageProvider;
  private readonly resolveRateLimiter: () => RateLimiter;
  private readonly auditLogService: AuditLogService;
  private readonly now: () => Date;
  private readonly resolveBootstrapFingerprint: (userId: string) => Promise<string>;

  constructor(options: DiaryServiceOptions = {}) {
    this.repository = options.repository ?? new DiaryRepository();
    this.resolveStorage = options.storageProvider ?? (() => getMediaStorageProvider());
    this.resolveRateLimiter = options.rateLimiter
      ? () => options.rateLimiter!
      : () => getRateLimiter();
    this.auditLogService = options.auditLogService ?? getAuditLogService();
    this.now = options.now ?? (() => new Date());
    this.resolveBootstrapFingerprint =
      options.bootstrapFingerprintResolver ??
      (async (userId: string) => (await deriveUserBootstrapKeyPairBundle(userId)).keyFingerprint);
  }

  private async consumeRateLimitOrThrow(key: string, rule: RateLimitRule): Promise<void> {
    const result = await this.resolveRateLimiter().consume(key, rule);
    if (!result.allowed) {
      throw new DiaryDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: DIARY_MESSAGES.rateLimited(result.retryAfterSeconds),
        retryAfterSeconds: result.retryAfterSeconds,
      });
    }
  }

  private parsePublicIdOrNotFound(raw: string): string {
    const parsed = diaryPublicIdParamSchema.safeParse(raw);
    if (!parsed.success) {
      throw new DiaryDomainError({
        status: 404,
        code: 'NOT_FOUND',
        message: DIARY_MESSAGES.notFound,
      });
    }
    return parsed.data;
  }

  private resolveStorageTarget(
    storage: MediaStorageProvider,
    item: { readonly storageKey: string; readonly storageUrl: string | null },
  ): string {
    return storage.provider === 'vercel_blob'
      ? item.storageUrl?.trim() || item.storageKey
      : item.storageKey;
  }

  private async drainUserOutboxBestEffort(
    actorUserId: string,
    rows: readonly DiaryStorageDeletionRow[],
  ): Promise<void> {
    if (rows.length === 0) {
      return;
    }
    const storage = this.resolveStorage();
    const currentNow = this.now();

    await Promise.allSettled(
      rows.map(async (row) => {
        const target = this.resolveStorageTarget(storage, row);
        try {
          await storage.deleteObject(target);
          await this.repository.runInRlsTx(actorUserId, (tx) =>
            this.repository.completeStorageDeletionForUser(row.id, actorUserId, tx),
          );
        } catch (error) {
          const errorName = error instanceof Error ? error.name : 'StorageDeleteError';
          logger.warn(
            {
              component: 'diary-service',
              event: 'diary_outbox_delete_retry_scheduled',
              errorName,
            },
            'Không thể xóa tệp ảnh nhật ký ngay lập tức, sẽ thử lại sau',
          );
          await this.repository
            .runInRlsTx(actorUserId, (tx) =>
              this.repository.failStorageDeletionForUser(
                row.id,
                actorUserId,
                computeNextOutboxAttempt(currentNow, row.attempts),
                errorName,
                tx,
              ),
            )
            .catch(() => undefined);
        }
      }),
    );
  }

  private async runUserLazyGcBestEffort(actorUserId: string, currentNow: Date): Promise<void> {
    const storage = this.resolveStorage();
    const cutoff = new Date(currentNow.getTime() - DIARY_PENDING_IMAGE_ORPHAN_EXPIRY_MS);

    const { expiredPending, dueOutbox } = await this.repository.runInRlsTx(
      actorUserId,
      async (tx) => {
        const [pendingRows, outboxRows] = await Promise.all([
          this.repository.listExpiredPendingImagesForUser(
            actorUserId,
            cutoff,
            DIARY_LAZY_GC_BATCH_LIMIT,
            tx,
          ),
          this.repository.listDueStorageDeletionsForUser(
            actorUserId,
            currentNow,
            DIARY_OUTBOX_MAX_ATTEMPTS,
            DIARY_LAZY_GC_BATCH_LIMIT,
            tx,
          ),
        ]);
        return { expiredPending: pendingRows, dueOutbox: outboxRows };
      },
    );

    if (expiredPending.length > 0) {
      await Promise.allSettled(
        expiredPending.map(async (img) => {
          try {
            await storage.deleteObject(this.resolveStorageTarget(storage, img));
            await this.repository.runInRlsTx(actorUserId, (tx) =>
              this.repository.deletePendingImageForUser(img.id, actorUserId, tx),
            );
          } catch (error) {
            logger.warn(
              {
                component: 'diary-service',
                event: 'diary_lazy_pending_gc_failed',
                errorName: error instanceof Error ? error.name : 'UnknownError',
              },
              'Không thể dọn ảnh nhật ký chờ lưu quá hạn',
            );
          }
        }),
      );
    }

    if (dueOutbox.length > 0) {
      await this.drainUserOutboxBestEffort(actorUserId, dueOutbox);
    }
  }

  private toTimezoneDto(
    record: { readonly timezone: string | null; readonly timezoneChangedAt: Date | null },
    now: Date,
  ): DiaryTimezoneDto {
    const canChangeAtMs = record.timezoneChangedAt
      ? record.timezoneChangedAt.getTime() + TIMEZONE_CHANGE_COOLDOWN_MS
      : null;
    return {
      timezone: record.timezone,
      effectiveTimezone: record.timezone ?? DEFAULT_DIARY_TIMEZONE,
      timezoneChangedAt: record.timezoneChangedAt ? record.timezoneChangedAt.toISOString() : null,
      canChangeTimezoneAt:
        canChangeAtMs !== null && canChangeAtMs > now.getTime()
          ? new Date(canChangeAtMs).toISOString()
          : null,
    };
  }

  async getOwnTimezone(actor: AuthenticatedPrincipal): Promise<DiaryTimezoneDto> {
    assertDiaryAuthorized(actor, 'diary:read');
    await this.consumeRateLimitOrThrow(
      `diary:read:user:${actor.user.id}`,
      DIARY_RATE_LIMITS.readByUser,
    );
    const currentNow = this.now();
    const record = await this.repository.getUserTimezone(actor.user.id);
    return this.toTimezoneDto(record, currentNow);
  }

  async updateOwnTimezone(
    actor: AuthenticatedPrincipal,
    rawInput: unknown,
    clientContext?: RequestClientContext,
  ): Promise<DiaryTimezoneDto> {
    assertDiaryAuthorized(actor, 'diary:timezone:update');
    await this.consumeRateLimitOrThrow(
      `diary:tz:user:${actor.user.id}`,
      DIARY_RATE_LIMITS.updateTimezoneByUser,
    );

    const parsed = updateUserTimezoneInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DiaryDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: DIARY_MESSAGES.timezoneInvalid,
        details: formatZodErrorDetails(parsed.error),
      });
    }

    const currentNow = this.now();
    const current = await this.repository.getUserTimezone(actor.user.id);

    if (parsed.data.mode === 'init') {
      if (current.timezone !== null) {
        return this.toTimezoneDto(current, currentNow);
      }
      const res = await this.repository.setUserTimezone({
        userId: actor.user.id,
        timezone: parsed.data.timezone,
        timezoneChangedAt: null,
        onlyIfNull: true,
      });
      return this.toTimezoneDto(
        { timezone: res.timezone, timezoneChangedAt: res.timezoneChangedAt },
        currentNow,
      );
    }

    // Manual update via Display Settings.
    if (current.timezone === parsed.data.timezone) {
      return this.toTimezoneDto(current, currentNow);
    }

    if (current.timezoneChangedAt) {
      const unlockAtMs = current.timezoneChangedAt.getTime() + TIMEZONE_CHANGE_COOLDOWN_MS;
      if (currentNow.getTime() < unlockAtMs) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((unlockAtMs - currentNow.getTime()) / 1000),
        );
        throw new DiaryDomainError({
          status: 429,
          code: 'DIARY_TIMEZONE_COOLDOWN',
          message: DIARY_MESSAGES.timezoneCooldown,
          retryAfterSeconds,
        });
      }
    }

    const updated = await this.repository.setUserTimezone({
      userId: actor.user.id,
      timezone: parsed.data.timezone,
      timezoneChangedAt: currentNow,
      onlyIfNull: false,
    });

    await this.auditLogService
      .record({
        userId: actor.user.id,
        action: 'TIMEZONE_UPDATED',
        ipAddress: clientContext?.ipAddress ?? null,
        userAgent: clientContext?.userAgent ?? null,
        metadata: {
          previousTimezone: current.timezone ?? 'unset',
          nextTimezone: parsed.data.timezone,
        },
      })
      .catch(() => undefined);

    return this.toTimezoneDto(
      { timezone: updated.timezone, timezoneChangedAt: updated.timezoneChangedAt },
      currentNow,
    );
  }

  async getTodayState(actor: AuthenticatedPrincipal): Promise<{
    readonly data: DiaryTodayStateDto;
    readonly etag?: string;
  }> {
    assertDiaryAuthorized(actor, 'diary:read');
    await this.consumeRateLimitOrThrow(
      `diary:read:user:${actor.user.id}`,
      DIARY_RATE_LIMITS.readByUser,
    );

    const currentNow = this.now();
    const [tzRecord, excludedBootstrapKeyFingerprint] = await Promise.all([
      this.repository.getUserTimezone(actor.user.id),
      this.resolveBootstrapFingerprint(actor.user.id),
    ]);
    const tzDto = this.toTimezoneDto(tzRecord, currentNow);
    const dayWindow = getDiaryDayWindow(currentNow, tzDto.effectiveTimezone);

    const found = await this.repository.runInRlsTx(actor.user.id, (tx) =>
      this.repository.findEntryByDateForUser(actor.user.id, dayWindow.entryDate, tx),
    );
    const entryDto = found ? toDiaryEntryDto(found, currentNow) : null;

    return {
      data: {
        serverNow: currentNow.toISOString(),
        timezone: tzDto.timezone,
        effectiveTimezone: tzDto.effectiveTimezone,
        timezoneChangedAt: tzDto.timezoneChangedAt,
        canChangeTimezoneAt: tzDto.canChangeTimezoneAt,
        todayDate: dayWindow.entryDate,
        todayEditableUntil: dayWindow.editableUntil.toISOString(),
        excludedBootstrapKeyFingerprint,
        entry: entryDto,
      },
      ...(entryDto ? { etag: formatDiaryVersionEtag(entryDto.version) } : {}),
    };
  }

  async getCalendarMonth(
    actor: AuthenticatedPrincipal,
    rawQuery: Record<string, unknown>,
  ): Promise<DiaryCalendarMonthDto> {
    assertDiaryAuthorized(actor, 'diary:read');
    await this.consumeRateLimitOrThrow(
      `diary:read:user:${actor.user.id}`,
      DIARY_RATE_LIMITS.readByUser,
    );

    const parsed = diaryCalendarQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new DiaryDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: DIARY_MESSAGES.validationFailed,
        details: formatZodErrorDetails(parsed.error),
      });
    }

    const { year, month } = parsed.data;
    const { startDate, endDate } = getMonthDateBounds(year, month);
    const rows = await this.repository.runInRlsTx(actor.user.id, (tx) =>
      this.repository.listCalendarDaysForMonth(actor.user.id, startDate, endDate, tx),
    );

    return {
      year,
      month,
      days: rows.map((row) => ({
        entryDate: row.entryDate,
        entryPublicId: row.publicId,
        imageCount: row.imageCount,
        editableUntil: row.editableUntil.toISOString(),
      })),
    };
  }

  async listEntries(
    actor: AuthenticatedPrincipal,
    rawQuery: Record<string, unknown>,
  ): Promise<DiaryEntryListDto> {
    assertDiaryAuthorized(actor, 'diary:read');
    await this.consumeRateLimitOrThrow(
      `diary:read:user:${actor.user.id}`,
      DIARY_RATE_LIMITS.readByUser,
    );

    const parsed = diaryListEntriesQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new DiaryDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: DIARY_MESSAGES.validationFailed,
        details: formatZodErrorDetails(parsed.error),
      });
    }

    const cursorPayload = parsed.data.cursor ? decodeDiaryCursor(parsed.data.cursor) : null;
    if (parsed.data.cursor && !cursorPayload) {
      throw new DiaryDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: DIARY_MESSAGES.validationFailed,
      });
    }

    let monthRange: { readonly startDate: string; readonly endDate: string } | null = null;
    if (parsed.data.month) {
      const [yearStr, monthStr] = parsed.data.month.split('-');
      monthRange = getMonthDateBounds(Number(yearStr), Number(monthStr));
    }

    const currentNow = this.now();
    const rows = await this.repository.runInRlsTx(actor.user.id, (tx) =>
      this.repository.listEntriesCursor(
        {
          userId: actor.user.id,
          limit: parsed.data.limit,
          cursor: cursorPayload,
          monthRange,
          includeImages: parsed.data.includeImages,
        },
        tx,
      ),
    );

    const hasMore = rows.length > parsed.data.limit;
    const pageRows = hasMore ? rows.slice(0, parsed.data.limit) : rows;
    const lastRow = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && lastRow
        ? encodeDiaryCursor({
            entryDate: lastRow.entry.entryDate,
            entryPublicId: lastRow.entry.publicId,
          })
        : null;

    return {
      entries: pageRows.map((row) => toDiaryEntryDto(row, currentNow)),
      nextCursor,
    };
  }

  async getEntry(
    actor: AuthenticatedPrincipal,
    rawEntryPublicId: string,
  ): Promise<{ readonly entry: DiaryEntryDto; readonly etag: string }> {
    assertDiaryAuthorized(actor, 'diary:read');
    await this.consumeRateLimitOrThrow(
      `diary:read:user:${actor.user.id}`,
      DIARY_RATE_LIMITS.readByUser,
    );

    const entryPublicId = this.parsePublicIdOrNotFound(rawEntryPublicId);
    const currentNow = this.now();
    const found = await this.repository.runInRlsTx(actor.user.id, (tx) =>
      this.repository.findEntryByPublicIdForUser(actor.user.id, entryPublicId, tx),
    );

    if (!found) {
      throw new DiaryDomainError({
        status: 404,
        code: 'NOT_FOUND',
        message: DIARY_MESSAGES.notFound,
      });
    }

    assertDiaryAuthorized(actor, 'diary:entry:access', { entry: found.entry });
    const entry = toDiaryEntryDto(found, currentNow);
    return {
      entry,
      etag: formatDiaryVersionEtag(entry.version),
    };
  }

  async createImageUploadToken(
    actor: AuthenticatedPrincipal,
    rawInput: unknown,
  ): Promise<CreateDiaryImageUploadTokenResult> {
    assertDiaryAuthorized(actor, 'diary:write');
    await this.consumeRateLimitOrThrow(
      `diary:upload-token:user:${actor.user.id}`,
      DIARY_RATE_LIMITS.uploadTokenByUser,
    );

    const parsed = createDiaryImageUploadTokenInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new DiaryDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: DIARY_MESSAGES.validationFailed,
        details: formatZodErrorDetails(parsed.error),
      });
    }

    const currentNow = this.now();
    // Run user-scoped lazy GC before checking active pending quota so abandoned uploads >2h don't block new ones.
    await this.runUserLazyGcBestEffort(actor.user.id, currentNow);

    const storageKey = generateDiaryMediaStorageKey();
    const expiresAt = new Date(currentNow.getTime() + DIARY_UPLOAD_TOKEN_TTL_MS);

    let pendingRow: DiaryImageRow;
    try {
      pendingRow = await this.repository.runInRlsTx(actor.user.id, async (tx) => {
        if (parsed.data.entryPublicId) {
          // Edit mode: verify ownership & editable_until (intentionally do NOT reject when entry.imageCount === 6
          // so users editing a 6-photo entry can upload a replacement photo before PATCH atomically swaps it).
          const entry = await this.repository.lockEntryByPublicIdForUser(
            actor.user.id,
            parsed.data.entryPublicId,
            tx,
          );
          if (!entry) {
            throw new DiaryDomainError({
              status: 404,
              code: 'NOT_FOUND',
              message: DIARY_MESSAGES.notFound,
            });
          }
          if (currentNow.getTime() > entry.editableUntil.getTime()) {
            throw new DiaryDomainError({
              status: 403,
              code: 'DIARY_ENTRY_LOCKED',
              message: DIARY_MESSAGES.entryLocked,
            });
          }
        } else {
          // Create mode: ensure today's entry does not already exist.
          const tzRecord = await this.repository.getUserTimezone(actor.user.id, tx);
          const dayWindow = getDiaryDayWindow(
            currentNow,
            tzRecord.timezone ?? DEFAULT_DIARY_TIMEZONE,
          );
          const existingToday = await this.repository.findEntryByDateForUser(
            actor.user.id,
            dayWindow.entryDate,
            tx,
          );
          if (existingToday) {
            throw new DiaryDomainError({
              status: 409,
              code: 'DIARY_ALREADY_EXISTS_TODAY',
              message: DIARY_MESSAGES.alreadyExistsToday,
            });
          }
        }

        const pendingCount = await this.repository.countPendingImagesForUser(actor.user.id, tx);
        if (pendingCount >= MAX_ACTIVE_PENDING_DIARY_IMAGES_PER_USER) {
          throw new DiaryDomainError({
            status: 429,
            code: 'RATE_LIMITED',
            message: DIARY_MESSAGES.imageQuotaReached,
            retryAfterSeconds: 60,
          });
        }

        return this.repository.insertPendingImage(
          {
            id: generateUuidV7(),
            publicId: parsed.data.imagePublicId,
            userId: actor.user.id,
            storageKey,
            storageUrl: null,
            ciphertextSizeBytes: parsed.data.ciphertextSizeBytes,
            ciphertextSha256: parsed.data.ciphertextSha256,
            width: parsed.data.width,
            height: parsed.data.height,
            now: currentNow,
          },
          tx,
        );
      });
    } catch (error) {
      if (isPostgresUniqueViolation(error, 'diary_images_public_id_unique')) {
        throw new DiaryDomainError({
          status: 409,
          code: 'CONFLICT',
          message: DIARY_MESSAGES.imagePublicIdConflict,
        });
      }
      throw error;
    }

    const storage = this.resolveStorage();
    if (typeof storage.createEncryptedUploadGrant !== 'function') {
      throw new DiaryDomainError({
        status: 500,
        code: 'INTERNAL_ERROR',
        message: DIARY_MESSAGES.imageUploadNotReady,
      });
    }

    const grant = await storage.createEncryptedUploadGrant({
      attachmentPublicId: pendingRow.publicId,
      storageKey: pendingRow.storageKey,
      exactSizeBytes: pendingRow.ciphertextSizeBytes,
      expiresAt,
      mediaScope: 'diary',
    });

    return {
      imagePublicId: pendingRow.publicId,
      uploadMode: grant.uploadMode,
      pathname: grant.pathname,
      ...(grant.clientToken ? { clientToken: grant.clientToken } : {}),
      ...(grant.uploadUrl ? { uploadUrl: grant.uploadUrl } : {}),
      expiresAt: grant.expiresAt,
      maxBytes: MAX_DIARY_IMAGE_CIPHERTEXT_BYTES,
    };
  }

  async uploadLocalEncryptedImage(
    actor: AuthenticatedPrincipal,
    rawImagePublicId: string,
    body: Buffer,
    contentTypeHeader: string | null,
  ): Promise<{
    readonly uploaded: true;
    readonly imagePublicId: string;
    readonly byteLength: number;
  }> {
    assertDiaryAuthorized(actor, 'diary:write');
    await this.consumeRateLimitOrThrow(
      `diary:upload-token:user:${actor.user.id}`,
      DIARY_RATE_LIMITS.uploadTokenByUser,
    );

    const storage = this.resolveStorage();
    if (storage.provider === 'vercel_blob') {
      throw new DiaryDomainError({
        status: 404,
        code: 'NOT_FOUND',
        message: DIARY_MESSAGES.notFound,
      });
    }

    const normalizedContentType = (contentTypeHeader ?? '').split(';')[0]?.trim().toLowerCase();
    if (normalizedContentType !== 'application/octet-stream') {
      throw new DiaryDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: DIARY_MESSAGES.imageInvalidContentType,
      });
    }

    const imagePublicId = this.parsePublicIdOrNotFound(rawImagePublicId);
    const pendingImage = await this.repository.runInRlsTx(actor.user.id, (tx) =>
      this.repository.findImageByPublicIdForUser(actor.user.id, imagePublicId, tx),
    );

    if (!pendingImage || pendingImage.status !== 'pending') {
      throw new DiaryDomainError({
        status: 404,
        code: 'NOT_FOUND',
        message: DIARY_MESSAGES.notFound,
      });
    }

    if (body.byteLength !== pendingImage.ciphertextSizeBytes) {
      throw new DiaryDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: DIARY_MESSAGES.imageIntegrityMismatch,
      });
    }

    const actualSha256 = createHash('sha256').update(body).digest('hex');
    if (actualSha256 !== pendingImage.ciphertextSha256.toLowerCase()) {
      throw new DiaryDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: DIARY_MESSAGES.imageIntegrityMismatch,
      });
    }

    await storage.putObject({
      storageKey: pendingImage.storageKey,
      body,
      contentType: 'application/octet-stream',
    });

    return {
      uploaded: true,
      imagePublicId: pendingImage.publicId,
      byteLength: body.byteLength,
    };
  }

  private async verifyPendingImagesUploaded(
    actorUserId: string,
    pendingIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>> {
    const verifiedUrls = new Map<string, string>();
    if (pendingIds.length === 0) {
      return verifiedUrls;
    }

    const storage = this.resolveStorage();
    const candidates = await this.repository.runInRlsTx(actorUserId, (tx) =>
      this.repository.listImagesByPublicIdsForUser(actorUserId, pendingIds, tx),
    );
    const byPublicId = new Map(candidates.map((row) => [row.publicId, row]));

    for (const id of pendingIds) {
      const row = byPublicId.get(id);
      if (!row || row.status !== 'pending' || row.entryId !== null) {
        throw new DiaryDomainError({
          status: 400,
          code: 'VALIDATION_ERROR',
          message: DIARY_MESSAGES.imageUploadNotReady,
        });
      }
      if (typeof storage.verifyUploadedObject === 'function') {
        const verified = await storage.verifyUploadedObject(row.storageKey, {
          expectedSizeBytes: row.ciphertextSizeBytes,
        });
        if (!verified || !verified.exists) {
          throw new DiaryDomainError({
            status: 400,
            code: 'VALIDATION_ERROR',
            message: DIARY_MESSAGES.imageUploadNotReady,
          });
        }
        verifiedUrls.set(row.publicId, verified.url);
      }
    }

    return verifiedUrls;
  }

  async createEntry(
    actor: AuthenticatedPrincipal,
    rawInput: unknown,
  ): Promise<{ readonly entry: DiaryEntryDto; readonly etag: string }> {
    assertDiaryAuthorized(actor, 'diary:write');
    await this.consumeRateLimitOrThrow(
      `diary:write:user:${actor.user.id}`,
      DIARY_RATE_LIMITS.writeEntryByUser,
    );

    const parsed = createDiaryEntryInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      const hasImageLimitIssue = parsed.error.issues.some((issue) =>
        issue.message.includes('tối đa 6 ảnh'),
      );
      throw new DiaryDomainError({
        status: 400,
        code: hasImageLimitIssue ? 'DIARY_IMAGE_LIMIT_REACHED' : 'VALIDATION_ERROR',
        message: hasImageLimitIssue
          ? DIARY_MESSAGES.imageLimitReached
          : DIARY_MESSAGES.validationFailed,
        details: formatZodErrorDetails(parsed.error),
      });
    }

    if (parsed.data.imagePublicIds.length > MAX_DIARY_IMAGES_PER_ENTRY) {
      throw new DiaryDomainError({
        status: 400,
        code: 'DIARY_IMAGE_LIMIT_REACHED',
        message: DIARY_MESSAGES.imageLimitReached,
      });
    }

    // Verify all referenced pending images exist in storage BEFORE opening the write transaction.
    const verifiedStorageUrls = await this.verifyPendingImagesUploaded(
      actor.user.id,
      parsed.data.imagePublicIds,
    );

    const currentNow = this.now();
    try {
      const created = await this.repository.runInRlsTx(actor.user.id, async (tx) => {
        const tzRecord = await this.repository.getUserTimezone(actor.user.id, tx);
        const dayWindow = getDiaryDayWindow(
          currentNow,
          tzRecord.timezone ?? DEFAULT_DIARY_TIMEZONE,
        );

        // If midnight rolled over between client encryption (AAD bound to expectedEntryDate) and POST,
        // reject cleanly with 403 DIARY_ENTRY_LOCKED so client preserves the draft & offers refresh to today!
        if (parsed.data.expectedEntryDate !== dayWindow.entryDate) {
          throw new DiaryDomainError({
            status: 403,
            code: 'DIARY_ENTRY_LOCKED',
            message: DIARY_MESSAGES.entryLocked,
          });
        }

        const lockedImages = await this.repository.listImagesByPublicIdsForUser(
          actor.user.id,
          parsed.data.imagePublicIds,
          tx,
        );
        const imageMap = new Map(lockedImages.map((img) => [img.publicId, img]));
        for (const publicId of parsed.data.imagePublicIds) {
          const img = imageMap.get(publicId);
          if (!img || img.status !== 'pending' || img.entryId !== null) {
            throw new DiaryDomainError({
              status: 400,
              code: 'VALIDATION_ERROR',
              message: DIARY_MESSAGES.imageUploadNotReady,
            });
          }
        }

        const entryRow = await this.repository.insertEntry(
          {
            id: generateUuidV7(),
            publicId: parsed.data.entryPublicId,
            userId: actor.user.id,
            entryDate: dayWindow.entryDate,
            tzIana: dayWindow.tzIana,
            editableUntil: dayWindow.editableUntil,
            ciphertext: parsed.data.ciphertext,
            cryptoHeader: parsed.data.cryptoHeader,
            imageCount: parsed.data.imagePublicIds.length,
            version: 1,
            now: currentNow,
          },
          tx,
        );

        const committedImages =
          parsed.data.imagePublicIds.length > 0
            ? await this.repository.commitAndOrderImagesForEntry(
                {
                  entryId: entryRow.id,
                  items: parsed.data.imagePublicIds.map((publicId, index) => {
                    const img = imageMap.get(publicId)!;
                    const verifiedUrl = verifiedStorageUrls.get(publicId);
                    return {
                      imageId: img.id,
                      displayOrder: index,
                      ...(verifiedUrl ? { storageUrl: verifiedUrl } : {}),
                    };
                  }),
                },
                tx,
              )
            : [];

        return { entry: entryRow, images: committedImages };
      });

      const dto = toDiaryEntryDto(created, currentNow);
      return {
        entry: dto,
        etag: formatDiaryVersionEtag(dto.version),
      };
    } catch (error) {
      if (isPostgresUniqueViolation(error, 'uq_diary_entries_user_date')) {
        throw new DiaryDomainError({
          status: 409,
          code: 'DIARY_ALREADY_EXISTS_TODAY',
          message: DIARY_MESSAGES.alreadyExistsToday,
        });
      }
      if (isPostgresUniqueViolation(error, 'diary_entries_public_id_unique')) {
        throw new DiaryDomainError({
          status: 409,
          code: 'CONFLICT',
          message: DIARY_MESSAGES.entryPublicIdConflict,
        });
      }
      throw error;
    }
  }

  async updateEntry(
    actor: AuthenticatedPrincipal,
    rawEntryPublicId: string,
    rawInput: unknown,
    ifMatchHeader?: string | null,
  ): Promise<{ readonly entry: DiaryEntryDto; readonly etag: string }> {
    assertDiaryAuthorized(actor, 'diary:write');
    await this.consumeRateLimitOrThrow(
      `diary:write:user:${actor.user.id}`,
      DIARY_RATE_LIMITS.writeEntryByUser,
    );

    const entryPublicId = this.parsePublicIdOrNotFound(rawEntryPublicId);
    const parsed = updateDiaryEntryInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      const hasImageLimitIssue = parsed.error.issues.some((issue) =>
        issue.message.includes('tối đa 6 ảnh'),
      );
      throw new DiaryDomainError({
        status: 400,
        code: hasImageLimitIssue ? 'DIARY_IMAGE_LIMIT_REACHED' : 'VALIDATION_ERROR',
        message: hasImageLimitIssue
          ? DIARY_MESSAGES.imageLimitReached
          : DIARY_MESSAGES.validationFailed,
        details: formatZodErrorDetails(parsed.error),
      });
    }

    const headerVersion = parseIfMatchVersionHeader(ifMatchHeader);
    const expectedVersion = headerVersion ?? parsed.data.version;
    if (!expectedVersion) {
      throw new DiaryDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: DIARY_MESSAGES.versionRequired,
      });
    }

    // Pre-check which imagePublicIds are new pending uploads so storage verification happens outside the DB lock.
    const existingEntryPreview = await this.repository.runInRlsTx(actor.user.id, (tx) =>
      this.repository.findEntryByPublicIdForUser(actor.user.id, entryPublicId, tx),
    );
    if (!existingEntryPreview) {
      throw new DiaryDomainError({
        status: 404,
        code: 'NOT_FOUND',
        message: DIARY_MESSAGES.notFound,
      });
    }

    // Fail fast BEFORE external storage checks so stale-midnight edits always receive 403 DIARY_ENTRY_LOCKED
    // and stale multi-tab edits referencing removed images always receive 409 DIARY_VERSION_CONFLICT + ETag.
    const preCheckNow = this.now();
    if (preCheckNow.getTime() > existingEntryPreview.entry.editableUntil.getTime()) {
      throw new DiaryDomainError({
        status: 403,
        code: 'DIARY_ENTRY_LOCKED',
        message: DIARY_MESSAGES.entryLocked,
      });
    }
    if (existingEntryPreview.entry.version !== expectedVersion) {
      throw new DiaryDomainError({
        status: 409,
        code: 'DIARY_VERSION_CONFLICT',
        message: DIARY_MESSAGES.versionConflict,
        etag: formatDiaryVersionEtag(existingEntryPreview.entry.version),
      });
    }

    const currentCommittedSet = new Set(existingEntryPreview.images.map((img) => img.publicId));
    const newlyAddedPendingIds = parsed.data.imagePublicIds.filter(
      (id) => !currentCommittedSet.has(id),
    );
    const verifiedNewUrls = await this.verifyPendingImagesUploaded(
      actor.user.id,
      newlyAddedPendingIds,
    );

    const currentNow = this.now();
    const txOutcome = await this.repository.runInRlsTx(actor.user.id, async (tx) => {
      const lockedEntry = await this.repository.lockEntryByPublicIdForUser(
        actor.user.id,
        entryPublicId,
        tx,
      );
      if (!lockedEntry) {
        throw new DiaryDomainError({
          status: 404,
          code: 'NOT_FOUND',
          message: DIARY_MESSAGES.notFound,
        });
      }

      // Tamper-proof server-side same-day edit enforcement inside the locked transaction.
      if (currentNow.getTime() > lockedEntry.editableUntil.getTime()) {
        throw new DiaryDomainError({
          status: 403,
          code: 'DIARY_ENTRY_LOCKED',
          message: DIARY_MESSAGES.entryLocked,
        });
      }

      // Optimistic Concurrency Control (OCC) check returning standard ETag header on 409 conflict.
      if (lockedEntry.version !== expectedVersion) {
        throw new DiaryDomainError({
          status: 409,
          code: 'DIARY_VERSION_CONFLICT',
          message: DIARY_MESSAGES.versionConflict,
          etag: formatDiaryVersionEtag(lockedEntry.version),
        });
      }

      const existingCommittedImages = await this.repository.listCommittedImagesForEntry(
        lockedEntry.id,
        tx,
      );
      const requestedImages = await this.repository.listImagesByPublicIdsForUser(
        actor.user.id,
        parsed.data.imagePublicIds,
        tx,
      );
      const requestedByPublicId = new Map(requestedImages.map((img) => [img.publicId, img]));

      for (const publicId of parsed.data.imagePublicIds) {
        const img = requestedByPublicId.get(publicId);
        if (!img) {
          throw new DiaryDomainError({
            status: 400,
            code: 'VALIDATION_ERROR',
            message: DIARY_MESSAGES.imageUploadNotReady,
          });
        }
        const belongsToThisEntry = img.status === 'committed' && img.entryId === lockedEntry.id;
        const isUnboundPending = img.status === 'pending' && img.entryId === null;
        if (!belongsToThisEntry && !isUnboundPending) {
          throw new DiaryDomainError({
            status: 400,
            code: 'VALIDATION_ERROR',
            message: DIARY_MESSAGES.imageUploadNotReady,
          });
        }
      }

      // Identify previously committed photos removed by this edit -> delete rows & enqueue outbox atomically.
      const keepPublicIdSet = new Set(parsed.data.imagePublicIds);
      const removedImages = existingCommittedImages.filter(
        (img) => !keepPublicIdSet.has(img.publicId),
      );

      let outboxRows: readonly DiaryStorageDeletionRow[] = [];
      if (removedImages.length > 0) {
        await this.repository.deleteImagesByIds(
          removedImages.map((img) => img.id),
          tx,
        );
        outboxRows = await this.repository.enqueueStorageDeletions(
          removedImages.map((img) => ({
            id: generateUuidV7(),
            userId: actor.user.id,
            storageKey: img.storageKey,
            storageUrl: img.storageUrl,
            now: currentNow,
          })),
          tx,
        );
      }

      const finalImages =
        parsed.data.imagePublicIds.length > 0
          ? await this.repository.commitAndOrderImagesForEntry(
              {
                entryId: lockedEntry.id,
                items: parsed.data.imagePublicIds.map((publicId, index) => {
                  const img = requestedByPublicId.get(publicId)!;
                  const verifiedUrl = verifiedNewUrls.get(publicId);
                  return {
                    imageId: img.id,
                    displayOrder: index,
                    ...(verifiedUrl ? { storageUrl: verifiedUrl } : {}),
                  };
                }),
              },
              tx,
            )
          : [];

      const updatedEntry = await this.repository.updateEntryContent(
        {
          entryId: lockedEntry.id,
          userId: actor.user.id,
          expectedVersion,
          ciphertext: parsed.data.ciphertext,
          cryptoHeader: parsed.data.cryptoHeader,
          imageCount: finalImages.length,
          now: currentNow,
        },
        tx,
      );

      if (!updatedEntry) {
        throw new DiaryDomainError({
          status: 409,
          code: 'DIARY_VERSION_CONFLICT',
          message: DIARY_MESSAGES.versionConflict,
          etag: formatDiaryVersionEtag(lockedEntry.version),
        });
      }

      return {
        record: { entry: updatedEntry, images: finalImages },
        outboxRows,
      };
    });

    // Post-commit best-effort storage deletion for removed photos.
    if (txOutcome.outboxRows.length > 0) {
      await this.drainUserOutboxBestEffort(actor.user.id, txOutcome.outboxRows);
    }

    const dto = toDiaryEntryDto(txOutcome.record, currentNow);
    return {
      entry: dto,
      etag: formatDiaryVersionEtag(dto.version),
    };
  }

  async deleteEntry(
    actor: AuthenticatedPrincipal,
    rawEntryPublicId: string,
  ): Promise<{
    readonly deleted: true;
    readonly entryPublicId: string;
    readonly entryDate: string;
  }> {
    assertDiaryAuthorized(actor, 'diary:write');
    await this.consumeRateLimitOrThrow(
      `diary:delete:user:${actor.user.id}`,
      DIARY_RATE_LIMITS.deleteEntryByUser,
    );

    const entryPublicId = this.parsePublicIdOrNotFound(rawEntryPublicId);
    const currentNow = this.now();

    const txOutcome = await this.repository.runInRlsTx(actor.user.id, async (tx) => {
      const lockedEntry = await this.repository.lockEntryByPublicIdForUser(
        actor.user.id,
        entryPublicId,
        tx,
      );
      if (!lockedEntry) {
        throw new DiaryDomainError({
          status: 404,
          code: 'NOT_FOUND',
          message: DIARY_MESSAGES.notFound,
        });
      }

      const committedImages = await this.repository.listCommittedImagesForEntry(lockedEntry.id, tx);
      const outboxRows =
        committedImages.length > 0
          ? await this.repository.enqueueStorageDeletions(
              committedImages.map((img) => ({
                id: generateUuidV7(),
                userId: actor.user.id,
                storageKey: img.storageKey,
                storageUrl: img.storageUrl,
                now: currentNow,
              })),
              tx,
            )
          : [];

      // Hard delete cascades diary_images and frees (user_id, entry_date) immediately if deleting today's entry.
      await this.repository.deleteEntryById(lockedEntry.id, actor.user.id, tx);

      return {
        entryDate: lockedEntry.entryDate,
        outboxRows,
      };
    });

    if (txOutcome.outboxRows.length > 0) {
      await this.drainUserOutboxBestEffort(actor.user.id, txOutcome.outboxRows);
    }

    return {
      deleted: true,
      entryPublicId,
      entryDate: txOutcome.entryDate,
    };
  }

  async getImageDownload(
    actor: AuthenticatedPrincipal,
    rawImagePublicId: string,
    rawQuery: Record<string, unknown> = {},
  ): Promise<GetDiaryImageDownloadResult> {
    assertDiaryAuthorized(actor, 'diary:read');
    await this.consumeRateLimitOrThrow(
      `diary:download:user:${actor.user.id}`,
      DIARY_RATE_LIMITS.downloadImageByUser,
    );

    const imagePublicId = this.parsePublicIdOrNotFound(rawImagePublicId);
    const parsedQuery = diaryImageDownloadQuerySchema.safeParse(rawQuery);
    const wantBinary = parsedQuery.success ? Boolean(parsedQuery.data.download) : false;

    const image = await this.repository.runInRlsTx(actor.user.id, (tx) =>
      this.repository.findImageByPublicIdForUser(actor.user.id, imagePublicId, tx),
    );
    if (!image) {
      throw new DiaryDomainError({
        status: 404,
        code: 'NOT_FOUND',
        message: DIARY_MESSAGES.notFound,
      });
    }
    assertDiaryAuthorized(actor, 'diary:image:access', { image });

    const storage = this.resolveStorage();
    if (wantBinary) {
      if (storage.provider === 'vercel_blob' || typeof storage.readObject !== 'function') {
        throw new DiaryDomainError({
          status: 404,
          code: 'NOT_FOUND',
          message: DIARY_MESSAGES.notFound,
        });
      }
      const loaded = await storage.readObject(image.storageKey);
      if (!loaded) {
        throw new DiaryDomainError({
          status: 404,
          code: 'NOT_FOUND',
          message: DIARY_MESSAGES.notFound,
        });
      }
      return {
        kind: 'binary',
        body: loaded.body,
        contentType: 'application/octet-stream',
      };
    }

    const downloadUrl =
      storage.provider === 'vercel_blob' && image.storageUrl
        ? image.storageUrl
        : `/api/v1/diary/images/${encodeURIComponent(image.publicId)}?download=1`;

    return {
      kind: 'grant',
      image: {
        imagePublicId: image.publicId,
        downloadUrl,
        ciphertextSha256: image.ciphertextSha256,
        ciphertextSizeBytes: image.ciphertextSizeBytes,
        width: image.width,
        height: image.height,
      },
    };
  }

  /**
   * Nightly/system maintenance sweep draining failed `diary_storage_deletions` outbox items
   * and purging abandoned `pending` `diary_images` older than 2 hours.
   * Executes via `SECURITY DEFINER` SQL helpers so it works cleanly under least-privilege `NOBYPASSRLS` roles.
   */
  async runMaintenanceCleanup(): Promise<DiaryMaintenanceCleanupStats> {
    const storage = this.resolveStorage();
    const currentNow = this.now();
    const pendingCutoff = new Date(currentNow.getTime() - DIARY_PENDING_IMAGE_ORPHAN_EXPIRY_MS);

    let deletedOutboxCount = 0;
    let failedOutboxCount = 0;
    let deletedOrphanPendingCount = 0;
    let failedOrphanPendingCount = 0;

    const dueOutbox = await this.repository.listDueStorageDeletionsSystem(
      currentNow,
      DIARY_OUTBOX_MAX_ATTEMPTS,
      DIARY_MAINTENANCE_BATCH_LIMIT,
    );

    await Promise.allSettled(
      dueOutbox.map(async (item) => {
        try {
          await storage.deleteObject(this.resolveStorageTarget(storage, item));
          await this.repository.completeStorageDeletionSystem(item.id);
          deletedOutboxCount += 1;
        } catch (error) {
          failedOutboxCount += 1;
          const errorName = error instanceof Error ? error.name : 'StorageDeleteError';
          await this.repository
            .failStorageDeletionSystem(
              item.id,
              computeNextOutboxAttempt(currentNow, item.attempts),
              errorName,
            )
            .catch(() => undefined);
        }
      }),
    );

    const expiredPending = await this.repository.listExpiredPendingImagesSystem(
      pendingCutoff,
      DIARY_MAINTENANCE_BATCH_LIMIT,
    );

    await Promise.allSettled(
      expiredPending.map(async (item) => {
        try {
          // Delete blob from storage first, then delete the pending DB row (only if still pending).
          await storage.deleteObject(this.resolveStorageTarget(storage, item));
          const removed = await this.repository.deletePendingImageSystem(item.id);
          if (removed) {
            deletedOrphanPendingCount += 1;
          }
        } catch {
          failedOrphanPendingCount += 1;
        }
      }),
    );

    return {
      deletedOutboxCount,
      failedOutboxCount,
      deletedOrphanPendingCount,
      failedOrphanPendingCount,
    };
  }
}

const globalForDiaryService = globalThis as typeof globalThis & {
  __tomatoDiaryService?: DiaryService;
};

export function getDiaryService(): DiaryService {
  if (!globalForDiaryService.__tomatoDiaryService) {
    globalForDiaryService.__tomatoDiaryService = new DiaryService();
  }
  return globalForDiaryService.__tomatoDiaryService;
}

export function setDiaryServiceForTesting(service: DiaryService): void {
  globalForDiaryService.__tomatoDiaryService = service;
}

export function resetDiaryServiceForTesting(): void {
  globalForDiaryService.__tomatoDiaryService = undefined;
}
