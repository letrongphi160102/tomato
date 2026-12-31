import type { AmbientId, AmbientSourceBackend } from '@/games/mini-fishing/audio/audioTypes';
import { SynthAmbientBackend } from '@/games/mini-fishing/audio/synthBackend';
import type { PeriodId } from '@/games/mini-fishing/config/palettes';

const AUDIO_BASE_PATH = '/games/mini-fishing/audio';

const AMBIENT_FILE_URLS: Readonly<Record<AmbientId, string>> = Object.freeze({
  amb_water: `${AUDIO_BASE_PATH}/amb_water.mp3`,
  amb_dawn: `${AUDIO_BASE_PATH}/amb_dawn.mp3`,
  amb_day: `${AUDIO_BASE_PATH}/amb_day.mp3`,
  amb_dusk: `${AUDIO_BASE_PATH}/amb_dusk.mp3`,
  amb_night: `${AUDIO_BASE_PATH}/amb_night.mp3`,
});

const WATER_TARGET_GAIN = 0.44;
const PERIOD_TARGET_GAIN = 0.64;

interface ActiveLoopTrack {
  readonly id: AmbientId;
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
  stopTimer: ReturnType<typeof setTimeout> | null;
}

function periodToAmbientId(period: PeriodId): AmbientId {
  switch (period) {
    case 'dawn':
      return 'amb_dawn';
    case 'day':
      return 'amb_day';
    case 'dusk':
      return 'amb_dusk';
    case 'night':
      return 'amb_night';
  }
}

/**
 * File-backed ambient audio backend (`C1`, `04` Section 9):
 * - Lazily fetches & decodes `amb_water.mp3` + the active period ambience (`amb_dawn/day/dusk/night.mp3`).
 * - Loops seamlessly via Web Audio `AudioBufferSourceNode` with 3-second crossfades when switching periods.
 * - Automatically falls back cleanly to `SynthAmbientBackend` if fetch/decode fails (offline or missing assets).
 * - Zero `console.*`, releases all buffers/nodes cleanly on unmount (`TK-22`).
 */
export class FileAmbientBackend implements AmbientSourceBackend {
  public readonly kind = 'file' as const;

  private readonly fallback = new SynthAmbientBackend();
  private readonly bufferCache = new Map<AmbientId, AudioBuffer>();
  private readonly pendingLoads = new Map<AmbientId, Promise<AudioBuffer | null>>();

  private ctx: AudioContext | null = null;
  private destination: GainNode | null = null;
  private waterTrack: ActiveLoopTrack | null = null;
  private periodTrack: ActiveLoopTrack | null = null;
  private retiringTracks = new Set<ActiveLoopTrack>();
  private currentPeriod: PeriodId = 'day';
  private started = false;
  private usingFallback = false;
  private disposed = false;
  private loadGeneration = 0;

  public start(ctx: AudioContext, destination: GainNode, period: PeriodId): void {
    if (this.disposed) {
      return;
    }
    this.ctx = ctx;
    this.destination = destination;
    this.currentPeriod = period;

    if (this.started) {
      if (this.usingFallback) {
        this.fallback.start(ctx, destination, period);
      }
      return;
    }
    this.started = true;
    const gen = ++this.loadGeneration;
    void this.ensureStartedTracks(ctx, destination, period, gen);
  }

  public setPeriod(
    ctx: AudioContext,
    destination: GainNode,
    period: PeriodId,
    crossfadeS: number,
  ): void {
    if (this.disposed) {
      return;
    }
    this.ctx = ctx;
    this.destination = destination;
    const prevPeriod = this.currentPeriod;
    this.currentPeriod = period;

    if (!this.started) {
      return;
    }

    if (this.usingFallback) {
      this.fallback.setPeriod(ctx, destination, period, crossfadeS);
      return;
    }

    if (prevPeriod === period && this.periodTrack?.id === periodToAmbientId(period)) {
      return;
    }

    const gen = ++this.loadGeneration;
    const targetId = periodToAmbientId(period);
    void this.loadBuffer(ctx, targetId).then((buf) => {
      if (this.disposed || !this.started || gen !== this.loadGeneration || this.usingFallback) {
        return;
      }
      if (!buf) {
        this.activateFallback(ctx, destination, period);
        return;
      }
      this.crossfadePeriodTrack(ctx, destination, targetId, buf, Math.max(0.1, crossfadeS));
    });
  }

  public stop(): void {
    this.started = false;
    this.loadGeneration += 1;
    this.stopTrackImmediate(this.waterTrack);
    this.waterTrack = null;
    this.stopTrackImmediate(this.periodTrack);
    this.periodTrack = null;
    for (const retiring of this.retiringTracks) {
      this.stopTrackImmediate(retiring);
    }
    this.retiringTracks.clear();
    if (this.usingFallback) {
      this.fallback.stop();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.stop();
    this.bufferCache.clear();
    this.pendingLoads.clear();
    this.fallback.dispose();
    this.ctx = null;
    this.destination = null;
  }

  private async ensureStartedTracks(
    ctx: AudioContext,
    destination: GainNode,
    period: PeriodId,
    gen: number,
  ): Promise<void> {
    const periodId = periodToAmbientId(period);
    const [waterBuf, periodBuf] = await Promise.all([
      this.loadBuffer(ctx, 'amb_water'),
      this.loadBuffer(ctx, periodId),
    ]);

    if (this.disposed || !this.started || gen !== this.loadGeneration) {
      return;
    }

    if (!waterBuf || !periodBuf) {
      this.activateFallback(ctx, destination, this.currentPeriod);
      return;
    }

    if (this.usingFallback) {
      this.fallback.stop();
      this.usingFallback = false;
    }

    if (!this.waterTrack) {
      this.waterTrack = this.spawnLoopedTrack(
        ctx,
        destination,
        'amb_water',
        waterBuf,
        WATER_TARGET_GAIN,
        1.2,
      );
    }
    this.crossfadePeriodTrack(ctx, destination, periodId, periodBuf, 1.2);
  }

  private activateFallback(ctx: AudioContext, destination: GainNode, period: PeriodId): void {
    if (this.disposed || !this.started) {
      return;
    }
    this.stopTrackImmediate(this.waterTrack);
    this.waterTrack = null;
    this.stopTrackImmediate(this.periodTrack);
    this.periodTrack = null;
    this.usingFallback = true;
    this.fallback.start(ctx, destination, period);
  }

  private crossfadePeriodTrack(
    ctx: AudioContext,
    destination: GainNode,
    nextId: AmbientId,
    buffer: AudioBuffer,
    crossfadeS: number,
  ): void {
    const previous = this.periodTrack;
    if (previous && previous.id === nextId) {
      return;
    }

    const nextTrack = this.spawnLoopedTrack(
      ctx,
      destination,
      nextId,
      buffer,
      PERIOD_TARGET_GAIN,
      crossfadeS,
    );
    this.periodTrack = nextTrack;

    if (previous) {
      this.retireTrackWithFade(ctx, previous, crossfadeS);
    }
  }

  private spawnLoopedTrack(
    ctx: AudioContext,
    destination: GainNode,
    id: AmbientId,
    buffer: AudioBuffer,
    targetGain: number,
    fadeInS: number,
  ): ActiveLoopTrack {
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(targetGain, now + Math.max(0.05, fadeInS));

    source.connect(gain);
    gain.connect(destination);
    source.start(now);

    return { id, source, gain, stopTimer: null };
  }

  private retireTrackWithFade(ctx: AudioContext, track: ActiveLoopTrack, fadeOutS: number): void {
    const now = ctx.currentTime;
    const duration = Math.max(0.05, fadeOutS);
    try {
      track.gain.gain.cancelScheduledValues(now);
      track.gain.gain.setValueAtTime(Math.max(0.0001, track.gain.gain.value), now);
      track.gain.gain.linearRampToValueAtTime(0.0001, now + duration);
    } catch {
      // Ignore audio automation errors during teardown
    }

    this.retiringTracks.add(track);
    track.stopTimer = setTimeout(
      () => {
        this.retiringTracks.delete(track);
        this.stopTrackImmediate(track);
      },
      Math.ceil((duration + 0.15) * 1000),
    );
  }

  private stopTrackImmediate(track: ActiveLoopTrack | null): void {
    if (!track) {
      return;
    }
    if (track.stopTimer !== null) {
      clearTimeout(track.stopTimer);
      track.stopTimer = null;
    }
    try {
      track.source.stop();
    } catch {
      // Already stopped
    }
    try {
      track.source.disconnect();
      track.gain.disconnect();
    } catch {
      // Already disconnected
    }
  }

  private loadBuffer(ctx: AudioContext, id: AmbientId): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(id);
    if (cached) {
      return Promise.resolve(cached);
    }
    const inFlight = this.pendingLoads.get(id);
    if (inFlight) {
      return inFlight;
    }

    const url = AMBIENT_FILE_URLS[id];
    const promise = (async (): Promise<AudioBuffer | null> => {
      if (typeof fetch !== 'function') {
        return null;
      }
      try {
        const res = await fetch(url, { cache: 'force-cache' });
        if (!res.ok) {
          return null;
        }
        const arrayBuffer = await res.arrayBuffer();
        if (this.disposed || arrayBuffer.byteLength === 0) {
          return null;
        }
        const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
        if (!this.disposed) {
          this.bufferCache.set(id, decoded);
        }
        return decoded;
      } catch {
        return null;
      } finally {
        this.pendingLoads.delete(id);
      }
    })();

    this.pendingLoads.set(id, promise);
    return promise;
  }
}
