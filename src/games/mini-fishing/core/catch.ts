import { BALANCE, type BaitId, type LocationId } from '@/games/mini-fishing/config/balance';
import type { PeriodId } from '@/games/mini-fishing/config/palettes';
import { getSpeciesById, SPECIES_LIST, type Species } from '@/games/mini-fishing/config/species';
import type { RngFn } from '@/games/mini-fishing/core/rng';
import type { CatchDraft } from '@/games/mini-fishing/core/types';

export interface WeightedSpeciesEntry {
  readonly species: Species;
  readonly weight: number;
}

export interface RollSpeciesCatchInput {
  readonly bait: BaitId;
  readonly period: PeriodId;
  readonly locationId: LocationId;
  readonly rng: RngFn;
  readonly overrideSpeciesId?: string | null;
}

const ABS_MIN_WEIGHT_G = 20;
const ABS_MAX_WEIGHT_G = 4_000;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

/**
 * Computes effective selection weight per species (`03-du-lieu.md` Section 5):
 * `w_i = spawnWeight_i * baitAffinity_i[bait] * periodActivity_i[period]`
 */
export function computeSpeciesWeightMap(
  bait: BaitId,
  period: PeriodId,
  locationId: LocationId,
): readonly WeightedSpeciesEntry[] {
  const entries: WeightedSpeciesEntry[] = [];
  for (const species of SPECIES_LIST) {
    if (!species.locations.includes(locationId)) {
      continue;
    }
    const w = species.spawnWeight * species.baitAffinity[bait] * species.periodActivity[period];
    if (w > 0) {
      entries.push({ species, weight: w });
    }
  }
  return entries;
}

/**
 * Selects a species according to weighted probability (`03-du-lieu.md` Section 5),
 * honoring `overrideSpeciesId` (`mf_species`) when provided via server-gated debug overrides.
 */
export function selectSpecies(
  bait: BaitId,
  period: PeriodId,
  locationId: LocationId,
  rng: RngFn,
  overrideSpeciesId?: string | null,
): Species {
  if (overrideSpeciesId) {
    const forced = getSpeciesById(overrideSpeciesId);
    if (forced) {
      return forced;
    }
  }

  const weighted = computeSpeciesWeightMap(bait, period, locationId);
  const totalWeight = weighted.reduce((sum, entry) => sum + entry.weight, 0);
  if (weighted.length === 0 || totalWeight <= 0) {
    return SPECIES_LIST[0]!;
  }

  const target = clamp01(rng()) * totalWeight;
  let accum = 0;
  for (const entry of weighted) {
    accum += entry.weight;
    if (target < accum) {
      return entry.species;
    }
  }
  return weighted[weighted.length - 1]!.species;
}

/**
 * Rolls species weight skewed toward smaller fish (`rng() ** BALANCE.weightSkew`),
 * rounded to nearest 5 g below 1 kg and nearest 10 g from 1 kg upward, clamped to `[wMin, wMax]`.
 */
export function rollFishWeightG(species: Species, rng: RngFn): number {
  const [wMin, wMax] = species.weightG;
  const skewed = Math.pow(clamp01(rng()), BALANCE.weightSkew);
  const raw = wMin + (wMax - wMin) * skewed;
  const step = raw < 1_000 ? 5 : 10;
  const rounded = Math.round(raw / step) * step;
  return Math.max(wMin, Math.min(wMax, rounded));
}

/**
 * Computes model display length via cube-root allometry (`03-du-lieu.md` Section 5):
 * `L = lMin + (lMax - lMin) * (cbrt(w) - cbrt(wMin)) / (cbrt(wMax) - cbrt(wMin))`
 */
export function computeFishLengthCm(species: Species, weightG: number): number {
  const [wMin, wMax] = species.weightG;
  const [lMin, lMax] = species.lengthCm;
  const clampedW = Math.max(wMin, Math.min(wMax, weightG));
  const denom = Math.cbrt(wMax) - Math.cbrt(wMin);
  if (denom <= 0) {
    return lMin;
  }
  const t = (Math.cbrt(clampedW) - Math.cbrt(wMin)) / denom;
  return lMin + (lMax - lMin) * clamp01(t);
}

/**
 * Maps absolute fish weight `[20 g .. 4000 g]` smoothly onto `[0..1]` via cube-root curve
 * so heavier species (carp, snakehead) bend the bamboo rod dramatically more than small perch (`B12`).
 */
export function computeAbsoluteWeightNorm(weightG: number): number {
  const clamped = Math.max(ABS_MIN_WEIGHT_G, Math.min(ABS_MAX_WEIGHT_G, weightG));
  const denom = Math.cbrt(ABS_MAX_WEIGHT_G) - Math.cbrt(ABS_MIN_WEIGHT_G);
  return clamp01((Math.cbrt(clamped) - Math.cbrt(ABS_MIN_WEIGHT_G)) / denom);
}

export function rollSpeciesCatch(input: RollSpeciesCatchInput): CatchDraft {
  const species = selectSpecies(
    input.bait,
    input.period,
    input.locationId,
    input.rng,
    input.overrideSpeciesId,
  );
  const weightG = rollFishWeightG(species, input.rng);
  const lengthCm = computeFishLengthCm(species, weightG);
  const weightNorm = computeAbsoluteWeightNorm(weightG);

  return {
    speciesId: species.id,
    weightG,
    lengthCm,
    weightNorm,
  };
}
