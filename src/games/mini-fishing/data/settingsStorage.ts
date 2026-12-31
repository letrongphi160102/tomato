import type { BaitId } from '@/games/mini-fishing/config/balance';
import { isBaitId } from '@/games/mini-fishing/config/baits';
import { isQualityTier, type QualityTier } from '@/games/mini-fishing/config/quality';

export const MINI_FISHING_SETTINGS_KEY = 'tomato.miniFishing.settings';

export type QualitySetting = 'auto' | QualityTier;

export interface MiniFishingSettings {
  readonly bait: BaitId;
  readonly quality: QualitySetting;
  readonly muted: boolean;
}

export interface KeyValueStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const DEFAULT_MINI_FISHING_SETTINGS: MiniFishingSettings = Object.freeze({
  bait: 'trun_dat',
  quality: 'auto',
  muted: false,
});

function resolveDefaultStorage(): KeyValueStorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Blocked in restricted privacy contexts
  }
  return null;
}

function isQualitySetting(value: unknown): value is QualitySetting {
  return value === 'auto' || (typeof value === 'string' && isQualityTier(value));
}

/**
 * Loads persisted device settings (`03-du-lieu.md` Section 8, `GP-30`), falling back cleanly
 * to defaults on missing, malformed, or blocked `localStorage`.
 */
export function loadMiniFishingSettings(storage?: KeyValueStorageLike | null): MiniFishingSettings {
  const target = storage === undefined ? resolveDefaultStorage() : storage;
  if (!target) {
    return DEFAULT_MINI_FISHING_SETTINGS;
  }

  try {
    const raw = target.getItem(MINI_FISHING_SETTINGS_KEY);
    if (!raw) {
      return DEFAULT_MINI_FISHING_SETTINGS;
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return DEFAULT_MINI_FISHING_SETTINGS;
    }
    const bait =
      typeof parsed.bait === 'string' && isBaitId(parsed.bait) ? parsed.bait : 'trun_dat';
    const quality = isQualitySetting(parsed.quality) ? parsed.quality : 'auto';
    const muted = typeof parsed.muted === 'boolean' ? parsed.muted : false;
    return { bait, quality, muted };
  } catch {
    return DEFAULT_MINI_FISHING_SETTINGS;
  }
}

export function saveMiniFishingSettings(
  settings: MiniFishingSettings,
  storage?: KeyValueStorageLike | null,
): void {
  const target = storage === undefined ? resolveDefaultStorage() : storage;
  if (!target) {
    return;
  }
  try {
    target.setItem(MINI_FISHING_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Silently ignore QuotaExceededError / private-mode storage block
  }
}
