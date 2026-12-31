import type { PeriodId } from '@/games/mini-fishing/config/palettes';
import type {
  AmbientSourceBackend,
  SfxId,
  SfxSourceBackend,
} from '@/games/mini-fishing/audio/audioTypes';

/**
 * Creates a reusable mono white-noise buffer on the given `AudioContext`
 * so synthesized water, wind, and splash cues allocate minimal heap per play.
 */
function createNoiseBuffer(ctx: AudioContext, durationS = 2.0): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationS));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Seeded-free lightweight LCG so noise generation stays deterministic-cost and fast
  let s = 0x12345678;
  for (let i = 0; i < length; i += 1) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    data[i] = s / 2_147_483_648 - 1;
  }
  return buffer;
}

function playFilteredNoiseBurst(
  ctx: AudioContext,
  destination: AudioNode,
  noiseBuffer: AudioBuffer,
  opts: {
    startS: number;
    durationS: number;
    filterType: BiquadFilterType;
    freqStart: number;
    freqEnd: number;
    q: number;
    gainPeak: number;
    attackS?: number;
  },
): void {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType;
  filter.Q.setValueAtTime(opts.q, opts.startS);
  filter.frequency.setValueAtTime(opts.freqStart, opts.startS);
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(20, opts.freqEnd),
    opts.startS + opts.durationS,
  );

  const gain = ctx.createGain();
  const attackS = opts.attackS ?? Math.min(0.02, opts.durationS * 0.25);
  gain.gain.setValueAtTime(0.0001, opts.startS);
  gain.gain.linearRampToValueAtTime(opts.gainPeak, opts.startS + attackS);
  gain.gain.exponentialRampToValueAtTime(0.0001, opts.startS + opts.durationS);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(destination);

  src.start(opts.startS);
  src.stop(opts.startS + opts.durationS + 0.02);
}

function playToneSweep(
  ctx: AudioContext,
  destination: AudioNode,
  opts: {
    startS: number;
    durationS: number;
    type: OscillatorType;
    freqStart: number;
    freqEnd: number;
    gainPeak: number;
    attackS?: number;
  },
): void {
  const osc = ctx.createOscillator();
  osc.type = opts.type;
  osc.frequency.setValueAtTime(opts.freqStart, opts.startS);
  osc.frequency.exponentialRampToValueAtTime(
    Math.max(20, opts.freqEnd),
    opts.startS + opts.durationS,
  );

  const gain = ctx.createGain();
  const attackS = opts.attackS ?? Math.min(0.012, opts.durationS * 0.2);
  gain.gain.setValueAtTime(0.0001, opts.startS);
  gain.gain.linearRampToValueAtTime(opts.gainPeak, opts.startS + attackS);
  gain.gain.exponentialRampToValueAtTime(0.0001, opts.startS + opts.durationS);

  osc.connect(gain);
  gain.connect(destination);

  osc.start(opts.startS);
  osc.stop(opts.startS + opts.durationS + 0.02);
}

/**
 * Procedural Web Audio synthesizer for all 8 Mini Fishing SFX (`C1`, `04` Section 9).
 * Zero external files, 100% offline, and tuned so `bite` sounds unmistakably like an aquatic
 * bobber plunge/gulp — NEVER like a notification bell or chime.
 */
export class SynthSfxBackend implements SfxSourceBackend {
  private noiseCache: WeakMap<AudioContext, AudioBuffer> = new WeakMap();

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const existing = this.noiseCache.get(ctx);
    if (existing) {
      return existing;
    }
    const created = createNoiseBuffer(ctx, 2.0);
    this.noiseCache.set(ctx, created);
    return created;
  }

  public playSfx(ctx: AudioContext, destination: GainNode, id: SfxId): void {
    const now = ctx.currentTime;
    const noise = this.getNoiseBuffer(ctx);

    switch (id) {
      case 'ui_tap': {
        playToneSweep(ctx, destination, {
          startS: now,
          durationS: 0.05,
          type: 'triangle',
          freqStart: 320,
          freqEnd: 170,
          gainPeak: 0.14,
          attackS: 0.005,
        });
        break;
      }

      case 'cast': {
        // Airy bamboo rod whip whoosh + brief free-spool line zip
        playFilteredNoiseBurst(ctx, destination, noise, {
          startS: now + 0.05,
          durationS: 0.36,
          filterType: 'bandpass',
          freqStart: 360,
          freqEnd: 1350,
          q: 1.6,
          gainPeak: 0.24,
          attackS: 0.1,
        });
        playFilteredNoiseBurst(ctx, destination, noise, {
          startS: now + 0.26,
          durationS: 0.22,
          filterType: 'bandpass',
          freqStart: 1200,
          freqEnd: 520,
          q: 1.2,
          gainPeak: 0.15,
          attackS: 0.03,
        });
        break;
      }

      case 'float_plop': {
        // Classic gentle water plop + small splash halo
        playToneSweep(ctx, destination, {
          startS: now,
          durationS: 0.095,
          type: 'sine',
          freqStart: 270,
          freqEnd: 520,
          gainPeak: 0.28,
          attackS: 0.008,
        });
        playFilteredNoiseBurst(ctx, destination, noise, {
          startS: now + 0.01,
          durationS: 0.14,
          filterType: 'bandpass',
          freqStart: 950,
          freqEnd: 460,
          q: 1.4,
          gainPeak: 0.16,
          attackS: 0.012,
        });
        break;
      }

      case 'bite': {
        // Distinct aquatic fish gulp & bobber plunge ("bụp-tõm"): downward cavity thump + wet churn.
        // Strictly low-mid aquatic timbre so it never resembles a UI chime/bell (`04` Section 9).
        playToneSweep(ctx, destination, {
          startS: now,
          durationS: 0.13,
          type: 'sine',
          freqStart: 245,
          freqEnd: 82,
          gainPeak: 0.36,
          attackS: 0.006,
        });
        playFilteredNoiseBurst(ctx, destination, noise, {
          startS: now + 0.01,
          durationS: 0.22,
          filterType: 'bandpass',
          freqStart: 620,
          freqEnd: 290,
          q: 1.8,
          gainPeak: 0.3,
          attackS: 0.015,
        });
        // Secondary submerged tug splash ~160ms later
        playToneSweep(ctx, destination, {
          startS: now + 0.15,
          durationS: 0.11,
          type: 'sine',
          freqStart: 195,
          freqEnd: 98,
          gainPeak: 0.24,
          attackS: 0.008,
        });
        playFilteredNoiseBurst(ctx, destination, noise, {
          startS: now + 0.16,
          durationS: 0.19,
          filterType: 'bandpass',
          freqStart: 540,
          freqEnd: 260,
          q: 1.6,
          gainPeak: 0.22,
          attackS: 0.018,
        });
        break;
      }

      case 'line_tension': {
        // Taut monofilament pull & subtle rod flex creak
        playToneSweep(ctx, destination, {
          startS: now,
          durationS: 0.28,
          type: 'triangle',
          freqStart: 480,
          freqEnd: 690,
          gainPeak: 0.13,
          attackS: 0.02,
        });
        playFilteredNoiseBurst(ctx, destination, noise, {
          startS: now,
          durationS: 0.32,
          filterType: 'bandpass',
          freqStart: 1500,
          freqEnd: 2200,
          q: 3.5,
          gainPeak: 0.12,
          attackS: 0.03,
        });
        break;
      }

      case 'retrieve': {
        // Vintage drum reel soft clicks + calm water glide
        for (let i = 0; i < 5; i += 1) {
          playToneSweep(ctx, destination, {
            startS: now + i * 0.085,
            durationS: 0.024,
            type: 'triangle',
            freqStart: 780,
            freqEnd: 340,
            gainPeak: 0.09,
            attackS: 0.003,
          });
        }
        playFilteredNoiseBurst(ctx, destination, noise, {
          startS: now,
          durationS: 0.45,
          filterType: 'bandpass',
          freqStart: 720,
          freqEnd: 480,
          q: 1.1,
          gainPeak: 0.13,
          attackS: 0.05,
        });
        break;
      }

      case 'fish_out': {
        // Energetic lake breach splash as fish leaves the surface
        playToneSweep(ctx, destination, {
          startS: now,
          durationS: 0.16,
          type: 'sine',
          freqStart: 165,
          freqEnd: 74,
          gainPeak: 0.28,
          attackS: 0.01,
        });
        playFilteredNoiseBurst(ctx, destination, noise, {
          startS: now,
          durationS: 0.42,
          filterType: 'bandpass',
          freqStart: 560,
          freqEnd: 1450,
          q: 0.9,
          gainPeak: 0.32,
          attackS: 0.025,
        });
        playFilteredNoiseBurst(ctx, destination, noise, {
          startS: now + 0.14,
          durationS: 0.34,
          filterType: 'lowpass',
          freqStart: 1300,
          freqEnd: 380,
          q: 0.8,
          gainPeak: 0.2,
          attackS: 0.02,
        });
        break;
      }

      case 'fish_flap': {
        // Quick wet tail flutter while dangling in front of camera
        for (let i = 0; i < 3; i += 1) {
          const offset = i * 0.11;
          playFilteredNoiseBurst(ctx, destination, noise, {
            startS: now + offset,
            durationS: 0.085,
            filterType: 'bandpass',
            freqStart: 760,
            freqEnd: 380,
            q: 1.5,
            gainPeak: 0.16 - i * 0.025,
            attackS: 0.01,
          });
        }
        break;
      }
    }
  }

  public dispose(): void {
    this.noiseCache = new WeakMap();
  }
}

/**
 * Temporary procedural ambient lake bed for Stages 2–3 (`C1`, `AV-43`).
 * Provides calm, low-level water lapping and soft breeze so the lake feels alive until Stage 4
 * plugs in real CC0 recordings via `FileAmbientBackend`.
 */
export class SynthAmbientBackend implements AmbientSourceBackend {
  public readonly kind = 'synth' as const;

  private waterSource: AudioBufferSourceNode | null = null;
  private waterFilter: BiquadFilterNode | null = null;
  private lfoOsc: OscillatorNode | null = null;
  private lfoGain: GainNode | null = null;
  private bedGain: GainNode | null = null;
  private running = false;

  public start(ctx: AudioContext, destination: GainNode, period: PeriodId): void {
    if (this.running) {
      return;
    }

    const noiseBuffer = createNoiseBuffer(ctx, 3.0);
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(0.7, ctx.currentTime);
    filter.frequency.setValueAtTime(this.periodCutoffHz(period), ctx.currentTime);

    // Gentle 0.14 Hz lake lap breathing modulation
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.14, ctx.currentTime);
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(70, ctx.currentTime);

    const bedGain = ctx.createGain();
    bedGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    bedGain.gain.linearRampToValueAtTime(0.055, ctx.currentTime + 1.2);

    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    source.connect(filter);
    filter.connect(bedGain);
    bedGain.connect(destination);

    source.start();
    lfo.start();

    this.waterSource = source;
    this.waterFilter = filter;
    this.lfoOsc = lfo;
    this.lfoGain = lfoGain;
    this.bedGain = bedGain;
    this.running = true;
  }

  public setPeriod(
    ctx: AudioContext,
    _destination: GainNode,
    period: PeriodId,
    crossfadeS: number,
  ): void {
    if (!this.running || !this.waterFilter) {
      return;
    }
    const targetHz = this.periodCutoffHz(period);
    this.waterFilter.frequency.cancelScheduledValues(ctx.currentTime);
    this.waterFilter.frequency.linearRampToValueAtTime(
      targetHz,
      ctx.currentTime + Math.max(0.1, crossfadeS),
    );
  }

  public stop(): void {
    if (!this.running) {
      return;
    }
    try {
      this.waterSource?.stop();
    } catch {
      // Ignore already-stopped AudioBufferSourceNode
    }
    try {
      this.lfoOsc?.stop();
    } catch {
      // Ignore already-stopped OscillatorNode
    }
    this.waterSource?.disconnect();
    this.waterFilter?.disconnect();
    this.lfoOsc?.disconnect();
    this.lfoGain?.disconnect();
    this.bedGain?.disconnect();

    this.waterSource = null;
    this.waterFilter = null;
    this.lfoOsc = null;
    this.lfoGain = null;
    this.bedGain = null;
    this.running = false;
  }

  public dispose(): void {
    this.stop();
  }

  private periodCutoffHz(period: PeriodId): number {
    switch (period) {
      case 'dawn':
        return 340;
      case 'day':
        return 390;
      case 'dusk':
        return 310;
      case 'night':
        return 250;
    }
  }
}
