import type { PeriodId } from '@/games/mini-fishing/config/palettes';

export type BaitId = 'trun_dat' | 'cam' | 'tep' | 'bap';
export type LocationId = 'ho_que';

/**
 * Core gameplay & timing constants (`03-du-lieu.md` Section 4 & `02-gameplay.md` Section 9).
 * All tunable numbers live in `config/` rather than hardcoded inside logic or scene files (TK-13).
 */
export const BALANCE = Object.freeze({
  biteCheckIntervalS: 1,
  baseBiteChance: 0.005,
  biteWindowS: [4, 6] as readonly [number, number],
  weightSkew: 2,
  maxFrameDeltaS: 0.25,
  baitRate: Object.freeze({
    trun_dat: 1,
    cam: 1,
    tep: 1,
    bap: 1,
  } satisfies Record<BaitId, number>),
  periodRate: Object.freeze({
    dawn: 1,
    day: 1,
    dusk: 1,
    night: 1,
  } satisfies Record<PeriodId, number>),
  locationRate: Object.freeze({
    ho_que: 1,
  } satisfies Record<LocationId, number>),
  periodStartHour: Object.freeze({
    dawn: 5,
    day: 7,
    dusk: 17,
    night: 19,
  } satisfies Record<PeriodId, number>),
  periodTransitionMin: 10,
  timingS: Object.freeze({
    cast: 1.5,
    retrieve: 1.2,
    reel: 4.5,
    show: 3,
    escapeBounce: 0.5,
    biteInitialDip: 0.6,
  }),
  rodBendRange: Object.freeze({
    biting: [0.15, 0.25] as readonly [number, number],
    hooked: [0.42, 0.85] as readonly [number, number],
  }),
  placeholderFish: Object.freeze({
    weightRangeG: [100, 3_000] as readonly [number, number],
  }),
});
