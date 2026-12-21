import { getBrowserAudioContextConstructor } from '@/lib/audio-context';
import {
  SOUNDSCAPE_PRESETS,
  STRATA_WAKE_HARMONIC_CUE,
  type MicroEventConfig,
  type SoundscapePreset,
} from '@/lib/science-museum/audio/soundscape-presets';
import type { AudioPreference, AudioPresetId } from '@/lib/science-museum/types';

export const INTRO_FADE_IN_SECONDS = 1.5;
export const CROSSFADE_SECONDS = 1.2;
export const DUCK_GAIN_RATIO = 0.5;
export const DUCK_RAMP_SECONDS = 0.4;
export const ENABLE_FADE_SECONDS = 0.45;
export const DISABLE_FADE_SECONDS = 0.25;
export const TARGET_MASTER_GAIN = 0.72;
export const MOBILE_MICRO_INTERVAL_MULTIPLIER = 1.6;
export const MOBILE_MAX_CONCURRENT_MICRO_VOICES = 2;

const NOISE_BUFFER_SECONDS = 3;
const LOOP_CROSSFADE_SECONDS = 0.08;
const MIN_AUDIBLE_GAIN = 0.0001;
const BIOME_CLEANUP_BUFFER_MS = 80;

const COSMIC_SHIMMER_FREQUENCIES = [392.0, 523.25, 587.33, 659.25, 783.99] as const;
const CITY_PULSE_FREQUENCIES = [523.25, 659.25, 783.99, 987.77, 1174.66] as const;

export type UiAudioCue =
  'materialize' | 'strata-wake' | 'hotspot' | 'dossier-open' | 'dossier-close' | 'step';

export interface MuseumAudioEngineOptions {
  readonly isMobile?: boolean;
  readonly createAudioContext?: () => AudioContext | null;
  readonly setTimeoutFn?: (callback: () => void, delayMs: number) => unknown;
  readonly clearTimeoutFn?: (handle: unknown) => void;
  readonly random?: () => number;
}

interface ActiveBiomeGraph {
  readonly presetId: AudioPresetId;
  readonly rootGain: GainNode;
  readonly microBus: GainNode;
  readonly padFilter: BiquadFilterNode | null;
  readonly padGain: GainNode | null;
  readonly airBedFilter: BiquadFilterNode | null;
  readonly airBedGain: GainNode | null;
  readonly sources: AudioScheduledSourceNode[];
  readonly nodes: AudioNode[];
  currentGain: number;
  trackedPadFilterHz: number;
  trackedPadGain: number;
  trackedAirFilterHz: number;
  trackedAirGain: number;
  lastCosmicBeat: number | null;
  cleanupTimer: unknown | null;
  disposed: boolean;
}

interface CosmicBeatEnvelope {
  readonly padFilterHz: number;
  readonly padGain: number;
  readonly airFilterHz: number;
  readonly airGain: number;
  readonly rampSeconds: number;
}

const COSMIC_IDLE_ENVELOPE: CosmicBeatEnvelope = {
  padFilterHz: 460,
  padGain: 0.28,
  airFilterHz: 1180,
  airGain: 0.045,
  rampSeconds: 1.2,
};

/**
 * 5-Act 25-second harmonic & atmospheric progression for the `cosmic` soundscape:
 * Act 0 (Deep Space) -> Act 1 (Milky Way) -> Act 2 (Colossal Sun) -> Act 3 (Moon & Earth) ->
 * Act 4 (Atmospheric Cloud Wind Descent into Ocean Plunge).
 */
const COSMIC_INTRO_BEAT_ENVELOPES: readonly CosmicBeatEnvelope[] = [
  { padFilterHz: 300, padGain: 0.24, airFilterHz: 880, airGain: 0.038, rampSeconds: 3.0 },
  { padFilterHz: 580, padGain: 0.3, airFilterHz: 1420, airGain: 0.064, rampSeconds: 3.4 },
  { padFilterHz: 900, padGain: 0.35, airFilterHz: 980, airGain: 0.076, rampSeconds: 3.4 },
  { padFilterHz: 1020, padGain: 0.34, airFilterHz: 1180, airGain: 0.068, rampSeconds: 3.2 },
  { padFilterHz: 540, padGain: 0.27, airFilterHz: 620, airGain: 0.125, rampSeconds: 3.2 },
];

interface TransientVoiceHandle {
  readonly sources: AudioScheduledSourceNode[];
  readonly nodes: AudioNode[];
  cleanupTimer: unknown | null;
  disposed: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function safeFinite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function safeStopSource(source: AudioScheduledSourceNode): void {
  try {
    source.stop();
  } catch {
    // Ignore already-stopped or unstarted sources across WebKit/Chromium states.
  }
}

function safeDisconnectNode(node: AudioNode): void {
  try {
    node.disconnect();
  } catch {
    // Ignore already-disconnected nodes.
  }
}

function setAudioParamSafe(param: AudioParam | undefined, value: number, now: number): void {
  if (!param) {
    return;
  }
  const safeVal = safeFinite(value, MIN_AUDIBLE_GAIN);
  if (typeof param.setValueAtTime === 'function') {
    try {
      param.setValueAtTime(safeVal, now);
      return;
    } catch {
      // Fall through to direct assignment.
    }
  }
  param.value = safeVal;
}

function rampGainLinearSafe(
  param: AudioParam,
  fromValue: number,
  toValue: number,
  now: number,
  durationSeconds: number,
): void {
  const safeFrom = Math.max(MIN_AUDIBLE_GAIN, safeFinite(fromValue, MIN_AUDIBLE_GAIN));
  const safeTo = Math.max(MIN_AUDIBLE_GAIN, safeFinite(toValue, MIN_AUDIBLE_GAIN));
  const safeDuration = Math.max(0.001, durationSeconds);

  if (typeof param.cancelScheduledValues === 'function') {
    param.cancelScheduledValues(now);
  }
  param.setValueAtTime(safeFrom, now);
  param.linearRampToValueAtTime(safeTo, now + safeDuration);
}

function rampFrequencySafe(
  param: AudioParam,
  fromHz: number,
  toHz: number,
  startTime: number,
  durationSeconds: number,
): void {
  const safeFrom = Math.max(20, safeFinite(fromHz, 220));
  const safeTo = Math.max(20, safeFinite(toHz, 220));
  const endTime = startTime + Math.max(0.005, durationSeconds);

  param.setValueAtTime(safeFrom, startTime);
  if (typeof param.exponentialRampToValueAtTime === 'function') {
    try {
      param.exponentialRampToValueAtTime(safeTo, endTime);
      return;
    } catch {
      // Fallback for WebKit edge cases or minimal test mocks.
    }
  }
  param.linearRampToValueAtTime(safeTo, endTime);
}

function applyLoopCrossfade(samples: Float32Array, fadeLength: number): void {
  const len = samples.length;
  const clampedFade = Math.min(fadeLength, Math.floor(len / 8));
  if (clampedFade <= 1) {
    return;
  }
  for (let i = 0; i < clampedFade; i += 1) {
    const t = i / clampedFade;
    const head = samples[i] ?? 0;
    const tailIndex = len - clampedFade + i;
    const tail = samples[tailIndex] ?? 0;
    samples[i] = head * t + tail * (1 - t);
  }
}

function createStereoPinkNoiseBuffer(ctx: AudioContext, random: () => number): AudioBuffer {
  const sampleRate = Math.max(8000, safeFinite(ctx.sampleRate, 44100));
  const length = Math.max(64, Math.floor(sampleRate * NOISE_BUFFER_SECONDS));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const channelCount = Math.min(2, Math.max(1, buffer.numberOfChannels || 1));
  const fadeSamples = Math.floor(sampleRate * LOOP_CROSSFADE_SECONDS);

  for (let ch = 0; ch < channelCount; ch += 1) {
    const data = buffer.getChannelData(ch);
    if (!data || data.length === 0) {
      continue;
    }

    // Paul Kellet pink-noise approximation (matching FlappyOrbsAudioSynth precedent).
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;

    // Warm up filter state before recording buffer samples.
    for (let w = 0; w < 256; w += 1) {
      const white = random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
    }

    for (let i = 0; i < data.length; i += 1) {
      const white = random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = clamp((b0 + b1 + b2 + white * 0.1848) * 0.15, -0.95, 0.95);
    }

    applyLoopCrossfade(data, fadeSamples);
  }

  return buffer;
}

function createStereoBrownNoiseBuffer(ctx: AudioContext, random: () => number): AudioBuffer {
  const sampleRate = Math.max(8000, safeFinite(ctx.sampleRate, 44100));
  const length = Math.max(64, Math.floor(sampleRate * NOISE_BUFFER_SECONDS));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const channelCount = Math.min(2, Math.max(1, buffer.numberOfChannels || 1));
  const fadeSamples = Math.floor(sampleRate * LOOP_CROSSFADE_SECONDS);

  for (let ch = 0; ch < channelCount; ch += 1) {
    const data = buffer.getChannelData(ch);
    if (!data || data.length === 0) {
      continue;
    }

    let lastOut = 0;
    for (let w = 0; w < 256; w += 1) {
      const white = random() * 2 - 1;
      lastOut = (lastOut + 0.024 * white) / 1.024;
    }

    for (let i = 0; i < data.length; i += 1) {
      const white = random() * 2 - 1;
      lastOut = (lastOut + 0.024 * white) / 1.024;
      data[i] = clamp(lastOut * 2.9, -0.95, 0.95);
    }

    applyLoopCrossfade(data, fadeSamples);
  }

  return buffer;
}

function createOptionalPanner(
  ctx: AudioContext,
  panValue: number | undefined,
  now: number,
): StereoPannerNode | null {
  if (panValue === undefined || Math.abs(panValue) < 0.005) {
    return null;
  }
  if (typeof ctx.createStereoPanner !== 'function') {
    return null;
  }
  try {
    const panner = ctx.createStereoPanner();
    setAudioParamSafe(panner.pan, clamp(panValue, -1, 1), now);
    return panner;
  } catch {
    return null;
  }
}

function createDefaultAudioContext(): AudioContext | null {
  const Ctor = getBrowserAudioContextConstructor();
  if (!Ctor) {
    return null;
  }
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

/**
 * Zero-asset procedural Web Audio API synthesizer for the Tomato Science Museum.
 *
 * Mastering topology:
 * `ambientBus` + `uiBus` -> `DynamicsCompressorNode` -> `duckGainNode` -> `masterGainNode` -> `ctx.destination`
 *
 * Strictly creates zero `AudioContext`s and schedules zero timers before user-gesture unlock.
 */
export class MuseumAudioEngine {
  private readonly createAudioContextFn: () => AudioContext | null;
  private readonly setTimeoutFn: (callback: () => void, delayMs: number) => unknown;
  private readonly clearTimeoutFn: (handle: unknown) => void;
  private readonly random: () => number;

  private isMobile: boolean;
  private ctx: AudioContext | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private brownNoiseBuffer: AudioBuffer | null = null;

  private ambientBus: GainNode | null = null;
  private uiBus: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private duckGain: GainNode | null = null;
  private masterGain: GainNode | null = null;

  private activeBiome: ActiveBiomeGraph | null = null;
  private readonly fadingOutBiomes = new Set<ActiveBiomeGraph>();
  private readonly activeMicroVoices = new Set<TransientVoiceHandle>();
  private readonly activeUiVoices = new Set<TransientVoiceHandle>();

  private microTimer: unknown | null = null;
  private disableTimer: unknown | null = null;

  private enabled = false;
  private ducked = false;
  private pageHidden = false;
  private disposed = false;
  private currentPreset: AudioPresetId = 'cosmic';
  private trackedMasterGain = MIN_AUDIBLE_GAIN;
  private trackedDuckGain = 1.0;

  public constructor(options: MuseumAudioEngineOptions = {}) {
    this.isMobile = options.isMobile ?? false;
    this.createAudioContextFn = options.createAudioContext ?? createDefaultAudioContext;
    this.setTimeoutFn =
      options.setTimeoutFn ?? ((cb, ms) => globalThis.setTimeout(cb, Math.max(0, ms)));
    this.clearTimeoutFn =
      options.clearTimeoutFn ??
      ((handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>));
    this.random = options.random ?? Math.random;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getCurrentPreset(): AudioPresetId {
    return this.currentPreset;
  }

  public isDucked(): boolean {
    return this.ducked;
  }

  public setMobileMode(isMobile: boolean): void {
    this.isMobile = isMobile;
  }

  /**
   * Unlocks audio synchronously inside the *"Tap to begin"* click call stack and gently
   * fades in over `1.5s`, unless the visitor previously muted audio (`audioPreference === 'muted'`).
   */
  public startFromIntroGesture(
    audioPreference: AudioPreference,
    preset: AudioPresetId = 'cosmic',
  ): boolean {
    if (this.disposed || audioPreference === 'muted') {
      return false;
    }

    if (this.enabled && this.ctx) {
      this.resumeContextIfNeeded(this.ctx);
      this.setPreset(preset);
      return true;
    }

    return this.activateWithFade(preset, INTRO_FADE_IN_SECONDS);
  }

  /**
   * Explicit toggle-on from TopNavBar, CosmicOverlay, or ReadingModeView.
   */
  public enable(preset: AudioPresetId = this.currentPreset): boolean {
    if (this.disposed) {
      return false;
    }

    if (this.enabled && this.ctx) {
      this.resumeContextIfNeeded(this.ctx);
      this.setPreset(preset);
      return true;
    }

    return this.activateWithFade(preset, ENABLE_FADE_SECONDS);
  }

  /**
   * Explicit mute: ramps master gain down cleanly (~0.25s), immediately clears micro-event
   * timers, stops active layer nodes, and suspends the `AudioContext`.
   */
  public disable(): void {
    if (this.disposed) {
      return;
    }

    this.enabled = false;
    this.clearMicroTimer();
    this.clearDisableTimer();

    const ctx = this.ctx;
    const masterGain = this.masterGain;
    if (!ctx || !masterGain) {
      return;
    }

    const now = ctx.currentTime;
    const startVal = this.readSafeGain(masterGain, this.trackedMasterGain);
    rampGainLinearSafe(masterGain.gain, startVal, MIN_AUDIBLE_GAIN, now, DISABLE_FADE_SECONDS);
    this.trackedMasterGain = MIN_AUDIBLE_GAIN;

    const teardownDelayMs = Math.round(DISABLE_FADE_SECONDS * 1000) + 30;
    this.disableTimer = this.setTimeoutFn(() => {
      this.disableTimer = null;
      if (this.enabled || this.disposed) {
        return;
      }
      this.teardownAllBiomes();
      this.teardownAllTransientVoices();
      this.suspendContextIfRunning(ctx);
    }, teardownDelayMs);
  }

  /**
   * Crossfades to a new biome soundscape over `1.2s`.
   * Strict no-op if `preset` matches the currently active biome (e.g. Exhibit 04 <-> 05).
   */
  public setPreset(preset: AudioPresetId): void {
    if (this.disposed) {
      return;
    }

    if (this.enabled && this.activeBiome && this.activeBiome.presetId === preset) {
      this.currentPreset = preset;
      return;
    }

    this.currentPreset = preset;

    if (!this.enabled || !this.ctx || !this.ambientBus) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const presetConfig = SOUNDSCAPE_PRESETS[preset];

    // Fade out current biome sub-graph and schedule full cleanup after crossfade completes.
    if (this.activeBiome) {
      const previous = this.activeBiome;
      this.activeBiome = null;
      const startGain = this.readSafeGain(previous.rootGain, previous.currentGain);
      rampGainLinearSafe(
        previous.rootGain.gain,
        startGain,
        MIN_AUDIBLE_GAIN,
        now,
        CROSSFADE_SECONDS,
      );
      previous.currentGain = MIN_AUDIBLE_GAIN;
      this.fadingOutBiomes.add(previous);

      previous.cleanupTimer = this.setTimeoutFn(
        () => {
          previous.cleanupTimer = null;
          this.fadingOutBiomes.delete(previous);
          this.disposeBiomeGraph(previous);
        },
        Math.round(CROSSFADE_SECONDS * 1000) + BIOME_CLEANUP_BUFFER_MS,
      );
    }

    // Boot new isolated biome sub-graph and fade in cleanly over 1.2s.
    const nextGraph = this.buildBiomeGraph(ctx, presetConfig, MIN_AUDIBLE_GAIN);
    rampGainLinearSafe(
      nextGraph.rootGain.gain,
      MIN_AUDIBLE_GAIN,
      presetConfig.masterBalance,
      now,
      CROSSFADE_SECONDS,
    );
    nextGraph.currentGain = presetConfig.masterBalance;
    this.activeBiome = nextGraph;

    this.clearMicroTimer();
    if (!this.pageHidden) {
      this.scheduleNextMicroEvent();
    }
  }

  /**
   * Smoothly modulates the active `cosmic` soundscape across the 5-Act (~18s) intro arc:
   * hushed deep space -> shimmering Milky Way -> warm Solar System bloom -> radiant Earth ->
   * atmospheric cloud wind easing seamlessly into `ocean-shallow`.
   * Pass `null` outside `INTRO_FLYTHROUGH` to settle back to balanced cosmic idle/outro warmth.
   */
  public setCosmicIntroBeat(beatIndex: number | null): void {
    if (this.disposed || !this.enabled || !this.ctx) {
      return;
    }

    const active = this.activeBiome;
    if (!active || active.presetId !== 'cosmic') {
      return;
    }

    const normalizedBeat =
      beatIndex === null || !Number.isInteger(beatIndex)
        ? null
        : clamp(beatIndex, 0, COSMIC_INTRO_BEAT_ENVELOPES.length - 1);

    if (active.lastCosmicBeat === normalizedBeat) {
      return;
    }
    active.lastCosmicBeat = normalizedBeat;

    const target =
      normalizedBeat === null
        ? COSMIC_IDLE_ENVELOPE
        : (COSMIC_INTRO_BEAT_ENVELOPES[normalizedBeat] ?? COSMIC_IDLE_ENVELOPE);
    const now = this.ctx.currentTime;

    if (active.padFilter) {
      rampFrequencySafe(
        active.padFilter.frequency,
        active.trackedPadFilterHz,
        target.padFilterHz,
        now,
        target.rampSeconds,
      );
      active.trackedPadFilterHz = target.padFilterHz;
    }
    if (active.padGain) {
      const fromPadGain = this.readSafeGain(active.padGain, active.trackedPadGain);
      rampGainLinearSafe(active.padGain.gain, fromPadGain, target.padGain, now, target.rampSeconds);
      active.trackedPadGain = target.padGain;
    }
    if (active.airBedFilter) {
      rampFrequencySafe(
        active.airBedFilter.frequency,
        active.trackedAirFilterHz,
        target.airFilterHz,
        now,
        target.rampSeconds,
      );
      active.trackedAirFilterHz = target.airFilterHz;
    }
    if (active.airBedGain) {
      const fromAirGain = this.readSafeGain(active.airBedGain, active.trackedAirGain);
      rampGainLinearSafe(
        active.airBedGain.gain,
        fromAirGain,
        target.airGain,
        now,
        target.rampSeconds,
      );
      active.trackedAirGain = target.airGain;
    }
  }

  /**
   * Synthesizes a vivid 3-layer procedural Ocean Plunge sequence for Act 5C -> 5D when the camera
   * breaks the ocean surface and sinks underwater:
   * 1. Surface splash & frothy water entry burst
   * 2. Deep underwater lowpass submerge whoosh + sub-bass thump (muffling active cosmic pad)
   * 3. Stereo-spread cascade of rising underwater bubble pops easing into `ocean-shallow`.
   */
  public playOceanPlungeCue(): void {
    if (this.disposed || !this.enabled || this.pageHidden || !this.ctx || !this.uiBus) {
      return;
    }

    const ctx = this.ctx;
    const destination = this.uiBus;
    const now = ctx.currentTime;
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];

    // Smoothly muffle active cosmic pad & atmospheric air bed as camera slips underwater
    const active = this.activeBiome;
    if (active && active.presetId === 'cosmic') {
      if (active.padFilter) {
        rampFrequencySafe(active.padFilter.frequency, active.trackedPadFilterHz, 220, now, 1.1);
        active.trackedPadFilterHz = 220;
      }
      if (active.airBedFilter) {
        rampFrequencySafe(active.airBedFilter.frequency, active.trackedAirFilterHz, 260, now, 1.0);
        active.trackedAirFilterHz = 260;
      }
      if (active.airBedGain) {
        const fromAir = this.readSafeGain(active.airBedGain, active.trackedAirGain);
        rampGainLinearSafe(active.airBedGain.gain, fromAir, 0.06, now, 1.1);
        active.trackedAirGain = 0.06;
      }
    }

    // Layer 1: Surface splash burst (filtered pink noise sweeping down into foam)
    if (this.pinkNoiseBuffer) {
      const splashSrc = ctx.createBufferSource();
      splashSrc.buffer = this.pinkNoiseBuffer;
      splashSrc.loop = true;

      const splashFilter = ctx.createBiquadFilter();
      splashFilter.type = 'bandpass';
      rampFrequencySafe(splashFilter.frequency, 1950, 420, now, 0.52);
      setAudioParamSafe(splashFilter.Q, 1.05, now);

      const splashEnv = ctx.createGain();
      splashEnv.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
      splashEnv.gain.linearRampToValueAtTime(0.22, now + 0.045);
      splashEnv.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + 0.56);

      splashSrc.connect(splashFilter);
      splashFilter.connect(splashEnv);
      this.connectWithOptionalPan(ctx, splashEnv, destination, 0.12, now, nodes);

      splashSrc.start(now, 0);
      splashSrc.stop(now + 0.6);
      sources.push(splashSrc);
      nodes.push(splashFilter, splashEnv);
    }

    // Layer 2: Underwater submerge whoosh (lowpass brown noise + deep sub-bass pressure thump)
    if (this.brownNoiseBuffer) {
      const diveSrc = ctx.createBufferSource();
      diveSrc.buffer = this.brownNoiseBuffer;
      diveSrc.loop = true;

      const diveFilter = ctx.createBiquadFilter();
      diveFilter.type = 'lowpass';
      rampFrequencySafe(diveFilter.frequency, 820, 175, now + 0.04, 1.35);
      setAudioParamSafe(diveFilter.Q, 0.9, now);

      const diveEnv = ctx.createGain();
      diveEnv.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now + 0.04);
      diveEnv.gain.linearRampToValueAtTime(0.28, now + 0.22);
      diveEnv.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + 1.48);

      diveSrc.connect(diveFilter);
      diveFilter.connect(diveEnv);
      this.connectWithOptionalPan(ctx, diveEnv, destination, -0.1, now, nodes);

      diveSrc.start(now + 0.04, 0.2);
      diveSrc.stop(now + 1.54);
      sources.push(diveSrc);
      nodes.push(diveFilter, diveEnv);
    }

    const thumpOsc = ctx.createOscillator();
    thumpOsc.type = 'sine';
    rampFrequencySafe(thumpOsc.frequency, 125, 48, now + 0.02, 0.42);

    const thumpEnv = ctx.createGain();
    thumpEnv.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now + 0.02);
    thumpEnv.gain.linearRampToValueAtTime(0.24, now + 0.075);
    thumpEnv.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + 0.48);

    thumpOsc.connect(thumpEnv);
    thumpEnv.connect(destination);
    thumpOsc.start(now + 0.02);
    thumpOsc.stop(now + 0.52);
    sources.push(thumpOsc);
    nodes.push(thumpEnv);

    // Layer 3: Rising underwater bubble cascade panned across stereo
    const bubbleCount = this.isMobile ? 4 : 7;
    let maxEnd = 1.54;
    for (let i = 0; i < bubbleCount; i += 1) {
      const startOffset = 0.18 + i * 0.2 + this.random() * 0.07;
      const dur = 0.07 + this.random() * 0.045;
      const startTime = now + startOffset;
      const startHz = 260 + this.random() * 240;
      const endHz = startHz * (2.05 + this.random() * 0.55);
      const bubblePan = (i % 2 === 0 ? -1 : 1) * (0.2 + this.random() * 0.52);

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      rampFrequencySafe(osc.frequency, startHz, endHz, startTime, dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(MIN_AUDIBLE_GAIN, startTime);
      env.gain.linearRampToValueAtTime(0.11 + this.random() * 0.04, startTime + 0.014);
      env.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, startTime + dur);

      osc.connect(env);
      this.connectWithOptionalPan(ctx, env, destination, bubblePan, startTime, nodes);

      osc.start(startTime);
      osc.stop(startTime + dur + 0.03);
      sources.push(osc);
      nodes.push(env);
      maxEnd = Math.max(maxEnd, startOffset + dur + 0.05);
    }

    this.registerTransientVoice(this.activeUiVoices, sources, nodes, maxEnd);
  }

  /**
   * Smoothly ramps `duckGainNode` between `1.0` and `0.5` (-6 dB) over `0.4s`
   * when inspecting Dossiers, Hotspots, or Reading Mode.
   */
  public setDucked(ducked: boolean): void {
    if (this.disposed || this.ducked === ducked) {
      return;
    }

    this.ducked = ducked;
    const targetGain = ducked ? DUCK_GAIN_RATIO : 1.0;

    if (!this.ctx || !this.duckGain) {
      this.trackedDuckGain = targetGain;
      return;
    }

    const now = this.ctx.currentTime;
    const fromGain = this.readSafeGain(this.duckGain, this.trackedDuckGain);
    rampGainLinearSafe(this.duckGain.gain, fromGain, targetGain, now, DUCK_RAMP_SECONDS);
    this.trackedDuckGain = targetGain;
  }

  /**
   * Synthesizes delicate, self-cleaning tactile museum feedback sounds.
   * No-op when disabled, hidden, or uninitialized.
   */
  public playUiCue(cue: UiAudioCue): void {
    if (this.disposed || !this.enabled || this.pageHidden || !this.ctx || !this.uiBus) {
      return;
    }

    const ctx = this.ctx;
    const uiBus = this.uiBus;
    const now = ctx.currentTime;

    switch (cue) {
      case 'materialize':
        this.triggerMaterializeCue(ctx, uiBus, now);
        break;
      case 'strata-wake':
        this.triggerStrataWakeCue(ctx, uiBus, now);
        break;
      case 'hotspot':
        this.triggerHotspotCue(ctx, uiBus, now);
        break;
      case 'dossier-open':
        this.triggerDossierOpenCue(ctx, uiBus, now);
        break;
      case 'dossier-close':
        this.triggerDossierCloseCue(ctx, uiBus, now);
        break;
      case 'step':
        this.triggerStepCue(ctx, uiBus, now);
        break;
    }
  }

  /**
   * Plays the delicate crystalline / bowed-string harmonic chord in sync with Act 3 of Strata-Weave.
   * Strict no-op when audio is disabled, tab is hidden, or engine is disposed.
   */
  public playStrataWakeCue(): void {
    this.playUiCue('strata-wake');
  }

  /**
   * Suspends audio and halts micro-event scheduling immediately when the browser tab hides;
   * resumes seamlessly when visible again (if enabled).
   */
  public setPageHidden(hidden: boolean): void {
    if (this.disposed || this.pageHidden === hidden) {
      return;
    }

    this.pageHidden = hidden;

    if (hidden) {
      this.clearMicroTimer();
      if (this.ctx) {
        this.suspendContextIfRunning(this.ctx);
      }
      return;
    }

    if (this.enabled && this.ctx) {
      this.resumeContextIfNeeded(this.ctx);
      if (this.activeBiome) {
        this.scheduleNextMicroEvent();
      }
    }
  }

  /**
   * Full teardown: clears every timer, stops and disconnects every active audio node,
   * releases reusable noise buffers, and closes the `AudioContext`.
   */
  public dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    this.enabled = false;
    this.clearMicroTimer();
    this.clearDisableTimer();
    this.teardownAllBiomes();
    this.teardownAllTransientVoices();

    if (this.ambientBus) {
      safeDisconnectNode(this.ambientBus);
      this.ambientBus = null;
    }
    if (this.uiBus) {
      safeDisconnectNode(this.uiBus);
      this.uiBus = null;
    }
    if (this.compressor) {
      safeDisconnectNode(this.compressor);
      this.compressor = null;
    }
    if (this.duckGain) {
      safeDisconnectNode(this.duckGain);
      this.duckGain = null;
    }
    if (this.masterGain) {
      safeDisconnectNode(this.masterGain);
      this.masterGain = null;
    }

    this.pinkNoiseBuffer = null;
    this.brownNoiseBuffer = null;

    const ctx = this.ctx;
    this.ctx = null;
    if (ctx && ctx.state !== 'closed' && typeof ctx.close === 'function') {
      try {
        void Promise.resolve(ctx.close()).catch(() => undefined);
      } catch {
        // Ignore close errors in detached/closed browser contexts.
      }
    }
  }

  private activateWithFade(preset: AudioPresetId, fadeSeconds: number): boolean {
    const ctx = this.ensureGraph();
    if (!ctx || !this.masterGain || !this.ambientBus) {
      return false;
    }

    this.clearDisableTimer();
    this.enabled = true;
    this.currentPreset = preset;

    this.resumeContextIfNeeded(ctx);

    const now = ctx.currentTime;
    const presetConfig = SOUNDSCAPE_PRESETS[preset];

    // If an old biome wasn't torn down yet (rapid disable -> re-enable), either keep or replace cleanly.
    if (!this.activeBiome || this.activeBiome.presetId !== preset) {
      this.teardownAllBiomes();
      const graph = this.buildBiomeGraph(ctx, presetConfig, presetConfig.masterBalance);
      graph.currentGain = presetConfig.masterBalance;
      this.activeBiome = graph;
    }

    const fromMaster = this.readSafeGain(this.masterGain, this.trackedMasterGain);
    rampGainLinearSafe(this.masterGain.gain, fromMaster, TARGET_MASTER_GAIN, now, fadeSeconds);
    this.trackedMasterGain = TARGET_MASTER_GAIN;

    if (this.duckGain) {
      const targetDuck = this.ducked ? DUCK_GAIN_RATIO : 1.0;
      setAudioParamSafe(this.duckGain.gain, targetDuck, now);
      this.trackedDuckGain = targetDuck;
    }

    if (!this.pageHidden) {
      this.clearMicroTimer();
      this.scheduleNextMicroEvent();
    }

    return true;
  }

  private ensureGraph(): AudioContext | null {
    if (this.disposed) {
      return null;
    }
    if (this.ctx) {
      return this.ctx;
    }

    const ctx = this.createAudioContextFn();
    if (!ctx) {
      return null;
    }

    const now = ctx.currentTime;
    const ambientBus = ctx.createGain();
    const uiBus = ctx.createGain();
    const duckGain = ctx.createGain();
    const masterGain = ctx.createGain();

    setAudioParamSafe(ambientBus.gain, 1.0, now);
    setAudioParamSafe(uiBus.gain, 1.0, now);
    const initialDuck = this.ducked ? DUCK_GAIN_RATIO : 1.0;
    setAudioParamSafe(duckGain.gain, initialDuck, now);
    setAudioParamSafe(masterGain.gain, MIN_AUDIBLE_GAIN, now);
    this.trackedDuckGain = initialDuck;
    this.trackedMasterGain = MIN_AUDIBLE_GAIN;

    let compressor: DynamicsCompressorNode | null = null;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      try {
        compressor = ctx.createDynamicsCompressor();
        setAudioParamSafe(compressor.threshold, -14, now);
        setAudioParamSafe(compressor.knee, 18, now);
        setAudioParamSafe(compressor.ratio, 4, now);
        setAudioParamSafe(compressor.attack, 0.008, now);
        setAudioParamSafe(compressor.release, 0.18, now);
      } catch {
        compressor = null;
      }
    }

    if (compressor) {
      ambientBus.connect(compressor);
      uiBus.connect(compressor);
      compressor.connect(duckGain);
    } else {
      ambientBus.connect(duckGain);
      uiBus.connect(duckGain);
    }

    duckGain.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.ctx = ctx;
    this.ambientBus = ambientBus;
    this.uiBus = uiBus;
    this.compressor = compressor;
    this.duckGain = duckGain;
    this.masterGain = masterGain;

    this.pinkNoiseBuffer = createStereoPinkNoiseBuffer(ctx, this.random);
    this.brownNoiseBuffer = createStereoBrownNoiseBuffer(ctx, this.random);

    return ctx;
  }

  private buildBiomeGraph(
    ctx: AudioContext,
    preset: SoundscapePreset,
    initialGain: number,
  ): ActiveBiomeGraph {
    const now = ctx.currentTime;
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];

    const rootGain = ctx.createGain();
    setAudioParamSafe(rootGain.gain, Math.max(MIN_AUDIBLE_GAIN, initialGain), now);
    if (this.ambientBus) {
      rootGain.connect(this.ambientBus);
    }
    nodes.push(rootGain);

    const microBus = ctx.createGain();
    setAudioParamSafe(microBus.gain, 1.0, now);
    microBus.connect(rootGain);
    nodes.push(microBus);

    // Optional feedback delay line for natural stone cavern reverberation (e.g. cave-echo).
    if (preset.microEvent.delay && typeof ctx.createDelay === 'function') {
      const delayCfg = preset.microEvent.delay;
      try {
        const delayNode = ctx.createDelay(Math.max(1.0, delayCfg.delaySeconds + 0.25));
        setAudioParamSafe(delayNode.delayTime, delayCfg.delaySeconds, now);

        const dampingFilter = ctx.createBiquadFilter();
        dampingFilter.type = 'lowpass';
        setAudioParamSafe(dampingFilter.frequency, delayCfg.dampingHz, now);
        setAudioParamSafe(dampingFilter.Q, 0.7, now);

        const feedbackGain = ctx.createGain();
        setAudioParamSafe(feedbackGain.gain, clamp(delayCfg.feedbackGain, 0, 0.75), now);

        const wetGain = ctx.createGain();
        setAudioParamSafe(wetGain.gain, delayCfg.wetGain, now);

        microBus.connect(delayNode);
        delayNode.connect(dampingFilter);
        dampingFilter.connect(feedbackGain);
        feedbackGain.connect(delayNode);
        dampingFilter.connect(wetGain);
        wetGain.connect(rootGain);

        nodes.push(delayNode, dampingFilter, feedbackGain, wetGain);
      } catch {
        // Degrade gracefully to dry micro-events if delay node creation fails.
      }
    }

    let padFilterNode: BiquadFilterNode | null = null;
    let padGainNode: GainNode | null = null;
    let airBedFilterNode: BiquadFilterNode | null = null;
    let airBedGainNode: GainNode | null = null;
    let trackedAirFilterHz = COSMIC_IDLE_ENVELOPE.airFilterHz;
    let trackedAirGain = COSMIC_IDLE_ENVELOPE.airGain;

    // Layer 1: Shaped noise beds with slow organic LFO modulation.
    for (let bedIdx = 0; bedIdx < preset.beds.length; bedIdx += 1) {
      const bed = preset.beds[bedIdx];
      if (!bed) {
        continue;
      }
      const buffer = bed.noise === 'pink' ? this.pinkNoiseBuffer : this.brownNoiseBuffer;
      if (!buffer) {
        continue;
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = bed.filterType;
      setAudioParamSafe(filter.frequency, bed.frequencyHz, now);
      setAudioParamSafe(filter.Q, bed.q, now);

      const bedGain = ctx.createGain();
      setAudioParamSafe(bedGain.gain, bed.gain, now);

      if (bed.noise === 'pink' || bedIdx === preset.beds.length - 1) {
        airBedFilterNode = filter;
        airBedGainNode = bedGain;
        trackedAirFilterHz = bed.frequencyHz;
        trackedAirGain = bed.gain;
      }

      const lfo = ctx.createOscillator();
      lfo.type = bed.rhythmicPulse ? 'triangle' : 'sine';
      setAudioParamSafe(lfo.frequency, bed.lfoRateHz, now);

      const lfoFilterGain = ctx.createGain();
      setAudioParamSafe(lfoFilterGain.gain, bed.lfoFilterDepthHz, now);
      lfo.connect(lfoFilterGain);
      lfoFilterGain.connect(filter.frequency);

      nodes.push(filter, bedGain, lfoFilterGain);
      sources.push(src, lfo);

      if (bed.lfoGainDepth && bed.lfoGainDepth > 0) {
        const lfoAmpGain = ctx.createGain();
        setAudioParamSafe(lfoAmpGain.gain, Math.min(bed.lfoGainDepth, bed.gain * 0.6), now);
        lfo.connect(lfoAmpGain);
        lfoAmpGain.connect(bedGain.gain);
        nodes.push(lfoAmpGain);
      }

      src.connect(filter);
      filter.connect(bedGain);

      const panner = createOptionalPanner(ctx, bed.pan, now);
      if (panner) {
        bedGain.connect(panner);
        panner.connect(rootGain);
        nodes.push(panner);
      } else {
        bedGain.connect(rootGain);
      }

      const randomOffset = this.random() * Math.max(0.2, NOISE_BUFFER_SECONDS - 0.4);
      src.start(now, randomOffset);
      lfo.start(now);
    }

    // Layer 2: Warm detuned harmonic pad / drone cluster.
    let trackedPadFilterHz = COSMIC_IDLE_ENVELOPE.padFilterHz;
    let trackedPadGain = COSMIC_IDLE_ENVELOPE.padGain;

    if (preset.harmonicPad && preset.harmonicPad.voices.length > 0) {
      const pad = preset.harmonicPad;
      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      setAudioParamSafe(padFilter.frequency, pad.lowpassHz, now);
      setAudioParamSafe(padFilter.Q, pad.lowpassQ, now);

      const padGain = ctx.createGain();
      setAudioParamSafe(padGain.gain, pad.gain, now);

      padFilterNode = padFilter;
      padGainNode = padGain;
      trackedPadFilterHz = pad.lowpassHz;
      trackedPadGain = pad.gain;

      const padLfo = ctx.createOscillator();
      padLfo.type = 'sine';
      setAudioParamSafe(padLfo.frequency, pad.lfoRateHz, now);

      const padLfoGain = ctx.createGain();
      setAudioParamSafe(padLfoGain.gain, pad.lfoFilterDepthHz, now);

      padLfo.connect(padLfoGain);
      padLfoGain.connect(padFilter.frequency);
      padFilter.connect(padGain);
      padGain.connect(rootGain);

      nodes.push(padFilter, padGain, padLfoGain);
      sources.push(padLfo);

      for (const voice of pad.voices) {
        const osc = ctx.createOscillator();
        osc.type = voice.waveform;
        setAudioParamSafe(osc.frequency, voice.frequencyHz, now);
        setAudioParamSafe(osc.detune, voice.detuneCents, now);

        const voiceGain = ctx.createGain();
        setAudioParamSafe(voiceGain.gain, voice.gain, now);

        osc.connect(voiceGain);
        const panner = createOptionalPanner(ctx, voice.pan, now);
        if (panner) {
          voiceGain.connect(panner);
          panner.connect(padFilter);
          nodes.push(panner);
        } else {
          voiceGain.connect(padFilter);
        }

        osc.start(now);
        sources.push(osc);
        nodes.push(voiceGain);
      }

      padLfo.start(now);
    }

    return {
      presetId: preset.id,
      rootGain,
      microBus,
      padFilter: padFilterNode,
      padGain: padGainNode,
      airBedFilter: airBedFilterNode,
      airBedGain: airBedGainNode,
      sources,
      nodes,
      currentGain: initialGain,
      trackedPadFilterHz,
      trackedPadGain,
      trackedAirFilterHz,
      trackedAirGain,
      lastCosmicBeat: null,
      cleanupTimer: null,
      disposed: false,
    };
  }

  private scheduleNextMicroEvent(): void {
    if (this.disposed || !this.enabled || this.pageHidden || !this.activeBiome || !this.ctx) {
      return;
    }

    this.clearMicroTimer();

    const preset = SOUNDSCAPE_PRESETS[this.activeBiome.presetId];
    const cfg = preset.microEvent;
    const scale = this.isMobile ? MOBILE_MICRO_INTERVAL_MULTIPLIER : 1;
    const minMs = cfg.minIntervalMs * scale;
    const maxMs = cfg.maxIntervalMs * scale;
    const delayMs = Math.round(minMs + this.random() * Math.max(1, maxMs - minMs));

    this.microTimer = this.setTimeoutFn(() => {
      this.microTimer = null;
      if (this.disposed || !this.enabled || this.pageHidden || !this.activeBiome || !this.ctx) {
        return;
      }

      const activePreset = SOUNDSCAPE_PRESETS[this.activeBiome.presetId];
      const maxConcurrent = this.isMobile
        ? Math.min(activePreset.microEvent.maxConcurrent, MOBILE_MAX_CONCURRENT_MICRO_VOICES)
        : activePreset.microEvent.maxConcurrent;

      if (this.activeMicroVoices.size < maxConcurrent) {
        this.triggerMicroEvent(this.ctx, this.activeBiome.microBus, activePreset.microEvent);
      }

      this.scheduleNextMicroEvent();
    }, delayMs);
  }

  private triggerMicroEvent(
    ctx: AudioContext,
    destination: AudioNode,
    config: MicroEventConfig,
  ): void {
    const now = ctx.currentTime;
    const pan = (this.random() * 2 - 1) * config.stereoSpread;

    switch (config.kind) {
      case 'cosmic-shimmer':
        this.spawnCosmicShimmer(ctx, destination, now, config.gain, pan);
        break;
      case 'bubble-pop':
        this.spawnBubbleCluster(ctx, destination, now, config.gain, pan);
        break;
      case 'swamp-plink':
        this.spawnSwampPlink(ctx, destination, now, config.gain, pan);
        break;
      case 'branch-creak':
        this.spawnBranchCreak(ctx, destination, now, config.gain, pan);
        break;
      case 'savanna-gust':
        this.spawnSavannaGust(ctx, destination, now, config.gain, pan);
        break;
      case 'campfire-crackle':
        this.spawnCampfireCrackle(ctx, destination, now, config.gain, pan);
        break;
      case 'blizzard-howl':
        this.spawnBlizzardHowl(ctx, destination, now, config.gain, pan);
        break;
      case 'cave-drip':
        this.spawnCaveDrip(ctx, destination, now, config.gain, pan);
        break;
      case 'river-shimmer':
        this.spawnRiverShimmer(ctx, destination, now, config.gain, pan);
        break;
      case 'steam-puff':
        this.spawnSteamPuff(ctx, destination, now, config.gain, pan);
        break;
      case 'city-pulse':
        this.spawnCityPulse(ctx, destination, now, config.gain, pan);
        break;
    }
  }

  private registerTransientVoice(
    bucket: Set<TransientVoiceHandle>,
    sources: AudioScheduledSourceNode[],
    nodes: AudioNode[],
    lifetimeSeconds: number,
  ): void {
    const handle: TransientVoiceHandle = {
      sources,
      nodes,
      cleanupTimer: null,
      disposed: false,
    };
    bucket.add(handle);

    const delayMs = Math.max(40, Math.ceil((lifetimeSeconds + 0.08) * 1000));
    handle.cleanupTimer = this.setTimeoutFn(() => {
      handle.cleanupTimer = null;
      bucket.delete(handle);
      this.disposeTransientVoice(handle);
    }, delayMs);
  }

  private connectWithOptionalPan(
    ctx: AudioContext,
    from: AudioNode,
    to: AudioNode,
    pan: number,
    now: number,
    nodes: AudioNode[],
  ): void {
    const panner = createOptionalPanner(ctx, pan, now);
    if (panner) {
      from.connect(panner);
      panner.connect(to);
      nodes.push(panner);
    } else {
      from.connect(to);
    }
  }

  private spawnCosmicShimmer(
    ctx: AudioContext,
    destination: AudioNode,
    now: number,
    gainLevel: number,
    pan: number,
  ): void {
    const freqIndex = Math.floor(this.random() * COSMIC_SHIMMER_FREQUENCIES.length);
    const freq = COSMIC_SHIMMER_FREQUENCIES[freqIndex] ?? 523.25;
    const harmonicFreq = freq * (this.random() > 0.5 ? 1.5 : 2.0);
    const duration = 2.1 + this.random() * 1.1;

    const oscMain = ctx.createOscillator();
    oscMain.type = 'sine';
    setAudioParamSafe(oscMain.frequency, freq, now);

    const envMain = ctx.createGain();
    envMain.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
    envMain.gain.linearRampToValueAtTime(gainLevel, now + duration * 0.34);
    envMain.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + duration);

    const oscOvertone = ctx.createOscillator();
    oscOvertone.type = 'triangle';
    setAudioParamSafe(oscOvertone.frequency, harmonicFreq, now);
    setAudioParamSafe(oscOvertone.detune, 5, now);

    const envOvertone = ctx.createGain();
    envOvertone.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now + 0.14);
    envOvertone.gain.linearRampToValueAtTime(gainLevel * 0.38, now + duration * 0.48);
    envOvertone.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + duration);

    const nodes: AudioNode[] = [envMain, envOvertone];
    oscMain.connect(envMain);
    oscOvertone.connect(envOvertone);
    this.connectWithOptionalPan(ctx, envMain, destination, pan, now, nodes);
    this.connectWithOptionalPan(ctx, envOvertone, destination, -pan * 0.75, now, nodes);

    oscMain.start(now);
    oscMain.stop(now + duration + 0.04);
    oscOvertone.start(now + 0.14);
    oscOvertone.stop(now + duration + 0.04);
    this.registerTransientVoice(this.activeMicroVoices, [oscMain, oscOvertone], nodes, duration);
  }

  private spawnBubbleCluster(
    ctx: AudioContext,
    destination: AudioNode,
    now: number,
    gainLevel: number,
    pan: number,
  ): void {
    const count = this.isMobile ? 1 : 1 + Math.floor(this.random() * 3);
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];
    let maxEndOffset = 0;

    for (let i = 0; i < count; i += 1) {
      const offset = i * (0.08 + this.random() * 0.09);
      const dur = 0.06 + this.random() * 0.05; // 60–110ms resonant bubble pop
      const startTime = now + offset;
      const startHz = 250 + this.random() * 190;
      const endHz = startHz * (2.1 + this.random() * 0.7);
      const amp = gainLevel * (0.65 + this.random() * 0.35);

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      rampFrequencySafe(osc.frequency, startHz, endHz, startTime, dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(MIN_AUDIBLE_GAIN, startTime);
      env.gain.linearRampToValueAtTime(amp, startTime + 0.012);
      env.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, startTime + dur);

      osc.connect(env);
      this.connectWithOptionalPan(
        ctx,
        env,
        destination,
        clamp(pan + (this.random() - 0.5) * 0.25, -1, 1),
        startTime,
        nodes,
      );

      osc.start(startTime);
      osc.stop(startTime + dur + 0.02);
      sources.push(osc);
      nodes.push(env);
      maxEndOffset = Math.max(maxEndOffset, offset + dur);
    }

    this.registerTransientVoice(this.activeMicroVoices, sources, nodes, maxEndOffset);
  }

  private spawnSwampPlink(
    ctx: AudioContext,
    destination: AudioNode,
    now: number,
    gainLevel: number,
    pan: number,
  ): void {
    const dur = 0.14 + this.random() * 0.08;
    const baseHz = 440 + this.random() * 380;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    rampFrequencySafe(osc.frequency, baseHz, baseHz * 0.68, now, dur * 0.7);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    setAudioParamSafe(filter.frequency, 1400, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
    env.gain.linearRampToValueAtTime(gainLevel, now + 0.01);
    env.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + dur);

    const nodes: AudioNode[] = [filter, env];
    osc.connect(filter);
    filter.connect(env);
    this.connectWithOptionalPan(ctx, env, destination, pan, now, nodes);

    osc.start(now);
    osc.stop(now + dur + 0.02);
    this.registerTransientVoice(this.activeMicroVoices, [osc], nodes, dur);
  }

  private spawnBranchCreak(
    ctx: AudioContext,
    destination: AudioNode,
    now: number,
    gainLevel: number,
    pan: number,
  ): void {
    if (!this.pinkNoiseBuffer) {
      return;
    }
    const dur = 0.36 + this.random() * 0.34;
    const startHz = 340 + this.random() * 210;
    const endHz = startHz * (0.58 + this.random() * 0.2);

    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    setAudioParamSafe(filter.Q, 7.5, now);
    rampFrequencySafe(filter.frequency, startHz, endHz, now, dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
    env.gain.linearRampToValueAtTime(gainLevel, now + dur * 0.32);
    env.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + dur);

    const nodes: AudioNode[] = [filter, env];
    src.connect(filter);
    filter.connect(env);
    this.connectWithOptionalPan(ctx, env, destination, pan, now, nodes);

    src.start(now, this.random() * 1.8, dur + 0.03);
    this.registerTransientVoice(this.activeMicroVoices, [src], nodes, dur);
  }

  private spawnSavannaGust(
    ctx: AudioContext,
    destination: AudioNode,
    now: number,
    gainLevel: number,
    pan: number,
  ): void {
    if (!this.pinkNoiseBuffer) {
      return;
    }
    const dur = 1.4 + this.random() * 1.1;
    const peakHz = 620 + this.random() * 220;

    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    setAudioParamSafe(filter.Q, 1.9, now);
    filter.frequency.setValueAtTime(380, now);
    filter.frequency.linearRampToValueAtTime(peakHz, now + dur * 0.45);
    filter.frequency.linearRampToValueAtTime(360, now + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
    env.gain.linearRampToValueAtTime(gainLevel, now + dur * 0.4);
    env.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + dur);

    const nodes: AudioNode[] = [filter, env];
    src.connect(filter);
    filter.connect(env);
    this.connectWithOptionalPan(ctx, env, destination, pan, now, nodes);

    src.start(now, this.random() * 1.2, dur + 0.04);
    this.registerTransientVoice(this.activeMicroVoices, [src], nodes, dur);
  }

  private spawnCampfireCrackle(
    ctx: AudioContext,
    destination: AudioNode,
    now: number,
    gainLevel: number,
    pan: number,
  ): void {
    if (!this.pinkNoiseBuffer) {
      return;
    }
    const isWarmPop = this.random() < 0.25;
    const dur = isWarmPop ? 0.022 + this.random() * 0.016 : 0.004 + this.random() * 0.011; // 4–15ms crisp wood snap

    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    if (isWarmPop) {
      filter.type = 'bandpass';
      setAudioParamSafe(filter.frequency, 880 + this.random() * 620, now);
      setAudioParamSafe(filter.Q, 2.2, now);
    } else {
      filter.type = 'highpass';
      setAudioParamSafe(filter.frequency, 2400 + this.random() * 2400, now);
      setAudioParamSafe(filter.Q, 1.1, now);
    }

    const peak = gainLevel * (0.42 + this.random() * 0.58);
    const env = ctx.createGain();
    env.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.002);
    env.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + dur);

    const nodes: AudioNode[] = [filter, env];
    src.connect(filter);
    filter.connect(env);
    this.connectWithOptionalPan(ctx, env, destination, pan, now, nodes);

    src.start(now, this.random() * 2.4, dur + 0.01);
    this.registerTransientVoice(this.activeMicroVoices, [src], nodes, dur + 0.02);
  }

  private spawnBlizzardHowl(
    ctx: AudioContext,
    destination: AudioNode,
    now: number,
    gainLevel: number,
    pan: number,
  ): void {
    if (!this.pinkNoiseBuffer) {
      return;
    }
    const dur = 1.45 + this.random() * 1.05;
    const peakHz = 950 + this.random() * 440;

    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    setAudioParamSafe(filter.Q, 4.2, now);
    filter.frequency.setValueAtTime(600, now);
    filter.frequency.linearRampToValueAtTime(peakHz, now + dur * 0.42);
    filter.frequency.linearRampToValueAtTime(560, now + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
    env.gain.linearRampToValueAtTime(gainLevel, now + dur * 0.36);
    env.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + dur);

    const nodes: AudioNode[] = [filter, env];
    src.connect(filter);
    filter.connect(env);
    this.connectWithOptionalPan(ctx, env, destination, pan, now, nodes);

    src.start(now, this.random() * 1.1, dur + 0.04);
    this.registerTransientVoice(this.activeMicroVoices, [src], nodes, dur);
  }

  private spawnCaveDrip(
    ctx: AudioContext,
    destination: AudioNode,
    now: number,
    gainLevel: number,
    pan: number,
  ): void {
    const dur = 0.075 + this.random() * 0.035;
    const startHz = 1120 + this.random() * 420;
    const endHz = 490 + this.random() * 190;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    rampFrequencySafe(osc.frequency, startHz, endHz, now, dur * 0.85);

    const env = ctx.createGain();
    env.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
    env.gain.linearRampToValueAtTime(gainLevel, now + 0.005);
    env.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + dur);

    const nodes: AudioNode[] = [env];
    osc.connect(env);
    this.connectWithOptionalPan(ctx, env, destination, pan, now, nodes);

    osc.start(now);
    osc.stop(now + dur + 0.02);
    // Keep voice counted slightly longer so echoes breathe naturally before the next drip.
    this.registerTransientVoice(this.activeMicroVoices, [osc], nodes, dur + 0.35);
  }

  private spawnRiverShimmer(
    ctx: AudioContext,
    destination: AudioNode,
    now: number,
    gainLevel: number,
    pan: number,
  ): void {
    if (!this.pinkNoiseBuffer) {
      return;
    }
    const dur = 0.28 + this.random() * 0.24;
    const freqHz = 1180 + this.random() * 750;

    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    setAudioParamSafe(filter.frequency, freqHz, now);
    setAudioParamSafe(filter.Q, 2.4, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
    env.gain.linearRampToValueAtTime(gainLevel, now + dur * 0.35);
    env.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + dur);

    const nodes: AudioNode[] = [filter, env];
    src.connect(filter);
    filter.connect(env);
    this.connectWithOptionalPan(ctx, env, destination, pan, now, nodes);

    src.start(now, this.random() * 2.0, dur + 0.03);
    this.registerTransientVoice(this.activeMicroVoices, [src], nodes, dur);
  }

  private spawnSteamPuff(
    ctx: AudioContext,
    destination: AudioNode,
    now: number,
    gainLevel: number,
    pan: number,
  ): void {
    if (!this.pinkNoiseBuffer) {
      return;
    }
    const dur = 0.2 + this.random() * 0.16;
    const freqHz = 1600 + this.random() * 580;

    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    setAudioParamSafe(filter.frequency, freqHz, now);
    setAudioParamSafe(filter.Q, 1.5, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
    env.gain.linearRampToValueAtTime(gainLevel, now + 0.025);
    env.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + dur);

    const nodes: AudioNode[] = [filter, env];
    src.connect(filter);
    filter.connect(env);
    this.connectWithOptionalPan(ctx, env, destination, pan, now, nodes);

    src.start(now, this.random() * 2.1, dur + 0.03);
    this.registerTransientVoice(this.activeMicroVoices, [src], nodes, dur);
  }

  private spawnCityPulse(
    ctx: AudioContext,
    destination: AudioNode,
    now: number,
    gainLevel: number,
    pan: number,
  ): void {
    const idx = Math.floor(this.random() * CITY_PULSE_FREQUENCIES.length);
    const freq = CITY_PULSE_FREQUENCIES[idx] ?? 783.99;
    const dur = 1.05 + this.random() * 0.55;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    setAudioParamSafe(osc.frequency, freq, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
    env.gain.linearRampToValueAtTime(gainLevel, now + 0.16);
    env.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + dur);

    const nodes: AudioNode[] = [env];
    osc.connect(env);
    this.connectWithOptionalPan(ctx, env, destination, pan, now, nodes);

    osc.start(now);
    osc.stop(now + dur + 0.03);
    this.registerTransientVoice(this.activeMicroVoices, [osc], nodes, dur);
  }

  private triggerMaterializeCue(ctx: AudioContext, destination: AudioNode, now: number): void {
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];

    if (this.pinkNoiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.pinkNoiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      setAudioParamSafe(filter.Q, 1.8, now);
      rampFrequencySafe(filter.frequency, 320, 1720, now, 0.34);

      const nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
      nEnv.gain.linearRampToValueAtTime(0.085, now + 0.1);
      nEnv.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + 0.36);

      noise.connect(filter);
      filter.connect(nEnv);
      nEnv.connect(destination);
      noise.start(now, this.random() * 2.0, 0.38);

      sources.push(noise);
      nodes.push(filter, nEnv);
    }

    const bloom = ctx.createOscillator();
    bloom.type = 'sine';
    rampFrequencySafe(bloom.frequency, 220, 329.63, now, 0.38);

    const bEnv = ctx.createGain();
    bEnv.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
    bEnv.gain.linearRampToValueAtTime(0.055, now + 0.09);
    bEnv.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + 0.42);

    bloom.connect(bEnv);
    bEnv.connect(destination);
    bloom.start(now);
    bloom.stop(now + 0.44);

    sources.push(bloom);
    nodes.push(bEnv);
    this.registerTransientVoice(this.activeUiVoices, sources, nodes, 0.46);
  }

  private triggerStrataWakeCue(ctx: AudioContext, destination: AudioNode, now: number): void {
    const config = STRATA_WAKE_HARMONIC_CUE;
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];

    const warmthFilter = ctx.createBiquadFilter();
    warmthFilter.type = 'lowpass';
    setAudioParamSafe(warmthFilter.frequency, config.lowpassHz, now);
    setAudioParamSafe(warmthFilter.Q, config.lowpassQ, now);
    warmthFilter.connect(destination);
    nodes.push(warmthFilter);

    let maxEndOffset = config.totalDurationSeconds;

    for (const voice of config.voices) {
      const startTime = now + voice.delaySeconds;
      const peakTime = startTime + voice.attackSeconds;
      const endTime = peakTime + voice.releaseSeconds;

      const osc = ctx.createOscillator();
      osc.type = voice.waveform;
      setAudioParamSafe(osc.frequency, voice.frequencyHz, startTime);
      setAudioParamSafe(osc.detune, voice.detuneCents, startTime);

      const env = ctx.createGain();
      env.gain.setValueAtTime(MIN_AUDIBLE_GAIN, startTime);
      env.gain.linearRampToValueAtTime(voice.gain, peakTime);
      env.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, endTime);

      osc.connect(env);
      this.connectWithOptionalPan(ctx, env, warmthFilter, voice.pan, startTime, nodes);

      osc.start(startTime);
      osc.stop(endTime + 0.04);

      sources.push(osc);
      nodes.push(env);
      maxEndOffset = Math.max(
        maxEndOffset,
        voice.delaySeconds + voice.attackSeconds + voice.releaseSeconds + 0.06,
      );
    }

    this.registerTransientVoice(this.activeUiVoices, sources, nodes, maxEndOffset);
  }

  private triggerHotspotCue(ctx: AudioContext, destination: AudioNode, now: number): void {
    const fundamental = ctx.createOscillator();
    fundamental.type = 'sine';
    setAudioParamSafe(fundamental.frequency, 659.25, now);

    const fEnv = ctx.createGain();
    fEnv.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
    fEnv.gain.linearRampToValueAtTime(0.085, now + 0.01);
    fEnv.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + 0.21);

    const overtone = ctx.createOscillator();
    overtone.type = 'triangle';
    setAudioParamSafe(overtone.frequency, 1318.5, now);

    const oEnv = ctx.createGain();
    oEnv.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
    oEnv.gain.linearRampToValueAtTime(0.028, now + 0.008);
    oEnv.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + 0.12);

    fundamental.connect(fEnv);
    fEnv.connect(destination);
    overtone.connect(oEnv);
    oEnv.connect(destination);

    fundamental.start(now);
    fundamental.stop(now + 0.23);
    overtone.start(now);
    overtone.stop(now + 0.14);

    this.registerTransientVoice(this.activeUiVoices, [fundamental, overtone], [fEnv, oEnv], 0.25);
  }

  private triggerDossierOpenCue(ctx: AudioContext, destination: AudioNode, now: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    rampFrequencySafe(osc.frequency, 196.0, 293.66, now, 0.2);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    setAudioParamSafe(filter.frequency, 720, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
    env.gain.linearRampToValueAtTime(0.095, now + 0.045);
    env.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + 0.25);

    osc.connect(filter);
    filter.connect(env);
    env.connect(destination);

    osc.start(now);
    osc.stop(now + 0.27);
    this.registerTransientVoice(this.activeUiVoices, [osc], [filter, env], 0.29);
  }

  private triggerDossierCloseCue(ctx: AudioContext, destination: AudioNode, now: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    rampFrequencySafe(osc.frequency, 261.63, 174.61, now, 0.16);

    const env = ctx.createGain();
    env.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
    env.gain.linearRampToValueAtTime(0.075, now + 0.02);
    env.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + 0.19);

    osc.connect(env);
    env.connect(destination);

    osc.start(now);
    osc.stop(now + 0.21);
    this.registerTransientVoice(this.activeUiVoices, [osc], [env], 0.23);
  }

  private triggerStepCue(ctx: AudioContext, destination: AudioNode, now: number): void {
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    rampFrequencySafe(osc.frequency, 360, 290, now, 0.045);

    const env = ctx.createGain();
    env.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
    env.gain.linearRampToValueAtTime(0.055, now + 0.006);
    env.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + 0.052);

    osc.connect(env);
    env.connect(destination);
    osc.start(now);
    osc.stop(now + 0.06);

    sources.push(osc);
    nodes.push(env);

    if (this.pinkNoiseBuffer) {
      const tick = ctx.createBufferSource();
      tick.buffer = this.pinkNoiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      setAudioParamSafe(filter.frequency, 1280, now);
      setAudioParamSafe(filter.Q, 2.2, now);

      const nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(MIN_AUDIBLE_GAIN, now);
      nEnv.gain.linearRampToValueAtTime(0.038, now + 0.005);
      nEnv.gain.linearRampToValueAtTime(MIN_AUDIBLE_GAIN, now + 0.042);

      tick.connect(filter);
      filter.connect(nEnv);
      nEnv.connect(destination);
      tick.start(now, this.random() * 2.3, 0.048);

      sources.push(tick);
      nodes.push(filter, nEnv);
    }

    this.registerTransientVoice(this.activeUiVoices, sources, nodes, 0.08);
  }

  private readSafeGain(node: GainNode, fallback: number): number {
    const current = node.gain?.value;
    if (typeof current === 'number' && Number.isFinite(current) && current > MIN_AUDIBLE_GAIN) {
      return current;
    }
    return Math.max(MIN_AUDIBLE_GAIN, fallback);
  }

  private resumeContextIfNeeded(ctx: AudioContext): void {
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        void Promise.resolve(ctx.resume()).catch(() => undefined);
      } catch {
        // Ignore resume rejections in non-gesture contexts.
      }
    }
  }

  private suspendContextIfRunning(ctx: AudioContext): void {
    if (ctx.state !== 'closed' && typeof ctx.suspend === 'function') {
      try {
        void Promise.resolve(ctx.suspend()).catch(() => undefined);
      } catch {
        // Ignore suspend rejections in Safari/detached states.
      }
    }
  }

  private clearMicroTimer(): void {
    if (this.microTimer !== null) {
      this.clearTimeoutFn(this.microTimer);
      this.microTimer = null;
    }
  }

  private clearDisableTimer(): void {
    if (this.disableTimer !== null) {
      this.clearTimeoutFn(this.disableTimer);
      this.disableTimer = null;
    }
  }

  private disposeBiomeGraph(graph: ActiveBiomeGraph): void {
    if (graph.disposed) {
      return;
    }
    graph.disposed = true;
    if (graph.cleanupTimer !== null) {
      this.clearTimeoutFn(graph.cleanupTimer);
      graph.cleanupTimer = null;
    }
    for (const source of graph.sources) {
      safeStopSource(source);
      safeDisconnectNode(source);
    }
    for (const node of graph.nodes) {
      safeDisconnectNode(node);
    }
    graph.sources.length = 0;
    graph.nodes.length = 0;
  }

  private teardownAllBiomes(): void {
    if (this.activeBiome) {
      const current = this.activeBiome;
      this.activeBiome = null;
      this.disposeBiomeGraph(current);
    }
    for (const fading of this.fadingOutBiomes) {
      this.disposeBiomeGraph(fading);
    }
    this.fadingOutBiomes.clear();
  }

  private disposeTransientVoice(voice: TransientVoiceHandle): void {
    if (voice.disposed) {
      return;
    }
    voice.disposed = true;
    if (voice.cleanupTimer !== null) {
      this.clearTimeoutFn(voice.cleanupTimer);
      voice.cleanupTimer = null;
    }
    for (const source of voice.sources) {
      safeStopSource(source);
      safeDisconnectNode(source);
    }
    for (const node of voice.nodes) {
      safeDisconnectNode(node);
    }
    voice.sources.length = 0;
    voice.nodes.length = 0;
  }

  private teardownAllTransientVoices(): void {
    for (const voice of this.activeMicroVoices) {
      this.disposeTransientVoice(voice);
    }
    this.activeMicroVoices.clear();

    for (const voice of this.activeUiVoices) {
      this.disposeTransientVoice(voice);
    }
    this.activeUiVoices.clear();
  }
}
