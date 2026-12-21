import type { MessageCallEventMetaRecord } from '@/core/db/schema/messages';
import { DEFAULT_LOCALE, LOCALE_BCP47_TAG, type Locale } from '@/lib/i18n/config';
import { viMessages } from '@/lib/i18n/messages/vi';
import { interpolateTemplate } from '@/lib/i18n/translate';
import type { I18nMessages } from '@/lib/i18n/types';
import type { PresenceStatusDto } from '@/modules/presence/presence.service';

function isSameLocalCalendarDay(dateA: Date, dateB: Date): boolean {
  return (
    dateA.getFullYear() === dateB.getFullYear() &&
    dateA.getMonth() === dateB.getMonth() &&
    dateA.getDate() === dateB.getDate()
  );
}

function formatHHmm(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function formatLocalizedNumber(value: number, locale: Locale = DEFAULT_LOCALE): string {
  try {
    return new Intl.NumberFormat(LOCALE_BCP47_TAG[locale]).format(value);
  } catch {
    return String(value);
  }
}

/**
 * Formats a calendar date cleanly without `MM/DD` ambiguity:
 * - `vi`: `dd/MM/yyyy` (e.g. `01/12/2026`)
 * - `en`: abbreviated month (e.g. `Dec 1, 2026`)
 */
export function formatLocalizedDate(isoDate: string, locale: Locale = DEFAULT_LOCALE): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  try {
    if (locale === 'en') {
      return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }).format(parsed);
    }
    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(parsed);
  } catch {
    return isoDate;
  }
}

export function formatLocalizedDateTime(
  isoString: string,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return isoString;
  }
  try {
    return new Intl.DateTimeFormat(LOCALE_BCP47_TAG[locale], {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(parsed);
  } catch {
    return isoString;
  }
}

export function formatLocalizedRelativeTime(
  isoTimestamp: string,
  locale: Locale = DEFAULT_LOCALE,
  messages: I18nMessages = viMessages,
  nowMs: number = Date.now(),
): string {
  const parsed = Date.parse(isoTimestamp);
  if (Number.isNaN(parsed)) {
    return '';
  }

  const diffSeconds = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSeconds < 60) {
    return messages.common.time.justNow;
  }

  const bcp47 = LOCALE_BCP47_TAG[locale];
  const rtf =
    typeof Intl !== 'undefined' && typeof Intl.RelativeTimeFormat === 'function'
      ? new Intl.RelativeTimeFormat(bcp47, { numeric: 'always' })
      : null;

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return rtf ? rtf.format(-diffMinutes, 'minute') : `${diffMinutes}m`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return rtf ? rtf.format(-diffHours, 'hour') : `${diffHours}h`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) {
    return rtf ? rtf.format(-diffDays, 'day') : `${diffDays}d`;
  }
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) {
    return rtf ? rtf.format(-diffMonths, 'month') : `${diffMonths}mo`;
  }
  const diffYears = Math.max(1, Math.floor(diffMonths / 12));
  return rtf ? rtf.format(-diffYears, 'year') : `${diffYears}y`;
}

/**
 * Localizes coarse active status DTOs without altering the server 3-key `PresenceStatusDto` contract.
 * Defensively validates any coarse integer extracted from `status.label` to prevent `NaN` leaks.
 */
export function formatLocalizedPresenceStatus(
  status: PresenceStatusDto,
  messages: I18nMessages = viMessages,
): string {
  const { presence } = messages.common;
  if (status.bucket === 'active_now' || status.isOnline) {
    return presence.activeNow;
  }
  if (status.bucket === 'few_minutes') {
    return presence.fewMinutesAgo;
  }

  const digitMatch = /(-?\d+)/.exec(status.label);
  const extractedCount = digitMatch ? Number.parseInt(digitMatch[1] ?? '', 10) : Number.NaN;
  if (!Number.isFinite(extractedCount) || extractedCount <= 0) {
    return presence.fewMinutesAgo;
  }

  if (status.bucket === 'minutes') {
    const template = extractedCount === 1 ? presence.minutesAgoOne : presence.minutesAgoOther;
    return interpolateTemplate(template, { count: extractedCount });
  }
  if (status.bucket === 'hours') {
    const template = extractedCount === 1 ? presence.hoursAgoOne : presence.hoursAgoOther;
    return interpolateTemplate(template, { count: extractedCount });
  }
  const template = extractedCount === 1 ? presence.daysAgoOne : presence.daysAgoOther;
  return interpolateTemplate(template, { count: extractedCount });
}

export function formatCallDurationClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function formatLocalizedCallEventLabel(
  meta: MessageCallEventMetaRecord | null | undefined,
  messages: I18nMessages = viMessages,
): string {
  const { history } = messages.calls;
  if (!meta) {
    return history.generic;
  }
  const typeLabel = meta.callType === 'video' ? history.video : history.audio;
  if (meta.status === 'ended') {
    if (typeof meta.durationSeconds === 'number' && meta.durationSeconds > 0) {
      return interpolateTemplate(history.endedWithDuration, {
        type: typeLabel,
        duration: formatCallDurationClock(meta.durationSeconds),
      });
    }
    return interpolateTemplate(history.ended, { type: typeLabel });
  }
  if (meta.status === 'missed') {
    return history.missed;
  }
  if (meta.status === 'declined') {
    return history.declined;
  }
  return history.busy;
}

export function formatLocalizedMessageTimeDivider(
  isoTimestamp: string,
  locale: Locale = DEFAULT_LOCALE,
  messages: I18nMessages = viMessages,
  now: Date = new Date(),
): string {
  const parsedMs = Date.parse(isoTimestamp);
  if (Number.isNaN(parsedMs)) {
    return '';
  }
  const date = new Date(parsedMs);
  const timePart = formatHHmm(date);

  if (isSameLocalCalendarDay(date, now)) {
    return timePart;
  }

  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (isSameLocalCalendarDay(date, yesterday)) {
    return interpolateTemplate(messages.common.time.yesterdayAt, { time: timePart });
  }

  if (locale === 'en') {
    const datePart =
      date.getFullYear() === now.getFullYear()
        ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date)
        : new Intl.DateTimeFormat('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          }).format(date);
    return `${datePart}, ${timePart}`;
  }

  const day = date.getDate();
  const month = date.getMonth() + 1;
  if (date.getFullYear() === now.getFullYear()) {
    return interpolateTemplate(messages.common.time.dayMonthTime, { day, month, time: timePart });
  }
  return interpolateTemplate(messages.common.time.dayMonthYearTime, {
    day,
    month,
    year: date.getFullYear(),
    time: timePart,
  });
}

export function formatLocalizedExactMessageTooltipTime(
  isoTimestamp: string,
  locale: Locale = DEFAULT_LOCALE,
  messages: I18nMessages = viMessages,
): string {
  const parsedMs = Date.parse(isoTimestamp);
  if (Number.isNaN(parsedMs)) {
    return '';
  }
  const date = new Date(parsedMs);
  const timePart = formatHHmm(date);

  if (locale === 'en') {
    const datePart = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
    return `${timePart} • ${datePart}`;
  }

  return interpolateTemplate(messages.common.time.exactTooltip, {
    time: timePart,
    day: date.getDate(),
    month: date.getMonth() + 1,
    year: date.getFullYear(),
  });
}

export function formatLocalizedConversationShortTime(
  isoTimestamp: string | null,
  locale: Locale = DEFAULT_LOCALE,
  messages: I18nMessages = viMessages,
  nowMs: number = Date.now(),
): string {
  if (!isoTimestamp) {
    return '';
  }
  const parsed = Date.parse(isoTimestamp);
  if (Number.isNaN(parsed)) {
    return '';
  }
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 60) {
    return messages.common.time.justNow;
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return interpolateTemplate(messages.common.time.shortMinutes, { count: diffMin });
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return interpolateTemplate(messages.common.time.shortHours, { count: diffHours });
  }
  const date = new Date(parsed);
  if (locale === 'en') {
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date);
  }
  return interpolateTemplate(messages.common.time.dayMonth, {
    day: date.getDate(),
    month: date.getMonth() + 1,
  });
}

export function formatLocalizedMessageMenuTimestamp(
  isoTimestamp: string,
  messages: I18nMessages = viMessages,
): string {
  const parsedMs = Date.parse(isoTimestamp);
  if (Number.isNaN(parsedMs)) {
    return '';
  }
  const date = new Date(parsedMs);
  const timePart = formatHHmm(date);
  const { time } = messages.common;
  const dayNames = [
    time.weekdaySun,
    time.weekdayMon,
    time.weekdayTue,
    time.weekdayWed,
    time.weekdayThu,
    time.weekdayFri,
    time.weekdaySat,
  ] as const;
  return `${timePart} ${dayNames[date.getDay()] ?? ''}`.trim();
}

/**
 * Resolve the localized browser tab title for known routes.
 * Intentionally returns `null` for `/u/[handle]` profile routes so `LocaleProvider`
 * never clobbers the dynamic `Display Name (@handle) — Tomato` page title.
 */
export function getLocalizedRouteTitle(
  pathname: string | null | undefined,
  messages: I18nMessages = viMessages,
): string | null {
  if (!pathname) {
    return null;
  }
  if (pathname.startsWith('/u/')) {
    return null;
  }
  const { titles } = messages.common;
  switch (pathname) {
    case '/':
      return titles.home;
    case '/login':
      return titles.login;
    case '/register':
      return titles.register;
    case '/forgot-password':
      return titles.forgotPassword;
    case '/reset-password':
      return titles.resetPassword;
    case '/verify-email':
      return titles.verifyEmail;
    case '/messages':
      return titles.messages;
    case '/games':
      return titles.games;
    case '/games/sudoku':
      return titles.sudoku;
    case '/games/flappy-orbs':
      return titles.flappyOrbs;
    case '/diary':
      return titles.diary;
    case '/science_museum':
      return titles.scienceMuseum;
    case '/science_museum/human':
      return titles.scienceMuseumHuman;
    case '/settings':
    case '/settings/privacy':
      return titles.settingsPrivacy;
    case '/settings/account':
      return titles.settingsAccount;
    case '/profile/edit':
    case '/settings/profile':
      return titles.settingsProfile;
    case '/settings/security':
      return titles.settingsSecurity;
    case '/settings/devices':
      return titles.settingsDevices;
    case '/settings/display':
      return titles.settingsDisplay;
    default:
      return null;
  }
}
