import { BALANCE, type BaitId, type LocationId } from '@/games/mini-fishing/config/balance';
import type { PeriodId } from '@/games/mini-fishing/config/palettes';
import type { RngFn } from '@/games/mini-fishing/core/rng';
import type { CatchDraft } from '@/games/mini-fishing/core/types';

export interface BiteRateInput {
  readonly bait: BaitId;
  readonly period: PeriodId;
  readonly locationId: LocationId;
  readonly debugBiteChance?: number | null;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

/**
 * GP-11: Effective per-second bite probability `p = baseBiteChance * baitRate * periodRate * locationRate`.
 * Respects `debugBiteChance` (`mf_bite`) strictly when provided via server-gated debug overrides.
 */
export function computeBiteChancePerSecond(input: BiteRateInput): number {
  if (typeof input.debugBiteChance === 'number' && Number.isFinite(input.debugBiteChance)) {
    return clamp01(input.debugBiteChance);
  }
  const raw =
    BALANCE.baseBiteChance *
    BALANCE.baitRate[input.bait] *
    BALANCE.periodRate[input.period] *
    BALANCE.locationRate[input.locationId];
  return clamp01(raw);
}

/**
 * Rolls the reaction bite window uniformly in `[4, 6]` seconds (`02-gameplay.md` Section 1).
 */
export function rollBiteWindowS(rng: RngFn): number {
  const [minS, maxS] = BALANCE.biteWindowS;
  const u = clamp01(rng());
  return minS + (maxS - minS) * u;
}

/**
 * Stage 2 placeholder fish draft (replaced by 10 real Vietnamese species in Stage 3).
 * Uses `BALANCE.weightSkew` (`rng() ** 2`) so smaller fish are more common while heavier fish
 * noticeably bend the rod more during `HOOKED` (`B12`).
 */
export function rollPlaceholderCatch(rng: RngFn, overrideSpeciesId?: string | null): CatchDraft {
  const [minG, maxG] = BALANCE.placeholderFish.weightRangeG;
  const skewed = Math.pow(clamp01(rng()), BALANCE.weightSkew);
  const rawWeightG = minG + (maxG - minG) * skewed;
  const step = rawWeightG < 500 ? 5 : 10;
  const weightG = Math.max(minG, Math.min(maxG, Math.round(rawWeightG / step) * step));
  const weightNorm = maxG > minG ? clamp01((weightG - minG) / (maxG - minG)) : 0.5;
  const lengthCm = Math.round(14 + Math.cbrt(weightG / 100) * 12);

  return {
    speciesId: overrideSpeciesId ?? 'placeholder_fish',
    weightG,
    lengthCm,
    weightNorm,
  };
}

/**
 * B12: Maps normalized fish weight `[0..1]` onto the `HOOKED` rod bend range (`[0.42..0.85]`).
 */
export function computeHookedRodBend(weightNorm: number): number {
  const [minBend, maxBend] = BALANCE.rodBendRange.hooked;
  return minBend + (maxBend - minBend) * clamp01(weightNorm);
}
