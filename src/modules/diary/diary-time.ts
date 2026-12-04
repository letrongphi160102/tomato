export const DEFAULT_DIARY_TIMEZONE = 'Asia/Ho_Chi_Minh';
export const TIMEZONE_CHANGE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

const ENTRY_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const IANA_GEOGRAPHIC_TIMEZONE_REGEX =
  /^(?:UTC|(?:Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific)\/[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)?)$/;

const validatedTimeZonesCache = new Map<string, boolean>();
const cachedDateFormatters = new Map<string, Intl.DateTimeFormat>();
const cachedPartsFormatters = new Map<string, Intl.DateTimeFormat>();

function getDateFormatter(tzIana: string): Intl.DateTimeFormat {
  let formatter = cachedDateFormatters.get(tzIana);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: tzIana,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    if (cachedDateFormatters.size > 128) {
      cachedDateFormatters.clear();
    }
    cachedDateFormatters.set(tzIana, formatter);
  }
  return formatter;
}

function getPartsFormatter(tzIana: string): Intl.DateTimeFormat {
  let formatter = cachedPartsFormatters.get(tzIana);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: tzIana,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      fractionalSecondDigits: 3,
      hourCycle: 'h23',
    });
    if (cachedPartsFormatters.size > 128) {
      cachedPartsFormatters.clear();
    }
    cachedPartsFormatters.set(tzIana, formatter);
  }
  return formatter;
}

/**
 * Validates that a string is a canonical geographic IANA time zone identifier (including official IANA links
 * like `Asia/Ho_Chi_Minh` -> `Asia/Saigon` and `UTC`) supported by the runtime ICU database.
 * Strictly rejects raw offsets (`UTC+7`, `GMT-5`, `+07:00`) and non-IANA strings.
 */
export function isValidIanaTimeZone(raw: string): boolean {
  if (typeof raw !== 'string') {
    return false;
  }
  const trimmed = raw.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > 64 ||
    !IANA_GEOGRAPHIC_TIMEZONE_REGEX.test(trimmed)
  ) {
    return false;
  }
  const cached = validatedTimeZonesCache.get(trimmed);
  if (cached !== undefined) {
    return cached;
  }
  let valid = false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    valid = true;
  } catch {
    valid = false;
  }
  if (validatedTimeZonesCache.size > 512) {
    validatedTimeZonesCache.clear();
  }
  validatedTimeZonesCache.set(trimmed, valid);
  return valid;
}

export function assertValidIanaTimeZone(tzIana: string): string {
  const trimmed = tzIana.trim();
  if (!isValidIanaTimeZone(trimmed)) {
    throw new RangeError(`Invalid IANA time zone: ${trimmed}`);
  }
  return trimmed;
}

export function parseCalendarDateParts(entryDate: string): {
  readonly year: number;
  readonly month: number;
  readonly day: number;
} {
  const match = ENTRY_DATE_REGEX.exec(entryDate);
  if (!match) {
    throw new RangeError(`Invalid calendar date format (expected YYYY-MM-DD): ${entryDate}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    throw new RangeError(`Non-existent calendar date: ${entryDate}`);
  }
  return { year, month, day };
}

/**
 * Computes the logical calendar date (`YYYY-MM-DD`) for an instant in the given IANA time zone.
 */
export function computeLocalCalendarDate(now: Date, tzIana: string): string {
  const safeTz = assertValidIanaTimeZone(tzIana);
  const parts = getDateFormatter(safeTz).formatToParts(now);
  let year = '';
  let month = '';
  let day = '';
  for (const part of parts) {
    if (part.type === 'year') {
      year = part.value;
    } else if (part.type === 'month') {
      month = part.value;
    } else if (part.type === 'day') {
      day = part.value;
    }
  }
  return `${year.padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

function readLocalWallClockAsUtcMs(utcMs: number, tzIana: string): number {
  const parts = getPartsFormatter(tzIana).formatToParts(new Date(utcMs));
  let year = 0;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;
  let ms = 0;

  for (const part of parts) {
    switch (part.type) {
      case 'year':
        year = Number(part.value);
        break;
      case 'month':
        month = Number(part.value);
        break;
      case 'day':
        day = Number(part.value);
        break;
      case 'hour':
        hour = Number(part.value) % 24;
        break;
      case 'minute':
        minute = Number(part.value);
        break;
      case 'second':
        second = Number(part.value);
        break;
      case 'fractionalSecond':
        ms = Number(part.value);
        break;
      default:
        break;
    }
  }

  return Date.UTC(year, month - 1, day, hour, minute, second, ms);
}

/**
 * Computes the exact UTC instant of the final millisecond (`23:59:59.999` local wall time)
 * belonging to `entryDate` (`YYYY-MM-DD`) in `tzIana`, safely handling DST spring-forward,
 * fall-back, and midnight-transition time zones.
 */
export function computeEndOfLocalDayUtc(entryDate: string, tzIana: string): Date {
  const safeTz = assertValidIanaTimeZone(tzIana);
  const { year, month, day } = parseCalendarDateParts(entryDate);

  // Fast path: 2-pass Intl offset convergence (exact on 99.99% of days).
  const targetWallMs = Date.UTC(year, month - 1, day, 23, 59, 59, 999);
  let candidateMs = targetWallMs;
  for (let pass = 0; pass < 3; pass += 1) {
    const observedWallMs = readLocalWallClockAsUtcMs(candidateMs, safeTz);
    const diffMs = observedWallMs - targetWallMs;
    if (diffMs === 0) {
      break;
    }
    candidateMs -= diffMs;
  }

  if (
    computeLocalCalendarDate(new Date(candidateMs), safeTz) === entryDate &&
    computeLocalCalendarDate(new Date(candidateMs + 1), safeTz) > entryDate
  ) {
    return new Date(candidateMs);
  }

  // Exact fallback for midnight DST transitions (e.g. America/Havana, America/Santiago):
  // find the greatest UTC millisecond whose local calendar date is <= entryDate.
  const noonUtcMs = Date.UTC(year, month - 1, day, 12, 0, 0, 0);
  let lo = noonUtcMs - 24 * 60 * 60 * 1000;
  let hi = noonUtcMs + 36 * 60 * 60 * 1000;

  while (lo < hi) {
    const mid = Math.floor((lo + hi + 1) / 2);
    const midDate = computeLocalCalendarDate(new Date(mid), safeTz);
    if (midDate <= entryDate) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  return new Date(lo);
}

export interface DiaryDayWindow {
  readonly entryDate: string;
  readonly tzIana: string;
  readonly editableUntil: Date;
}

export function getDiaryDayWindow(now: Date, tzIana: string): DiaryDayWindow {
  const safeTz = assertValidIanaTimeZone(tzIana);
  const entryDate = computeLocalCalendarDate(now, safeTz);
  const editableUntil = computeEndOfLocalDayUtc(entryDate, safeTz);
  return {
    entryDate,
    tzIana: safeTz,
    editableUntil,
  };
}
