import type { PeriodId } from '@/games/mini-fishing/config/palettes';

export type SfxId =
  | 'ui_tap'
  | 'cast'
  | 'float_plop'
  | 'bite'
  | 'line_tension'
  | 'retrieve'
  | 'fish_out'
  | 'fish_flap';

export type AmbientId = 'amb_water' | 'amb_dawn' | 'amb_day' | 'amb_dusk' | 'amb_night';

/**
 * Pluggable ambient audio backend (`C1`):
 * Stages 2–3 use `SynthAmbientBackend` (temporary procedural lake + breeze);
 * Stage 4 swaps to `FileAmbientBackend` (real CC0 recordings with 3s crossfade) with zero gameplay changes.
 */
export interface AmbientSourceBackend {
  readonly kind: 'synth' | 'file';
  start(ctx: AudioContext, destination: GainNode, period: PeriodId): void;
  setPeriod(ctx: AudioContext, destination: GainNode, period: PeriodId, crossfadeS: number): void;
  stop(): void;
  dispose(): void;
}

export interface SfxSourceBackend {
  playSfx(ctx: AudioContext, destination: GainNode, id: SfxId): void;
  dispose(): void;
}
