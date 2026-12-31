import { BALANCE, type BaitId } from '@/games/mini-fishing/config/balance';
import { computeBiteChancePerSecond, rollBiteWindowS } from '@/games/mini-fishing/core/bite';
import { rollSpeciesCatch } from '@/games/mini-fishing/core/catch';
import { createDefaultRng } from '@/games/mini-fishing/core/rng';
import type {
  FishingAction,
  FishingCoreState,
  FishingEffect,
  FishingPhase,
  FishingStepContext,
  FishingStepResult,
} from '@/games/mini-fishing/core/types';

/** Small epsilon compensating IEEE-754 drift (e.g., 60 * (1/60) === 0.9999999999999999). */
const TICK_EPSILON_S = 1e-9;

let fallbackCatchCounter = 0;

function generateDefaultCatchId(): string {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    return globalThis.crypto.randomUUID();
  }
  fallbackCatchCounter += 1;
  return `mf-catch-${Date.now()}-${fallbackCatchCounter}`;
}

export function createInitialFishingState(initialBait: BaitId = 'trun_dat'): FishingCoreState {
  return {
    phase: 'IDLE',
    phaseElapsedS: 0,
    selectedBait: initialBait,
    locationId: 'ho_que',
    paused: false,
    biteCheckAccumS: 0,
    biteWindowS: 0,
    escapeBounceElapsedS: null,
    activeCatch: null,
    catchId: null,
  };
}

/**
 * GP-01: The REEL IN (`KÉO CẦN`) button is visible if and only if the float is on the water.
 */
export function isPullButtonVisible(phase: FishingPhase): boolean {
  return phase === 'WAITING' || phase === 'BITING';
}

/**
 * PR-10: Idle navigation, bait selection, diary, and settings are visible strictly in `IDLE`.
 */
export function isIdleHudVisible(phase: FishingPhase): boolean {
  return phase === 'IDLE';
}

export type FishingHudMode = 'idle' | 'pull' | 'none';

/**
 * Collapses `FishingPhase` into the 3 discrete HUD states (`R2`, `R3`, `R4`, `GP-01`, `GP-02`).
 * Both `WAITING` and `BITING` map to `'pull'` so `StageOneHud` and `PullButton` receive
 * identical state and trigger ZERO React re-renders or DOM mutations when a fish bites or escapes.
 */
export function resolveHudMode(phase: FishingPhase): FishingHudMode {
  if (isIdleHudVisible(phase)) {
    return 'idle';
  }
  if (isPullButtonVisible(phase)) {
    return 'pull';
  }
  return 'none';
}

/**
 * Clamps frame delta time per `02-gameplay.md` Section 9 (max 0.25s per frame).
 */
export function clampFrameDeltaS(rawDtS: number): number {
  if (!Number.isFinite(rawDtS) || rawDtS <= 0) {
    return 0;
  }
  return Math.min(rawDtS, BALANCE.maxFrameDeltaS);
}

/**
 * Returns normalized `0..1` progress for timed phases (`CASTING`, `RETRIEVING`, `BITING`, `HOOKED`, `SHOWING`).
 */
export function getPhaseProgress(
  state: Pick<FishingCoreState, 'phase' | 'phaseElapsedS' | 'biteWindowS'>,
): number {
  const duration =
    state.phase === 'CASTING'
      ? BALANCE.timingS.cast
      : state.phase === 'RETRIEVING'
        ? BALANCE.timingS.retrieve
        : state.phase === 'BITING'
          ? state.biteWindowS
          : state.phase === 'HOOKED'
            ? BALANCE.timingS.reel
            : state.phase === 'SHOWING'
              ? BALANCE.timingS.show
              : 0;

  if (duration <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(1, state.phaseElapsedS / duration));
}

function enterBitingState(
  state: FishingCoreState,
  ctx: FishingStepContext | undefined,
): FishingStepResult {
  const rng = ctx?.rng ?? createDefaultRng();
  const biteWindowS = rollBiteWindowS(rng);
  const activeCatch = rollSpeciesCatch({
    bait: state.selectedBait,
    period: ctx?.period ?? 'day',
    locationId: state.locationId,
    rng,
    overrideSpeciesId: ctx?.debugSpeciesId,
  });

  return {
    state: {
      ...state,
      phase: 'BITING',
      phaseElapsedS: 0,
      biteCheckAccumS: 0,
      biteWindowS,
      escapeBounceElapsedS: null,
      activeCatch,
      catchId: null,
    },
    effects: [{ type: 'bite_started', biteWindowS, activeCatch }],
  };
}

/**
 * Pure deterministic reducer for Mini Fishing state transitions (`TK-10`, `GP-01..13`).
 */
export function stepFishingState(
  state: FishingCoreState,
  action: FishingAction,
  ctx?: FishingStepContext,
): FishingStepResult {
  const effects: FishingEffect[] = [];

  switch (action.type) {
    case 'SET_PAUSED': {
      if (state.paused === action.paused) {
        return { state, effects };
      }
      return {
        state: { ...state, paused: action.paused },
        effects,
      };
    }

    case 'SELECT_BAIT': {
      // GP-30: Bait can only be switched while IDLE.
      if (state.phase !== 'IDLE' || state.selectedBait === action.bait) {
        return { state, effects };
      }
      return {
        state: { ...state, selectedBait: action.bait },
        effects,
      };
    }

    case 'CAST': {
      if (state.paused || state.phase !== 'IDLE') {
        return { state, effects };
      }
      effects.push({ type: 'cast_started' });
      return {
        state: {
          ...state,
          phase: 'CASTING',
          phaseElapsedS: 0,
          biteCheckAccumS: 0,
          biteWindowS: 0,
          escapeBounceElapsedS: null,
          activeCatch: null,
          catchId: null,
        },
        effects,
      };
    }

    case 'PULL': {
      // GP-03: Only valid when float is in water (`WAITING` or `BITING`); repeated clicks ignored.
      if (state.paused) {
        return { state, effects };
      }
      if (state.phase === 'WAITING') {
        effects.push({ type: 'retrieve_started' });
        return {
          state: {
            ...state,
            phase: 'RETRIEVING',
            phaseElapsedS: 0,
            biteCheckAccumS: 0,
            biteWindowS: 0,
            escapeBounceElapsedS: null,
            activeCatch: null,
            catchId: null,
          },
          effects,
        };
      }
      if (state.phase === 'BITING') {
        const activeCatch =
          state.activeCatch ??
          rollSpeciesCatch({
            bait: state.selectedBait,
            period: ctx?.period ?? 'day',
            locationId: state.locationId,
            rng: ctx?.rng ?? createDefaultRng(),
            overrideSpeciesId: ctx?.debugSpeciesId,
          });
        effects.push({ type: 'fish_hooked', activeCatch });
        return {
          state: {
            ...state,
            phase: 'HOOKED',
            phaseElapsedS: 0,
            biteCheckAccumS: 0,
            biteWindowS: 0,
            escapeBounceElapsedS: null,
            activeCatch,
            catchId: null,
          },
          effects,
        };
      }
      return { state, effects };
    }

    case 'DEBUG_FORCE_BITE': {
      // B9: Strictly disabled unless server-gated `allowDebugActions === true`.
      if (ctx?.allowDebugActions !== true || state.paused || state.phase !== 'WAITING') {
        return { state, effects };
      }
      return enterBitingState(state, ctx);
    }

    case 'TICK': {
      // B1: Pause completely freezes bite window, timers, accumulator, and escape bounce.
      if (state.paused) {
        return { state, effects };
      }
      const dtS = clampFrameDeltaS(action.dtS);
      if (dtS <= 0) {
        return { state, effects };
      }

      const nextElapsed = state.phaseElapsedS + dtS;

      if (state.phase === 'CASTING') {
        if (nextElapsed + TICK_EPSILON_S >= BALANCE.timingS.cast) {
          effects.push({ type: 'float_landed' });
          return {
            state: {
              ...state,
              phase: 'WAITING',
              phaseElapsedS: 0,
              biteCheckAccumS: 0,
              escapeBounceElapsedS: null,
            },
            effects,
          };
        }
        return {
          state: { ...state, phaseElapsedS: nextElapsed },
          effects,
        };
      }

      if (state.phase === 'WAITING') {
        let nextEscapeBounce = state.escapeBounceElapsedS;
        if (nextEscapeBounce !== null) {
          const advanced = nextEscapeBounce + dtS;
          nextEscapeBounce =
            advanced + TICK_EPSILON_S >= BALANCE.timingS.escapeBounce ? null : advanced;
        }

        // GP-10..12: FPS-independent 1s accumulator, NO pity timer.
        let accumS = state.biteCheckAccumS + dtS;
        const intervalS = BALANCE.biteCheckIntervalS;

        if (accumS + TICK_EPSILON_S >= intervalS) {
          const rng = ctx?.rng ?? createDefaultRng();
          const chancePerCheck = computeBiteChancePerSecond({
            bait: state.selectedBait,
            period: ctx?.period ?? 'day',
            locationId: state.locationId,
            debugBiteChance: ctx?.debugBiteChance,
          });

          while (accumS + TICK_EPSILON_S >= intervalS) {
            accumS = Math.max(0, accumS - intervalS);
            if (rng() < chancePerCheck) {
              return enterBitingState(state, ctx);
            }
          }
        }

        return {
          state: {
            ...state,
            phaseElapsedS: nextElapsed,
            biteCheckAccumS: accumS,
            escapeBounceElapsedS: nextEscapeBounce,
          },
          effects,
        };
      }

      if (state.phase === 'BITING') {
        if (nextElapsed + TICK_EPSILON_S >= state.biteWindowS) {
          // Q5: Fish escapes silently, float bounces back up for 0.5s, bait is preserved.
          effects.push({ type: 'fish_escaped' });
          return {
            state: {
              ...state,
              phase: 'WAITING',
              phaseElapsedS: 0,
              biteCheckAccumS: 0,
              biteWindowS: 0,
              escapeBounceElapsedS: 0,
              activeCatch: null,
              catchId: null,
            },
            effects,
          };
        }
        return {
          state: { ...state, phaseElapsedS: nextElapsed },
          effects,
        };
      }

      if (state.phase === 'HOOKED') {
        if (nextElapsed + TICK_EPSILON_S >= BALANCE.timingS.reel) {
          const activeCatch =
            state.activeCatch ??
            rollSpeciesCatch({
              bait: state.selectedBait,
              period: ctx?.period ?? 'day',
              locationId: state.locationId,
              rng: ctx?.rng ?? createDefaultRng(),
              overrideSpeciesId: ctx?.debugSpeciesId,
            });
          const catchId = ctx?.createCatchId ? ctx.createCatchId() : generateDefaultCatchId();
          effects.push({ type: 'fish_surfaced', catchId, activeCatch });
          return {
            state: {
              ...state,
              phase: 'SHOWING',
              phaseElapsedS: 0,
              activeCatch,
              catchId,
            },
            effects,
          };
        }
        return {
          state: { ...state, phaseElapsedS: nextElapsed },
          effects,
        };
      }

      if (state.phase === 'SHOWING') {
        if (nextElapsed + TICK_EPSILON_S >= BALANCE.timingS.show) {
          effects.push({ type: 'show_completed' });
          return {
            state: {
              ...state,
              phase: 'IDLE',
              phaseElapsedS: 0,
              activeCatch: null,
              catchId: null,
            },
            effects,
          };
        }
        return {
          state: { ...state, phaseElapsedS: nextElapsed },
          effects,
        };
      }

      if (state.phase === 'RETRIEVING') {
        if (nextElapsed + TICK_EPSILON_S >= BALANCE.timingS.retrieve) {
          effects.push({ type: 'retrieve_completed' });
          return {
            state: {
              ...state,
              phase: 'IDLE',
              phaseElapsedS: 0,
              activeCatch: null,
              catchId: null,
            },
            effects,
          };
        }
        return {
          state: { ...state, phaseElapsedS: nextElapsed },
          effects,
        };
      }

      return {
        state: { ...state, phaseElapsedS: nextElapsed },
        effects,
      };
    }
  }
}

/**
 * GP-04: Processes all discrete player inputs strictly BEFORE advancing the frame timer `TICK(dtS)`.
 * Guarantees that a `PULL` landing on the same frame as bite-window expiration always hooks the fish.
 */
export function stepFishingFrame(
  state: FishingCoreState,
  pendingActions: readonly FishingAction[],
  dtS: number,
  ctx?: FishingStepContext,
): FishingStepResult {
  let current = state;
  const allEffects: FishingEffect[] = [];

  // Process all non-TICK actions first (input priority over timer expiration)
  for (const action of pendingActions) {
    if (action.type === 'TICK') {
      continue;
    }
    const step = stepFishingState(current, action, ctx);
    current = step.state;
    if (step.effects.length > 0) {
      allEffects.push(...step.effects);
    }
  }

  // Advance frame timer strictly after inputs
  if (dtS > 0) {
    const tickStep = stepFishingState(current, { type: 'TICK', dtS }, ctx);
    current = tickStep.state;
    if (tickStep.effects.length > 0) {
      allEffects.push(...tickStep.effects);
    }
  }

  return { state: current, effects: allEffects };
}
