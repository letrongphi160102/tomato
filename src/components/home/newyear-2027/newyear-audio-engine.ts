import { NEW_YEAR_BGM_SRC } from './config';

export type FireworkSoundStyle = 'chrysanthemum' | 'willow' | 'peony' | 'crackle';

const BGM_BASE_VOLUME = 0.4;
const BGM_FINAL10_VOLUME = 0.28;
const BGM_DUCK_VOLUME = 0.25;
const FADE_DURATION_SEC = 0.7;
const AMBIENT_SFX_GAIN = 0.14;
const COUNTDOWN_SFX_GAIN = 0.42;
const FIREWORK_SFX_GAIN = 0.58;

/**
 * Unified Web Audio + HTML5 Audio engine for the New Year 2027 homepage:
 * - Plays `/sounds/newyear-lofi.mp3` on seamless loop at 0.40 volume with smooth 0.7s fade-in/out.
 * - Synthesizes subtle ground-fountain & sparkler crackle/hiss (0.15-0.18 gain) before midnight.
 * - Synthesizes realistic firework launches, warm deep booms, and trailing crackles synced to
 *   Canvas bursts, while smoothly ducking BGM down to ~0.25 and guarding output with a
 *   DynamicsCompressor so audio stays clean without clipping.
 * - Strictly honors Desktop, Safari iOS, and Chrome Android autoplay policies (defaults muted;
 *   unlocks synchronously inside a user tap/click).
 */
export class NewYearAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private countdownGain: GainNode | null = null;
  private fireworkGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private audioEl: HTMLAudioElement | null = null;
  private mediaSourceConnected = false;
  private directVolumeFallback = false;
  private fadeRafId: number | null = null;
  private ambientTimerId: number | null = null;
  private duckReleaseTimerId: number | null = null;

  private muted = true;
  private celebrating = false;
  private finalCountdownActive = false;
  private disposed = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setCelebrating(celebrating: boolean): void {
    this.celebrating = celebrating;
    if (!this.muted && !celebrating && !this.finalCountdownActive) {
      this.restoreBgmFromDuck();
    }
  }

  public setFinalCountdownActive(active: boolean): void {
    if (this.finalCountdownActive === active) return;
    this.finalCountdownActive = active;
    if (this.muted || this.disposed) return;

    if (active && !this.celebrating) {
      this.clearDuckTimer();
      const ctx = this.ctx;
      if (ctx && this.bgmGain) {
        const now = ctx.currentTime;
        this.bgmGain.gain.cancelScheduledValues(now);
        this.bgmGain.gain.setValueAtTime(this.bgmGain.gain.value, now);
        this.bgmGain.gain.linearRampToValueAtTime(BGM_FINAL10_VOLUME, now + 0.45);
      } else if (this.directVolumeFallback && this.audioEl) {
        this.rampDirectAudioVolume(this.audioEl, BGM_FINAL10_VOLUME, 450);
      }
    } else if (!active && !this.celebrating) {
      this.restoreBgmFromDuck();
    }
  }

  /**
   * Must be invoked directly inside a user gesture (`click` / `pointerdown`) to unlock
   * AudioContext and `<audio>` cleanly on Safari iOS and Chrome Android.
   * Returns `true` if audio is now actively playing (unmuted), or `false` if muted/rejected.
   */
  public async toggleMute(): Promise<boolean> {
    if (this.disposed) return false;
    if (this.muted) {
      return this.unmute();
    }
    this.mute();
    return false;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.16;

      const master = ctx.createGain();
      master.gain.value = 0.0001;

      const bgm = ctx.createGain();
      bgm.gain.value = BGM_BASE_VOLUME;

      const ambient = ctx.createGain();
      ambient.gain.value = AMBIENT_SFX_GAIN;

      const countdown = ctx.createGain();
      countdown.gain.value = COUNTDOWN_SFX_GAIN;

      const fw = ctx.createGain();
      fw.gain.value = FIREWORK_SFX_GAIN;

      bgm.connect(master);
      ambient.connect(master);
      countdown.connect(master);
      fw.connect(master);
      master.connect(compressor);
      compressor.connect(ctx.destination);

      // Pre-generate 2 seconds of reusable white noise buffer for sparklers & firework booms
      const sampleRate = ctx.sampleRate;
      const length = Math.floor(sampleRate * 2);
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      this.ctx = ctx;
      this.masterGain = master;
      this.bgmGain = bgm;
      this.ambientGain = ambient;
      this.countdownGain = countdown;
      this.fireworkGain = fw;
      this.noiseBuffer = buffer;
      return ctx;
    } catch {
      return null;
    }
  }

  private ensureAudioElement(ctx: AudioContext | null): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (this.audioEl) return this.audioEl;

    const el = new Audio(NEW_YEAR_BGM_SRC);
    el.loop = true;
    el.preload = 'auto';
    el.crossOrigin = 'anonymous';
    // Prevent iOS Safari fullscreen media takeover
    el.setAttribute('playsinline', 'true');
    this.audioEl = el;

    if (ctx && this.bgmGain && !this.mediaSourceConnected) {
      try {
        const source = ctx.createMediaElementSource(el);
        source.connect(this.bgmGain);
        this.mediaSourceConnected = true;
        this.directVolumeFallback = false;
      } catch {
        this.directVolumeFallback = true;
        el.volume = 0;
      }
    } else {
      this.directVolumeFallback = true;
      el.volume = 0;
    }

    return el;
  }

  private async unmute(): Promise<boolean> {
    const ctx = this.ensureContext();
    const audioEl = this.ensureAudioElement(ctx);

    if (ctx && ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Continue — try playing HTMLAudioElement even if Web Audio failed
      }
    }

    if (audioEl) {
      try {
        await audioEl.play();
      } catch {
        // Browser blocked playback — keep state accurately synced to muted
        this.muted = true;
        return false;
      }
    }

    if (this.disposed) {
      this.muteImmediate();
      return false;
    }

    this.muted = false;

    if (ctx && this.masterGain) {
      const now = ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.linearRampToValueAtTime(1, now + FADE_DURATION_SEC);
    }

    if (this.directVolumeFallback && audioEl) {
      this.rampDirectAudioVolume(audioEl, BGM_BASE_VOLUME, FADE_DURATION_SEC * 1000);
    }

    this.startAmbientSparkleLoop();
    return true;
  }

  public mute(): void {
    if (this.muted) return;
    this.muted = true;
    this.stopAmbientSparkleLoop();
    this.clearDuckTimer();

    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(0.0001, now + FADE_DURATION_SEC * 0.8);
    }

    const audioEl = this.audioEl;
    if (audioEl) {
      if (this.directVolumeFallback) {
        this.rampDirectAudioVolume(audioEl, 0, FADE_DURATION_SEC * 800, () => {
          if (this.muted) audioEl.pause();
        });
      } else {
        window.setTimeout(
          () => {
            if (this.muted && this.audioEl) {
              this.audioEl.pause();
            }
          },
          Math.round(FADE_DURATION_SEC * 820),
        );
      }
    }
  }

  private muteImmediate(): void {
    this.muted = true;
    this.stopAmbientSparkleLoop();
    this.clearDuckTimer();
    if (this.fadeRafId !== null) {
      window.cancelAnimationFrame(this.fadeRafId);
      this.fadeRafId = null;
    }
    if (this.audioEl) {
      this.audioEl.pause();
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(0.0001, now);
    }
  }

  private rampDirectAudioVolume(
    el: HTMLAudioElement,
    target: number,
    durationMs: number,
    onDone?: () => void,
  ): void {
    if (this.fadeRafId !== null) {
      window.cancelAnimationFrame(this.fadeRafId);
      this.fadeRafId = null;
    }
    const startVol = el.volume;
    const startTime = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / Math.max(1, durationMs));
      try {
        el.volume = Math.max(0, Math.min(1, startVol + (target - startVol) * progress));
      } catch {
        // Read-only volume on iOS Safari — harmless
      }
      if (progress < 1 && !this.disposed) {
        this.fadeRafId = window.requestAnimationFrame(step);
      } else {
        this.fadeRafId = null;
        onDone?.();
      }
    };
    this.fadeRafId = window.requestAnimationFrame(step);
  }

  private startAmbientSparkleLoop(): void {
    if (this.ambientTimerId !== null || typeof window === 'undefined') return;
    const scheduleNext = () => {
      if (this.muted || this.disposed) {
        this.ambientTimerId = null;
        return;
      }
      if (!document.hidden) {
        this.triggerAmbientSparklerCrackle();
      }
      const nextMs = 150 + Math.random() * 260;
      this.ambientTimerId = window.setTimeout(scheduleNext, nextMs);
    };
    this.ambientTimerId = window.setTimeout(scheduleNext, 250);
  }

  private stopAmbientSparkleLoop(): void {
    if (this.ambientTimerId !== null) {
      window.clearTimeout(this.ambientTimerId);
      this.ambientTimerId = null;
    }
  }

  /**
   * Delicate handheld sparkler micro-crackles layered quietly underneath the lo-fi music box
   * (no ground-fountain hiss so the music box remains warm and crisp).
   */
  private triggerAmbientSparklerCrackle(): void {
    const ctx = this.ctx;
    if (!ctx || !this.ambientGain || !this.noiseBuffer || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const levelScale = this.celebrating ? 0.45 : 1.0;

    // Gentle crisp tiny sparkler pops (1-2 micro snaps)
    const pops = 1 + (Math.random() < 0.35 ? 1 : 0);
    for (let i = 0; i < pops; i++) {
      const t = now + Math.random() * 0.16;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 4900 + Math.random() * 2200;

      const env = ctx.createGain();
      const peak = (0.14 + Math.random() * 0.12) * levelScale;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(peak, t + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.02 + Math.random() * 0.015);

      src.connect(filter);
      filter.connect(env);
      env.connect(this.ambientGain);
      src.start(t, Math.random() * 1.5, 0.045);
    }
  }

  private duckBgmForFireworks(): void {
    const ctx = this.ctx;
    if (ctx && this.bgmGain) {
      const now = ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(this.bgmGain.gain.value, now);
      this.bgmGain.gain.linearRampToValueAtTime(BGM_DUCK_VOLUME, now + 0.2);
    } else if (this.directVolumeFallback && this.audioEl) {
      try {
        this.audioEl.volume = BGM_DUCK_VOLUME;
      } catch {
        // Ignore
      }
    }

    this.clearDuckTimer();
    this.duckReleaseTimerId = window.setTimeout(() => {
      this.restoreBgmFromDuck();
    }, 2400);
  }

  private restoreBgmFromDuck(): void {
    this.clearDuckTimer();
    if (this.muted) return;
    const ctx = this.ctx;
    if (ctx && this.bgmGain) {
      const now = ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(this.bgmGain.gain.value, now);
      this.bgmGain.gain.linearRampToValueAtTime(BGM_BASE_VOLUME, now + 1.1);
    } else if (this.directVolumeFallback && this.audioEl) {
      this.rampDirectAudioVolume(this.audioEl, BGM_BASE_VOLUME, 1000);
    }
  }

  private clearDuckTimer(): void {
    if (this.duckReleaseTimerId !== null) {
      window.clearTimeout(this.duckReleaseTimerId);
      this.duckReleaseTimerId = null;
    }
  }

  private createPanner(ctx: AudioContext, pan: number): AudioNode {
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.75, Math.min(0.75, pan));
      return panner;
    }
    const pass = ctx.createGain();
    pass.gain.value = 1;
    return pass;
  }

  /**
   * Warm synthesized bell/chime beat for the final 10-second countdown (`10 → 1`):
   * gentle C5 music-box ticks on `10 → 4`, rising musical climax (F5 → G5 → C6) on `3 → 2 → 1`.
   */
  public playCountdownTick(second: number): void {
    if (this.muted || this.disposed) return;
    const ctx = this.ctx;
    if (!ctx || !this.countdownGain || ctx.state !== 'running') return;

    const clamped = Math.max(1, Math.min(10, Math.round(second)));
    const isClimax = clamped <= 3;
    const now = ctx.currentTime;

    // Musical frequency progression: gentle C5 for 10..4, ascending F5 -> G5 -> C6 for 3..1
    const baseFreq =
      clamped === 1 ? 1046.5 : clamped === 2 ? 783.99 : clamped === 3 ? 698.46 : 523.25;
    const decaySec = clamped === 1 ? 0.56 : isClimax ? 0.42 : 0.3;

    // 1. Primary warm chime tone (sine)
    const primary = ctx.createOscillator();
    primary.type = 'sine';
    primary.frequency.setValueAtTime(baseFreq, now);

    const primaryEnv = ctx.createGain();
    const peak = clamped === 1 ? 0.44 : isClimax ? 0.36 : 0.25;
    primaryEnv.gain.setValueAtTime(0.0001, now);
    primaryEnv.gain.linearRampToValueAtTime(peak, now + 0.008);
    primaryEnv.gain.exponentialRampToValueAtTime(0.0001, now + decaySec);

    primary.connect(primaryEnv);
    primaryEnv.connect(this.countdownGain);
    primary.start(now);
    primary.stop(now + decaySec + 0.04);

    // 2. Soft upper shimmer overtone (triangle an octave above)
    const shimmer = ctx.createOscillator();
    shimmer.type = 'triangle';
    shimmer.frequency.setValueAtTime(baseFreq * 2, now);

    const shimmerEnv = ctx.createGain();
    shimmerEnv.gain.setValueAtTime(0.0001, now);
    shimmerEnv.gain.linearRampToValueAtTime(peak * (isClimax ? 0.26 : 0.16), now + 0.006);
    shimmerEnv.gain.exponentialRampToValueAtTime(0.0001, now + decaySec * 0.65);

    shimmer.connect(shimmerEnv);
    shimmerEnv.connect(this.countdownGain);
    shimmer.start(now);
    shimmer.stop(now + decaySec * 0.7);

    // 3. Subtle low tactile pulse for physical weight matching the spring pop
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    const thumpStart = isClimax ? 168 : 132;
    thump.frequency.setValueAtTime(thumpStart, now);
    thump.frequency.exponentialRampToValueAtTime(56, now + 0.11);

    const thumpEnv = ctx.createGain();
    thumpEnv.gain.setValueAtTime(0.0001, now);
    thumpEnv.gain.linearRampToValueAtTime(isClimax ? 0.3 : 0.18, now + 0.005);
    thumpEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    thump.connect(thumpEnv);
    thumpEnv.connect(this.countdownGain);
    thump.start(now);
    thump.stop(now + 0.16);
  }

  /**
   * Rising firework launch whistle/whoosh synced to a newly spawned sky rocket.
   */
  public playRocketLaunch(pan: number = 0): void {
    if (this.muted || this.disposed) return;
    const ctx = this.ctx;
    if (!ctx || !this.fireworkGain || !this.noiseBuffer || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const dur = 0.42 + Math.random() * 0.24;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 5.5;
    filter.frequency.setValueAtTime(650 + Math.random() * 240, now);
    filter.frequency.exponentialRampToValueAtTime(1950 + Math.random() * 550, now + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.16, now + 0.06);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const panner = this.createPanner(ctx, pan);
    src.connect(filter);
    filter.connect(env);
    env.connect(panner);
    panner.connect(this.fireworkGain);
    src.start(now, Math.random() * 1.1, dur + 0.04);
  }

  /**
   * Deep warm firework shell boom with outdoor reverb tail + sparkling fallout crackles,
   * automatically ducking BGM down to ~0.25 during intense barrages.
   */
  public playFireworkBurst(
    style: FireworkSoundStyle,
    intensity: number = 1,
    pan: number = 0,
  ): void {
    if (this.muted || this.disposed) return;
    const ctx = this.ctx;
    if (!ctx || !this.fireworkGain || !this.noiseBuffer || ctx.state !== 'running') return;

    this.duckBgmForFireworks();

    const now = ctx.currentTime;
    const vol = Math.max(0.4, Math.min(1.15, intensity));
    const panner = this.createPanner(ctx, pan);
    panner.connect(this.fireworkGain);

    // 1. Warm sub-bass thump (chest-felt outdoor boom without harsh clipping)
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(112 + Math.random() * 24, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.24);

    const thumpEnv = ctx.createGain();
    thumpEnv.gain.setValueAtTime(0.0001, now);
    thumpEnv.gain.linearRampToValueAtTime(0.55 * vol, now + 0.008);
    thumpEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    osc.connect(thumpEnv);
    thumpEnv.connect(panner);
    osc.start(now);
    osc.stop(now + 0.38);

    // 2. Reverberant sky explosion burst (low-passed noise with smooth outdoor decay)
    const boomSrc = ctx.createBufferSource();
    boomSrc.buffer = this.noiseBuffer;

    const boomFilter = ctx.createBiquadFilter();
    boomFilter.type = 'lowpass';
    boomFilter.frequency.setValueAtTime(980 + Math.random() * 320, now);
    boomFilter.frequency.exponentialRampToValueAtTime(180, now + 0.95);

    const boomEnv = ctx.createGain();
    const boomDur = style === 'willow' ? 1.25 : 0.92;
    boomEnv.gain.setValueAtTime(0.0001, now);
    boomEnv.gain.linearRampToValueAtTime(0.48 * vol, now + 0.012);
    boomEnv.gain.exponentialRampToValueAtTime(0.0001, now + boomDur);

    boomSrc.connect(boomFilter);
    boomFilter.connect(boomEnv);
    boomEnv.connect(panner);
    boomSrc.start(now, Math.random() * 0.5, boomDur + 0.04);

    // 3. Trailing glittering fallout crackles (extra rich on willow & crackle shells)
    const crackleCount = style === 'crackle' ? 11 : style === 'willow' ? 8 : 5;
    for (let i = 0; i < crackleCount; i++) {
      const delay = 0.14 + Math.random() * (style === 'willow' ? 0.85 : 0.55);
      const t = now + delay;
      const cSrc = ctx.createBufferSource();
      cSrc.buffer = this.noiseBuffer;

      const cFilter = ctx.createBiquadFilter();
      cFilter.type = 'bandpass';
      cFilter.frequency.value = 2600 + Math.random() * 3400;
      cFilter.Q.value = 2.0;

      const cEnv = ctx.createGain();
      const peak = (0.12 + Math.random() * 0.14) * vol;
      cEnv.gain.setValueAtTime(0.0001, t);
      cEnv.gain.linearRampToValueAtTime(peak, t + 0.004);
      cEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.035 + Math.random() * 0.04);

      cSrc.connect(cFilter);
      cFilter.connect(cEnv);
      cEnv.connect(panner);
      cSrc.start(t, Math.random() * 1.4, 0.09);
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.muteImmediate();
    if (this.audioEl) {
      this.audioEl.src = '';
      this.audioEl = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
    this.masterGain = null;
    this.bgmGain = null;
    this.ambientGain = null;
    this.countdownGain = null;
    this.fireworkGain = null;
    this.noiseBuffer = null;
    this.mediaSourceConnected = false;
  }
}
