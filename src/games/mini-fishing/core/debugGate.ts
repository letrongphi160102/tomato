import { isQualityTier, type QualityTier } from '@/games/mini-fishing/config/quality';

export interface MiniFishingDebugEnv {
  readonly NODE_ENV?: string;
  readonly VERCEL_ENV?: string;
}

export interface MiniFishingDebugOverrides {
  readonly enabled: boolean;
  readonly timeMinutes: number | null;
  readonly biteChance: number | null;
  readonly seed: number | null;
  readonly speciesId: string | null;
  readonly qualityTier: QualityTier | null;
  readonly showDebugHud: boolean;
  readonly showGallery: boolean;
}

const DISABLED_DEBUG_OVERRIDES: MiniFishingDebugOverrides = Object.freeze({
  enabled: false,
  timeMinutes: null,
  biteChance: null,
  seed: null,
  speciesId: null,
  qualityTier: null,
  showDebugHud: false,
  showGallery: false,
});

const TIME_PARAM_REGEX = /^(\d{1,2}):(\d{2})$/;
const SPECIES_ID_REGEX = /^[a-z][a-z0-9_]{1,40}$/;

/**
 * Enables `mf_*` debug query parameters strictly in local development and Vercel Preview.
 * Always fails closed (`false`) in Vercel Production and standalone `NODE_ENV=production` builds.
 */
export function shouldAllowMiniFishingDebug(env: MiniFishingDebugEnv): boolean {
  if (env.NODE_ENV !== 'production') {
    return true;
  }
  return env.VERCEL_ENV === 'preview';
}

/**
 * Dev-only visual/gallery harness gate: enabled strictly when `NODE_ENV === 'development'`.
 * Returns `false` in both Vercel Preview and Production (causing `/dev/mini-fishing-harness` to return 404).
 */
export function isDevHarnessEnabled(nodeEnv: string | undefined): boolean {
  return nodeEnv === 'development';
}

export function parseMiniFishingDebugParams(
  rawSearch: string,
  allowDebug: boolean,
): MiniFishingDebugOverrides {
  if (!allowDebug) {
    return DISABLED_DEBUG_OVERRIDES;
  }

  const params = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch);

  let timeMinutes: number | null = null;
  const rawTime = params.get('mf_time')?.trim();
  if (rawTime) {
    const match = TIME_PARAM_REGEX.exec(rawTime);
    if (match) {
      const hours = Number(match[1]);
      const minutes = Number(match[2]);
      if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
        timeMinutes = hours * 60 + minutes;
      }
    }
  }

  let biteChance: number | null = null;
  const rawBite = params.get('mf_bite')?.trim();
  if (rawBite) {
    const parsed = Number(rawBite);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) {
      biteChance = parsed;
    }
  }

  let seed: number | null = null;
  const rawSeed = params.get('mf_seed')?.trim();
  if (rawSeed && /^-?\d+$/.test(rawSeed)) {
    const parsed = Number.parseInt(rawSeed, 10);
    if (Number.isSafeInteger(parsed)) {
      seed = parsed;
    }
  }

  let speciesId: string | null = null;
  const rawSpecies = params.get('mf_species')?.trim();
  if (rawSpecies && SPECIES_ID_REGEX.test(rawSpecies)) {
    speciesId = rawSpecies;
  }

  const rawQuality = params.get('mf_quality')?.trim();
  const qualityTier: QualityTier | null = isQualityTier(rawQuality) ? rawQuality : null;

  const showDebugHud = params.get('mf_debug') === '1';
  const showGallery = params.get('mf_gallery') === '1';
  const hasAnyParam =
    timeMinutes !== null ||
    biteChance !== null ||
    seed !== null ||
    speciesId !== null ||
    qualityTier !== null ||
    showDebugHud ||
    showGallery;

  return {
    enabled: hasAnyParam,
    timeMinutes,
    biteChance,
    seed,
    speciesId,
    qualityTier,
    showDebugHud,
    showGallery,
  };
}
