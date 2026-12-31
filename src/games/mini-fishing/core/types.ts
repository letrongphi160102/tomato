import type { BaitId, LocationId } from '@/games/mini-fishing/config/balance';
import type { PeriodId } from '@/games/mini-fishing/config/palettes';
import type { RngFn } from '@/games/mini-fishing/core/rng';

export type FishingPhase =
  'IDLE' | 'CASTING' | 'WAITING' | 'BITING' | 'HOOKED' | 'SHOWING' | 'RETRIEVING';

/**
 * Catch candidate locked in at the moment a fish bites (`BITING`) and carried through
 * `HOOKED` -> `SHOWING`. Stage 2 uses placeholder weight/length values; Stage 3 populates
 * real Vietnamese freshwater species via the exact same contract.
 */
export interface CatchDraft {
  readonly speciesId: string;
  readonly weightG: number;
  readonly lengthCm: number;
  /** Normalized `[0..1]` weight within range to drive `HOOKED` rod bend (`B12`). */
  readonly weightNorm: number;
}

export interface FishingCoreState {
  readonly phase: FishingPhase;
  readonly phaseElapsedS: number;
  readonly selectedBait: BaitId;
  readonly locationId: LocationId;
  readonly paused: boolean;
  /** Accumulated seconds toward the next 1-second bite check (`GP-10`, FPS-independent). */
  readonly biteCheckAccumS: number;
  /** Active bite reaction window in seconds (`4..6s`) while `BITING`; `0` otherwise. */
  readonly biteWindowS: number;
  /** Seconds elapsed since a fish escaped (`0..0.5s` bounce in `WAITING`), or `null`. */
  readonly escapeBounceElapsedS: number | null;
  /** Active locked-in catch during `BITING`, `HOOKED`, `SHOWING`; `null` otherwise. */
  readonly activeCatch: CatchDraft | null;
  /** Idempotent catch ID generated strictly on `HOOKED -> SHOWING` (`Q4`). */
  readonly catchId: string | null;
}

export interface FishingStepContext {
  readonly rng?: RngFn;
  readonly period?: PeriodId;
  readonly debugBiteChance?: number | null;
  readonly debugSpeciesId?: string | null;
  readonly createCatchId?: () => string;
  /** Must be `true` ONLY when server-gated `allowDebug` is enabled (`B9`). */
  readonly allowDebugActions?: boolean;
}

export type FishingAction =
  | { readonly type: 'CAST' }
  | { readonly type: 'PULL' }
  | { readonly type: 'SELECT_BAIT'; readonly bait: BaitId }
  | { readonly type: 'SET_PAUSED'; readonly paused: boolean }
  | { readonly type: 'TICK'; readonly dtS: number }
  | { readonly type: 'DEBUG_FORCE_BITE' };

export type FishingEffect =
  | { readonly type: 'cast_started' }
  | { readonly type: 'float_landed' }
  | { readonly type: 'retrieve_started' }
  | { readonly type: 'retrieve_completed' }
  | {
      readonly type: 'bite_started';
      readonly biteWindowS: number;
      readonly activeCatch: CatchDraft;
    }
  | { readonly type: 'fish_hooked'; readonly activeCatch: CatchDraft }
  | { readonly type: 'fish_escaped' }
  | {
      readonly type: 'fish_surfaced';
      readonly catchId: string;
      readonly activeCatch: CatchDraft;
    }
  | { readonly type: 'show_completed' };

export interface FishingStepResult {
  readonly state: FishingCoreState;
  readonly effects: readonly FishingEffect[];
}
