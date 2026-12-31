import type { PeriodId } from '@/games/mini-fishing/config/palettes';
import type { FishingEffect } from '@/games/mini-fishing/core/types';
import type {
  AmbientSourceBackend,
  SfxId,
  SfxSourceBackend,
} from '@/games/mini-fishing/audio/audioTypes';
import { SynthAmbientBackend, SynthSfxBackend } from '@/games/mini-fishing/audio/synthBackend';

interface AudioWindowLike {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}

export interface FishingAudioManagerOptions {
  readonly sfxBackend?: SfxSourceBackend;
  readonly ambientBackend?: AmbientSourceBackend;
}

/**
 * Coordinates Mini Fishing audio lifecycle (`C1`, `04` Section 9, `B1`, `TK-22`):
 * - Unlocks `AudioContext` strictly on the first user gesture (`CAST`).
 * - Mutes & suspends cleanly when tab is hidden (`B1`), resumes on return.
 * - Exposes swappable `AmbientSourceBackend` so Stage 4 replaces placeholder synth with CC0 files.
 * - Closes `AudioContext` and clears scheduled cues cleanly on unmount (`TK-22`), with zero `console.*`.
 */
export class FishingAudioManager {
  private readonly sfxBackend: SfxSourceBackend;
  private ambientBackend: AmbientSourceBackend;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private enabled = true;
  private paused = false;
  private period: PeriodId = 'day';
  private disposed = false;
  private scheduledTimers: Set<ReturnType<typeof setTimeout>> = new Set();

  public constructor(options?: FishingAudioManagerOptions) {
    this.sfxBackend = options?.sfxBackend ?? new SynthSfxBackend();
    this.ambientBackend = options?.ambientBackend ?? new SynthAmbientBackend();
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Unlocks Web Audio on the first player tap/key gesture (`04` Section 9).
   * Safe no-op in SSR or restricted browsers that block Web Audio.
   */
  public unlock(): void {
    if (this.disposed || typeof window === 'undefined') {
      return;
    }

    try {
      if (!this.ctx) {
        const audioWin = window as unknown as AudioWindowLike;
        const AudioCtxCtor = audioWin.AudioContext ?? audioWin.webkitAudioContext;
        if (!AudioCtxCtor) {
          return;
        }
        const ctx = new AudioCtxCtor();
        const master = ctx.createGain();
        const sfx = ctx.createGain();
        const ambient = ctx.createGain();

        master.gain.setValueAtTime(this.enabled && !this.paused ? 1 : 0, ctx.currentTime);
        sfx.gain.setValueAtTime(0.95, ctx.currentTime);
        ambient.gain.setValueAtTime(0.8, ctx.currentTime);

        sfx.connect(master);
        ambient.connect(master);
        master.connect(ctx.destination);

        this.ctx = ctx;
        this.masterGain = master;
        this.sfxGain = sfx;
        this.ambientGain = ambient;
      }

      if (this.ctx.state === 'suspended' && this.enabled && !this.paused) {
        void this.ctx.resume().catch(() => undefined);
      }

      if (this.ambientGain && this.enabled && !this.paused) {
        this.ambientBackend.start(this.ctx, this.ambientGain, this.period);
      }
    } catch {
      // Gracefully ignore blocked or unavailable audio hardware
    }
  }

  public playSfx(id: SfxId): void {
    if (this.disposed || !this.enabled || this.paused || !this.ctx || !this.sfxGain) {
      return;
    }
    try {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
      this.sfxBackend.playSfx(this.ctx, this.sfxGain, id);
    } catch {
      // Ignore transient playback error
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clearScheduledTimers();
    }
    this.syncAudioPowerState();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.clearScheduledTimers();
    }
    this.syncAudioPowerState();
  }

  public setPeriod(period: PeriodId, crossfadeS = 3): void {
    this.period = period;
    if (!this.ctx || !this.ambientGain || this.disposed) {
      return;
    }
    try {
      this.ambientBackend.setPeriod(this.ctx, this.ambientGain, period, crossfadeS);
    } catch {
      // Ignore transient filter transition error
    }
  }

  /**
   * Swaps ambient source backend (used in Stage 4 to switch from synth to CC0 recordings).
   */
  public setAmbientBackend(backend: AmbientSourceBackend): void {
    if (this.disposed) {
      return;
    }
    this.ambientBackend.dispose();
    this.ambientBackend = backend;
    if (this.ctx && this.ambientGain && this.enabled && !this.paused) {
      try {
        this.ambientBackend.start(this.ctx, this.ambientGain, this.period);
      } catch {
        // Ignore swap error
      }
    }
  }

  /**
   * Translates discrete pure state-machine effects into synchronized SFX cues.
   */
  public handleEffects(effects: readonly FishingEffect[]): void {
    for (const effect of effects) {
      switch (effect.type) {
        case 'cast_started':
          this.playSfx('cast');
          break;
        case 'float_landed':
          this.playSfx('float_plop');
          break;
        case 'bite_started':
          this.playSfx('bite');
          break;
        case 'fish_hooked':
          this.clearScheduledTimers();
          this.playSfx('line_tension');
          this.scheduleSfx('retrieve', 320);
          this.scheduleSfx('retrieve', 1_250);
          this.scheduleSfx('line_tension', 1_850);
          this.scheduleSfx('retrieve', 2_450);
          // Sync lake breach splash cleanly with 80% of 4.5s HOOKED fight (3.60s)
          this.scheduleSfx('fish_out', 3_580);
          break;
        case 'fish_surfaced':
          this.playSfx('fish_flap');
          this.scheduleSfx('fish_flap', 1_150);
          break;
        case 'fish_escaped':
          this.playSfx('float_plop');
          break;
        case 'retrieve_started':
          this.playSfx('retrieve');
          break;
        case 'retrieve_completed':
        case 'show_completed':
          this.clearScheduledTimers();
          break;
      }
    }
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.clearScheduledTimers();
    this.ambientBackend.dispose();
    this.sfxBackend.dispose();
    if (this.ctx) {
      const toClose = this.ctx;
      this.ctx = null;
      this.masterGain = null;
      this.sfxGain = null;
      this.ambientGain = null;
      try {
        void toClose.close().catch(() => undefined);
      } catch {
        // Ignore close error
      }
    }
  }

  private scheduleSfx(id: SfxId, delayMs: number): void {
    if (this.disposed || !this.enabled || this.paused) {
      return;
    }
    const timer = setTimeout(() => {
      this.scheduledTimers.delete(timer);
      this.playSfx(id);
    }, delayMs);
    this.scheduledTimers.add(timer);
  }

  private clearScheduledTimers(): void {
    for (const timer of this.scheduledTimers) {
      clearTimeout(timer);
    }
    this.scheduledTimers.clear();
  }

  private syncAudioPowerState(): void {
    if (this.disposed || !this.ctx || !this.masterGain) {
      return;
    }
    const active = this.enabled && !this.paused;
    try {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(active ? 1 : 0, now, 0.03);
      if (active) {
        if (this.ctx.state === 'suspended') {
          void this.ctx.resume().catch(() => undefined);
        }
        if (this.ambientGain) {
          this.ambientBackend.start(this.ctx, this.ambientGain, this.period);
        }
      } else if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => undefined);
      }
    } catch {
      // Ignore suspend/resume failure
    }
  }
}
