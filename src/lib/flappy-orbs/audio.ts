import { BIOME_MANIFESTS } from '@/lib/flappy-orbs/biomes';
import { DEFAULT_FLAPPY_ORBS_MAP, type FlappyOrbsMapId } from '@/lib/flappy-orbs/catalog';

const PENTATONIC_SEMITONES = [0, 2, 4, 7, 9, 12, 14, 16, 19] as const;

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as {
    readonly AudioContext?: typeof AudioContext;
    readonly webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

/**
 * Zero-asset procedural Web Audio synthesizer for sub-10ms game SFX and subtle biome ambience.
 * Completely safe to instantiate in Node/SSR/Vitest where AudioContext is unavailable.
 */
export class FlappyOrbsAudioSynth {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private ambienceFilter: BiquadFilterNode | null = null;
  private ambienceGain: GainNode | null = null;
  private ambienceLfo: OscillatorNode | null = null;
  private ambienceLfoGain: GainNode | null = null;
  private muted = false;
  private ambienceActive = false;
  private currentMap: FlappyOrbsMapId = DEFAULT_FLAPPY_ORBS_MAP;
  private disposed = false;

  private ensureContext(): AudioContext | null {
    if (this.disposed) {
      return null;
    }
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
      return this.ctx;
    }
    const Ctor = getAudioContextCtor();
    if (!Ctor) {
      return null;
    }
    try {
      this.ctx = new Ctor();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      return this.ctx;
    } catch {
      return null;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * 2));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.15;
    }
    return buffer;
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    if (this.ambienceActive && !this.muted) {
      this.startOrUpdateAmbience();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.updateAmbienceGain();
  }

  setBiomeAmbience(mapId: FlappyOrbsMapId): void {
    this.currentMap = mapId;
    if (this.ambienceFilter && this.ctx) {
      const spec = BIOME_MANIFESTS[mapId].ambience;
      const now = this.ctx.currentTime;
      this.ambienceFilter.type = spec.filterType;
      this.ambienceFilter.frequency.setTargetAtTime(spec.baseFreq, now, 0.25);
      this.ambienceFilter.Q.setTargetAtTime(spec.q, now, 0.25);
      if (this.ambienceLfo) {
        this.ambienceLfo.frequency.setTargetAtTime(spec.lfoRate, now, 0.25);
      }
      this.updateAmbienceGain();
    }
  }

  setAmbienceActive(active: boolean): void {
    this.ambienceActive = active;
    if (active && !this.muted && this.ctx) {
      this.startOrUpdateAmbience();
    } else {
      this.updateAmbienceGain();
    }
  }

  private startOrUpdateAmbience(): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || this.disposed) {
      return;
    }
    if (!this.ambienceSource) {
      const spec = BIOME_MANIFESTS[this.currentMap].ambience;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = spec.filterType;
      filter.frequency.value = spec.baseFreq;
      filter.Q.value = spec.q;

      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = spec.lfoRate;

      const lfoGain = ctx.createGain();
      lfoGain.gain.value = spec.baseFreq * 0.22;

      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      src.start();
      lfo.start();

      this.ambienceSource = src;
      this.ambienceFilter = filter;
      this.ambienceGain = gain;
      this.ambienceLfo = lfo;
      this.ambienceLfoGain = lfoGain;
    }
    this.updateAmbienceGain();
  }

  private updateAmbienceGain(): void {
    if (!this.ambienceGain || !this.ctx) {
      return;
    }
    const spec = BIOME_MANIFESTS[this.currentMap].ambience;
    const target = !this.muted && this.ambienceActive ? spec.gain : 0.0001;
    this.ambienceGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
  }

  playFlap(): void {
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;

    // Crisp upward sine/triangle pop
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(460, now + 0.068);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);

    // Subtle soft air whoosh
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(950, now);
      filter.Q.value = 1.2;

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.035, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now, Math.random() * 1.2, 0.06);
    }
  }

  playObstaclePoint(streak: number): void {
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    const step = PENTATONIC_SEMITONES[Math.max(0, streak - 1) % PENTATONIC_SEMITONES.length]!;
    const baseFreq = 523.25 * Math.pow(2, step / 12); // C5 pentatonic ladder

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.008, now + 0.14);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.095, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playStarPickup(starStreak: number): void {
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    const shift = Math.min(6, Math.max(0, starStreak - 1));
    const root = 880 * Math.pow(2, shift / 12);
    const notes = [root, root * 1.25, root * 1.5];

    for (let i = 0; i < notes.length; i += 1) {
      const start = now + i * 0.042;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[i]!, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.085, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.17);
    }
  }

  playCrash(): void {
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;

    // Descending sub-bass thump
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.19);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);

    // Filtered shatter burst
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1800, now);
      filter.frequency.exponentialRampToValueAtTime(240, now + 0.2);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.16, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now, 0, 0.24);
    }
  }

  playNewBest(): void {
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];

    for (let i = 0; i < chord.length; i += 1) {
      const start = now + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(chord[i]!, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.09, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    }
  }

  dispose(): void {
    this.disposed = true;
    try {
      this.ambienceSource?.stop();
    } catch {
      // Ignore already-stopped source.
    }
    try {
      this.ambienceLfo?.stop();
    } catch {
      // Ignore already-stopped oscillator.
    }
    this.ambienceSource?.disconnect();
    this.ambienceFilter?.disconnect();
    this.ambienceGain?.disconnect();
    this.ambienceLfo?.disconnect();
    this.ambienceLfoGain?.disconnect();
    this.ambienceSource = null;
    this.ambienceFilter = null;
    this.ambienceGain = null;
    this.ambienceLfo = null;
    this.ambienceLfoGain = null;
    this.noiseBuffer = null;

    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
