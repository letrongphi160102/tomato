import { NEW_YEAR_2027_TARGET_UTC_MS } from './config';

export interface CountdownParts {
  readonly days: number;
  readonly hours: number;
  readonly minutes: number;
  readonly seconds: number;
  readonly daysStr: string;
  readonly hoursStr: string;
  readonly minsStr: string;
  readonly secsStr: string;
  readonly remainingMs: number;
  readonly isMidnight: boolean;
  /** Active final-10-second value (`10` down to `1`) immediately preceding midnight, otherwise `null`. */
  readonly finalCountdownSec: number | null;
}

export function formatCountdownUnit(value: number): string {
  const safe = Math.max(0, Math.floor(value));
  return safe < 10 ? `0${safe}` : String(safe);
}

/**
 * Computes exact remaining time until `targetUtcMs` (default: 00:00:00 01/01/2027 GMT+7).
 * Uses `Math.ceil(diff / 1000)` so `10 → 1` displays for each full final second with zero gap
 * before clamping cleanly at `00:00:00:00` (`isMidnight = true`, `finalCountdownSec = null`).
 */
export function computeCountdownParts(
  nowMs: number,
  targetUtcMs: number = NEW_YEAR_2027_TARGET_UTC_MS,
): CountdownParts {
  const diff = targetUtcMs - nowMs;
  if (!Number.isFinite(diff) || diff <= 0) {
    return {
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      daysStr: '00',
      hoursStr: '00',
      minsStr: '00',
      secsStr: '00',
      remainingMs: 0,
      isMidnight: true,
      finalCountdownSec: null,
    };
  }

  const totalSeconds = Math.ceil(diff / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const finalCountdownSec = totalSeconds >= 1 && totalSeconds <= 10 ? totalSeconds : null;

  return {
    days,
    hours,
    minutes,
    seconds,
    daysStr: formatCountdownUnit(days),
    hoursStr: formatCountdownUnit(hours),
    minsStr: formatCountdownUnit(minutes),
    secsStr: formatCountdownUnit(seconds),
    remainingMs: diff,
    isMidnight: false,
    finalCountdownSec,
  };
}
