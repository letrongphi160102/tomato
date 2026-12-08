export type CinemaPlayerNativeState = 'unstarted' | 'buffering' | 'playing' | 'paused' | 'ended';

export interface CinemaPlayerCallbacks {
  readonly onReady?: () => void;
  readonly onStateChange?: (state: CinemaPlayerNativeState) => void;
  readonly onDurationDetected?: (durationSec: number) => void;
  readonly onError?: (code: number) => void;
  readonly onAutoplayBlocked?: () => void;
  readonly onCaptionsChange?: (enabled: boolean) => void;
}

/**
 * Extensible playback adapter interface.
 * v1 ships `YoutubeCinemaPlayer`; v2 Local File / HLS players plug into this exact contract.
 */
export interface CinemaVideoPlayer {
  loadVideo(videoId: string, startSec: number, autoplay: boolean): void;
  play(): void;
  pause(): void;
  seekTo(seconds: number): void;
  setPlaybackRate(rate: number): void;
  setVolume(volume0To100: number): void;
  setMuted(muted: boolean): void;
  setCaptionsEnabled(enabled: boolean): void;
  isMuted(): boolean;
  getCurrentTime(): number;
  getDuration(): number;
  getState(): CinemaPlayerNativeState;
  destroy(): void;
}
