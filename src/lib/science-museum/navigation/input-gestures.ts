export type NavigationStep = -1 | 0 | 1;

export interface WheelAccumulatorOptions {
  readonly threshold?: number;
  readonly cooldownMs?: number;
  readonly resetIdleMs?: number;
}

export interface WheelAccumulator {
  push(deltaY: number, nowMs: number): NavigationStep;
  reset(): void;
}

const DEFAULT_WHEEL_THRESHOLD = 80;
const DEFAULT_WHEEL_COOLDOWN_MS = 700;
const DEFAULT_WHEEL_RESET_IDLE_MS = 220;
const DEFAULT_SWIPE_THRESHOLD_PX = 45;
const VERTICAL_DOMINANCE_RATIO = 1.25;

/**
 * Accumulates high-frequency trackpad/mouse wheel deltas, emitting at most one discrete step
 * (`1` for next, `-1` for previous) per cooldown window and resetting stale partial deltas
 * after an idle gap or direction reversal.
 */
export function createWheelAccumulator(options: WheelAccumulatorOptions = {}): WheelAccumulator {
  const threshold =
    options.threshold !== undefined && Number.isFinite(options.threshold) && options.threshold > 0
      ? options.threshold
      : DEFAULT_WHEEL_THRESHOLD;
  const cooldownMs =
    options.cooldownMs !== undefined &&
    Number.isFinite(options.cooldownMs) &&
    options.cooldownMs >= 0
      ? options.cooldownMs
      : DEFAULT_WHEEL_COOLDOWN_MS;
  const resetIdleMs =
    options.resetIdleMs !== undefined &&
    Number.isFinite(options.resetIdleMs) &&
    options.resetIdleMs >= 0
      ? options.resetIdleMs
      : DEFAULT_WHEEL_RESET_IDLE_MS;

  let accumulated = 0;
  let lastEventMs = Number.NEGATIVE_INFINITY;
  let cooldownUntilMs = Number.NEGATIVE_INFINITY;

  return {
    push(deltaY: number, nowMs: number): NavigationStep {
      if (!Number.isFinite(deltaY) || !Number.isFinite(nowMs) || deltaY === 0) {
        return 0;
      }

      if (nowMs < cooldownUntilMs) {
        // Discard trackpad inertia tails during cooldown so they never pre-charge the next slide.
        accumulated = 0;
        lastEventMs = nowMs;
        return 0;
      }

      if (nowMs - lastEventMs > resetIdleMs) {
        accumulated = 0;
      } else if (accumulated !== 0 && Math.sign(deltaY) !== Math.sign(accumulated)) {
        accumulated = 0;
      }

      accumulated += deltaY;
      lastEventMs = nowMs;

      if (Math.abs(accumulated) >= threshold) {
        const step: NavigationStep = accumulated > 0 ? 1 : -1;
        accumulated = 0;
        cooldownUntilMs = nowMs + cooldownMs;
        return step;
      }

      return 0;
    },

    reset(): void {
      accumulated = 0;
      lastEventMs = Number.NEGATIVE_INFINITY;
      cooldownUntilMs = Number.NEGATIVE_INFINITY;
    },
  };
}

/**
 * Evaluates a touch swipe gesture (`delta = end - start`).
 * - Swipe up (`deltaY < -thresholdPx`) returns `1` (next exhibit).
 * - Swipe down (`deltaY > thresholdPx`) returns `-1` (previous exhibit).
 * Requires vertical travel to dominate horizontal travel (`|deltaY| > |deltaX| * 1.25`).
 */
export function evaluateVerticalSwipe(
  deltaY: number,
  deltaX: number,
  thresholdPx = DEFAULT_SWIPE_THRESHOLD_PX,
): NavigationStep {
  if (!Number.isFinite(deltaY) || !Number.isFinite(deltaX) || !Number.isFinite(thresholdPx)) {
    return 0;
  }

  const safeThreshold = Math.max(0, thresholdPx);
  const absY = Math.abs(deltaY);
  const absX = Math.abs(deltaX);

  if (absY <= safeThreshold || absY <= absX * VERTICAL_DOMINANCE_RATIO) {
    return 0;
  }

  return deltaY < 0 ? 1 : -1;
}
