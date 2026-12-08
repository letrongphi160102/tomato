import type {
  CinemaPlayerCallbacks,
  CinemaPlayerNativeState,
  CinemaVideoPlayer,
} from '@/lib/cinema/player-types';

interface YouTubePlayerInstance {
  loadVideoById(options: { videoId: string; startSeconds?: number }): void;
  cueVideoById(options: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  setPlaybackRate(rate: number): void;
  setVolume(volume: number): void;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  loadModule?(moduleName: string): void;
  unloadModule?(moduleName: string): void;
  getOptions?(moduleName?: string): unknown;
  getOption?(moduleName: string, option: string): unknown;
  setOption?(moduleName: string, option: string, value: unknown): void;
  destroy(): void;
}

interface YouTubeApiNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      host?: string;
      width?: string | number;
      height?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
        onApiChange?: () => void;
        onError?: (event: { data: number }) => void;
      };
    },
  ) => YouTubePlayerInstance;
}

declare global {
  interface Window {
    YT?: YouTubeApiNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YOUTUBE_IFRAME_API_SRC = 'https://www.youtube.com/iframe_api';

let youtubeApiPromise: Promise<YouTubeApiNamespace> | null = null;

function mapYouTubeState(code: number): CinemaPlayerNativeState {
  switch (code) {
    case 1:
      return 'playing';
    case 2:
      return 'paused';
    case 3:
      return 'buffering';
    case 0:
      return 'ended';
    default:
      return 'unstarted';
  }
}

export function loadYouTubeIframeApi(): Promise<YouTubeApiNamespace> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('YouTube Player chỉ khả dụng trên trình duyệt.'));
  }

  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }

  if (youtubeApiPromise) {
    return youtubeApiPromise;
  }

  youtubeApiPromise = new Promise<YouTubeApiNamespace>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      youtubeApiPromise = null;
      reject(new Error('Không thể tải trình phát YouTube.'));
    }, 15_000);

    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      if (typeof prevCallback === 'function') {
        try {
          prevCallback();
        } catch {
          // Ignore prior handler errors.
        }
      }
      if (window.YT && typeof window.YT.Player === 'function') {
        resolve(window.YT);
      } else {
        youtubeApiPromise = null;
        reject(new Error('Trình phát YouTube chưa sẵn sàng.'));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${YOUTUBE_IFRAME_API_SRC}"]`,
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = YOUTUBE_IFRAME_API_SRC;
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeout);
        youtubeApiPromise = null;
        reject(new Error('Không thể kết nối tới YouTube.'));
      };
      document.head.appendChild(script);
    }
  });

  return youtubeApiPromise;
}

export class YoutubeCinemaPlayer implements CinemaVideoPlayer {
  private instance: YouTubePlayerInstance | null = null;
  private ready = false;
  private destroyed = false;
  private currentState: CinemaPlayerNativeState = 'unstarted';
  private pendingLoad: { videoId: string; startSec: number; autoplay: boolean } | null = null;
  private desiredVolume = 85;
  private desiredMuted = false;
  private desiredRate = 1;
  private desiredCaptionsEnabled: boolean | null = null;
  private captionEnforceUntilMs = 0;
  private lastReportedDurationForVideo: string | null = null;
  private currentVideoId: string | null = null;
  private autoplayProbeTimer: number | null = null;
  private readonly callbacks: CinemaPlayerCallbacks;

  constructor(
    container: HTMLElement,
    callbacks: CinemaPlayerCallbacks,
    initialVideo?: {
      readonly videoId: string;
      readonly startSec: number;
      readonly autoplay: boolean;
    },
  ) {
    this.callbacks = callbacks;
    if (initialVideo) {
      this.pendingLoad = { ...initialVideo };
      this.currentVideoId = initialVideo.videoId;
    }

    void this.init(container);
  }

  private async init(container: HTMLElement): Promise<void> {
    try {
      const yt = await loadYouTubeIframeApi();
      if (this.destroyed) {
        return;
      }

      const mountTarget = document.createElement('div');
      mountTarget.style.width = '100%';
      mountTarget.style.height = '100%';
      container.replaceChildren(mountTarget);

      const firstLoad = this.pendingLoad;
      this.instance = new yt.Player(mountTarget, {
        host: 'https://www.youtube-nocookie.com',
        width: '100%',
        height: '100%',
        ...(firstLoad ? { videoId: firstLoad.videoId } : {}),
        playerVars: {
          autoplay: 0,
          controls: 1,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          iv_load_policy: 3,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            if (this.destroyed) {
              return;
            }
            this.ready = true;
            this.applyAudioPrefs();
            this.trySetRate(this.desiredRate);
            if (this.pendingLoad) {
              const next = this.pendingLoad;
              this.pendingLoad = null;
              this.loadVideo(next.videoId, next.startSec, next.autoplay);
            }
            this.callbacks.onReady?.();
          },
          onStateChange: (event) => {
            if (this.destroyed) {
              return;
            }
            const nextState = mapYouTubeState(event.data);
            this.currentState = nextState;
            if (nextState === 'playing') {
              this.clearAutoplayProbe();
            }
            this.maybeReportDuration();
            this.callbacks.onStateChange?.(nextState);
            if (nextState === 'playing' || nextState === 'buffering') {
              this.enforceOrSyncCaptions();
            }
          },
          onApiChange: () => {
            if (this.destroyed) {
              return;
            }
            this.enforceOrSyncCaptions();
          },
          onError: (event) => {
            if (this.destroyed) {
              return;
            }
            this.callbacks.onError?.(event.data);
          },
        },
      });
    } catch {
      if (!this.destroyed) {
        this.callbacks.onError?.(-1);
      }
    }
  }

  private clearAutoplayProbe(): void {
    if (this.autoplayProbeTimer !== null) {
      window.clearTimeout(this.autoplayProbeTimer);
      this.autoplayProbeTimer = null;
    }
  }

  private scheduleAutoplayProbe(): void {
    this.clearAutoplayProbe();
    this.autoplayProbeTimer = window.setTimeout(() => {
      this.autoplayProbeTimer = null;
      if (this.destroyed || !this.ready || !this.instance) {
        return;
      }
      const state = mapYouTubeState(this.instance.getPlayerState());
      if (state !== 'playing' && state !== 'buffering') {
        // Browser blocked unmuted autoplay: fall back to muted playback and notify UI to show Unmute overlay.
        this.desiredMuted = true;
        this.instance.mute();
        this.instance.playVideo();
        this.callbacks.onAutoplayBlocked?.();
      }
    }, 1200);
  }

  private maybeReportDuration(): void {
    if (!this.ready || !this.instance || !this.currentVideoId) {
      return;
    }
    if (this.lastReportedDurationForVideo === this.currentVideoId) {
      return;
    }
    const dur = this.getDuration();
    if (dur >= 1) {
      this.lastReportedDurationForVideo = this.currentVideoId;
      this.callbacks.onDurationDetected?.(Math.round(dur));
    }
  }

  private applyAudioPrefs(): void {
    if (!this.ready || !this.instance) {
      return;
    }
    this.instance.setVolume(Math.max(0, Math.min(100, Math.round(this.desiredVolume))));
    if (this.desiredMuted) {
      this.instance.mute();
    } else {
      this.instance.unMute();
    }
  }

  private trySetRate(rate: number): void {
    if (!this.ready || !this.instance) {
      return;
    }
    try {
      this.instance.setPlaybackRate(rate);
    } catch {
      // Some YouTube videos restrict playback rate adjustments.
    }
  }

  loadVideo(videoId: string, startSec: number, autoplay: boolean): void {
    this.currentVideoId = videoId;
    if (this.desiredCaptionsEnabled !== null) {
      this.captionEnforceUntilMs = Date.now() + 2500;
    }
    if (!this.ready || !this.instance) {
      this.pendingLoad = { videoId, startSec, autoplay };
      return;
    }
    const clampedStart = Math.max(0, Math.floor(startSec));
    if (autoplay) {
      this.instance.loadVideoById({ videoId, startSeconds: clampedStart });
      this.scheduleAutoplayProbe();
    } else {
      this.instance.cueVideoById({ videoId, startSeconds: clampedStart });
    }
    this.trySetRate(this.desiredRate);
  }

  play(): void {
    if (!this.ready || !this.instance) {
      if (this.pendingLoad) {
        this.pendingLoad = { ...this.pendingLoad, autoplay: true };
      }
      return;
    }
    this.instance.playVideo();
    this.scheduleAutoplayProbe();
  }

  pause(): void {
    this.clearAutoplayProbe();
    if (!this.ready || !this.instance) {
      if (this.pendingLoad) {
        this.pendingLoad = { ...this.pendingLoad, autoplay: false };
      }
      return;
    }
    this.instance.pauseVideo();
  }

  seekTo(seconds: number): void {
    const clamped = Math.max(0, seconds);
    if (!this.ready || !this.instance) {
      if (this.pendingLoad) {
        this.pendingLoad = { ...this.pendingLoad, startSec: clamped };
      }
      return;
    }
    this.instance.seekTo(clamped, true);
  }

  setPlaybackRate(rate: number): void {
    this.desiredRate = rate;
    this.trySetRate(rate);
  }

  setVolume(volume0To100: number): void {
    this.desiredVolume = Math.max(0, Math.min(100, volume0To100));
    if (this.ready && this.instance) {
      this.instance.setVolume(Math.round(this.desiredVolume));
    }
  }

  private readActiveCaptionTrack(): boolean {
    if (!this.ready || !this.instance) {
      return false;
    }
    try {
      const track = this.instance.getOption?.('captions', 'track') as
        { readonly languageCode?: string } | undefined;
      if (track && typeof track.languageCode === 'string' && track.languageCode.length > 0) {
        return true;
      }
      const ccTrack = this.instance.getOption?.('cc', 'track') as
        { readonly languageCode?: string } | undefined;
      return Boolean(
        ccTrack && typeof ccTrack.languageCode === 'string' && ccTrack.languageCode.length > 0,
      );
    } catch {
      return false;
    }
  }

  private pickPreferredCaptionTrack(moduleName: 'captions' | 'cc'): Record<string, unknown> | null {
    if (!this.ready || !this.instance) {
      return null;
    }
    try {
      const list = this.instance.getOption?.(moduleName, 'tracklist');
      if (!Array.isArray(list) || list.length === 0) {
        return null;
      }
      const tracks = list.filter(
        (item): item is Record<string, unknown> => typeof item === 'object' && item !== null,
      );
      if (tracks.length === 0) {
        return null;
      }
      const docLang =
        typeof document !== 'undefined' && document.documentElement.lang
          ? document.documentElement.lang.toLowerCase().split('-')[0]
          : 'vi';
      const preferred =
        tracks.find(
          (tr) =>
            typeof tr.languageCode === 'string' &&
            tr.languageCode.toLowerCase().startsWith(docLang ?? 'vi'),
        ) ??
        tracks.find(
          (tr) =>
            typeof tr.languageCode === 'string' && tr.languageCode.toLowerCase().startsWith('en'),
        ) ??
        tracks[0]!;
      return preferred;
    } catch {
      return null;
    }
  }

  private applyCaptionsPreference(enabled: boolean): void {
    if (!this.ready || !this.instance) {
      return;
    }
    try {
      const loadedModules = this.instance.getOptions?.();
      const moduleList = Array.isArray(loadedModules) ? loadedModules : [];
      if (enabled) {
        if (!moduleList.includes('captions')) {
          this.instance.loadModule?.('captions');
        }
        if (!moduleList.includes('cc')) {
          this.instance.loadModule?.('cc');
        }
        if (!this.readActiveCaptionTrack()) {
          const track =
            this.pickPreferredCaptionTrack('captions') ?? this.pickPreferredCaptionTrack('cc');
          if (track) {
            this.instance.setOption?.('captions', 'track', track);
            this.instance.setOption?.('cc', 'track', track);
          }
        }
      } else {
        if (moduleList.includes('captions')) {
          this.instance.setOption?.('captions', 'track', {});
          this.instance.unloadModule?.('captions');
        }
        if (moduleList.includes('cc')) {
          this.instance.setOption?.('cc', 'track', {});
          this.instance.unloadModule?.('cc');
        }
      }
    } catch {
      // YouTube caption module may not exist for videos without subtitles.
    }
  }

  private enforceOrSyncCaptions(): void {
    if (!this.ready || !this.instance) {
      return;
    }
    if (this.desiredCaptionsEnabled !== null && Date.now() <= this.captionEnforceUntilMs) {
      this.applyCaptionsPreference(this.desiredCaptionsEnabled);
      return;
    }
    const active = this.readActiveCaptionTrack();
    this.callbacks.onCaptionsChange?.(active);
  }

  setCaptionsEnabled(enabled: boolean): void {
    this.desiredCaptionsEnabled = enabled;
    this.captionEnforceUntilMs = Date.now() + 2500;
    this.applyCaptionsPreference(enabled);
  }

  setMuted(muted: boolean): void {
    this.desiredMuted = muted;
    if (this.ready && this.instance) {
      if (muted) {
        this.instance.mute();
      } else {
        this.instance.unMute();
      }
    }
  }

  isMuted(): boolean {
    if (this.ready && this.instance) {
      try {
        return Boolean(this.instance.isMuted());
      } catch {
        return this.desiredMuted;
      }
    }
    return this.desiredMuted;
  }

  getCurrentTime(): number {
    if (!this.ready || !this.instance) {
      return this.pendingLoad?.startSec ?? 0;
    }
    try {
      const value = this.instance.getCurrentTime();
      return Number.isFinite(value) && value >= 0 ? value : 0;
    } catch {
      return 0;
    }
  }

  getDuration(): number {
    if (!this.ready || !this.instance) {
      return 0;
    }
    try {
      const value = this.instance.getDuration();
      return Number.isFinite(value) && value > 0 ? value : 0;
    } catch {
      return 0;
    }
  }

  getState(): CinemaPlayerNativeState {
    if (this.ready && this.instance) {
      try {
        return mapYouTubeState(this.instance.getPlayerState());
      } catch {
        return this.currentState;
      }
    }
    return this.currentState;
  }

  destroy(): void {
    this.destroyed = true;
    this.ready = false;
    this.clearAutoplayProbe();
    if (this.instance) {
      try {
        this.instance.destroy();
      } catch {
        // Ignore teardown errors when DOM node already detached.
      }
      this.instance = null;
    }
  }
}
