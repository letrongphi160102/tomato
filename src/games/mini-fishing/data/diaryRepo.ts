import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

import { getSpeciesById } from '@/games/mini-fishing/config/species';
import type { MiniFishingLocale } from '@/games/mini-fishing/ui/copyTypes';

export const DIARY_DB_NAME = 'tomato-mini-fishing';
export const DIARY_DB_VERSION = 1;
export const DIARY_STORE_NAME = 'catches';

export interface CatchRecord {
  readonly id: string;
  readonly userKey: string;
  readonly speciesId: string;
  readonly weightG: number;
  readonly caughtAt: string;
  readonly dateKey: string;
  readonly schemaVersion: 1;
}

export interface DiaryDateGroup {
  readonly dateKey: string;
  readonly items: readonly CatchRecord[];
}

export interface DiaryStorageAdapter {
  put(record: CatchRecord): Promise<void>;
  listByUser(userKey: string): Promise<CatchRecord[]>;
}

export interface DiarySaveResult {
  readonly persisted: boolean;
}

export interface FishingDiaryRepo {
  saveCatch(record: CatchRecord): Promise<DiarySaveResult>;
  listByUser(userKey: string): Promise<readonly CatchRecord[]>;
  isUsingMemoryFallback(): boolean;
}

interface MiniFishingDbSchema extends DBSchema {
  catches: {
    key: string;
    value: CatchRecord;
    indexes: {
      byUserDate: [string, string];
      byUserTime: [string, string];
    };
  };
}

function sortCatchesNewestFirst(records: readonly CatchRecord[]): CatchRecord[] {
  return [...records].sort((a, b) => {
    if (a.caughtAt === b.caughtAt) {
      return b.id.localeCompare(a.id);
    }
    return a.caughtAt < b.caughtAt ? 1 : -1;
  });
}

/**
 * PR-21: Groups records by local `dateKey` (newest date first, newest catch within each day first).
 */
export function groupCatchRecordsByDate(
  records: readonly CatchRecord[],
): readonly DiaryDateGroup[] {
  const sorted = sortCatchesNewestFirst(records);
  const byDate = new Map<string, CatchRecord[]>();

  for (const rec of sorted) {
    const bucket = byDate.get(rec.dateKey);
    if (bucket) {
      bucket.push(rec);
    } else {
      byDate.set(rec.dateKey, [rec]);
    }
  }

  return Array.from(byDate.entries())
    .sort(([dateA], [dateB]) => (dateA < dateB ? 1 : dateA > dateB ? -1 : 0))
    .map(([dateKey, items]) => ({ dateKey, items }));
}

/**
 * DT-04: Resolves localized species name or safe fallback if an older record references a retired species ID.
 */
export function resolveDiarySpeciesLabel(
  speciesId: string,
  locale: MiniFishingLocale,
  unknownFallback: string,
): string {
  const species = getSpeciesById(speciesId);
  if (!species) {
    return unknownFallback;
  }
  return locale === 'en' ? species.name.en : species.name.vi;
}

function createIndexedDbAdapter(): DiaryStorageAdapter {
  let dbPromise: Promise<IDBPDatabase<MiniFishingDbSchema>> | null = null;
  let persistRequested = false;

  const getDb = (): Promise<IDBPDatabase<MiniFishingDbSchema>> => {
    if (typeof indexedDB === 'undefined') {
      return Promise.reject(new Error('IndexedDB unavailable'));
    }
    if (!persistRequested) {
      persistRequested = true;
      // DT-03: Politely ask browser for persistent storage (best-effort, never blocks gameplay)
      try {
        if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
          void navigator.storage.persist().catch(() => undefined);
        }
      } catch {
        // Ignore storage permission errors
      }
    }
    if (!dbPromise) {
      dbPromise = openDB<MiniFishingDbSchema>(DIARY_DB_NAME, DIARY_DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains(DIARY_STORE_NAME)) {
            const store = db.createObjectStore(DIARY_STORE_NAME, { keyPath: 'id' });
            store.createIndex('byUserDate', ['userKey', 'dateKey']);
            store.createIndex('byUserTime', ['userKey', 'caughtAt']);
          }
        },
      });
    }
    return dbPromise;
  };

  return {
    async put(record) {
      const db = await getDb();
      await db.put(DIARY_STORE_NAME, record);
    },
    async listByUser(userKey) {
      const db = await getDb();
      const range = IDBKeyRange.bound([userKey, ''], [userKey, '\uffff']);
      return db.getAllFromIndex(DIARY_STORE_NAME, 'byUserTime', range);
    },
  };
}

/**
 * DT-02, Q4, B3: Single diary repository abstraction backed by IndexedDB (`idb`) with automatic
 * in-memory fallback whenever IndexedDB is blocked, private-mode restricted, or full.
 */
export function createFishingDiaryRepo(options?: {
  readonly adapter?: DiaryStorageAdapter;
}): FishingDiaryRepo {
  const adapter = options?.adapter ?? createIndexedDbAdapter();
  const memoryFallbackStore = new Map<string, CatchRecord>();
  let usingMemoryFallback = false;

  return {
    async saveCatch(record: CatchRecord): Promise<DiarySaveResult> {
      // Keep RAM mirror up-to-date so reads remain seamless if storage degrades mid-session
      memoryFallbackStore.set(record.id, record);
      if (usingMemoryFallback) {
        return { persisted: false };
      }

      try {
        await adapter.put(record);
        return { persisted: true };
      } catch {
        usingMemoryFallback = true;
        return { persisted: false };
      }
    },

    async listByUser(userKey: string): Promise<readonly CatchRecord[]> {
      if (!usingMemoryFallback) {
        try {
          const rows = await adapter.listByUser(userKey);
          for (const row of rows) {
            memoryFallbackStore.set(row.id, row);
          }
          return sortCatchesNewestFirst(rows);
        } catch {
          usingMemoryFallback = true;
        }
      }

      const memRows = Array.from(memoryFallbackStore.values()).filter(
        (rec) => rec.userKey === userKey,
      );
      return sortCatchesNewestFirst(memRows);
    },

    isUsingMemoryFallback(): boolean {
      return usingMemoryFallback;
    },
  };
}
