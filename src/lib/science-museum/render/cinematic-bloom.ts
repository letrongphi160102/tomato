import type { DeviceProfile } from '@/lib/science-museum/device/device-profile';
import type { MuseumPhase, StageDefinition } from '@/lib/science-museum/types';

export interface CinematicBloomPreset {
  readonly strength: number;
  readonly threshold: number;
  readonly radius: number;
}

/**
 * Selective HDR Bloom preset used during Cosmic Intro & Orbital Outro so Earth's night-side
 * city lights, Fresnel atmosphere, and future Solar System corona glow cleanly without haze.
 */
export const COSMIC_BLOOM_PRESET: CinematicBloomPreset = {
  strength: 0.48,
  threshold: 1.0,
  radius: 0.54,
};

const DEFAULT_EXHIBIT_BLOOM_PRESET: CinematicBloomPreset = {
  strength: 0.42,
  threshold: 1.05,
  radius: 0.52,
};

function isCosmicPhase(phase: MuseumPhase): boolean {
  return (
    phase === 'BOOTING' ||
    phase === 'INTRO_IDLE' ||
    phase === 'INTRO_FLYTHROUGH' ||
    phase === 'OUTRO'
  );
}

/**
 * Determines whether the Selective HDR Bloom `EffectComposer` should be active.
 * Automatically bypasses completely (0% post-processing overhead) on `readingMode`, `degraded`,
 * `reducedMotion`, low-tier GPUs, or mobile devices.
 */
export function shouldEnableCinematicBloom(
  profile: Pick<DeviceProfile, 'kind' | 'tier' | 'reducedMotion'>,
  degraded: boolean,
  reducedMotion: boolean,
  readingMode: boolean,
  devOverride: boolean | null = null,
): boolean {
  if (readingMode) {
    return false;
  }

  if (devOverride !== null) {
    return devOverride;
  }

  if (degraded || reducedMotion || profile.reducedMotion) {
    return false;
  }

  if (profile.tier === 'low' || profile.kind === 'mobile') {
    return false;
  }

  return true;
}

/**
 * Resolves the target Selective HDR Bloom strength/threshold/radius for the active phase and exhibit.
 */
export function resolveCinematicBloomTarget(
  phase: MuseumPhase,
  stage: StageDefinition | undefined,
): CinematicBloomPreset {
  if (isCosmicPhase(phase)) {
    return COSMIC_BLOOM_PRESET;
  }

  if (!stage) {
    return DEFAULT_EXHIBIT_BLOOM_PRESET;
  }

  return {
    strength: stage.cinematicTheme.bloomStrength,
    threshold: stage.cinematicTheme.bloomThreshold,
    radius: stage.cinematicTheme.bloomRadius,
  };
}
