import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  MUSEUM_PROGRESS_STORAGE_KEY,
  clearInvalidProgressFallback,
  createDefaultMuseumProgress,
  markExhibitIntroSeen,
  markHotspotDiscovered,
  markStageVisited,
  readMuseumProgress,
  setExhibitAudioPreference,
  writeMuseumProgress,
  type StorageLike,
} from '@/lib/science-museum/progress/progress-storage';

function createMemoryStorage(): StorageLike & { readonly store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

describe('Science Museum — Resilient Local Progress Storage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('round-trips valid progress data and deduplicates visitedStageIds and discoveredHotspotIds', () => {
    const storage = createMemoryStorage();

    const initial = readMuseumProgress(storage);
    expect(initial.version).toBe(1);
    expect(initial.exhibits.human.audioPreference).toBe('unset');
    expect(initial.exhibits.human.visitedStageIds).toEqual([]);
    expect(initial.exhibits.human.discoveredHotspotIds).toEqual([]);

    markStageVisited('human', 'stage-01-pikaia', storage);
    markStageVisited('human', 'stage-01-pikaia', storage);
    markStageVisited('human', 'stage-04-lucy', storage);

    markHotspotDiscovered('human', 'anomalocaris', storage);
    markHotspotDiscovered('human', 'anomalocaris', storage);
    markHotspotDiscovered('human', 'savanna', storage);
    setExhibitAudioPreference('human', 'muted', storage);
    markExhibitIntroSeen('human', storage);

    const loaded = readMuseumProgress(storage);
    expect(loaded.exhibits.human.lastStageId).toBe('stage-04-lucy');
    expect(loaded.exhibits.human.visitedStageIds).toEqual(['stage-01-pikaia', 'stage-04-lucy']);
    expect(loaded.exhibits.human.discoveredHotspotIds).toEqual(['anomalocaris', 'savanna']);
    expect(loaded.exhibits.human.audioPreference).toBe('muted');
    expect(loaded.exhibits.human.introSeen).toBe(true);

    // Explicit writeMuseumProgress round-trip
    const custom = createDefaultMuseumProgress('2026-12-14T00:00:00.000Z');
    const saved = writeMuseumProgress(
      {
        version: 1,
        exhibits: {
          human: {
            ...custom.exhibits.human,
            visitedStageIds: ['stage-02-tiktaalik', 'stage-02-tiktaalik'],
            discoveredHotspotIds: ['arthropods', 'arthropods'],
            audioPreference: 'enabled',
          },
        },
      },
      storage,
    );
    expect(saved).toBe(true);

    const reloaded = readMuseumProgress(storage);
    expect(reloaded.exhibits.human.visitedStageIds).toEqual(['stage-02-tiktaalik']);
    expect(reloaded.exhibits.human.discoveredHotspotIds).toEqual(['arthropods']);
    expect(reloaded.exhibits.human.audioPreference).toBe('enabled');
  });

  it('recovers cleanly from corrupted JSON, unknown version, and missing required fields', () => {
    const storage = createMemoryStorage();

    // Corrupted JSON
    storage.setItem(MUSEUM_PROGRESS_STORAGE_KEY, '{not-valid-json');
    const fromBadJson = readMuseumProgress(storage);
    expect(fromBadJson.version).toBe(1);
    expect(fromBadJson.exhibits.human.discoveredHotspotIds).toEqual([]);
    expect(JSON.parse(storage.getItem(MUSEUM_PROGRESS_STORAGE_KEY)!).version).toBe(1);

    // Unknown schema version
    storage.setItem(
      MUSEUM_PROGRESS_STORAGE_KEY,
      JSON.stringify({ version: 99, exhibits: { human: {} } }),
    );
    const fromBadVersion = readMuseumProgress(storage);
    expect(fromBadVersion.version).toBe(1);
    expect(fromBadVersion.exhibits.human.visitedStageIds).toEqual([]);

    // Missing required fields / malformed types
    storage.setItem(
      MUSEUM_PROGRESS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        exhibits: { human: { lastStageId: 123, visitedStageIds: 'oops' } },
      }),
    );
    const fromBadShape = readMuseumProgress(storage);
    expect(fromBadShape.version).toBe(1);
    expect(fromBadShape.exhibits.human.lastStageId).toBeNull();

    // Hostile identifier injection is ignored cleanly
    storage.setItem(
      MUSEUM_PROGRESS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        exhibits: {
          human: {
            lastStageId: '<script>alert(1)</script>',
            visitedStageIds: [],
            discoveredHotspotIds: [],
            introSeen: false,
            audioPreference: 'unset',
            updatedAt: '2026-12-14T00:00:00.000Z',
          },
        },
      }),
    );
    const fromHostile = readMuseumProgress(storage);
    expect(fromHostile.exhibits.human.lastStageId).toBeNull();
  });

  it('never throws when window/localStorage is missing or throws SecurityError / QuotaExceededError', () => {
    // Node/SSR environment where window is undefined
    expect(() => readMuseumProgress()).not.toThrow();
    expect(writeMuseumProgress(createDefaultMuseumProgress())).toBe(false);
    expect(() => markHotspotDiscovered('human', 'anomalocaris')).not.toThrow();

    // Throwing SecurityError on getItem / setItem / removeItem
    const securityErrorStorage: StorageLike = {
      getItem: vi.fn(() => {
        throw new DOMException('Blocked by privacy mode', 'SecurityError');
      }),
      setItem: vi.fn(() => {
        throw new DOMException('Blocked by privacy mode', 'SecurityError');
      }),
      removeItem: vi.fn(() => {
        throw new DOMException('Blocked by privacy mode', 'SecurityError');
      }),
    };

    expect(() => readMuseumProgress(securityErrorStorage)).not.toThrow();
    expect(writeMuseumProgress(createDefaultMuseumProgress(), securityErrorStorage)).toBe(false);
    expect(() => markStageVisited('human', 'stage-01-pikaia', securityErrorStorage)).not.toThrow();
    expect(() => clearInvalidProgressFallback(securityErrorStorage)).not.toThrow();

    // Throwing QuotaExceededError on setItem while getItem returns invalid JSON
    const quotaErrorStorage: StorageLike = {
      getItem: vi.fn(() => 'corrupted'),
      setItem: vi.fn(() => {
        throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
      }),
      removeItem: vi.fn(),
    };

    const recovered = readMuseumProgress(quotaErrorStorage);
    expect(recovered.version).toBe(1);
    expect(quotaErrorStorage.removeItem).toHaveBeenCalledWith(MUSEUM_PROGRESS_STORAGE_KEY);

    // Window localStorage getter itself throwing SecurityError
    vi.stubGlobal('window', {
      get localStorage() {
        throw new DOMException('Access denied', 'SecurityError');
      },
    });
    expect(() => readMuseumProgress()).not.toThrow();
    expect(writeMuseumProgress(createDefaultMuseumProgress())).toBe(false);
  });
});
