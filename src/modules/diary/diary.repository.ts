import 'server-only';

import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';

import { getDb, type Database, type DatabaseTransaction } from '@/core/db';
import { withRlsContext } from '@/core/db/rls';
import {
  diaryEntries,
  diaryImages,
  diaryStorageDeletions,
  users,
  type DiaryCryptoHeaderRecord,
  type DiaryEntryRow,
  type DiaryImageRow,
  type DiaryStorageDeletionRow,
} from '@/core/db/schema';

export interface DiaryEntryWithImagesRecord {
  readonly entry: DiaryEntryRow;
  readonly images: readonly DiaryImageRow[];
}

export interface DiaryCalendarDayRecord {
  readonly entryDate: string;
  readonly publicId: string;
  readonly imageCount: number;
  readonly editableUntil: Date;
}

export interface MaintenancePendingImageRecord {
  readonly id: string;
  readonly storageKey: string;
  readonly storageUrl: string | null;
}

export interface MaintenanceOutboxRecord {
  readonly id: string;
  readonly storageKey: string;
  readonly storageUrl: string | null;
  readonly attempts: number;
}

export interface DiaryRepositoryLike {
  runInRlsTx<T>(actorUserId: string, callback: (tx: unknown) => Promise<T>): Promise<T>;
  getUserTimezone(
    userId: string,
    tx?: unknown,
  ): Promise<{ readonly timezone: string | null; readonly timezoneChangedAt: Date | null }>;
  setUserTimezone(
    input: {
      readonly userId: string;
      readonly timezone: string;
      readonly timezoneChangedAt: Date | null;
      readonly onlyIfNull?: boolean;
    },
    tx?: unknown,
  ): Promise<{
    readonly updated: boolean;
    readonly timezone: string | null;
    readonly timezoneChangedAt: Date | null;
  }>;
  findEntryByDateForUser(
    userId: string,
    entryDate: string,
    tx?: unknown,
  ): Promise<DiaryEntryWithImagesRecord | null>;
  findEntryByPublicIdForUser(
    userId: string,
    entryPublicId: string,
    tx?: unknown,
  ): Promise<DiaryEntryWithImagesRecord | null>;
  lockEntryByPublicIdForUser(
    userId: string,
    entryPublicId: string,
    tx?: unknown,
  ): Promise<DiaryEntryRow | null>;
  listCalendarDaysForMonth(
    userId: string,
    startDate: string,
    endDate: string,
    tx?: unknown,
  ): Promise<readonly DiaryCalendarDayRecord[]>;
  findEarliestEntryDateForUser(userId: string, tx?: unknown): Promise<string | null>;
  listEntriesCursor(
    input: {
      readonly userId: string;
      readonly limit: number;
      readonly cursor?: { readonly entryDate: string; readonly entryPublicId: string } | null;
      readonly monthRange?: { readonly startDate: string; readonly endDate: string } | null;
      readonly includeImages: boolean;
    },
    tx?: unknown,
  ): Promise<readonly DiaryEntryWithImagesRecord[]>;
  insertEntry(
    input: Omit<DiaryEntryRow, 'createdAt' | 'updatedAt'> & { readonly now: Date },
    tx?: unknown,
  ): Promise<DiaryEntryRow>;
  updateEntryContent(
    input: {
      readonly entryId: string;
      readonly userId: string;
      readonly expectedVersion: number;
      readonly ciphertext: string;
      readonly cryptoHeader: DiaryCryptoHeaderRecord;
      readonly imageCount: number;
      readonly now: Date;
    },
    tx?: unknown,
  ): Promise<DiaryEntryRow | null>;
  deleteEntryById(entryId: string, userId: string, tx?: unknown): Promise<boolean>;
  countPendingImagesForUser(userId: string, tx?: unknown): Promise<number>;
  insertPendingImage(
    input: Omit<DiaryImageRow, 'entryId' | 'displayOrder' | 'status' | 'createdAt'> & {
      readonly now: Date;
    },
    tx?: unknown,
  ): Promise<DiaryImageRow>;
  findImageByPublicIdForUser(
    userId: string,
    imagePublicId: string,
    tx?: unknown,
  ): Promise<DiaryImageRow | null>;
  listImagesByPublicIdsForUser(
    userId: string,
    publicIds: readonly string[],
    tx?: unknown,
  ): Promise<readonly DiaryImageRow[]>;
  listCommittedImagesForEntry(entryId: string, tx?: unknown): Promise<readonly DiaryImageRow[]>;
  deleteImagesByIds(imageIds: readonly string[], tx?: unknown): Promise<void>;
  commitAndOrderImagesForEntry(
    input: {
      readonly entryId: string;
      readonly items: readonly {
        readonly imageId: string;
        readonly displayOrder: number;
        readonly storageUrl?: string | null;
      }[];
    },
    tx?: unknown,
  ): Promise<readonly DiaryImageRow[]>;
  enqueueStorageDeletions(
    items: readonly {
      readonly id: string;
      readonly userId: string | null;
      readonly storageKey: string;
      readonly storageUrl: string | null;
      readonly now: Date;
    }[],
    tx?: unknown,
  ): Promise<readonly DiaryStorageDeletionRow[]>;
  listExpiredPendingImagesForUser(
    userId: string,
    cutoff: Date,
    limit: number,
    tx?: unknown,
  ): Promise<readonly DiaryImageRow[]>;
  deletePendingImageForUser(imageId: string, userId: string, tx?: unknown): Promise<boolean>;
  listDueStorageDeletionsForUser(
    userId: string,
    now: Date,
    maxAttempts: number,
    limit: number,
    tx?: unknown,
  ): Promise<readonly DiaryStorageDeletionRow[]>;
  completeStorageDeletionForUser(id: string, userId: string, tx?: unknown): Promise<void>;
  failStorageDeletionForUser(
    id: string,
    userId: string,
    nextAttemptAt: Date,
    lastError: string,
    tx?: unknown,
  ): Promise<void>;
  listExpiredPendingImagesSystem(
    cutoff: Date,
    limit: number,
  ): Promise<readonly MaintenancePendingImageRecord[]>;
  deletePendingImageSystem(id: string): Promise<boolean>;
  listDueStorageDeletionsSystem(
    now: Date,
    maxAttempts: number,
    limit: number,
  ): Promise<readonly MaintenanceOutboxRecord[]>;
  completeStorageDeletionSystem(id: string): Promise<boolean>;
  failStorageDeletionSystem(id: string, nextAttemptAt: Date, lastError: string): Promise<boolean>;
}

function asDbExecutor(tx: unknown, fallback: () => Database): Database | DatabaseTransaction {
  return (tx as DatabaseTransaction | undefined) ?? fallback();
}

export class DiaryRepository implements DiaryRepositoryLike {
  private readonly getDatabase: () => Database;

  constructor(getDatabase: () => Database = () => getDb()) {
    this.getDatabase = getDatabase;
  }

  async runInRlsTx<T>(actorUserId: string, callback: (tx: unknown) => Promise<T>): Promise<T> {
    return withRlsContext(actorUserId, (tx) => callback(tx), this.getDatabase());
  }

  async getUserTimezone(
    userId: string,
    tx?: unknown,
  ): Promise<{ readonly timezone: string | null; readonly timezoneChangedAt: Date | null }> {
    const db = asDbExecutor(tx, this.getDatabase);
    const [row] = await db
      .select({
        timezone: users.timezone,
        timezoneChangedAt: users.timezoneChangedAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return {
      timezone: row?.timezone ?? null,
      timezoneChangedAt: row?.timezoneChangedAt ?? null,
    };
  }

  async setUserTimezone(
    input: {
      readonly userId: string;
      readonly timezone: string;
      readonly timezoneChangedAt: Date | null;
      readonly onlyIfNull?: boolean;
    },
    tx?: unknown,
  ): Promise<{
    readonly updated: boolean;
    readonly timezone: string | null;
    readonly timezoneChangedAt: Date | null;
  }> {
    const db = asDbExecutor(tx, this.getDatabase);
    const whereClause = input.onlyIfNull
      ? and(eq(users.id, input.userId), isNull(users.timezone))
      : eq(users.id, input.userId);

    const [updatedRow] = await db
      .update(users)
      .set({
        timezone: input.timezone,
        timezoneChangedAt: input.timezoneChangedAt,
        updatedAt: new Date(),
      })
      .where(whereClause)
      .returning({
        timezone: users.timezone,
        timezoneChangedAt: users.timezoneChangedAt,
      });

    if (updatedRow) {
      return {
        updated: true,
        timezone: updatedRow.timezone,
        timezoneChangedAt: updatedRow.timezoneChangedAt,
      };
    }

    const current = await this.getUserTimezone(input.userId, tx);
    return {
      updated: false,
      timezone: current.timezone,
      timezoneChangedAt: current.timezoneChangedAt,
    };
  }

  async findEntryByDateForUser(
    userId: string,
    entryDate: string,
    tx?: unknown,
  ): Promise<DiaryEntryWithImagesRecord | null> {
    const db = asDbExecutor(tx, this.getDatabase);
    const [entry] = await db
      .select()
      .from(diaryEntries)
      .where(and(eq(diaryEntries.userId, userId), eq(diaryEntries.entryDate, entryDate)))
      .limit(1);
    if (!entry) {
      return null;
    }
    const images = await this.listCommittedImagesForEntry(entry.id, tx);
    return { entry, images };
  }

  async findEntryByPublicIdForUser(
    userId: string,
    entryPublicId: string,
    tx?: unknown,
  ): Promise<DiaryEntryWithImagesRecord | null> {
    const db = asDbExecutor(tx, this.getDatabase);
    const [entry] = await db
      .select()
      .from(diaryEntries)
      .where(and(eq(diaryEntries.userId, userId), eq(diaryEntries.publicId, entryPublicId)))
      .limit(1);
    if (!entry) {
      return null;
    }
    const images = await this.listCommittedImagesForEntry(entry.id, tx);
    return { entry, images };
  }

  async lockEntryByPublicIdForUser(
    userId: string,
    entryPublicId: string,
    tx?: unknown,
  ): Promise<DiaryEntryRow | null> {
    const db = asDbExecutor(tx, this.getDatabase);
    const [entry] = await db
      .select()
      .from(diaryEntries)
      .where(and(eq(diaryEntries.userId, userId), eq(diaryEntries.publicId, entryPublicId)))
      .for('update')
      .limit(1);
    return entry ?? null;
  }

  async findEarliestEntryDateForUser(userId: string, tx?: unknown): Promise<string | null> {
    const db = asDbExecutor(tx, this.getDatabase);
    const [row] = await db
      .select({ entryDate: diaryEntries.entryDate })
      .from(diaryEntries)
      .where(eq(diaryEntries.userId, userId))
      .orderBy(asc(diaryEntries.entryDate))
      .limit(1);
    return row?.entryDate ?? null;
  }

  async listCalendarDaysForMonth(
    userId: string,
    startDate: string,
    endDate: string,
    tx?: unknown,
  ): Promise<readonly DiaryCalendarDayRecord[]> {
    const db = asDbExecutor(tx, this.getDatabase);
    const rows = await db
      .select({
        entryDate: diaryEntries.entryDate,
        publicId: diaryEntries.publicId,
        imageCount: diaryEntries.imageCount,
        editableUntil: diaryEntries.editableUntil,
      })
      .from(diaryEntries)
      .where(
        and(
          eq(diaryEntries.userId, userId),
          gte(diaryEntries.entryDate, startDate),
          lte(diaryEntries.entryDate, endDate),
        ),
      )
      .orderBy(asc(diaryEntries.entryDate));
    return rows;
  }

  async listEntriesCursor(
    input: {
      readonly userId: string;
      readonly limit: number;
      readonly cursor?: { readonly entryDate: string; readonly entryPublicId: string } | null;
      readonly monthRange?: { readonly startDate: string; readonly endDate: string } | null;
      readonly includeImages: boolean;
    },
    tx?: unknown,
  ): Promise<readonly DiaryEntryWithImagesRecord[]> {
    const db = asDbExecutor(tx, this.getDatabase);
    const conditions = [eq(diaryEntries.userId, input.userId)];

    if (input.monthRange) {
      conditions.push(gte(diaryEntries.entryDate, input.monthRange.startDate));
      conditions.push(lte(diaryEntries.entryDate, input.monthRange.endDate));
    }

    if (input.cursor) {
      const [cursorAnchor] = await db
        .select({ id: diaryEntries.id, entryDate: diaryEntries.entryDate })
        .from(diaryEntries)
        .where(
          and(
            eq(diaryEntries.userId, input.userId),
            eq(diaryEntries.publicId, input.cursor.entryPublicId),
          ),
        )
        .limit(1);

      if (cursorAnchor) {
        const cursorCond = or(
          lt(diaryEntries.entryDate, cursorAnchor.entryDate),
          and(
            eq(diaryEntries.entryDate, cursorAnchor.entryDate),
            lt(diaryEntries.id, cursorAnchor.id),
          ),
        );
        if (cursorCond) {
          conditions.push(cursorCond);
        }
      } else {
        conditions.push(lt(diaryEntries.entryDate, input.cursor.entryDate));
      }
    }

    const entries = await db
      .select()
      .from(diaryEntries)
      .where(and(...conditions))
      .orderBy(desc(diaryEntries.entryDate), desc(diaryEntries.id))
      .limit(input.limit + 1);

    if (!input.includeImages || entries.length === 0) {
      return entries.map((entry) => ({ entry, images: [] }));
    }

    const entryIds = entries.map((e) => e.id);
    const allImages = await db
      .select()
      .from(diaryImages)
      .where(and(inArray(diaryImages.entryId, entryIds), eq(diaryImages.status, 'committed')))
      .orderBy(asc(diaryImages.displayOrder));

    const imagesByEntryId = new Map<string, DiaryImageRow[]>();
    for (const img of allImages) {
      if (!img.entryId) {
        continue;
      }
      const list = imagesByEntryId.get(img.entryId);
      if (list) {
        list.push(img);
      } else {
        imagesByEntryId.set(img.entryId, [img]);
      }
    }

    return entries.map((entry) => ({
      entry,
      images: imagesByEntryId.get(entry.id) ?? [],
    }));
  }

  async insertEntry(
    input: Omit<DiaryEntryRow, 'createdAt' | 'updatedAt'> & { readonly now: Date },
    tx?: unknown,
  ): Promise<DiaryEntryRow> {
    const db = asDbExecutor(tx, this.getDatabase);
    const [row] = await db
      .insert(diaryEntries)
      .values({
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
      })
      .returning();
    if (!row) {
      throw new Error('Không thể tạo trang nhật ký.');
    }
    return row;
  }

  async updateEntryContent(
    input: {
      readonly entryId: string;
      readonly userId: string;
      readonly expectedVersion: number;
      readonly ciphertext: string;
      readonly cryptoHeader: DiaryCryptoHeaderRecord;
      readonly imageCount: number;
      readonly now: Date;
    },
    tx?: unknown,
  ): Promise<DiaryEntryRow | null> {
    const db = asDbExecutor(tx, this.getDatabase);
    const [updated] = await db
      .update(diaryEntries)
      .set({
        ciphertext: input.ciphertext,
        cryptoHeader: input.cryptoHeader,
        imageCount: input.imageCount,
        version: sql`${diaryEntries.version} + 1`,
        updatedAt: input.now,
      })
      .where(
        and(
          eq(diaryEntries.id, input.entryId),
          eq(diaryEntries.userId, input.userId),
          eq(diaryEntries.version, input.expectedVersion),
        ),
      )
      .returning();
    return updated ?? null;
  }

  async deleteEntryById(entryId: string, userId: string, tx?: unknown): Promise<boolean> {
    const db = asDbExecutor(tx, this.getDatabase);
    const deleted = await db
      .delete(diaryEntries)
      .where(and(eq(diaryEntries.id, entryId), eq(diaryEntries.userId, userId)))
      .returning({ id: diaryEntries.id });
    return deleted.length > 0;
  }

  async countPendingImagesForUser(userId: string, tx?: unknown): Promise<number> {
    const db = asDbExecutor(tx, this.getDatabase);
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(diaryImages)
      .where(and(eq(diaryImages.userId, userId), eq(diaryImages.status, 'pending')));
    return row?.count ?? 0;
  }

  async insertPendingImage(
    input: Omit<DiaryImageRow, 'entryId' | 'displayOrder' | 'status' | 'createdAt'> & {
      readonly now: Date;
    },
    tx?: unknown,
  ): Promise<DiaryImageRow> {
    const db = asDbExecutor(tx, this.getDatabase);
    const [row] = await db
      .insert(diaryImages)
      .values({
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
      })
      .returning();
    if (!row) {
      throw new Error('Không thể khởi tạo ảnh nhật ký.');
    }
    return row;
  }

  async findImageByPublicIdForUser(
    userId: string,
    imagePublicId: string,
    tx?: unknown,
  ): Promise<DiaryImageRow | null> {
    const db = asDbExecutor(tx, this.getDatabase);
    const [row] = await db
      .select()
      .from(diaryImages)
      .where(and(eq(diaryImages.userId, userId), eq(diaryImages.publicId, imagePublicId)))
      .limit(1);
    return row ?? null;
  }

  async listImagesByPublicIdsForUser(
    userId: string,
    publicIds: readonly string[],
    tx?: unknown,
  ): Promise<readonly DiaryImageRow[]> {
    if (publicIds.length === 0) {
      return [];
    }
    const db = asDbExecutor(tx, this.getDatabase);
    return db
      .select()
      .from(diaryImages)
      .where(and(eq(diaryImages.userId, userId), inArray(diaryImages.publicId, [...publicIds])))
      .for('update');
  }

  async listCommittedImagesForEntry(
    entryId: string,
    tx?: unknown,
  ): Promise<readonly DiaryImageRow[]> {
    const db = asDbExecutor(tx, this.getDatabase);
    return db
      .select()
      .from(diaryImages)
      .where(and(eq(diaryImages.entryId, entryId), eq(diaryImages.status, 'committed')))
      .orderBy(asc(diaryImages.displayOrder));
  }

  async deleteImagesByIds(imageIds: readonly string[], tx?: unknown): Promise<void> {
    if (imageIds.length === 0) {
      return;
    }
    const db = asDbExecutor(tx, this.getDatabase);
    await db.delete(diaryImages).where(inArray(diaryImages.id, [...imageIds]));
  }

  async commitAndOrderImagesForEntry(
    input: {
      readonly entryId: string;
      readonly items: readonly {
        readonly imageId: string;
        readonly displayOrder: number;
        readonly storageUrl?: string | null;
      }[];
    },
    tx?: unknown,
  ): Promise<readonly DiaryImageRow[]> {
    const db = asDbExecutor(tx, this.getDatabase);
    const updatedRows: DiaryImageRow[] = [];
    for (const item of input.items) {
      const [row] = await db
        .update(diaryImages)
        .set({
          entryId: input.entryId,
          displayOrder: item.displayOrder,
          status: 'committed',
          ...(item.storageUrl !== undefined ? { storageUrl: item.storageUrl } : {}),
        })
        .where(eq(diaryImages.id, item.imageId))
        .returning();
      if (row) {
        updatedRows.push(row);
      }
    }
    return updatedRows.sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  }

  async enqueueStorageDeletions(
    items: readonly {
      readonly id: string;
      readonly userId: string | null;
      readonly storageKey: string;
      readonly storageUrl: string | null;
      readonly now: Date;
    }[],
    tx?: unknown,
  ): Promise<readonly DiaryStorageDeletionRow[]> {
    if (items.length === 0) {
      return [];
    }
    const db = asDbExecutor(tx, this.getDatabase);
    return db
      .insert(diaryStorageDeletions)
      .values(
        items.map((item) => ({
          id: item.id,
          userId: item.userId,
          storageKey: item.storageKey,
          storageUrl: item.storageUrl,
          attempts: 0,
          nextAttemptAt: item.now,
          lastError: null,
          createdAt: item.now,
        })),
      )
      .returning();
  }

  async listExpiredPendingImagesForUser(
    userId: string,
    cutoff: Date,
    limit: number,
    tx?: unknown,
  ): Promise<readonly DiaryImageRow[]> {
    const db = asDbExecutor(tx, this.getDatabase);
    return db
      .select()
      .from(diaryImages)
      .where(
        and(
          eq(diaryImages.userId, userId),
          eq(diaryImages.status, 'pending'),
          lt(diaryImages.createdAt, cutoff),
        ),
      )
      .orderBy(asc(diaryImages.createdAt))
      .limit(limit);
  }

  async deletePendingImageForUser(imageId: string, userId: string, tx?: unknown): Promise<boolean> {
    const db = asDbExecutor(tx, this.getDatabase);
    const deleted = await db
      .delete(diaryImages)
      .where(
        and(
          eq(diaryImages.id, imageId),
          eq(diaryImages.userId, userId),
          eq(diaryImages.status, 'pending'),
        ),
      )
      .returning({ id: diaryImages.id });
    return deleted.length > 0;
  }

  async listDueStorageDeletionsForUser(
    userId: string,
    now: Date,
    maxAttempts: number,
    limit: number,
    tx?: unknown,
  ): Promise<readonly DiaryStorageDeletionRow[]> {
    const db = asDbExecutor(tx, this.getDatabase);
    return db
      .select()
      .from(diaryStorageDeletions)
      .where(
        and(
          eq(diaryStorageDeletions.userId, userId),
          lte(diaryStorageDeletions.nextAttemptAt, now),
          lt(diaryStorageDeletions.attempts, maxAttempts),
        ),
      )
      .orderBy(asc(diaryStorageDeletions.nextAttemptAt), asc(diaryStorageDeletions.createdAt))
      .limit(limit);
  }

  async completeStorageDeletionForUser(id: string, userId: string, tx?: unknown): Promise<void> {
    const db = asDbExecutor(tx, this.getDatabase);
    await db
      .delete(diaryStorageDeletions)
      .where(and(eq(diaryStorageDeletions.id, id), eq(diaryStorageDeletions.userId, userId)));
  }

  async failStorageDeletionForUser(
    id: string,
    userId: string,
    nextAttemptAt: Date,
    lastError: string,
    tx?: unknown,
  ): Promise<void> {
    const db = asDbExecutor(tx, this.getDatabase);
    await db
      .update(diaryStorageDeletions)
      .set({
        attempts: sql`LEAST(${diaryStorageDeletions.attempts} + 1, 10)`,
        nextAttemptAt,
        lastError: lastError.slice(0, 256),
      })
      .where(and(eq(diaryStorageDeletions.id, id), eq(diaryStorageDeletions.userId, userId)));
  }

  async listExpiredPendingImagesSystem(
    cutoff: Date,
    limit: number,
  ): Promise<readonly MaintenancePendingImageRecord[]> {
    const result = await this.getDatabase().execute(
      sql`SELECT id, storage_key, storage_url FROM public.diary_list_expired_pending_images(${cutoff.toISOString()}::timestamptz, ${limit}::integer)`,
    );
    const rows =
      (result as unknown as { readonly rows?: readonly Record<string, unknown>[] }).rows ?? [];
    return rows.map((row) => ({
      id: String(row.id),
      storageKey: String(row.storage_key),
      storageUrl: typeof row.storage_url === 'string' ? row.storage_url : null,
    }));
  }

  async deletePendingImageSystem(id: string): Promise<boolean> {
    const result = await this.getDatabase().execute(
      sql`SELECT public.diary_delete_pending_image_by_id(${id}::uuid) AS deleted`,
    );
    const rows =
      (result as unknown as { readonly rows?: readonly Record<string, unknown>[] }).rows ?? [];
    return Boolean(rows[0]?.deleted);
  }

  async listDueStorageDeletionsSystem(
    now: Date,
    maxAttempts: number,
    limit: number,
  ): Promise<readonly MaintenanceOutboxRecord[]> {
    const result = await this.getDatabase().execute(
      sql`SELECT id, storage_key, storage_url, attempts FROM public.diary_list_due_storage_deletions(${now.toISOString()}::timestamptz, ${maxAttempts}::integer, ${limit}::integer)`,
    );
    const rows =
      (result as unknown as { readonly rows?: readonly Record<string, unknown>[] }).rows ?? [];
    return rows.map((row) => ({
      id: String(row.id),
      storageKey: String(row.storage_key),
      storageUrl: typeof row.storage_url === 'string' ? row.storage_url : null,
      attempts: Number(row.attempts ?? 0),
    }));
  }

  async completeStorageDeletionSystem(id: string): Promise<boolean> {
    const result = await this.getDatabase().execute(
      sql`SELECT public.diary_complete_storage_deletion(${id}::uuid) AS deleted`,
    );
    const rows =
      (result as unknown as { readonly rows?: readonly Record<string, unknown>[] }).rows ?? [];
    return Boolean(rows[0]?.deleted);
  }

  async failStorageDeletionSystem(
    id: string,
    nextAttemptAt: Date,
    lastError: string,
  ): Promise<boolean> {
    const result = await this.getDatabase().execute(
      sql`SELECT public.diary_fail_storage_deletion(${id}::uuid, ${nextAttemptAt.toISOString()}::timestamptz, ${lastError.slice(0, 256)}::varchar) AS updated`,
    );
    const rows =
      (result as unknown as { readonly rows?: readonly Record<string, unknown>[] }).rows ?? [];
    return Boolean(rows[0]?.updated);
  }
}
