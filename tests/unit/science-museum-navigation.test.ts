import { describe, expect, it } from 'vitest';

import {
  createWheelAccumulator,
  evaluateVerticalSwipe,
} from '@/lib/science-museum/navigation/input-gestures';

describe('Science Museum — Navigation Input Gestures (Wheel & Vertical Swipe)', () => {
  describe('createWheelAccumulator', () => {
    it('accumulates small trackpad deltas to emit exactly 1 step and blocks repeats inside the 700ms cooldown', () => {
      const acc = createWheelAccumulator({
        threshold: 80,
        cooldownMs: 700,
        resetIdleMs: 220,
      });

      // Multiple small trackpad deltas accumulate cleanly toward threshold 80
      expect(acc.push(25, 1000)).toBe(0);
      expect(acc.push(30, 1040)).toBe(0);
      expect(acc.push(30, 1080)).toBe(1);

      // Momentum events inside the 700ms cooldown (1080 -> 1780) must return 0 and NOT pre-charge
      expect(acc.push(120, 1120)).toBe(0);
      expect(acc.push(90, 1400)).toBe(0);
      expect(acc.push(75, 1779)).toBe(0);

      // First small delta right after cooldown should NOT combine with discarded cooldown momentum
      expect(acc.push(30, 1780)).toBe(0);
      // Completing a fresh threshold after cooldown fires again
      expect(acc.push(55, 1820)).toBe(1);
    });

    it('resets stale partial accumulation past resetIdleMs and supports reverse scrolling', () => {
      const acc = createWheelAccumulator({
        threshold: 80,
        cooldownMs: 700,
        resetIdleMs: 220,
      });

      // Partial 60px abandoned past 220ms must reset cleanly
      expect(acc.push(60, 1000)).toBe(0);
      expect(acc.push(30, 1300)).toBe(0);
      expect(acc.push(50, 1340)).toBe(1);

      // After cooldown, upward scrolling emits -1
      expect(acc.push(-45, 2100)).toBe(0);
      expect(acc.push(-40, 2140)).toBe(-1);
    });

    it('resets partial accumulation on direction reversal and via explicit reset()', () => {
      const acc = createWheelAccumulator({ threshold: 80, cooldownMs: 700, resetIdleMs: 220 });

      expect(acc.push(60, 100)).toBe(0);
      // Immediate reversal clears prior +60 before adding -50
      expect(acc.push(-50, 140)).toBe(0);
      expect(acc.push(-35, 180)).toBe(-1);

      // Explicit reset clears active cooldown immediately
      acc.reset();
      expect(acc.push(90, 200)).toBe(1);

      // Ignores 0 and non-finite inputs
      acc.reset();
      expect(acc.push(0, 300)).toBe(0);
      expect(acc.push(Number.NaN, 320)).toBe(0);
      expect(acc.push(Number.POSITIVE_INFINITY, 340)).toBe(0);
    });
  });

  describe('evaluateVerticalSwipe', () => {
    it('triggers next (1) on swipe up and prev (-1) on swipe down beyond 45px', () => {
      expect(evaluateVerticalSwipe(-60, 5)).toBe(1);
      expect(evaluateVerticalSwipe(60, 5)).toBe(-1);
    });

    it('rejects sub-threshold gestures, horizontal swipes, and diagonal swipes', () => {
      expect(evaluateVerticalSwipe(-30, 0)).toBe(0);
      expect(evaluateVerticalSwipe(45, 0)).toBe(0);
      expect(evaluateVerticalSwipe(-50, 90)).toBe(0);
      expect(evaluateVerticalSwipe(-50, 45)).toBe(0);
      expect(evaluateVerticalSwipe(Number.NaN, 0)).toBe(0);
    });
  });
});
