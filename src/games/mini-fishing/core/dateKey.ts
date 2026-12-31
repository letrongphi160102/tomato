import type { MiniFishingLocale } from '@/games/mini-fishing/ui/copyTypes';

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * DT-01: Formats `YYYY-MM-DD` strictly in the device's LOCAL timezone using
 * `getFullYear/getMonth/getDate` — NEVER `toISOString()` (which shifts early-morning UTC+7 catches
 * backward onto the previous day).
 */
export function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}-${month}-${day}`;
}

/**
 * PR-22: Formats fish weight cleanly per locale (`350 g` below 1 kg; `1,25 kg` in vi / `1.25 kg` in en).
 */
export function formatFishWeight(weightG: number, locale: MiniFishingLocale): string {
  const safeG = Math.max(0, Math.round(weightG));
  if (safeG < 1_000) {
    return `${safeG} g`;
  }
  const kg = safeG / 1_000;
  const formatted = kg.toFixed(2);
  return locale === 'vi' ? `${formatted.replace('.', ',')} kg` : `${formatted} kg`;
}

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * PR-21: Formats a local `YYYY-MM-DD` diary group header (`Hôm nay`/`Today` for today,
 * otherwise natural localized calendar date).
 */
export function formatDiaryDateHeading(
  dateKey: string,
  todayDateKey: string,
  locale: MiniFishingLocale,
  todayLabel: string,
): string {
  if (dateKey === todayDateKey) {
    return todayLabel;
  }
  const match = DATE_KEY_PATTERN.exec(dateKey);
  if (!match) {
    return dateKey;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (locale === 'vi') {
    return `${pad2(day)}/${pad2(month)}/${year}`;
  }

  const localDate = new Date(year, month - 1, day);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(localDate);
}
