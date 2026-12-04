import { describe, expect, it } from 'vitest';

import {
  DEFAULT_DIARY_TIMEZONE,
  TIMEZONE_CHANGE_COOLDOWN_MS,
  computeEndOfLocalDayUtc,
  computeLocalCalendarDate,
  getDiaryDayWindow,
  isValidIanaTimeZone,
} from '@/modules/diary/diary-time';

describe('Unit Diary Time Engine — IANA Dates, Midnight Cutoffs & DST Safety', () => {
  it('validates canonical IANA timezones and rejects raw offsets or invalid strings', () => {
    expect(isValidIanaTimeZone('Asia/Ho_Chi_Minh')).toBe(true);
    expect(isValidIanaTimeZone('Asia/Saigon')).toBe(true);
    expect(isValidIanaTimeZone('America/New_York')).toBe(true);
    expect(isValidIanaTimeZone('UTC')).toBe(true);
    expect(isValidIanaTimeZone('Pacific/Kiritimati')).toBe(true);
    expect(isValidIanaTimeZone('Pacific/Niue')).toBe(true);

    expect(isValidIanaTimeZone('')).toBe(false);
    expect(isValidIanaTimeZone('   ')).toBe(false);
    expect(isValidIanaTimeZone('UTC+7')).toBe(false);
    expect(isValidIanaTimeZone('GMT-5')).toBe(false);
    expect(isValidIanaTimeZone('+07:00')).toBe(false);
    expect(isValidIanaTimeZone('Mars/Olympus_Mons')).toBe(false);
    expect(isValidIanaTimeZone("Asia/Ho_Chi_Minh'; DROP TABLE users;--")).toBe(false);

    expect(DEFAULT_DIARY_TIMEZONE).toBe('Asia/Ho_Chi_Minh');
    expect(TIMEZONE_CHANGE_COOLDOWN_MS).toBe(24 * 60 * 60 * 1000);
  });

  it('computes logical YYYY-MM-DD local dates accurately across positive and negative UTC offsets', () => {
    // 2026-12-03 17:30 UTC is 2026-12-04 00:30 in Vietnam (UTC+7), still Dec 3 in UTC and New York.
    const instant = new Date('2026-12-03T17:30:00.000Z');
    expect(computeLocalCalendarDate(instant, 'Asia/Ho_Chi_Minh')).toBe('2026-12-04');
    expect(computeLocalCalendarDate(instant, 'UTC')).toBe('2026-12-03');
    expect(computeLocalCalendarDate(instant, 'America/New_York')).toBe('2026-12-03');
  });

  it('computes exact 23:59:59.999 local UTC boundaries for standard, extreme, and DST transition days', () => {
    // Asia/Ho_Chi_Minh (UTC+7, no DST): 2026-12-03 23:59:59.999 ICT == 2026-12-03T16:59:59.999Z
    expect(computeEndOfLocalDayUtc('2026-12-03', 'Asia/Ho_Chi_Minh').toISOString()).toBe(
      '2026-12-03T16:59:59.999Z',
    );

    // America/New_York winter (EST, UTC-5) and summer (EDT, UTC-4)
    expect(computeEndOfLocalDayUtc('2026-01-15', 'America/New_York').toISOString()).toBe(
      '2026-01-16T04:59:59.999Z',
    );
    expect(computeEndOfLocalDayUtc('2026-07-15', 'America/New_York').toISOString()).toBe(
      '2026-07-16T03:59:59.999Z',
    );

    // America/New_York DST Spring-Forward (2026-03-08 switches EST->EDT at 02:00 AM, end of day is EDT UTC-4)
    expect(computeEndOfLocalDayUtc('2026-03-08', 'America/New_York').toISOString()).toBe(
      '2026-03-09T03:59:59.999Z',
    );

    // America/New_York DST Fall-Back (2026-11-01 switches EDT->EST at 02:00 AM, end of day is EST UTC-5)
    expect(computeEndOfLocalDayUtc('2026-11-01', 'America/New_York').toISOString()).toBe(
      '2026-11-02T04:59:59.999Z',
    );

    // Extreme offsets: Pacific/Kiritimati (UTC+14) & Pacific/Niue (UTC-11)
    expect(computeEndOfLocalDayUtc('2026-12-03', 'Pacific/Kiritimati').toISOString()).toBe(
      '2026-12-03T09:59:59.999Z',
    );
    expect(computeEndOfLocalDayUtc('2026-12-03', 'Pacific/Niue').toISOString()).toBe(
      '2026-12-04T10:59:59.999Z',
    );

    // Midnight DST transition zones (e.g. America/Havana transitions at 00:00):
    // editableUntil must still be on entryDate, and +1ms must cross into the next local calendar day!
    for (const [dateStr, tz] of [
      ['2026-03-08', 'America/Havana'],
      ['2026-11-01', 'America/Havana'],
      ['2026-03-07', 'America/Havana'],
      ['2026-10-31', 'America/Havana'],
      ['2026-04-04', 'America/Santiago'],
      ['2026-09-05', 'America/Santiago'],
    ] as const) {
      const endOfDay = computeEndOfLocalDayUtc(dateStr, tz);
      expect(computeLocalCalendarDate(endOfDay, tz)).toBe(dateStr);
      const nextMs = new Date(endOfDay.getTime() + 1);
      expect(computeLocalCalendarDate(nextMs, tz)).not.toBe(dateStr);
    }
  });

  it('enforces exact midnight boundary before and after 23:59:59.999 local time', () => {
    const beforeMidnight = new Date('2026-12-03T16:59:59.500Z');
    const windowBefore = getDiaryDayWindow(beforeMidnight, 'Asia/Ho_Chi_Minh');
    expect(windowBefore.entryDate).toBe('2026-12-03');
    expect(beforeMidnight.getTime() <= windowBefore.editableUntil.getTime()).toBe(true);

    const afterMidnight = new Date('2026-12-03T17:00:00.001Z');
    expect(afterMidnight.getTime() <= windowBefore.editableUntil.getTime()).toBe(false);

    const windowAfter = getDiaryDayWindow(afterMidnight, 'Asia/Ho_Chi_Minh');
    expect(windowAfter.entryDate).toBe('2026-12-04');
  });
});
