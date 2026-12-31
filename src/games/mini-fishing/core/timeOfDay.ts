import { BALANCE } from '@/games/mini-fishing/config/balance';
import type { PeriodId } from '@/games/mini-fishing/config/palettes';

const MINUTES_PER_DAY = 24 * 60;

/**
 * Maps minutes since local midnight `[0..1439]` onto the 4 fishing periods (`02-gameplay.md` Section 8):
 * - `dawn`: 05:00 – 06:59
 * - `day`: 07:00 – 16:59
 * - `dusk`: 17:00 – 18:59
 * - `night`: 19:00 – 04:59
 */
export function resolvePeriodForMinutes(rawMinutes: number): PeriodId {
  const normalized =
    ((Math.floor(rawMinutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hour = Math.floor(normalized / 60);

  if (hour >= BALANCE.periodStartHour.dawn && hour < BALANCE.periodStartHour.day) {
    return 'dawn';
  }
  if (hour >= BALANCE.periodStartHour.day && hour < BALANCE.periodStartHour.dusk) {
    return 'day';
  }
  if (hour >= BALANCE.periodStartHour.dusk && hour < BALANCE.periodStartHour.night) {
    return 'dusk';
  }
  return 'night';
}

export function resolvePeriodFromDate(now: Date, debugTimeMinutes?: number | null): PeriodId {
  if (typeof debugTimeMinutes === 'number' && Number.isFinite(debugTimeMinutes)) {
    return resolvePeriodForMinutes(debugTimeMinutes);
  }
  return resolvePeriodForMinutes(now.getHours() * 60 + now.getMinutes());
}
