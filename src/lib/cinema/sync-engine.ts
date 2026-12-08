export interface ClockPingSample {
  readonly clientSendMs: number;
  readonly clientRecvMs: number;
  readonly serverNowMs: number;
}

export interface CinemaPlaybackAnchor {
  readonly playbackState: 'idle' | 'playing' | 'paused';
  readonly playbackAnchorSec: number;
  readonly playbackAnchorAtMs: number;
  readonly playbackRate: number;
  readonly stateVersion: number;
}

export type SyncAdjustmentAction =
  | { readonly kind: 'noop'; readonly driftSec: number; readonly expectedSec: number }
  | {
      readonly kind: 'nudge';
      readonly driftSec: number;
      readonly expectedSec: number;
      readonly nudgeRate: number;
    }
  | { readonly kind: 'seek'; readonly driftSec: number; readonly expectedSec: number };

export const CINEMA_SYNC_IGNORE_DRIFT_SEC = 0.35;
export const CINEMA_SYNC_HARD_SEEK_DRIFT_SEC = 1.8;
export const CINEMA_REMOTE_ECHO_SUPPRESSION_MS = 850;
export const CINEMA_MAX_SYNC_POSITION_SEC = 86_400;

/**
 * Computes client-to-server clock offset (`serverMs - clientMs`) using the median
 * of NTP-style round-trip samples to stay resilient against transient jitter spikes.
 */
export function computeMedianClockOffsetMs(samples: readonly ClockPingSample[]): number {
  if (samples.length === 0) {
    return 0;
  }
  const offsets = samples
    .filter(
      (s) =>
        Number.isFinite(s.clientSendMs) &&
        Number.isFinite(s.clientRecvMs) &&
        Number.isFinite(s.serverNowMs) &&
        s.clientRecvMs >= s.clientSendMs,
    )
    .map((s) => {
      const midpoint = (s.clientSendMs + s.clientRecvMs) / 2;
      return s.serverNowMs - midpoint;
    })
    .sort((a, b) => a - b);

  if (offsets.length === 0) {
    return 0;
  }
  const mid = Math.floor(offsets.length / 2);
  if (offsets.length % 2 === 1) {
    return Math.round(offsets[mid]!);
  }
  return Math.round((offsets[mid - 1]! + offsets[mid]!) / 2);
}

/**
 * Computes the authoritative expected video timestamp in seconds at `clientNowMs`.
 */
export function computeExpectedPlaybackSec(
  anchor: CinemaPlaybackAnchor,
  clientNowMs: number,
  clockOffsetMs: number,
  durationSec?: number | null,
): number {
  if (anchor.playbackState === 'idle') {
    return 0;
  }
  let expected = anchor.playbackAnchorSec;
  if (anchor.playbackState === 'playing') {
    const estimatedServerNowMs = clientNowMs + clockOffsetMs;
    const elapsedSec = Math.max(0, (estimatedServerNowMs - anchor.playbackAnchorAtMs) / 1000);
    expected = anchor.playbackAnchorSec + elapsedSec * anchor.playbackRate;
  }
  const upperBound =
    durationSec !== null && durationSec !== undefined && durationSec > 0
      ? Math.min(durationSec, CINEMA_MAX_SYNC_POSITION_SEC)
      : CINEMA_MAX_SYNC_POSITION_SEC;
  return Math.max(0, Math.min(upperBound, expected));
}

/**
 * Evaluates playback drift between local player position and server anchor.
 * - `|drift| < 0.35s`: noop (smooth, zero micro-stutters).
 * - `0.35s <= |drift| < 1.8s`: gentle rate nudge or 2-tick seek.
 * - `|drift| >= 1.8s`: immediate hard seek.
 */
export function evaluatePlaybackDrift(params: {
  readonly anchor: CinemaPlaybackAnchor;
  readonly localPositionSec: number;
  readonly clientNowMs: number;
  readonly clockOffsetMs: number;
  readonly durationSec?: number | null;
  readonly consecutiveMinorDrifts?: number;
}): SyncAdjustmentAction {
  const expectedSec = computeExpectedPlaybackSec(
    params.anchor,
    params.clientNowMs,
    params.clockOffsetMs,
    params.durationSec,
  );
  const driftSec = expectedSec - params.localPositionSec;
  const absDrift = Math.abs(driftSec);

  if (absDrift < CINEMA_SYNC_IGNORE_DRIFT_SEC) {
    return { kind: 'noop', driftSec, expectedSec };
  }

  if (
    params.anchor.playbackState !== 'playing' ||
    absDrift >= CINEMA_SYNC_HARD_SEEK_DRIFT_SEC ||
    (params.consecutiveMinorDrifts ?? 0) >= 2
  ) {
    return { kind: 'seek', driftSec, expectedSec };
  }

  const nudgeDelta = driftSec > 0 ? 0.05 : -0.05;
  const nudgeRate = Math.max(
    0.5,
    Math.min(2, Number((params.anchor.playbackRate + nudgeDelta).toFixed(2))),
  );
  return { kind: 'nudge', driftSec, expectedSec, nudgeRate };
}

export function isWithinRemoteEchoSuppression(nowMs: number, suppressUntilMs: number): boolean {
  return nowMs < suppressUntilMs;
}

export function formatCinemaTimestamp(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const padSecs = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${padSecs}`;
  }
  return `${mins}:${padSecs}`;
}
