export const FLAPPY_ORBS_MAPS = [
  'city',
  'ocean',
  'beach',
  'forest',
  'mountain',
  'desert',
  'snowy_valley',
  'countryside',
  'meadow',
  'flower_field',
  'christmas',
] as const;

export type FlappyOrbsMapId = (typeof FLAPPY_ORBS_MAPS)[number];

export const DEFAULT_FLAPPY_ORBS_MAP: FlappyOrbsMapId = 'city';

export const FLAPPY_ORBS_SKINS = [
  'rainbow_prism',
  'magma_core',
  'aqua_droplet',
  'cosmic_void',
  'neon_pulse',
  'frost_crystal',
  'solar_flare',
  'emerald_spirit',
  'sakura_pearl',
  'holiday_ornament',
] as const;

export type FlappyOrbsSkinId = (typeof FLAPPY_ORBS_SKINS)[number];

export const DEFAULT_FLAPPY_ORBS_SKIN: FlappyOrbsSkinId = 'rainbow_prism';

export const FLAPPY_ORBS_PREFS_STORAGE_KEY = 'tomato_flappy_orbs_prefs_v1';

const MAP_ID_SET: ReadonlySet<string> = new Set(FLAPPY_ORBS_MAPS);
const SKIN_ID_SET: ReadonlySet<string> = new Set(FLAPPY_ORBS_SKINS);

export interface FlappyOrbsPrefs {
  readonly mapId: FlappyOrbsMapId;
  readonly skinId: FlappyOrbsSkinId;
  readonly muted: boolean;
}

export interface FlappyOrbsStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function isFlappyOrbsMapId(value: unknown): value is FlappyOrbsMapId {
  return typeof value === 'string' && MAP_ID_SET.has(value);
}

export function isFlappyOrbsSkinId(value: unknown): value is FlappyOrbsSkinId {
  return typeof value === 'string' && SKIN_ID_SET.has(value);
}

function getDefaultStorage(): FlappyOrbsStorageLike | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readFlappyOrbsPrefs(
  storage: FlappyOrbsStorageLike | null = getDefaultStorage(),
): FlappyOrbsPrefs {
  const defaults: FlappyOrbsPrefs = {
    mapId: DEFAULT_FLAPPY_ORBS_MAP,
    skinId: DEFAULT_FLAPPY_ORBS_SKIN,
    muted: false,
  };

  if (!storage) {
    return defaults;
  }

  try {
    const raw = storage.getItem(FLAPPY_ORBS_PREFS_STORAGE_KEY);
    if (!raw) {
      return defaults;
    }
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') {
      return defaults;
    }
    return {
      mapId: isFlappyOrbsMapId(parsed.mapId) ? parsed.mapId : DEFAULT_FLAPPY_ORBS_MAP,
      skinId: isFlappyOrbsSkinId(parsed.skinId) ? parsed.skinId : DEFAULT_FLAPPY_ORBS_SKIN,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : false,
    };
  } catch {
    return defaults;
  }
}

export function writeFlappyOrbsPrefs(
  prefs: FlappyOrbsPrefs,
  storage: FlappyOrbsStorageLike | null = getDefaultStorage(),
): void {
  if (!storage) {
    return;
  }
  try {
    const sanitized: FlappyOrbsPrefs = {
      mapId: isFlappyOrbsMapId(prefs.mapId) ? prefs.mapId : DEFAULT_FLAPPY_ORBS_MAP,
      skinId: isFlappyOrbsSkinId(prefs.skinId) ? prefs.skinId : DEFAULT_FLAPPY_ORBS_SKIN,
      muted: Boolean(prefs.muted),
    };
    storage.setItem(FLAPPY_ORBS_PREFS_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore private-browsing or quota storage errors gracefully.
  }
}
