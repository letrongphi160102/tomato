import { describe, expect, it } from 'vitest';

import { PALETTES } from '@/games/mini-fishing/config/palettes';
import { QUALITY_PRESETS } from '@/games/mini-fishing/config/quality';
import {
  getPreviousPeriod,
  resolveMinutesOfDayFromDate,
  sampleAtmosphere,
} from '@/games/mini-fishing/core/atmosphere';
import { resolvePeriodForMinutes } from '@/games/mini-fishing/core/timeOfDay';
import { useFishingStore } from '@/games/mini-fishing/store/fishingStore';

describe('Mini Fishing 4-Period Atmosphere & 10-Minute Smooth Transitions (B5, B7, AV-10, AV-11)', () => {
  it('maps all 8 exact boundary timestamps accurately (05-ky-thuat Section 8)', () => {
    const cases: readonly [number, number, 'dawn' | 'day' | 'dusk' | 'night'][] = [
      [4, 59, 'night'],
      [5, 0, 'dawn'],
      [6, 59, 'dawn'],
      [7, 0, 'day'],
      [16, 59, 'day'],
      [17, 0, 'dusk'],
      [18, 59, 'dusk'],
      [19, 0, 'night'],
    ];

    for (const [hour, minute, expected] of cases) {
      const totalMinutes = hour * 60 + minute;
      expect(resolvePeriodForMinutes(totalMinutes)).toBe(expected);
      expect(sampleAtmosphere(totalMinutes).period).toBe(expected);
    }
  });

  it('interpolates visuals smoothly across the first 10 minutes of every period (B7 / AV-11)', () => {
    // 16:59 -> 100% settled day
    const beforeDusk = sampleAtmosphere(16 * 60 + 59);
    expect(beforeDusk.period).toBe('day');
    expect(beforeDusk.transitionProgress).toBe(1);
    expect(beforeDusk.skyTop).toEqual(sampleAtmosphere(12 * 60).skyTop);

    // 17:00 -> species period switches immediately to dusk, visuals start seamlessly from day (0%)
    const duskStart = sampleAtmosphere(17 * 60);
    expect(duskStart.period).toBe('dusk');
    expect(duskStart.fromPeriod).toBe('day');
    expect(duskStart.transitionProgress).toBe(0);
    expect(duskStart.skyTop).toEqual(beforeDusk.skyTop);
    expect(duskStart.sunIntensity).toBeCloseTo(PALETTES.day.sunIntensity, 5);

    // 17:05 -> exact midpoint (50%) between day and dusk
    const duskMid = sampleAtmosphere(17 * 60 + 5);
    expect(duskMid.period).toBe('dusk');
    expect(duskMid.transitionProgress).toBeCloseTo(0.5, 5);
    expect(duskMid.sunIntensity).toBeCloseTo(
      (PALETTES.day.sunIntensity + PALETTES.dusk.sunIntensity) * 0.5,
      4,
    );

    // 17:10 -> 100% settled dusk
    const duskDone = sampleAtmosphere(17 * 60 + 10);
    expect(duskDone.period).toBe('dusk');
    expect(duskDone.transitionProgress).toBe(1);
    expect(duskDone.sunIntensity).toBeCloseTo(PALETTES.dusk.sunIntensity, 5);

    // 05:05 -> dawn transition smoothly blends from night (nightFactor ~ 0.5, dawnMist rising)
    const dawnMid = sampleAtmosphere(5 * 60 + 5);
    expect(dawnMid.period).toBe('dawn');
    expect(dawnMid.fromPeriod).toBe('night');
    expect(dawnMid.transitionProgress).toBeCloseTo(0.5, 5);
    expect(dawnMid.nightFactor).toBeCloseTo(0.5, 4);
    expect(dawnMid.dawnMistOpacity).toBeGreaterThan(0.2);

    // Midnight wraparound (00:30) stays 100% settled night (330 min since 19:00)
    const midnight = sampleAtmosphere(30);
    expect(midnight.period).toBe('night');
    expect(midnight.transitionProgress).toBe(1);
    expect(midnight.nightFactor).toBe(1);
    expect(midnight.bobberGlow).toBe(1);
  });

  it('activates period-distinct highlights: dawn mist, night fireflies/stars & luminescent bobber (B5, AV-10)', () => {
    const dawn = sampleAtmosphere(6 * 60);
    const day = sampleAtmosphere(12 * 60);
    const dusk = sampleAtmosphere(18 * 60);
    const night = sampleAtmosphere(22 * 60);

    expect(dawn.dawnMistOpacity).toBeGreaterThan(0.45);
    expect(day.dawnMistOpacity).toBe(0);
    expect(day.bobberGlow).toBe(0);
    expect(day.nightFactor).toBe(0);

    expect(dusk.sunColor[0]).toBeGreaterThan(0.9);
    expect(night.nightFactor).toBe(1);
    expect(night.bobberGlow).toBe(1);
    expect(night.sunIntensity).toBeGreaterThanOrEqual(0.45);
    expect(getPreviousPeriod('dawn')).toBe('night');
    expect(getPreviousPeriod('day')).toBe('dawn');
    expect(getPreviousPeriod('dusk')).toBe('day');
    expect(getPreviousPeriod('night')).toBe('dusk');
  });

  it('configures firefly counts & DPR caps per quality tier according to 05-ky-thuat Section 5', () => {
    expect(QUALITY_PRESETS.low.fireflyCount).toBe(20);
    expect(QUALITY_PRESETS.medium.fireflyCount).toBe(40);
    expect(QUALITY_PRESETS.high.fireflyCount).toBe(60);
    expect(QUALITY_PRESETS.low.dprMax).toBeLessThanOrEqual(1);
    expect(QUALITY_PRESETS.medium.dprMax).toBeLessThanOrEqual(1.5);
    expect(QUALITY_PRESETS.high.dprMax).toBeLessThanOrEqual(2);
  });

  it('supports fractional device minutes and mf_time debug override cleanly', () => {
    const sampleDate = new Date(2026, 11, 31, 17, 5, 30);
    expect(resolveMinutesOfDayFromDate(sampleDate, null)).toBeCloseTo(17 * 60 + 5.5, 4);
    expect(resolveMinutesOfDayFromDate(sampleDate, 19 * 60 + 30)).toBe(19 * 60 + 30);
  });

  it('locks manual quality settings against auto-downgrade and syncs store period from debug time (PR-08, TK-21)', () => {
    const store = useFishingStore.getState();
    store.reset();
    store.setQualitySetting('high');
    expect(useFishingStore.getState().qualitySetting).toBe('high');
    expect(useFishingStore.getState().qualityTier).toBe('high');
    expect(useFishingStore.getState().qualityLocked).toBe(true);

    // Locked manual choice must NOT be overridden by PerformanceMonitor decline
    useFishingStore.getState().downgradeQualityForPerformance();
    expect(useFishingStore.getState().qualityTier).toBe('high');

    // Switching back to auto unlocks performance downgrade
    useFishingStore.getState().setQualitySetting('auto');
    expect(useFishingStore.getState().qualitySetting).toBe('auto');
    expect(useFishingStore.getState().qualityLocked).toBe(false);

    // Period syncs reactively from mf_time when allowDebug=true
    useFishingStore.getState().configureDebug({
      allowDebug: true,
      biteChance: null,
      seed: null,
      speciesId: null,
      timeMinutes: 21 * 60 + 15,
    });
    expect(useFishingStore.getState().period).toBe('night');
    expect(useFishingStore.getState().runtime.atmosphere.bobberGlow).toBe(1);

    useFishingStore.getState().reset();
  });
});
