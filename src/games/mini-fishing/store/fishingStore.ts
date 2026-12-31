import { create } from 'zustand';

import type { BaitId } from '@/games/mini-fishing/config/balance';
import type { PeriodId } from '@/games/mini-fishing/config/palettes';
import {
  detectInitialQualityTier,
  downgradeQualityTier,
  type QualityTier,
} from '@/games/mini-fishing/config/quality';
import {
  createMutableAtmosphereState,
  resolveMinutesOfDayFromDate,
  sampleAtmosphereInto,
  type AtmosphereState,
} from '@/games/mini-fishing/core/atmosphere';
import { CAMERA_LAYOUT } from '@/games/mini-fishing/core/cameraProjection';
import { createDefaultRng, resolveFishingRng, type RngFn } from '@/games/mini-fishing/core/rng';
import {
  createInitialFishingState,
  getPhaseProgress,
  stepFishingState,
} from '@/games/mini-fishing/core/stateMachine';
import type {
  FishingCoreState,
  FishingEffect,
  FishingPhase,
  FishingStepContext,
} from '@/games/mini-fishing/core/types';
import type { QualitySetting } from '@/games/mini-fishing/data/settingsStorage';

export const WATER_RIPPLE_SLOTS = 6;
/** Number of world-space points along the rod exported for zero-alloc line threading: spool + 5 guides + tip-top. */
export const ROD_LINE_ANCHOR_COUNT = 7;

export type FishingEffectListener = (effects: readonly FishingEffect[]) => void;

export interface FishingDebugRuntimeConfig {
  readonly allowDebug: boolean;
  readonly biteChance: number | null;
  readonly seed: number | null;
  readonly speciesId: string | null;
  readonly timeMinutes?: number | null;
}

export interface FishingDebugMetrics {
  fps: number;
  drawCalls: number;
  triangles: number;
  frameCount: number;
  lastSampleMs: number;
}

/**
 * Mutable per-frame runtime state read directly inside R3F `useFrame` via `getState().runtime`.
 * Mutated in-place so continuous 60fps animation triggers ZERO Zustand `set()` calls / React re-renders (TK-12).
 */
export interface FishingRuntimeFrameState {
  core: FishingCoreState;
  totalElapsedS: number;
  phaseProgress: number;
  rodBend: number;
  lineTension: number;
  reelSpinRad: number;
  rodTipWorld: [number, number, number];
  /** World-space line anchors from reel spool (index 0) through guides (1..5) to tip-top (6). */
  rodLineWorld: [number, number, number][];
  floatWorld: [number, number, number];
  /** World-space mouth anchor of the placeholder/caught fish during HOOKED & SHOWING. */
  fishMouthWorld: [number, number, number];
  /** Whether the caught fish is visible in the scene right now (`HOOKED` or `SHOWING`). */
  fishVisible: boolean;
  /** Pre-allocated ring buffer of 6 water ripples: [x, z, startTimeS, strength] per slot (AV-21). */
  ripples: Float32Array;
  rippleWriteCursor: number;
  lastIdleRippleS: number;
  lastBiteTugRippleS: number;
  lastHookedRippleS: number;
  hookedBreachTriggered: boolean;
  /** Timestamp of latest splashdown so droplet particles trigger with zero React state changes. */
  splashEventTimeS: number;
  splashOrigin: [number, number, number];
  cameraShakePitchRad: number;
  cameraShakeRollRad: number;
  /** Current fractional local minute of day `[0..1440)` (or `mf_time` override in dev/preview). */
  minutesOfDay: number;
  /** Smoothly interpolated 4-period atmosphere mutated in-place (0 allocations/frame, B7/AV-11). */
  atmosphere: AtmosphereState;
  debugMetrics: FishingDebugMetrics;
}

export interface FishingStoreState {
  readonly phase: FishingPhase;
  readonly period: PeriodId;
  readonly activeSpeciesId: string | null;
  readonly selectedBait: BaitId;
  readonly paused: boolean;
  readonly soundEnabled: boolean;
  readonly qualitySetting: QualitySetting;
  readonly qualityTier: QualityTier;
  readonly qualityLocked: boolean;
  readonly runtime: FishingRuntimeFrameState;
  readonly configureDebug: (config: FishingDebugRuntimeConfig) => void;
  readonly setEffectListener: (listener: FishingEffectListener | null) => void;
  readonly cast: () => readonly FishingEffect[];
  readonly pull: () => readonly FishingEffect[];
  readonly debugForceBite: () => readonly FishingEffect[];
  readonly selectBait: (bait: BaitId) => void;
  readonly setPaused: (paused: boolean) => void;
  readonly setSoundEnabled: (enabled: boolean) => void;
  readonly setQualitySetting: (setting: QualitySetting) => void;
  readonly setQualityTier: (tier: QualityTier, locked?: boolean) => void;
  readonly downgradeQualityForPerformance: () => void;
  readonly pushWaterRipple: (x: number, z: number, strength: number) => void;
  readonly tick: (dtS: number) => readonly FishingEffect[];
  readonly reset: (initialBait?: BaitId) => void;
}

function createInitialRuntime(core: FishingCoreState): FishingRuntimeFrameState {
  const rodLineWorld: [number, number, number][] = Array.from(
    { length: ROD_LINE_ANCHOR_COUNT },
    (_, i) => [0.35 - i * 0.02, 0.95 + i * 0.06, -0.6 - i * 0.24],
  );
  const ripples = new Float32Array(WATER_RIPPLE_SLOTS * 4);
  for (let i = 0; i < WATER_RIPPLE_SLOTS; i += 1) {
    ripples[i * 4 + 2] = -100;
    ripples[i * 4 + 3] = 0;
  }

  const initialMinutes = resolveMinutesOfDayFromDate(new Date(), null);
  const atmosphere = sampleAtmosphereInto(initialMinutes, createMutableAtmosphereState());

  return {
    core,
    totalElapsedS: 0,
    phaseProgress: 0,
    rodBend: 0.04,
    lineTension: 0,
    reelSpinRad: 0,
    rodTipWorld: [0.22, 1.32, -2.05],
    rodLineWorld,
    floatWorld: [
      CAMERA_LAYOUT.floatTargetWorld.x,
      CAMERA_LAYOUT.floatTargetWorld.y,
      CAMERA_LAYOUT.floatTargetWorld.z,
    ],
    fishMouthWorld: [CAMERA_LAYOUT.floatTargetWorld.x, -0.25, CAMERA_LAYOUT.floatTargetWorld.z],
    fishVisible: false,
    ripples,
    rippleWriteCursor: 0,
    lastIdleRippleS: -10,
    lastBiteTugRippleS: -10,
    lastHookedRippleS: -10,
    hookedBreachTriggered: false,
    splashEventTimeS: -100,
    splashOrigin: [
      CAMERA_LAYOUT.floatTargetWorld.x,
      CAMERA_LAYOUT.floatTargetWorld.y,
      CAMERA_LAYOUT.floatTargetWorld.z,
    ],
    cameraShakePitchRad: 0,
    cameraShakeRollRad: 0,
    minutesOfDay: initialMinutes,
    atmosphere,
    debugMetrics: {
      fps: 0,
      drawCalls: 0,
      triangles: 0,
      frameCount: 0,
      lastSampleMs: 0,
    },
  };
}

function writeRippleInPlace(
  runtime: FishingRuntimeFrameState,
  x: number,
  z: number,
  strength: number,
): void {
  const idx = runtime.rippleWriteCursor % WATER_RIPPLE_SLOTS;
  runtime.rippleWriteCursor = (idx + 1) % WATER_RIPPLE_SLOTS;
  const base = idx * 4;
  runtime.ripples[base] = x;
  runtime.ripples[base + 1] = z;
  runtime.ripples[base + 2] = runtime.totalElapsedS;
  runtime.ripples[base + 3] = Math.max(0, Math.min(1.5, strength));
}

function triggerSplashInPlace(
  runtime: FishingRuntimeFrameState,
  x: number,
  z: number,
  rippleStrength: number,
): void {
  writeRippleInPlace(runtime, x, z, rippleStrength);
  runtime.splashEventTimeS = runtime.totalElapsedS;
  runtime.splashOrigin[0] = x;
  runtime.splashOrigin[1] = 0;
  runtime.splashOrigin[2] = z;
}

// Non-reactive runtime config (avoid polluting React renders; reset cleanly on unmount)
let activeAllowDebug = false;
let activeDebugBiteChance: number | null = null;
let activeDebugSpeciesId: string | null = null;
let activeDebugTimeMinutes: number | null = null;
let activeRng: RngFn = createDefaultRng();
let effectListener: FishingEffectListener | null = null;

function syncRuntimeAtmosphere(runtime: FishingRuntimeFrameState): PeriodId {
  // 02-gameplay.md Section 8 & AV-11: Re-read local device clock on every tick (or mf_time when allowDebug)
  const minutes = resolveMinutesOfDayFromDate(
    new Date(),
    activeAllowDebug ? activeDebugTimeMinutes : null,
  );
  runtime.minutesOfDay = minutes;
  sampleAtmosphereInto(minutes, runtime.atmosphere);
  return runtime.atmosphere.period;
}

function buildStepContext(runtime: FishingRuntimeFrameState): FishingStepContext {
  const period = syncRuntimeAtmosphere(runtime);
  return {
    rng: activeRng,
    period,
    debugBiteChance: activeAllowDebug ? activeDebugBiteChance : null,
    debugSpeciesId: activeAllowDebug ? activeDebugSpeciesId : null,
    allowDebugActions: activeAllowDebug,
  };
}

function notifyEffects(effects: readonly FishingEffect[]): void {
  if (effects.length > 0 && effectListener) {
    effectListener(effects);
  }
}

function applyEffectVisualTriggers(
  runtime: FishingRuntimeFrameState,
  effects: readonly FishingEffect[],
): void {
  for (const eff of effects) {
    switch (eff.type) {
      case 'float_landed': {
        const fx = CAMERA_LAYOUT.floatTargetWorld.x;
        const fz = CAMERA_LAYOUT.floatTargetWorld.z;
        triggerSplashInPlace(runtime, fx, fz, 1.15);
        runtime.lastIdleRippleS = runtime.totalElapsedS;
        break;
      }
      case 'bite_started': {
        // GP-20: Immediate strong splash + concentric ring at bobber so bite is unmistakable muted
        triggerSplashInPlace(runtime, runtime.floatWorld[0], runtime.floatWorld[2], 1.45);
        runtime.lastBiteTugRippleS = runtime.totalElapsedS;
        break;
      }
      case 'fish_hooked': {
        triggerSplashInPlace(runtime, runtime.floatWorld[0], runtime.floatWorld[2], 1.35);
        runtime.lastHookedRippleS = runtime.totalElapsedS;
        runtime.hookedBreachTriggered = false;
        break;
      }
      case 'fish_escaped': {
        // Q5: Subtle surface pop ring as float springs back upright
        writeRippleInPlace(runtime, runtime.floatWorld[0], runtime.floatWorld[2], 0.72);
        runtime.lastIdleRippleS = runtime.totalElapsedS;
        break;
      }
      case 'retrieve_started': {
        writeRippleInPlace(runtime, runtime.floatWorld[0], runtime.floatWorld[2], 0.85);
        break;
      }
      default:
        break;
    }
  }
}

export const useFishingStore = create<FishingStoreState>((set, get) => {
  const initialCore = createInitialFishingState('trun_dat');
  const initialRuntime = createInitialRuntime(initialCore);

  return {
    phase: initialCore.phase,
    period: initialRuntime.atmosphere.period,
    activeSpeciesId: null,
    selectedBait: initialCore.selectedBait,
    paused: initialCore.paused,
    soundEnabled: true,
    qualitySetting: 'auto',
    qualityTier: detectInitialQualityTier(),
    qualityLocked: false,
    runtime: initialRuntime,

    configureDebug: (config) => {
      const runtime = get().runtime;
      // B9: Fail-closed when allowDebug is false
      if (!config.allowDebug) {
        activeAllowDebug = false;
        activeDebugBiteChance = null;
        activeDebugSpeciesId = null;
        activeDebugTimeMinutes = null;
        activeRng = createDefaultRng();
        const nextPeriod = syncRuntimeAtmosphere(runtime);
        if (nextPeriod !== get().period) {
          set({ period: nextPeriod });
        }
        return;
      }
      activeAllowDebug = true;
      activeDebugBiteChance = config.biteChance;
      activeDebugSpeciesId = config.speciesId;
      activeDebugTimeMinutes = config.timeMinutes ?? null;
      activeRng = resolveFishingRng(config.seed);
      const nextPeriod = syncRuntimeAtmosphere(runtime);
      if (nextPeriod !== get().period) {
        set({ period: nextPeriod });
      }
    },

    setEffectListener: (listener) => {
      effectListener = listener;
    },

    cast: () => {
      const runtime = get().runtime;
      const result = stepFishingState(runtime.core, { type: 'CAST' }, buildStepContext(runtime));
      if (result.state === runtime.core) {
        return result.effects;
      }
      runtime.core = result.state;
      runtime.phaseProgress = 0;
      applyEffectVisualTriggers(runtime, result.effects);
      set({ phase: result.state.phase });
      notifyEffects(result.effects);
      return result.effects;
    },

    pull: () => {
      const runtime = get().runtime;
      const result = stepFishingState(runtime.core, { type: 'PULL' }, buildStepContext(runtime));
      if (result.state === runtime.core) {
        return result.effects;
      }
      runtime.core = result.state;
      runtime.phaseProgress = 0;
      applyEffectVisualTriggers(runtime, result.effects);
      set({ phase: result.state.phase });
      notifyEffects(result.effects);
      return result.effects;
    },

    debugForceBite: () => {
      if (!activeAllowDebug) {
        return [];
      }
      const runtime = get().runtime;
      const result = stepFishingState(
        runtime.core,
        { type: 'DEBUG_FORCE_BITE' },
        buildStepContext(runtime),
      );
      if (result.state === runtime.core) {
        return result.effects;
      }
      runtime.core = result.state;
      runtime.phaseProgress = 0;
      applyEffectVisualTriggers(runtime, result.effects);
      set({
        phase: result.state.phase,
        activeSpeciesId: result.state.activeCatch?.speciesId ?? null,
      });
      notifyEffects(result.effects);
      return result.effects;
    },

    selectBait: (bait) => {
      const runtime = get().runtime;
      const result = stepFishingState(runtime.core, { type: 'SELECT_BAIT', bait });
      if (result.state === runtime.core) {
        return;
      }
      runtime.core = result.state;
      set({ selectedBait: result.state.selectedBait });
    },

    setPaused: (paused) => {
      const runtime = get().runtime;
      const result = stepFishingState(runtime.core, { type: 'SET_PAUSED', paused });
      if (result.state === runtime.core) {
        return;
      }
      runtime.core = result.state;
      set({ paused: result.state.paused });
    },

    setSoundEnabled: (enabled) => {
      set({ soundEnabled: enabled });
    },

    setQualitySetting: (setting) => {
      if (setting === 'auto') {
        set({
          qualitySetting: 'auto',
          qualityTier: detectInitialQualityTier(),
          qualityLocked: false,
        });
        return;
      }
      set({
        qualitySetting: setting,
        qualityTier: setting,
        qualityLocked: true,
      });
    },

    setQualityTier: (tier, locked = false) => {
      set({
        qualitySetting: locked ? tier : 'auto',
        qualityTier: tier,
        qualityLocked: locked,
      });
    },

    downgradeQualityForPerformance: () => {
      const state = get();
      // TK-21: Never auto-downgrade during BITING or when explicitly locked by user/debug.
      if (state.qualityLocked || state.runtime.core.phase === 'BITING') {
        return;
      }
      const next = downgradeQualityTier(state.qualityTier);
      if (next !== state.qualityTier) {
        set({ qualityTier: next });
      }
    },

    pushWaterRipple: (x, z, strength) => {
      writeRippleInPlace(get().runtime, x, z, strength);
    },

    tick: (dtS) => {
      const runtime = get().runtime;
      const prevPhase = runtime.core.phase;
      const prevPeriod = get().period;
      const result = stepFishingState(
        runtime.core,
        { type: 'TICK', dtS },
        buildStepContext(runtime),
      );
      runtime.core = result.state;
      if (!result.state.paused && dtS > 0 && Number.isFinite(dtS)) {
        runtime.totalElapsedS += Math.min(dtS, 0.25);
      }
      runtime.phaseProgress = getPhaseProgress(result.state);
      runtime.fishVisible = result.state.phase === 'HOOKED' || result.state.phase === 'SHOWING';

      applyEffectVisualTriggers(runtime, result.effects);

      // Continuous phase-appropriate ambient/fight water rings (AV-21)
      if (
        result.state.phase === 'WAITING' &&
        runtime.totalElapsedS - runtime.lastIdleRippleS >= 2.8
      ) {
        writeRippleInPlace(runtime, runtime.floatWorld[0], runtime.floatWorld[2], 0.38);
        runtime.lastIdleRippleS = runtime.totalElapsedS;
      } else if (
        result.state.phase === 'BITING' &&
        runtime.totalElapsedS - runtime.lastBiteTugRippleS >= 0.85
      ) {
        writeRippleInPlace(runtime, runtime.floatWorld[0], runtime.floatWorld[2], 1.15);
        runtime.lastBiteTugRippleS = runtime.totalElapsedS;
      } else if (result.state.phase === 'HOOKED') {
        // 4.5s HOOKED: 0..0.80 (3.6s) vigorous underwater fight -> 0.80 (3.6s) dramatic breach splash!
        if (!runtime.hookedBreachTriggered && runtime.phaseProgress >= 0.8) {
          runtime.hookedBreachTriggered = true;
          triggerSplashInPlace(runtime, runtime.floatWorld[0], runtime.floatWorld[2], 1.5);
        } else if (
          runtime.phaseProgress < 0.8 &&
          runtime.totalElapsedS - runtime.lastHookedRippleS >= 0.28
        ) {
          // Periodic water-surface fight churn & occasional spray bursts while fighting underwater
          const isSurgeSplash = Math.floor(runtime.phaseProgress * 6) % 2 === 1;
          if (isSurgeSplash && runtime.totalElapsedS - runtime.splashEventTimeS >= 0.72) {
            triggerSplashInPlace(runtime, runtime.floatWorld[0], runtime.floatWorld[2], 1.25);
          } else {
            writeRippleInPlace(runtime, runtime.floatWorld[0], runtime.floatWorld[2], 1.12);
          }
          runtime.lastHookedRippleS = runtime.totalElapsedS;
        }
      }

      // Only trigger React subscribers when discrete phase or period actually changes (TK-12).
      const nextPeriod = runtime.atmosphere.period;
      if (result.state.phase !== prevPhase || nextPeriod !== prevPeriod) {
        set({
          phase: result.state.phase,
          period: nextPeriod,
          activeSpeciesId: result.state.activeCatch?.speciesId ?? null,
        });
      }
      notifyEffects(result.effects);
      return result.effects;
    },

    reset: (initialBait = 'trun_dat') => {
      const nextCore = createInitialFishingState(initialBait);
      const nextRuntime = createInitialRuntime(nextCore);
      activeAllowDebug = false;
      activeDebugBiteChance = null;
      activeDebugSpeciesId = null;
      activeDebugTimeMinutes = null;
      activeRng = createDefaultRng();
      set({
        phase: nextCore.phase,
        period: nextRuntime.atmosphere.period,
        activeSpeciesId: null,
        selectedBait: nextCore.selectedBait,
        paused: nextCore.paused,
        runtime: nextRuntime,
      });
    },
  };
});
