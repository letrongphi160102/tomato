import '@/core/validation/zod-config';
import { z } from 'zod';

import { HUMAN_EXHIBIT_ID } from '@/lib/science-museum/exhibits/human/stages';
import type { AudioPreference } from '@/lib/science-museum/types';

export const MUSEUM_PROGRESS_STORAGE_KEY = 'tomato_museum_progress_v1';

const SAFE_IDENTIFIER_REGEX = /^[a-z0-9_-]{1,64}$/;
const MAX_VISITED_STAGES = 64;
const MAX_DISCOVERED_HOTSPOTS = 256;

const safeIdentifierSchema = z.string().regex(SAFE_IDENTIFIER_REGEX);

const audioPreferenceSchema = z.enum(['unset', 'enabled', 'muted']);

const exhibitProgressSchema = z.object({
  lastStageId: safeIdentifierSchema.nullable(),
  visitedStageIds: z.array(safeIdentifierSchema).max(MAX_VISITED_STAGES),
  discoveredHotspotIds: z.array(safeIdentifierSchema).max(MAX_DISCOVERED_HOTSPOTS),
  introSeen: z.boolean(),
  audioPreference: audioPreferenceSchema.default('unset'),
  updatedAt: z.string().min(1).max(64),
});

const museumProgressDataSchema = z.object({
  version: z.literal(1),
  exhibits: z
    .object({
      human: exhibitProgressSchema,
    })
    .catchall(exhibitProgressSchema),
});

export interface ExhibitProgressRecord {
  readonly lastStageId: string | null;
  readonly visitedStageIds: readonly string[];
  readonly discoveredHotspotIds: readonly string[];
  readonly introSeen: boolean;
  readonly audioPreference: AudioPreference;
  readonly updatedAt: string;
}

export interface MuseumProgressData {
  readonly version: 1;
  readonly exhibits: Readonly<
    {
      readonly human: ExhibitProgressRecord;
    } & Record<string, ExhibitProgressRecord>
  >;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function dedupeIds(ids: readonly string[], maxItems: number): readonly string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    if (SAFE_IDENTIFIER_REGEX.test(id) && !seen.has(id)) {
      seen.add(id);
      result.push(id);
      if (result.length >= maxItems) {
        break;
      }
    }
  }
  return result;
}

function normalizeExhibitProgress(record: ExhibitProgressRecord): ExhibitProgressRecord {
  return {
    lastStageId:
      record.lastStageId !== null && SAFE_IDENTIFIER_REGEX.test(record.lastStageId)
        ? record.lastStageId
        : null,
    visitedStageIds: dedupeIds(record.visitedStageIds, MAX_VISITED_STAGES),
    discoveredHotspotIds: dedupeIds(record.discoveredHotspotIds, MAX_DISCOVERED_HOTSPOTS),
    introSeen: Boolean(record.introSeen),
    audioPreference: record.audioPreference,
    updatedAt: record.updatedAt || new Date().toISOString(),
  };
}

export function createEmptyExhibitProgress(
  nowIso = new Date().toISOString(),
): ExhibitProgressRecord {
  return {
    lastStageId: null,
    visitedStageIds: [],
    discoveredHotspotIds: [],
    introSeen: false,
    audioPreference: 'unset',
    updatedAt: nowIso,
  };
}

export function createDefaultMuseumProgress(nowIso = new Date().toISOString()): MuseumProgressData {
  return {
    version: 1,
    exhibits: {
      human: createEmptyExhibitProgress(nowIso),
    },
  };
}

function resolveStorage(explicitStorage?: StorageLike | null): StorageLike | null {
  if (explicitStorage !== undefined) {
    return explicitStorage;
  }
  try {
    if (typeof window === 'undefined') {
      return null;
    }
    const candidate = window.localStorage;
    if (
      !candidate ||
      typeof candidate.getItem !== 'function' ||
      typeof candidate.setItem !== 'function' ||
      typeof candidate.removeItem !== 'function'
    ) {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

export function clearInvalidProgressFallback(storage?: StorageLike | null): MuseumProgressData {
  const fallback = createDefaultMuseumProgress();
  const resolved = resolveStorage(storage);
  if (!resolved) {
    return fallback;
  }

  try {
    resolved.setItem(MUSEUM_PROGRESS_STORAGE_KEY, JSON.stringify(fallback));
  } catch {
    try {
      resolved.removeItem(MUSEUM_PROGRESS_STORAGE_KEY);
    } catch {
      // Storage unavailable or restricted (e.g., SecurityError / QuotaExceededError).
    }
  }

  return fallback;
}

export function readMuseumProgress(storage?: StorageLike | null): MuseumProgressData {
  const resolved = resolveStorage(storage);
  if (!resolved) {
    return createDefaultMuseumProgress();
  }

  let raw: string | null = null;
  try {
    raw = resolved.getItem(MUSEUM_PROGRESS_STORAGE_KEY);
  } catch {
    return createDefaultMuseumProgress();
  }

  if (raw === null) {
    return createDefaultMuseumProgress();
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return clearInvalidProgressFallback(resolved);
  }

  const validated = museumProgressDataSchema.safeParse(parsedJson);
  if (!validated.success) {
    return clearInvalidProgressFallback(resolved);
  }

  const normalizedExhibits: Record<string, ExhibitProgressRecord> = {};
  for (const [key, entry] of Object.entries(validated.data.exhibits)) {
    if (SAFE_IDENTIFIER_REGEX.test(key)) {
      normalizedExhibits[key] = normalizeExhibitProgress(entry);
    }
  }

  const humanRecord = normalizedExhibits[HUMAN_EXHIBIT_ID] ?? createEmptyExhibitProgress();

  return {
    version: 1,
    exhibits: {
      ...normalizedExhibits,
      human: humanRecord,
    },
  };
}

export function writeMuseumProgress(
  progress: MuseumProgressData,
  storage?: StorageLike | null,
): boolean {
  const validated = museumProgressDataSchema.safeParse(progress);
  if (!validated.success) {
    return false;
  }

  const resolved = resolveStorage(storage);
  if (!resolved) {
    return false;
  }

  const normalizedExhibits: Record<string, ExhibitProgressRecord> = {};
  for (const [key, entry] of Object.entries(validated.data.exhibits)) {
    if (SAFE_IDENTIFIER_REGEX.test(key)) {
      normalizedExhibits[key] = normalizeExhibitProgress(entry);
    }
  }

  const payload: MuseumProgressData = {
    version: 1,
    exhibits: {
      ...normalizedExhibits,
      human: normalizedExhibits[HUMAN_EXHIBIT_ID] ?? createEmptyExhibitProgress(),
    },
  };

  try {
    resolved.setItem(MUSEUM_PROGRESS_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function updateExhibitRecord(
  exhibitId: string,
  updater: (current: ExhibitProgressRecord, nowIso: string) => ExhibitProgressRecord,
  storage?: StorageLike | null,
): MuseumProgressData {
  const currentProgress = readMuseumProgress(storage);
  if (!SAFE_IDENTIFIER_REGEX.test(exhibitId)) {
    return currentProgress;
  }

  const nowIso = new Date().toISOString();
  const currentRecord = currentProgress.exhibits[exhibitId] ?? createEmptyExhibitProgress(nowIso);
  const nextRecord = normalizeExhibitProgress(updater(currentRecord, nowIso));

  const nextProgress: MuseumProgressData = {
    version: 1,
    exhibits: {
      ...currentProgress.exhibits,
      [exhibitId]: nextRecord,
      human: exhibitId === HUMAN_EXHIBIT_ID ? nextRecord : currentProgress.exhibits.human,
    },
  };

  writeMuseumProgress(nextProgress, storage);
  return nextProgress;
}

export function markStageVisited(
  exhibitId: string,
  stageId: string,
  storage?: StorageLike | null,
): MuseumProgressData {
  if (!SAFE_IDENTIFIER_REGEX.test(stageId)) {
    return readMuseumProgress(storage);
  }
  return updateExhibitRecord(
    exhibitId,
    (record, nowIso) => ({
      ...record,
      lastStageId: stageId,
      visitedStageIds: record.visitedStageIds.includes(stageId)
        ? record.visitedStageIds
        : [...record.visitedStageIds, stageId],
      updatedAt: nowIso,
    }),
    storage,
  );
}

export function markHotspotDiscovered(
  exhibitId: string,
  hotspotId: string,
  storage?: StorageLike | null,
): MuseumProgressData {
  if (!SAFE_IDENTIFIER_REGEX.test(hotspotId)) {
    return readMuseumProgress(storage);
  }
  return updateExhibitRecord(
    exhibitId,
    (record, nowIso) => ({
      ...record,
      discoveredHotspotIds: record.discoveredHotspotIds.includes(hotspotId)
        ? record.discoveredHotspotIds
        : [...record.discoveredHotspotIds, hotspotId],
      updatedAt: nowIso,
    }),
    storage,
  );
}

export function setExhibitAudioPreference(
  exhibitId: string,
  preference: AudioPreference,
  storage?: StorageLike | null,
): MuseumProgressData {
  return updateExhibitRecord(
    exhibitId,
    (record, nowIso) => ({
      ...record,
      audioPreference: preference,
      updatedAt: nowIso,
    }),
    storage,
  );
}

export function markExhibitIntroSeen(
  exhibitId: string,
  storage?: StorageLike | null,
): MuseumProgressData {
  return updateExhibitRecord(
    exhibitId,
    (record, nowIso) => ({
      ...record,
      introSeen: true,
      updatedAt: nowIso,
    }),
    storage,
  );
}
