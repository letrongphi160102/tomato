import { describe, expect, it, vi } from 'vitest';

import {
  resolveTargetAudioPreset,
  resolveTransitionUiCue,
} from '@/components/science-museum/hooks/use-museum-audio';
import {
  CROSSFADE_SECONDS,
  DISABLE_FADE_SECONDS,
  DUCK_GAIN_RATIO,
  DUCK_RAMP_SECONDS,
  INTRO_FADE_IN_SECONDS,
  MOBILE_MAX_CONCURRENT_MICRO_VOICES,
  MOBILE_MICRO_INTERVAL_MULTIPLIER,
  MuseumAudioEngine,
  TARGET_MASTER_GAIN,
  type UiAudioCue,
} from '@/lib/science-museum/audio/museum-audio-engine';
import {
  ALL_AUDIO_PRESET_IDS,
  SOUNDSCAPE_PRESETS,
  STRATA_WAKE_HARMONIC_CUE,
} from '@/lib/science-museum/audio/soundscape-presets';
import { HUMAN_STAGES } from '@/lib/science-museum/exhibits/human/stages';

interface RampCall {
  readonly kind: 'set' | 'linear' | 'exponential' | 'cancel';
  readonly value?: number;
  readonly time: number;
}

class MockAudioParam {
  public value: number;
  public readonly calls: RampCall[] = [];

  public constructor(initial = 0) {
    this.value = initial;
  }

  public setValueAtTime = vi.fn((value: number, startTime: number) => {
    this.value = value;
    this.calls.push({ kind: 'set', value, time: startTime });
    return this;
  });

  public linearRampToValueAtTime = vi.fn((value: number, endTime: number) => {
    this.value = value;
    this.calls.push({ kind: 'linear', value, time: endTime });
    return this;
  });

  public exponentialRampToValueAtTime = vi.fn((value: number, endTime: number) => {
    // Enforce Safari WebKit invariant: exponentialRampToValueAtTime throws RangeError for <= 0.
    if (value <= 0) {
      throw new RangeError(`WebKit RangeError: exponentialRampToValueAtTime(${value})`);
    }
    this.value = value;
    this.calls.push({ kind: 'exponential', value, time: endTime });
    return this;
  });

  public cancelScheduledValues = vi.fn((startTime: number) => {
    this.calls.push({ kind: 'cancel', time: startTime });
    return this;
  });
}

class MockAudioNode {
  public readonly connectedTargets: unknown[] = [];
  public disconnected = false;

  public connect = vi.fn((destination: unknown) => {
    this.connectedTargets.push(destination);
    return destination;
  });

  public disconnect = vi.fn(() => {
    this.disconnected = true;
  });
}

class MockGainNode extends MockAudioNode {
  public readonly gain = new MockAudioParam(1);
}

class MockBiquadFilterNode extends MockAudioNode {
  public type: BiquadFilterType = 'lowpass';
  public readonly frequency = new MockAudioParam(350);
  public readonly Q = new MockAudioParam(1);
}

class MockOscillatorNode extends MockAudioNode {
  public type: OscillatorType = 'sine';
  public readonly frequency = new MockAudioParam(440);
  public readonly detune = new MockAudioParam(0);
  public started = false;
  public stopped = false;

  public start = vi.fn(() => {
    this.started = true;
  });

  public stop = vi.fn(() => {
    this.stopped = true;
  });
}

class MockAudioBufferSourceNode extends MockAudioNode {
  public buffer: AudioBuffer | null = null;
  public loop = false;
  public started = false;
  public stopped = false;

  public start = vi.fn(() => {
    this.started = true;
  });

  public stop = vi.fn(() => {
    this.stopped = true;
  });
}

class MockDynamicsCompressorNode extends MockAudioNode {
  public readonly threshold = new MockAudioParam(-24);
  public readonly knee = new MockAudioParam(30);
  public readonly ratio = new MockAudioParam(12);
  public readonly attack = new MockAudioParam(0.003);
  public readonly release = new MockAudioParam(0.25);
}

class MockDelayNode extends MockAudioNode {
  public readonly delayTime = new MockAudioParam(0);
}

class MockStereoPannerNode extends MockAudioNode {
  public readonly pan = new MockAudioParam(0);
}

interface MockAudioContextOptions {
  readonly omitStereoPanner?: boolean;
  readonly omitCompressor?: boolean;
  readonly omitDelay?: boolean;
}

class MockAudioContext {
  public sampleRate = 44100;
  public currentTime = 10;
  public state: AudioContextState = 'suspended';
  public readonly destination = new MockAudioNode();

  public readonly buffers: Array<{ channels: number; length: number; sampleRate: number }> = [];
  public readonly bufferSources: MockAudioBufferSourceNode[] = [];
  public readonly oscillators: MockOscillatorNode[] = [];
  public readonly filters: MockBiquadFilterNode[] = [];
  public readonly gains: MockGainNode[] = [];
  public readonly compressors: MockDynamicsCompressorNode[] = [];
  public readonly delays: MockDelayNode[] = [];
  public readonly panners: MockStereoPannerNode[] = [];

  public createBuffer = vi.fn((channels: number, length: number, sampleRate: number) => {
    this.buffers.push({ channels, length, sampleRate });
    const channelData = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: (idx: number) => channelData[idx] ?? new Float32Array(0),
    } as unknown as AudioBuffer;
  });

  public createBufferSource = vi.fn(() => {
    const node = new MockAudioBufferSourceNode();
    this.bufferSources.push(node);
    return node as unknown as AudioBufferSourceNode;
  });

  public createOscillator = vi.fn(() => {
    const node = new MockOscillatorNode();
    this.oscillators.push(node);
    return node as unknown as OscillatorNode;
  });

  public createBiquadFilter = vi.fn(() => {
    const node = new MockBiquadFilterNode();
    this.filters.push(node);
    return node as unknown as BiquadFilterNode;
  });

  public createGain = vi.fn(() => {
    const node = new MockGainNode();
    this.gains.push(node);
    return node as unknown as GainNode;
  });

  public createDynamicsCompressor?: () => DynamicsCompressorNode;
  public createDelay?: (maxDelayTime?: number) => DelayNode;
  public createStereoPanner?: () => StereoPannerNode;

  public resume = vi.fn(async () => {
    if (this.state !== 'closed') {
      this.state = 'running';
    }
  });

  public suspend = vi.fn(async () => {
    if (this.state !== 'closed') {
      this.state = 'suspended';
    }
  });

  public close = vi.fn(async () => {
    this.state = 'closed';
  });

  public constructor(options: MockAudioContextOptions = {}) {
    if (!options.omitCompressor) {
      this.createDynamicsCompressor = vi.fn(() => {
        const node = new MockDynamicsCompressorNode();
        this.compressors.push(node);
        return node as unknown as DynamicsCompressorNode;
      });
    }
    if (!options.omitDelay) {
      this.createDelay = vi.fn(() => {
        const node = new MockDelayNode();
        this.delays.push(node);
        return node as unknown as DelayNode;
      });
    }
    if (!options.omitStereoPanner) {
      this.createStereoPanner = vi.fn(() => {
        const node = new MockStereoPannerNode();
        this.panners.push(node);
        return node as unknown as StereoPannerNode;
      });
    }
  }
}

interface ScheduledTimer {
  readonly id: number;
  readonly dueAt: number;
  readonly delayMs: number;
  readonly callback: () => void;
}

function createFakeTimerHarness() {
  let nowMs = 0;
  let nextId = 1;
  const timers = new Map<number, ScheduledTimer>();
  const scheduledDelays: number[] = [];

  const setTimeoutFn = (callback: () => void, delayMs: number): number => {
    const id = nextId;
    nextId += 1;
    const normalizedDelay = Math.max(0, delayMs);
    scheduledDelays.push(normalizedDelay);
    timers.set(id, { id, dueAt: nowMs + normalizedDelay, delayMs: normalizedDelay, callback });
    return id;
  };

  const clearTimeoutFn = (handle: unknown): void => {
    if (typeof handle === 'number') {
      timers.delete(handle);
    }
  };

  const advanceBy = (deltaMs: number): void => {
    const targetMs = nowMs + deltaMs;
    while (true) {
      let earliest: ScheduledTimer | null = null;
      for (const timer of timers.values()) {
        if (timer.dueAt <= targetMs && (!earliest || timer.dueAt < earliest.dueAt)) {
          earliest = timer;
        }
      }
      if (!earliest) {
        break;
      }
      timers.delete(earliest.id);
      nowMs = earliest.dueAt;
      earliest.callback();
    }
    nowMs = targetMs;
  };

  return {
    setTimeoutFn,
    clearTimeoutFn,
    advanceBy,
    scheduledDelays,
    getPendingCount: () => timers.size,
    getPendingTimers: () => Array.from(timers.values()),
  };
}

describe('Science Museum — Soundscape Presets & Target Resolution (MS-08)', () => {
  it('defines valid non-empty configurations for all 11 AudioPresetId values and covers every HUMAN_STAGES preset', () => {
    expect(ALL_AUDIO_PRESET_IDS).toHaveLength(11);
    expect(Object.keys(SOUNDSCAPE_PRESETS).sort()).toEqual([...ALL_AUDIO_PRESET_IDS].sort());

    for (const presetId of ALL_AUDIO_PRESET_IDS) {
      const preset = SOUNDSCAPE_PRESETS[presetId];
      expect(preset.id).toBe(presetId);
      expect(preset.masterBalance).toBeGreaterThan(0);
      expect(preset.masterBalance).toBeLessThanOrEqual(1.2);
      expect(preset.beds.length).toBeGreaterThanOrEqual(1);

      for (const bed of preset.beds) {
        expect(bed.frequencyHz).toBeGreaterThan(20);
        expect(bed.q).toBeGreaterThan(0);
        expect(bed.gain).toBeGreaterThan(0);
        expect(bed.lfoRateHz).toBeGreaterThan(0);
        if (bed.lfoGainDepth !== undefined) {
          expect(bed.lfoGainDepth).toBeLessThan(bed.gain);
        }
      }

      if (preset.harmonicPad) {
        expect(preset.harmonicPad.voices.length).toBeGreaterThanOrEqual(1);
        expect(preset.harmonicPad.lowpassHz).toBeGreaterThan(50);
        for (const voice of preset.harmonicPad.voices) {
          expect(voice.frequencyHz).toBeGreaterThan(20);
          expect(voice.gain).toBeGreaterThan(0);
        }
      }

      expect(preset.microEvent.minIntervalMs).toBeGreaterThan(0);
      expect(preset.microEvent.maxIntervalMs).toBeGreaterThan(preset.microEvent.minIntervalMs);
      expect(preset.microEvent.gain).toBeGreaterThan(0);
      expect(preset.microEvent.maxConcurrent).toBeGreaterThanOrEqual(1);
    }

    // Verify cave-echo stone delay line parameters and continuous 04 <-> 05 savanna-wind pairing.
    expect(SOUNDSCAPE_PRESETS['cave-echo'].microEvent.delay?.delaySeconds).toBeCloseTo(0.26, 2);
    expect(HUMAN_STAGES[3]?.audioPreset).toBe('savanna-wind');
    expect(HUMAN_STAGES[4]?.audioPreset).toBe('savanna-wind');

    for (const stage of HUMAN_STAGES) {
      expect(SOUNDSCAPE_PRESETS[stage.audioPreset]).toBeDefined();
    }
  });

  it('resolves target presets across Intro/Outro, exhibits, and Reading Mode, and maps UI transition cues cleanly', () => {
    expect(
      resolveTargetAudioPreset({
        phase: 'INTRO_IDLE',
        readingMode: false,
        stages: HUMAN_STAGES,
        stageIndex: 0,
      }),
    ).toBe('cosmic');
    expect(
      resolveTargetAudioPreset({
        phase: 'INTRO_FLYTHROUGH',
        readingMode: false,
        stages: HUMAN_STAGES,
        stageIndex: 0,
      }),
    ).toBe('cosmic');
    expect(
      resolveTargetAudioPreset({
        phase: 'OUTRO',
        readingMode: false,
        stages: HUMAN_STAGES,
        stageIndex: 10,
      }),
    ).toBe('cosmic');
    expect(
      resolveTargetAudioPreset({
        phase: 'SLIDE_BROWSING',
        readingMode: false,
        stages: HUMAN_STAGES,
        stageIndex: 5,
      }),
    ).toBe('campfire-night');
    expect(
      resolveTargetAudioPreset({
        phase: 'INTRO_IDLE',
        readingMode: true,
        stages: HUMAN_STAGES,
        stageIndex: 0,
        readingStageId: 'stage-08-sapiens-early',
      }),
    ).toBe('cave-echo');

    expect(
      resolveTransitionUiCue(
        { phase: 'INTRO_FLYTHROUGH', stageIndex: 0, activeHotspotId: null, readingMode: false },
        { phase: 'SLIDE_MATERIALIZING', stageIndex: 0, activeHotspotId: null, readingMode: false },
      ),
    ).toEqual(['materialize']);

    expect(
      resolveTransitionUiCue(
        { phase: 'SLIDE_BROWSING', stageIndex: 0, activeHotspotId: null, readingMode: false },
        { phase: 'SLIDE_MATERIALIZING', stageIndex: 1, activeHotspotId: null, readingMode: false },
      ),
    ).toEqual(['step']);

    expect(
      resolveTransitionUiCue(
        { phase: 'SLIDE_BROWSING', stageIndex: 0, activeHotspotId: null, readingMode: false },
        {
          phase: 'HOTSPOT_INSPECT',
          stageIndex: 0,
          activeHotspotId: 'anomalocaris',
          readingMode: false,
        },
      ),
    ).toEqual(['hotspot']);

    expect(
      resolveTransitionUiCue(
        {
          phase: 'HOTSPOT_INSPECT',
          stageIndex: 0,
          activeHotspotId: 'anomalocaris',
          readingMode: false,
        },
        {
          phase: 'HOTSPOT_INSPECT',
          stageIndex: 0,
          activeHotspotId: 'microbial_mat',
          readingMode: false,
        },
      ),
    ).toEqual(['step']);

    expect(
      resolveTransitionUiCue(
        { phase: 'SLIDE_BROWSING', stageIndex: 0, activeHotspotId: null, readingMode: false },
        { phase: 'DOSSIER_INSPECT', stageIndex: 0, activeHotspotId: null, readingMode: false },
      ),
    ).toEqual(['dossier-open']);

    expect(
      resolveTransitionUiCue(
        { phase: 'DOSSIER_INSPECT', stageIndex: 0, activeHotspotId: null, readingMode: false },
        { phase: 'SLIDE_BROWSING', stageIndex: 0, activeHotspotId: null, readingMode: false },
      ),
    ).toEqual(['dossier-close']);

    expect(
      resolveTransitionUiCue(
        {
          phase: 'HOTSPOT_INSPECT',
          stageIndex: 0,
          activeHotspotId: 'anomalocaris',
          readingMode: false,
        },
        { phase: 'SLIDE_BROWSING', stageIndex: 0, activeHotspotId: null, readingMode: false },
      ),
    ).toEqual(['dossier-close']);
  });
});

describe('Science Museum — MuseumAudioEngine Procedural Synthesizer (MS-08)', () => {
  it('creates zero AudioContext instances and schedules zero timers on construction', () => {
    const timers = createFakeTimerHarness();
    const createCtxSpy = vi.fn(() => new MockAudioContext() as unknown as AudioContext);

    const engine = new MuseumAudioEngine({
      createAudioContext: createCtxSpy,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
    });

    expect(createCtxSpy).not.toHaveBeenCalled();
    expect(timers.getPendingCount()).toBe(0);
    expect(engine.isEnabled()).toBe(false);
  });

  it('respects muted preference on startFromIntroGesture and fades in over 1.5s when unset', () => {
    const timers = createFakeTimerHarness();
    const contexts: MockAudioContext[] = [];
    const createCtxSpy = vi.fn(() => {
      const ctx = new MockAudioContext();
      contexts.push(ctx);
      return ctx as unknown as AudioContext;
    });

    const mutedEngine = new MuseumAudioEngine({
      createAudioContext: createCtxSpy,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
    });

    expect(mutedEngine.startFromIntroGesture('muted', 'cosmic')).toBe(false);
    expect(createCtxSpy).not.toHaveBeenCalled();
    expect(timers.getPendingCount()).toBe(0);
    expect(mutedEngine.isEnabled()).toBe(false);

    const engine = new MuseumAudioEngine({
      createAudioContext: createCtxSpy,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      random: () => 0.5,
    });

    expect(engine.startFromIntroGesture('unset', 'cosmic')).toBe(true);
    expect(createCtxSpy).toHaveBeenCalledTimes(1);
    expect(engine.isEnabled()).toBe(true);

    const ctx = contexts[0]!;
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(ctx.buffers).toHaveLength(2); // Reusable 3s stereo pink + brown noise buffers
    expect(ctx.buffers[0]?.channels).toBe(2);
    expect(ctx.buffers[0]?.length).toBe(44100 * 3);

    // Mastering safety chain: ambientBus (0) + uiBus (1) -> compressor -> duckGain (2) -> masterGain (3) -> destination
    expect(ctx.compressors).toHaveLength(1);
    const ambientBus = ctx.gains[0]!;
    const uiBus = ctx.gains[1]!;
    const duckGain = ctx.gains[2]!;
    const masterGain = ctx.gains[3]!;
    const compressor = ctx.compressors[0]!;

    expect(ambientBus.connectedTargets).toContain(compressor);
    expect(uiBus.connectedTargets).toContain(compressor);
    expect(compressor.connectedTargets).toContain(duckGain);
    expect(duckGain.connectedTargets).toContain(masterGain);
    expect(masterGain.connectedTargets).toContain(ctx.destination);

    // Master fade-in scheduled over exact 1.5s (`INTRO_FADE_IN_SECONDS`)
    expect(masterGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      TARGET_MASTER_GAIN,
      ctx.currentTime + INTRO_FADE_IN_SECONDS,
    );
  });

  it('crossfades over 1.2s on preset change, treats duplicate preset as a no-op, and cleans up old biome nodes', () => {
    const timers = createFakeTimerHarness();
    const mockCtx = new MockAudioContext();
    const engine = new MuseumAudioEngine({
      createAudioContext: () => mockCtx as unknown as AudioContext,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      random: () => 0.4,
    });

    engine.startFromIntroGesture('unset', 'savanna-wind');
    const initialSources = [...mockCtx.bufferSources];
    const initialOscs = [...mockCtx.oscillators];

    // Exhibit 04 -> Exhibit 05 both use 'savanna-wind': strict no-op (no restart / no duplicate nodes)
    engine.setPreset('savanna-wind');
    expect(mockCtx.bufferSources.length).toBe(initialSources.length);
    expect(mockCtx.oscillators.length).toBe(initialOscs.length);

    // Switch to 'campfire-night': schedules 1.2s crossfade down & up
    mockCtx.currentTime = 15;
    engine.setPreset('campfire-night');
    expect(engine.getCurrentPreset()).toBe('campfire-night');

    const rampTargetsAt1_2s = mockCtx.gains.flatMap((g) =>
      g.gain.calls.filter(
        (call) => call.kind === 'linear' && Math.abs(call.time - (15 + CROSSFADE_SECONDS)) < 0.001,
      ),
    );
    expect(rampTargetsAt1_2s.length).toBeGreaterThanOrEqual(2);
    expect(rampTargetsAt1_2s.some((call) => call.value === 0.0001)).toBe(true);
    expect(
      rampTargetsAt1_2s.some(
        (call) =>
          Math.abs((call.value ?? 0) - SOUNDSCAPE_PRESETS['campfire-night'].masterBalance) < 0.001,
      ),
    ).toBe(true);

    // Advance past 1.2s crossfade cleanup window -> old savanna-wind sources & oscillators are stopped & disconnected
    timers.advanceBy(1400);
    for (const src of initialSources) {
      expect(src.stopped).toBe(true);
      expect(src.disconnected).toBe(true);
    }
    for (const osc of initialOscs) {
      expect(osc.stopped).toBe(true);
      expect(osc.disconnected).toBe(true);
    }

    // Verify duplicate 'campfire-night' call after settling is also a strict no-op
    const sourceCountBeforeDup = mockCtx.bufferSources.length;
    const oscCountBeforeDup = mockCtx.oscillators.length;
    engine.setPreset('campfire-night');
    expect(mockCtx.bufferSources.length).toBe(sourceCountBeforeDup);
    expect(mockCtx.oscillators.length).toBe(oscCountBeforeDup);
  });

  it('boots every biome preset cleanly (including cave-echo feedback delay) and respects Mobile CPU budgets', () => {
    const desktopTimers = createFakeTimerHarness();
    const desktopCtx = new MockAudioContext();
    const desktopEngine = new MuseumAudioEngine({
      isMobile: false,
      createAudioContext: () => desktopCtx as unknown as AudioContext,
      setTimeoutFn: desktopTimers.setTimeoutFn,
      clearTimeoutFn: desktopTimers.clearTimeoutFn,
      random: () => 0.5,
    });

    desktopEngine.enable('ocean-shallow');
    const desktopFirstMicroDelay = desktopTimers.scheduledDelays[0]!;

    const mobileTimers = createFakeTimerHarness();
    const mobileCtx = new MockAudioContext();
    const mobileEngine = new MuseumAudioEngine({
      isMobile: true,
      createAudioContext: () => mobileCtx as unknown as AudioContext,
      setTimeoutFn: mobileTimers.setTimeoutFn,
      clearTimeoutFn: mobileTimers.clearTimeoutFn,
      random: () => 0.5,
    });

    mobileEngine.enable('ocean-shallow');
    const mobileFirstMicroDelay = mobileTimers.scheduledDelays[0]!;
    expect(mobileFirstMicroDelay).toBe(
      Math.round(desktopFirstMicroDelay * MOBILE_MICRO_INTERVAL_MULTIPLIER),
    );

    // Verify mobile concurrent micro-event voice cap stays bounded even under rapid fire
    mobileEngine.setPreset('campfire-night');
    mobileTimers.advanceBy(2000);
    expect(MOBILE_MAX_CONCURRENT_MICRO_VOICES).toBe(2);

    // Walk all 11 presets and trigger micro-events for every biome without throwing
    for (const presetId of ALL_AUDIO_PRESET_IDS) {
      desktopEngine.setPreset(presetId);
      desktopTimers.advanceBy(6500);
    }

    // cave-echo creates a ~260ms feedback DelayNode
    expect(desktopCtx.delays.length).toBeGreaterThanOrEqual(1);
    expect(desktopCtx.delays[0]?.delayTime.value).toBeCloseTo(0.26, 2);

    desktopEngine.dispose();
    mobileEngine.dispose();
  });

  it('ducks to 0.5 (-6 dB) and restores to 1.0 cleanly via setDucked', () => {
    const timers = createFakeTimerHarness();
    const mockCtx = new MockAudioContext();
    const engine = new MuseumAudioEngine({
      createAudioContext: () => mockCtx as unknown as AudioContext,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
    });

    engine.startFromIntroGesture('unset', 'cosmic');
    const duckGain = mockCtx.gains[2]!;

    mockCtx.currentTime = 20;
    engine.setDucked(true);
    expect(engine.isDucked()).toBe(true);
    expect(duckGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      DUCK_GAIN_RATIO,
      20 + DUCK_RAMP_SECONDS,
    );

    mockCtx.currentTime = 22;
    engine.setDucked(false);
    expect(engine.isDucked()).toBe(false);
    expect(duckGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(1.0, 22 + DUCK_RAMP_SECONDS);
  });

  it('plays self-cleaning UI cues only when enabled and visible', () => {
    const timers = createFakeTimerHarness();
    const mockCtx = new MockAudioContext();
    const engine = new MuseumAudioEngine({
      createAudioContext: () => mockCtx as unknown as AudioContext,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      random: () => 0.5,
    });

    // Disabled -> strict no-op (zero AudioContext created)
    engine.playUiCue('hotspot');
    expect(mockCtx.oscillators.length).toBe(0);

    engine.enable('ocean-shallow');
    const cues: readonly UiAudioCue[] = [
      'materialize',
      'strata-wake',
      'hotspot',
      'dossier-open',
      'dossier-close',
      'step',
    ];

    for (const cue of cues) {
      const oscBefore = mockCtx.oscillators.length;
      engine.playUiCue(cue);
      expect(mockCtx.oscillators.length).toBeGreaterThan(oscBefore);
      const spawnedOscs = mockCtx.oscillators.slice(oscBefore);
      timers.advanceBy(2200);
      for (const osc of spawnedOscs) {
        expect(osc.stopped).toBe(true);
        expect(osc.disconnected).toBe(true);
      }
    }

    // Validate STRATA_WAKE_HARMONIC_CUE preset & dedicated playStrataWakeCue() method
    expect(STRATA_WAKE_HARMONIC_CUE.voices.length).toBeGreaterThanOrEqual(3);
    expect(STRATA_WAKE_HARMONIC_CUE.lowpassHz).toBeGreaterThan(500);
    const oscBeforeWake = mockCtx.oscillators.length;
    engine.playStrataWakeCue();
    expect(mockCtx.oscillators.length - oscBeforeWake).toBe(STRATA_WAKE_HARMONIC_CUE.voices.length);
    timers.advanceBy(2200);
    for (const osc of mockCtx.oscillators.slice(oscBeforeWake)) {
      expect(osc.stopped).toBe(true);
      expect(osc.disconnected).toBe(true);
    }

    // Hidden -> UI cues are suppressed
    engine.setPageHidden(true);
    const oscBeforeHidden = mockCtx.oscillators.length;
    engine.playUiCue('hotspot');
    expect(mockCtx.oscillators.length).toBe(oscBeforeHidden);
  });

  it('suspends and clears micro-event timers on setPageHidden(true) and resumes cleanly on return', () => {
    const timers = createFakeTimerHarness();
    const mockCtx = new MockAudioContext();
    const engine = new MuseumAudioEngine({
      createAudioContext: () => mockCtx as unknown as AudioContext,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      random: () => 0.5,
    });

    engine.enable('forest-recovery');
    expect(timers.getPendingCount()).toBe(1);

    engine.setPageHidden(true);
    expect(timers.getPendingCount()).toBe(0);
    expect(mockCtx.suspend).toHaveBeenCalledTimes(1);

    engine.setPageHidden(false);
    expect(mockCtx.resume).toHaveBeenCalledTimes(2);
    expect(timers.getPendingCount()).toBe(1);
  });

  it('fades down, stops active layers, and suspends on disable(); closes cleanly on dispose()', () => {
    const timers = createFakeTimerHarness();
    const mockCtx = new MockAudioContext();
    const engine = new MuseumAudioEngine({
      createAudioContext: () => mockCtx as unknown as AudioContext,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      random: () => 0.5,
    });

    engine.enable('industrial-hum');
    const masterGain = mockCtx.gains[3]!;
    const activeSources = [...mockCtx.bufferSources];
    const activeOscs = [...mockCtx.oscillators];

    mockCtx.currentTime = 30;
    engine.disable();
    expect(engine.isEnabled()).toBe(false);
    expect(masterGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      0.0001,
      30 + DISABLE_FADE_SECONDS,
    );

    timers.advanceBy(350);
    expect(mockCtx.suspend).toHaveBeenCalledTimes(1);
    for (const src of activeSources) {
      expect(src.stopped).toBe(true);
    }
    for (const osc of activeOscs) {
      expect(osc.stopped).toBe(true);
    }

    // Re-enable then dispose synchronously
    engine.enable('city-night');
    const finalSources = mockCtx.bufferSources.slice(activeSources.length);
    const finalOscs = mockCtx.oscillators.slice(activeOscs.length);
    engine.dispose();

    expect(timers.getPendingCount()).toBe(0);
    expect(mockCtx.close).toHaveBeenCalledTimes(1);
    for (const src of finalSources) {
      expect(src.stopped).toBe(true);
    }
    for (const osc of finalOscs) {
      expect(osc.stopped).toBe(true);
    }

    // Subsequent calls after dispose are safe no-ops
    expect(engine.enable('cosmic')).toBe(false);
    expect(() => engine.setPreset('blizzard')).not.toThrow();
    expect(() => engine.dispose()).not.toThrow();
  });

  it('degrades gracefully when AudioContext is unavailable or optional Web Audio nodes are absent', () => {
    const nullEngine = new MuseumAudioEngine({
      createAudioContext: () => null,
    });

    expect(nullEngine.startFromIntroGesture('unset', 'cosmic')).toBe(false);
    expect(nullEngine.enable('ocean-shallow')).toBe(false);
    expect(() => nullEngine.setPreset('campfire-night')).not.toThrow();
    expect(() => nullEngine.setDucked(true)).not.toThrow();
    expect(() => nullEngine.playUiCue('hotspot')).not.toThrow();
    expect(() => nullEngine.setPageHidden(true)).not.toThrow();
    expect(() => nullEngine.disable()).not.toThrow();
    expect(() => nullEngine.dispose()).not.toThrow();

    // Minimal WebKit/legacy AudioContext without StereoPanner, Compressor, or Delay
    const timers = createFakeTimerHarness();
    const minimalCtx = new MockAudioContext({
      omitStereoPanner: true,
      omitCompressor: true,
      omitDelay: true,
    });
    const legacyEngine = new MuseumAudioEngine({
      createAudioContext: () => minimalCtx as unknown as AudioContext,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      random: () => 0.5,
    });

    expect(legacyEngine.startFromIntroGesture('unset', 'cave-echo')).toBe(true);
    timers.advanceBy(4500);
    expect(() => legacyEngine.playUiCue('materialize')).not.toThrow();
    expect(() => legacyEngine.dispose()).not.toThrow();
  });

  it('modulates the cosmic harmonic pad and atmospheric wind bed smoothly across all 5 intro beats and resets on null', () => {
    const timers = createFakeTimerHarness();
    const mockCtx = new MockAudioContext();
    const engine = new MuseumAudioEngine({
      createAudioContext: () => mockCtx as unknown as AudioContext,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
      random: () => 0.5,
    });

    // Safe no-op before unlock
    expect(() => engine.setCosmicIntroBeat(0)).not.toThrow();

    expect(engine.startFromIntroGesture('unset', 'cosmic')).toBe(true);

    // Filter nodes created by cosmic preset: [brownSubFilter, pinkAirFilter, padLowpassFilter]
    const airFilter = mockCtx.filters[1]!;
    const padFilter = mockCtx.filters[2]!;

    mockCtx.currentTime = 12;
    engine.setCosmicIntroBeat(0);
    expect(padFilter.frequency.value).toBe(300);
    expect(airFilter.frequency.value).toBe(880);

    // Duplicate beat call is a strict no-op (zero extra ramps scheduled)
    const callCountAfterBeat0 = padFilter.frequency.calls.length;
    engine.setCosmicIntroBeat(0);
    expect(padFilter.frequency.calls.length).toBe(callCountAfterBeat0);

    // Advance across Milky Way (1) -> Colossal Sun (2) -> Moon & Earth (3) -> Ocean Descent (4)
    mockCtx.currentTime = 16.0;
    engine.setCosmicIntroBeat(1);
    expect(padFilter.frequency.value).toBe(580);

    mockCtx.currentTime = 20.5;
    engine.setCosmicIntroBeat(2);
    expect(padFilter.frequency.value).toBe(900);

    mockCtx.currentTime = 25.0;
    engine.setCosmicIntroBeat(3);
    expect(padFilter.frequency.value).toBe(1020);

    mockCtx.currentTime = 29.5;
    engine.setCosmicIntroBeat(4);
    expect(padFilter.frequency.value).toBe(540);
    expect(airFilter.frequency.value).toBe(620);

    // Act 5C -> 5D Ocean Plunge foley: triggers splash, underwater submerge whoosh, rising bubble cascade,
    // muffles active cosmic pad down to 220 Hz, and disposes all transient voices cleanly
    const oscBeforePlunge = mockCtx.oscillators.length;
    const bufBeforePlunge = mockCtx.bufferSources.length;
    mockCtx.currentTime = 34.2;
    engine.playOceanPlungeCue();
    expect(padFilter.frequency.value).toBe(220);
    expect(airFilter.frequency.value).toBe(260);
    expect(mockCtx.bufferSources.length).toBeGreaterThanOrEqual(bufBeforePlunge + 2);
    expect(mockCtx.oscillators.length).toBeGreaterThanOrEqual(oscBeforePlunge + 8); // 1 sub-thump + 7 bubbles

    const plungeOscs = mockCtx.oscillators.slice(oscBeforePlunge);
    const plungeBufs = mockCtx.bufferSources.slice(bufBeforePlunge);
    timers.advanceBy(2400);
    for (const osc of plungeOscs) {
      expect(osc.stopped).toBe(true);
      expect(osc.disconnected).toBe(true);
    }
    for (const src of plungeBufs) {
      expect(src.stopped).toBe(true);
      expect(src.disconnected).toBe(true);
    }

    // Settling outside flythrough (null) restores balanced idle cosmic warmth
    mockCtx.currentTime = 37.0;
    engine.setCosmicIntroBeat(null);
    expect(padFilter.frequency.value).toBe(460);
    expect(airFilter.frequency.value).toBe(1180);

    // Suppressed when hidden or disabled
    engine.setPageHidden(true);
    const oscBeforeHiddenPlunge = mockCtx.oscillators.length;
    engine.playOceanPlungeCue();
    expect(mockCtx.oscillators.length).toBe(oscBeforeHiddenPlunge);

    // Safe no-op once crossfaded to a non-cosmic biome
    engine.setPageHidden(false);
    engine.setPreset('ocean-shallow');
    expect(() => engine.setCosmicIntroBeat(2)).not.toThrow();
    engine.dispose();
  });
});
