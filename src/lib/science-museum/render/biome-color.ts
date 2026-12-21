import * as THREE from 'three';

export const DAYLIGHT_BG_BASE_HEX = '#EAE5DC';
export const NOCTURNAL_BG_BASE_HEX = '#101311';
export const COSMIC_BG_HEX = '#05070A';

/**
 * Hard ceiling for era biome color tinting (Spec §3.2):
 * no era tint may ever shift the base Daylight/Nocturnal gallery backdrop by more than 20%.
 */
export const MAX_BIOME_TINT_FACTOR = 0.2;
export const DEFAULT_BIOME_TINT_FACTOR = 0.18;

/**
 * Clamps an arbitrary biome tint factor strictly into `[0, MAX_BIOME_TINT_FACTOR]`.
 * `NaN` and negative inputs (including `-Infinity`) clamp to `0`; values above `0.20`
 * (including `+Infinity`) clamp to `0.20`.
 */
export function clampBiomeTintFactor(factor: number): number {
  if (Number.isNaN(factor) || factor <= 0) {
    return 0;
  }
  if (factor >= MAX_BIOME_TINT_FACTOR) {
    return MAX_BIOME_TINT_FACTOR;
  }
  return factor;
}

/**
 * Resolves the base museum background hex token for the active Daylight or Nocturnal theme.
 */
export function resolveThemeBaseHex(isDark: boolean): string {
  return isDark ? NOCTURNAL_BG_BASE_HEX : DAYLIGHT_BG_BASE_HEX;
}

/**
 * Blends an era biome tint into the base museum color with strict `[0, 0.20]` clamping.
 * Interpolates in Three.js linear RGB space so targets match `maath/easing.dampC` seamlessly.
 */
export function blendBiomeColor(
  baseHex: string,
  tintHex: string,
  factor = DEFAULT_BIOME_TINT_FACTOR,
): THREE.Color {
  const clamped = clampBiomeTintFactor(factor);
  const baseColor = new THREE.Color(baseHex);

  if (clamped === 0) {
    return baseColor;
  }

  const tintColor = new THREE.Color(tintHex);
  return baseColor.lerp(tintColor, clamped);
}

/**
 * Convenience hex wrapper around `blendBiomeColor`, returning a `#rrggbb` CSS color string.
 */
export function blendBiomeHex(
  baseHex: string,
  tintHex: string,
  factor = DEFAULT_BIOME_TINT_FACTOR,
): string {
  return `#${blendBiomeColor(baseHex, tintHex, factor).getHexString()}`;
}
