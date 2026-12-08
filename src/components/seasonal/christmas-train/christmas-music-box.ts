import { getBrowserAudioContextConstructor } from '@/lib/audio-context';

/**
 * Zero-asset procedural Web Audio Christmas music-box synthesizer.
 * Plays pure Christmas melodies ONLY (no train, whistle, or wind SFX),
 * cycling smoothly through 4 public-domain traditional carols.
 * Safe to instantiate in Node/SSR/Vitest where AudioContext is unavailable.
 */

export interface MelodyNoteStep {
  /** Pitch in scientific notation (e.g. 'E5', 'C#5') or null for a rest. */
  readonly note: string | null;
  /** Duration in beats at the song's tempo. */
  readonly beats: number;
  /** Optional soft harmony / bass note played simultaneously. */
  readonly harmony?: string;
}

export interface ChristmasMelody {
  readonly id: 'jingle-bells' | 'merry-christmas' | 'silent-night' | 'deck-the-halls';
  readonly bpm: number;
  readonly steps: readonly MelodyNoteStep[];
}

const NOTE_FREQUENCIES: Readonly<Record<string, number>> = {
  G3: 196.0,
  A3: 220.0,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  'F#4': 369.99,
  G4: 392.0,
  A4: 440.0,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  'F#5': 739.99,
  G5: 783.99,
  A5: 880.0,
  B5: 987.77,
  C6: 1046.5,
};

export const CHRISTMAS_MELODIES: readonly ChristmasMelody[] = [
  // 1. Jingle Bells (James Lord Pierpont, 1857 — Public Domain)
  {
    id: 'jingle-bells',
    bpm: 132,
    steps: [
      { note: 'E5', beats: 1, harmony: 'C4' },
      { note: 'E5', beats: 1 },
      { note: 'E5', beats: 2, harmony: 'G4' },
      { note: 'E5', beats: 1, harmony: 'C4' },
      { note: 'E5', beats: 1 },
      { note: 'E5', beats: 2, harmony: 'G4' },
      { note: 'E5', beats: 1, harmony: 'C4' },
      { note: 'G5', beats: 1 },
      { note: 'C5', beats: 1.5, harmony: 'G4' },
      { note: 'D5', beats: 0.5 },
      { note: 'E5', beats: 4, harmony: 'C4' },

      { note: 'F5', beats: 1, harmony: 'F4' },
      { note: 'F5', beats: 1 },
      { note: 'F5', beats: 1.5, harmony: 'C4' },
      { note: 'F5', beats: 0.5 },
      { note: 'F5', beats: 1, harmony: 'C4' },
      { note: 'E5', beats: 1 },
      { note: 'E5', beats: 1, harmony: 'G4' },
      { note: 'E5', beats: 0.5 },
      { note: 'E5', beats: 0.5 },
      { note: 'E5', beats: 1, harmony: 'D4' },
      { note: 'D5', beats: 1 },
      { note: 'D5', beats: 1, harmony: 'G4' },
      { note: 'E5', beats: 1 },
      { note: 'D5', beats: 2, harmony: 'G4' },
      { note: 'G5', beats: 2, harmony: 'B3' },

      { note: 'E5', beats: 1, harmony: 'C4' },
      { note: 'E5', beats: 1 },
      { note: 'E5', beats: 2, harmony: 'G4' },
      { note: 'E5', beats: 1, harmony: 'C4' },
      { note: 'E5', beats: 1 },
      { note: 'E5', beats: 2, harmony: 'G4' },
      { note: 'E5', beats: 1, harmony: 'C4' },
      { note: 'G5', beats: 1 },
      { note: 'C5', beats: 1.5, harmony: 'G4' },
      { note: 'D5', beats: 0.5 },
      { note: 'E5', beats: 4, harmony: 'C4' },

      { note: 'F5', beats: 1, harmony: 'F4' },
      { note: 'F5', beats: 1 },
      { note: 'F5', beats: 1.5, harmony: 'C4' },
      { note: 'F5', beats: 0.5 },
      { note: 'F5', beats: 1, harmony: 'C4' },
      { note: 'E5', beats: 1 },
      { note: 'E5', beats: 1, harmony: 'G4' },
      { note: 'E5', beats: 0.5 },
      { note: 'E5', beats: 0.5 },
      { note: 'G5', beats: 1, harmony: 'G4' },
      { note: 'G5', beats: 1 },
      { note: 'F5', beats: 1, harmony: 'G3' },
      { note: 'D5', beats: 1 },
      { note: 'C5', beats: 4, harmony: 'C4' },
    ],
  },
  // 2. We Wish You a Merry Christmas (Traditional English Carol — Public Domain)
  {
    id: 'merry-christmas',
    bpm: 138,
    steps: [
      { note: 'G4', beats: 1 },
      { note: 'C5', beats: 1, harmony: 'C4' },
      { note: 'C5', beats: 0.5 },
      { note: 'D5', beats: 0.5 },
      { note: 'C5', beats: 0.5 },
      { note: 'B4', beats: 0.5 },
      { note: 'A4', beats: 1, harmony: 'F4' },
      { note: 'A4', beats: 1 },
      { note: 'A4', beats: 1 },

      { note: 'D5', beats: 1, harmony: 'D4' },
      { note: 'D5', beats: 0.5 },
      { note: 'E5', beats: 0.5 },
      { note: 'D5', beats: 0.5 },
      { note: 'C5', beats: 0.5 },
      { note: 'B4', beats: 1, harmony: 'G4' },
      { note: 'G4', beats: 1 },
      { note: 'G4', beats: 1 },

      { note: 'E5', beats: 1, harmony: 'E4' },
      { note: 'E5', beats: 0.5 },
      { note: 'F5', beats: 0.5 },
      { note: 'E5', beats: 0.5 },
      { note: 'D5', beats: 0.5 },
      { note: 'C5', beats: 1, harmony: 'A4' },
      { note: 'A4', beats: 1 },
      { note: 'G4', beats: 0.5 },
      { note: 'G4', beats: 0.5 },

      { note: 'A4', beats: 1, harmony: 'F4' },
      { note: 'D5', beats: 1, harmony: 'G4' },
      { note: 'B4', beats: 1, harmony: 'G3' },
      { note: 'C5', beats: 3, harmony: 'C4' },
    ],
  },
  // 3. Silent Night (Franz Xaver Gruber, 1818 — Public Domain)
  {
    id: 'silent-night',
    bpm: 92,
    steps: [
      { note: 'G4', beats: 1.5, harmony: 'C4' },
      { note: 'A4', beats: 0.5 },
      { note: 'G4', beats: 1 },
      { note: 'E4', beats: 3, harmony: 'C4' },

      { note: 'G4', beats: 1.5, harmony: 'C4' },
      { note: 'A4', beats: 0.5 },
      { note: 'G4', beats: 1 },
      { note: 'E4', beats: 3, harmony: 'C4' },

      { note: 'D5', beats: 2, harmony: 'G4' },
      { note: 'D5', beats: 1 },
      { note: 'B4', beats: 3, harmony: 'G4' },

      { note: 'C5', beats: 2, harmony: 'C4' },
      { note: 'C5', beats: 1 },
      { note: 'G4', beats: 3, harmony: 'E4' },

      { note: 'A4', beats: 2, harmony: 'F4' },
      { note: 'A4', beats: 1 },
      { note: 'C5', beats: 1.5, harmony: 'F4' },
      { note: 'B4', beats: 0.5 },
      { note: 'A4', beats: 1 },
      { note: 'G4', beats: 1.5, harmony: 'C4' },
      { note: 'A4', beats: 0.5 },
      { note: 'G4', beats: 1 },
      { note: 'E4', beats: 3, harmony: 'C4' },

      { note: 'D5', beats: 2, harmony: 'G4' },
      { note: 'D5', beats: 1 },
      { note: 'F5', beats: 1.5, harmony: 'G4' },
      { note: 'D5', beats: 0.5 },
      { note: 'B4', beats: 1 },
      { note: 'C5', beats: 3, harmony: 'C4' },
      { note: 'E5', beats: 3, harmony: 'G4' },

      { note: 'C5', beats: 1.5, harmony: 'C4' },
      { note: 'G4', beats: 0.5 },
      { note: 'E4', beats: 1 },
      { note: 'G4', beats: 1.5, harmony: 'G3' },
      { note: 'F4', beats: 0.5 },
      { note: 'D4', beats: 1 },
      { note: 'C4', beats: 4, harmony: 'G3' },
    ],
  },
  // 4. Deck the Halls (Traditional Welsh Melody — Public Domain)
  {
    id: 'deck-the-halls',
    bpm: 126,
    steps: [
      { note: 'G5', beats: 1.5, harmony: 'C4' },
      { note: 'F5', beats: 0.5 },
      { note: 'E5', beats: 1, harmony: 'G4' },
      { note: 'D5', beats: 1 },
      { note: 'C5', beats: 1, harmony: 'C4' },
      { note: 'D5', beats: 1 },
      { note: 'E5', beats: 1, harmony: 'G4' },
      { note: 'C5', beats: 1 },
      { note: 'D5', beats: 0.5, harmony: 'G4' },
      { note: 'E5', beats: 0.5 },
      { note: 'F5', beats: 0.5 },
      { note: 'D5', beats: 0.5 },
      { note: 'E5', beats: 1.5, harmony: 'C4' },
      { note: 'D5', beats: 0.5 },
      { note: 'C5', beats: 1, harmony: 'G4' },
      { note: 'B4', beats: 1 },
      { note: 'C5', beats: 4, harmony: 'C4' },

      { note: 'D5', beats: 1.5, harmony: 'G4' },
      { note: 'E5', beats: 0.5 },
      { note: 'F5', beats: 1, harmony: 'G4' },
      { note: 'D5', beats: 1 },
      { note: 'E5', beats: 1.5, harmony: 'C4' },
      { note: 'F5', beats: 0.5 },
      { note: 'G5', beats: 1, harmony: 'C4' },
      { note: 'D5', beats: 1 },
      { note: 'E5', beats: 0.5, harmony: 'C4' },
      { note: 'F5', beats: 0.5 },
      { note: 'G5', beats: 1 },
      { note: 'A5', beats: 0.5, harmony: 'F4' },
      { note: 'G5', beats: 0.5 },
      { note: 'F5', beats: 0.5 },
      { note: 'E5', beats: 0.5 },
      { note: 'D5', beats: 2, harmony: 'G4' },
      { note: 'C5', beats: 4, harmony: 'C4' },
    ],
  },
];

export function resolveNoteFrequency(note: string | null | undefined): number | null {
  if (!note) {
    return null;
  }
  return NOTE_FREQUENCIES[note] ?? null;
}

const LOOKAHEAD_SECONDS = 0.22;
const SCHEDULER_INTERVAL_MS = 75;
const BETWEEN_SONGS_PAUSE_SECONDS = 1.35;
const MASTER_VOLUME = 0.16;

export class ChristmasMusicBox {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private warmthFilter: BiquadFilterNode | null = null;
  private timerId: ReturnType<typeof setInterval> | null = null;
  private songIndex = 0;
  private stepIndex = 0;
  private nextNoteTime = 0;
  private enabled = false;
  private externallyPaused = false;
  private disposed = false;

  private ensureAudioGraph(): AudioContext | null {
    if (this.disposed) {
      return null;
    }
    if (this.ctx) {
      return this.ctx;
    }
    const Ctor = getBrowserAudioContextConstructor();
    if (!Ctor) {
      return null;
    }
    try {
      const ctx = new Ctor();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 3400;
      filter.Q.value = 0.65;

      const master = ctx.createGain();
      master.gain.value = 0.0001;

      filter.connect(master);
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.warmthFilter = filter;
      this.masterGain = master;
      return ctx;
    } catch {
      return null;
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(nextEnabled: boolean): void {
    if (this.disposed || this.enabled === nextEnabled) {
      return;
    }
    this.enabled = nextEnabled;

    if (nextEnabled) {
      const ctx = this.ensureAudioGraph();
      if (!ctx) {
        return;
      }
      if (!this.externallyPaused) {
        this.resumePlayback(ctx);
      }
    } else {
      this.suspendPlayback(true);
    }
  }

  setPaused(paused: boolean): void {
    if (this.disposed || this.externallyPaused === paused) {
      return;
    }
    this.externallyPaused = paused;
    if (!this.enabled) {
      return;
    }
    if (paused) {
      this.suspendPlayback(false);
    } else if (this.ctx) {
      this.resumePlayback(this.ctx);
    }
  }

  destroy(): void {
    this.disposed = true;
    this.enabled = false;
    this.stopScheduler();
    const ctx = this.ctx;
    this.ctx = null;
    this.masterGain = null;
    this.warmthFilter = null;
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => undefined);
    }
  }

  private resumePlayback(ctx: AudioContext): void {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    if (this.masterGain) {
      const now = ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(MASTER_VOLUME, now, 0.08);
    }
    this.nextNoteTime = ctx.currentTime + 0.06;
    this.startScheduler();
  }

  private suspendPlayback(advanceSongOnRestart: boolean): void {
    this.stopScheduler();
    if (advanceSongOnRestart) {
      this.songIndex = (this.songIndex + 1) % CHRISTMAS_MELODIES.length;
      this.stepIndex = 0;
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.05);
      if (this.ctx.state === 'running') {
        const ctxRef = this.ctx;
        setTimeout(() => {
          if (!this.enabled || this.externallyPaused) {
            void ctxRef.suspend().catch(() => undefined);
          }
        }, 160);
      }
    }
  }

  private startScheduler(): void {
    if (this.timerId !== null) {
      return;
    }
    this.scheduleAhead();
    this.timerId = setInterval(() => {
      this.scheduleAhead();
    }, SCHEDULER_INTERVAL_MS);
  }

  private stopScheduler(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private scheduleAhead(): void {
    const ctx = this.ctx;
    const target = this.warmthFilter;
    if (!ctx || !target || !this.enabled || this.externallyPaused || this.disposed) {
      return;
    }

    while (this.nextNoteTime < ctx.currentTime + LOOKAHEAD_SECONDS) {
      const melody = CHRISTMAS_MELODIES[this.songIndex];
      if (!melody) {
        this.songIndex = 0;
        this.stepIndex = 0;
        break;
      }

      const step = melody.steps[this.stepIndex];
      if (!step) {
        this.songIndex = (this.songIndex + 1) % CHRISTMAS_MELODIES.length;
        this.stepIndex = 0;
        this.nextNoteTime += BETWEEN_SONGS_PAUSE_SECONDS;
        continue;
      }

      const secondsPerBeat = 60 / melody.bpm;
      const stepDuration = step.beats * secondsPerBeat;

      const leadFreq = resolveNoteFrequency(step.note);
      if (leadFreq !== null) {
        this.triggerMusicBoxTone(ctx, target, leadFreq, this.nextNoteTime, stepDuration, 1);
      }

      const harmonyFreq = resolveNoteFrequency(step.harmony);
      if (harmonyFreq !== null) {
        this.triggerHarmonyTone(ctx, target, harmonyFreq, this.nextNoteTime, stepDuration);
      }

      this.nextNoteTime += stepDuration;
      this.stepIndex += 1;
    }
  }

  private triggerMusicBoxTone(
    ctx: AudioContext,
    destination: AudioNode,
    frequency: number,
    startTime: number,
    durationSeconds: number,
    velocity: number,
  ): void {
    const release = Math.min(1.35, Math.max(0.45, durationSeconds * 1.4));

    // Warm celesta fundamental
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequency, startTime);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(0.55 * velocity, startTime + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + release);
    osc.connect(env);
    env.connect(destination);
    osc.start(startTime);
    osc.stop(startTime + release + 0.04);

    // Classic music-box metallic octave tine shimmer
    const overtone = ctx.createOscillator();
    const overtoneEnv = ctx.createGain();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(frequency * 2, startTime);
    overtoneEnv.gain.setValueAtTime(0.0001, startTime);
    overtoneEnv.gain.linearRampToValueAtTime(0.14 * velocity, startTime + 0.007);
    overtoneEnv.gain.exponentialRampToValueAtTime(
      0.0001,
      startTime + Math.min(0.36, release * 0.45),
    );
    overtone.connect(overtoneEnv);
    overtoneEnv.connect(destination);
    overtone.start(startTime);
    overtone.stop(startTime + Math.min(0.4, release * 0.5) + 0.02);

    // Delicate bell sparkle at 3rd harmonic
    const chime = ctx.createOscillator();
    const chimeEnv = ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(frequency * 3, startTime);
    chimeEnv.gain.setValueAtTime(0.0001, startTime);
    chimeEnv.gain.linearRampToValueAtTime(0.04 * velocity, startTime + 0.004);
    chimeEnv.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.16);
    chime.connect(chimeEnv);
    chimeEnv.connect(destination);
    chime.start(startTime);
    chime.stop(startTime + 0.19);
  }

  private triggerHarmonyTone(
    ctx: AudioContext,
    destination: AudioNode,
    frequency: number,
    startTime: number,
    durationSeconds: number,
  ): void {
    const release = Math.min(1.6, Math.max(0.65, durationSeconds * 1.6));
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequency, startTime);
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(0.22, startTime + 0.022);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + release);
    osc.connect(env);
    env.connect(destination);
    osc.start(startTime);
    osc.stop(startTime + release + 0.04);
  }
}
