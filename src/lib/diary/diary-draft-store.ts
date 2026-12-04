import { clearDiaryClientMemoryCache } from '@/lib/diary/diary-cipher';

const DRAFT_DB_NAME = 'tomato_diary_drafts_v1';
const DRAFT_STORE_NAME = 'drafts';
const DRAFT_DB_VERSION = 1;

export interface DiaryDraftLocalPhoto {
  readonly clientId: string;
  readonly blob: Blob;
  readonly mimeType: 'image/webp' | 'image/jpeg';
  readonly width: number;
  readonly height: number;
  readonly thumbhash?: string;
}

export interface DiaryDraftRecord {
  readonly mode: 'create' | 'edit';
  readonly entryPublicId?: string;
  readonly baseVersion?: number;
  readonly text: string;
  readonly keptImagePublicIds: readonly string[];
  readonly localPhotos: readonly DiaryDraftLocalPhoto[];
  readonly updatedAt: number;
}

const memoryDraftFallback = new Map<string, DiaryDraftRecord>();
let sharedDraftDbPromise: Promise<IDBDatabase> | null = null;

function buildDraftKey(userPublicId: string, entryDate: string): string {
  return `${userPublicId.trim().toLowerCase()}:${entryDate.trim()}`;
}

function isIndexedDbAvailable(): boolean {
  return typeof globalThis.indexedDB !== 'undefined' && globalThis.indexedDB !== null;
}

function getDraftDb(): Promise<IDBDatabase> {
  if (sharedDraftDbPromise) {
    return sharedDraftDbPromise;
  }
  sharedDraftDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = globalThis.indexedDB.open(DRAFT_DB_NAME, DRAFT_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DRAFT_STORE_NAME)) {
        db.createObjectStore(DRAFT_STORE_NAME);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        sharedDraftDbPromise = null;
        try {
          db.close();
        } catch {
          // Ignore already closed DB.
        }
      };
      db.onclose = () => {
        sharedDraftDbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      sharedDraftDbPromise = null;
      reject(req.error ?? new Error('Không thể mở kho bản nháp cục bộ'));
    };
  });
  return sharedDraftDbPromise;
}

export async function saveDiaryDraft(
  userPublicId: string,
  entryDate: string,
  draft: DiaryDraftRecord,
): Promise<void> {
  const key = buildDraftKey(userPublicId, entryDate);
  memoryDraftFallback.set(key, draft);
  if (!isIndexedDbAvailable()) {
    return;
  }
  try {
    const db = await getDraftDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE_NAME, 'readwrite');
      const req = tx.objectStore(DRAFT_STORE_NAME).put(draft, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    sharedDraftDbPromise = null;
  }
}

export async function loadDiaryDraft(
  userPublicId: string,
  entryDate: string,
): Promise<DiaryDraftRecord | null> {
  const key = buildDraftKey(userPublicId, entryDate);
  const inRam = memoryDraftFallback.get(key);
  if (inRam) {
    return inRam;
  }
  if (!isIndexedDbAvailable()) {
    return null;
  }
  try {
    const db = await getDraftDb();
    const found = await new Promise<DiaryDraftRecord | null>((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE_NAME, 'readonly');
      const req = tx.objectStore(DRAFT_STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as DiaryDraftRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    if (found) {
      memoryDraftFallback.set(key, found);
    }
    return found;
  } catch {
    sharedDraftDbPromise = null;
    return memoryDraftFallback.get(key) ?? null;
  }
}

export async function deleteDiaryDraft(userPublicId: string, entryDate: string): Promise<void> {
  const key = buildDraftKey(userPublicId, entryDate);
  memoryDraftFallback.delete(key);
  if (!isIndexedDbAvailable()) {
    return;
  }
  try {
    const db = await getDraftDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE_NAME, 'readwrite');
      const req = tx.objectStore(DRAFT_STORE_NAME).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    sharedDraftDbPromise = null;
  }
}

export async function clearDiaryDraftsForUser(userPublicId?: string | null): Promise<void> {
  const prefix = userPublicId ? `${userPublicId.trim().toLowerCase()}:` : null;

  for (const key of Array.from(memoryDraftFallback.keys())) {
    if (!prefix || key.startsWith(prefix)) {
      memoryDraftFallback.delete(key);
    }
  }

  if (!isIndexedDbAvailable()) {
    return;
  }
  try {
    const db = await getDraftDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE_NAME, 'readwrite');
      const store = tx.objectStore(DRAFT_STORE_NAME);
      if (!prefix) {
        const clearReq = store.clear();
        clearReq.onsuccess = () => resolve();
        clearReq.onerror = () => reject(clearReq.error);
        return;
      }
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) {
          resolve();
          return;
        }
        if (typeof cursor.key === 'string' && cursor.key.startsWith(prefix)) {
          cursor.delete();
        }
        cursor.continue();
      };
      cursorReq.onerror = () => reject(cursorReq.error);
    });
  } catch {
    sharedDraftDbPromise = null;
  }
}

/**
 * Shared logout & current-session revocation hygiene hook:
 * revokes all decrypted Diary ObjectURLs, clears in-memory decrypted/search caches,
 * and removes local IndexedDB drafts for the signed-out account (or all accounts if omitted).
 */
export async function cleanupDiaryClientOnLogout(userPublicId?: string | null): Promise<void> {
  clearDiaryClientMemoryCache();
  await clearDiaryDraftsForUser(userPublicId);
}
