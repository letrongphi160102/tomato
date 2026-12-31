export type QualityTier = 'low' | 'medium' | 'high';

export type WaterReflectionMode = 'gradient' | 'baked' | 'planar';

export interface QualityPreset {
  readonly tier: QualityTier;
  readonly dprMax: number;
  readonly shadows: boolean;
  readonly shadowMapSize: number;
  readonly reflectionMode: WaterReflectionMode;
  readonly planarScale: number;
  readonly reedCount: number;
  readonly bambooStalksPerGrove: number;
  readonly shoreGrassCount: number;
  readonly foliageBillboardOnly: boolean;
  readonly leafCardDensity: number;
  readonly waterDetail: 0 | 1 | 2;
  readonly splashDroplets: number;
  readonly fireflyCount: 20 | 40 | 60;
}

export const QUALITY_PRESETS: Readonly<Record<QualityTier, QualityPreset>> = Object.freeze({
  low: Object.freeze({
    tier: 'low',
    dprMax: 1,
    shadows: false,
    shadowMapSize: 512,
    reflectionMode: 'gradient',
    planarScale: 0,
    reedCount: 25,
    bambooStalksPerGrove: 5,
    shoreGrassCount: 44,
    foliageBillboardOnly: true,
    leafCardDensity: 0,
    waterDetail: 0,
    splashDroplets: 6,
    fireflyCount: 20,
  }),
  medium: Object.freeze({
    tier: 'medium',
    dprMax: 1.5,
    shadows: false,
    shadowMapSize: 512,
    reflectionMode: 'baked',
    planarScale: 0,
    reedCount: 43,
    bambooStalksPerGrove: 9,
    shoreGrassCount: 84,
    foliageBillboardOnly: false,
    leafCardDensity: 0.78,
    waterDetail: 1,
    splashDroplets: 10,
    fireflyCount: 40,
  }),
  high: Object.freeze({
    tier: 'high',
    dprMax: 2,
    shadows: true,
    shadowMapSize: 1024,
    reflectionMode: 'planar',
    planarScale: 0.62,
    reedCount: 64,
    bambooStalksPerGrove: 12,
    shoreGrassCount: 118,
    foliageBillboardOnly: false,
    leafCardDensity: 1.0,
    waterDetail: 2,
    splashDroplets: 14,
    fireflyCount: 60,
  }),
});

export function isQualityTier(value: string | null | undefined): value is QualityTier {
  return value === 'low' || value === 'medium' || value === 'high';
}

export function downgradeQualityTier(current: QualityTier): QualityTier {
  if (current === 'high') {
    return 'medium';
  }
  return 'low';
}

/**
 * Selects a sensible default graphics tier before PerformanceMonitor warms up (`TK-21`).
 * Desktop defaults to `high` (full planar reflections); coarse-pointer / low-core mobile defaults to `medium`.
 */
export function detectInitialQualityTier(): QualityTier {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'medium';
  }

  const cores =
    typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : 4;
  const isTouchPhone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches &&
    Math.min(window.innerWidth, window.innerHeight) <= 520;

  if (cores <= 2) {
    return 'low';
  }
  if (isTouchPhone) {
    return cores >= 6 ? 'medium' : 'medium';
  }
  return cores >= 4 ? 'high' : 'medium';
}
