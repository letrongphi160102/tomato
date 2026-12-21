import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { E2eeCryptoError, type E2eeErrorCode } from '@/lib/e2ee/types';
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE_MAX_AGE_SECONDS,
  LOCALE_COOKIE_NAME,
  buildLocaleSetCookieString,
  parseLocaleCookie,
  readLocaleFromCookieHeader,
} from '@/lib/i18n/config';
import {
  API_ERROR_CODE_KEYS,
  E2EE_ERROR_CODE_KEYS,
  translateApiError,
  translateE2eeError,
  translateFieldDetails,
  translateValidationMessage,
} from '@/lib/i18n/error-translator';
import {
  formatLocalizedCallEventLabel,
  formatLocalizedConversationShortTime,
  formatLocalizedDate,
  formatLocalizedMessageTimeDivider,
  formatLocalizedNumber,
  formatLocalizedPresenceStatus,
  formatLocalizedRelativeTime,
  getLocalizedRouteTitle,
} from '@/lib/i18n/formatters';
import { enMessages } from '@/lib/i18n/messages/en';
import { viMessages } from '@/lib/i18n/messages/vi';
import { createTranslator, interpolateTemplate } from '@/lib/i18n/translate';

function collectLeafEntries(
  obj: unknown,
  prefix = '',
  out: Array<readonly [string, string]> = [],
): Array<readonly [string, string]> {
  if (typeof obj === 'string') {
    out.push([prefix, obj]);
    return out;
  }
  if (obj && typeof obj === 'object') {
    for (const [key, value] of Object.entries(obj)) {
      const nextPrefix = prefix ? `${prefix}.${key}` : key;
      collectLeafEntries(value, nextPrefix, out);
    }
  }
  return out;
}

function extractPlaceholders(template: string): string[] {
  const matches = template.match(/\{([a-zA-Z0-9_]+)\}/g) ?? [];
  return Array.from(new Set(matches)).sort();
}

describe('i18n Dictionaries — 100% Key Parity, Placeholder Parity & 0% Technical Jargon', () => {
  const viEntries = collectLeafEntries(viMessages);
  const enEntries = collectLeafEntries(enMessages);
  const viMap = new Map(viEntries);
  const enMap = new Map(enEntries);

  it('enforces 100% recursive key parity and non-empty strings between vi and en', () => {
    expect(viEntries.length).toBeGreaterThan(400);

    const viKeys = Array.from(viMap.keys()).sort();
    const enKeys = Array.from(enMap.keys()).sort();
    expect(enKeys).toEqual(viKeys);

    for (const [key, value] of viEntries) {
      expect(value.trim().length, `Empty vi string at key "${key}"`).toBeGreaterThan(0);
    }
    for (const [key, value] of enEntries) {
      expect(value.trim().length, `Empty en string at key "${key}"`).toBeGreaterThan(0);
    }
  });

  it('enforces 100% {placeholder} parity across every matching key in vi and en', () => {
    for (const [key, viValue] of viEntries) {
      const enValue = enMap.get(key) ?? '';
      expect(
        extractPlaceholders(enValue),
        `Placeholder mismatch for "${key}": vi="${viValue}" vs en="${enValue}"`,
      ).toEqual(extractPlaceholders(viValue));
    }
  });

  it('contains 0 forbidden technical jargon terms in vi and en (case-sensitive acronyms + case-insensitive vendor terms)', () => {
    // Case-sensitive uppercase acronyms so everyday English words ("Turn off", "device", "voice", "notice") never false-positive.
    const forbiddenAcronymsRegex =
      /\b(E2EE|AES-256|AES-GCM|ECDH|ECDSA|HKDF|PBKDF2|DTLS|SRTP|ICE|STUN|TURN|BOLA|IDOR|RLS|JWT|CSRF)\b/;

    // Case-insensitive vendor names, graphics/engine jargon, implementation internals, and roadmap terms.
    const forbiddenJargonRegex =
      /\b(WebRTC|WebGL|WebGL2|Shader|FPS|GPU|DPR|Drizzle|IndexedDB|Vercel Blob|Metered|Cloudflare|Turnstile|Ably|Upstash|Redis|ciphertext|anti-bot|chống bot|Phase\s*[12]|Milestone|Giai đoạn\s*[12]|Cột mốc\s*M\d+)\b/i;

    // Sanity check that natural English phrases do not trigger the case-sensitive acronym regex.
    for (const safePhrase of [
      'Turn off notifications',
      'Your device is ready',
      'Voice message',
      'Notice anything unusual?',
    ]) {
      expect(forbiddenAcronymsRegex.test(safePhrase)).toBe(false);
    }

    for (const [localeLabel, entries] of [
      ['vi', viEntries],
      ['en', enEntries],
    ] as const) {
      for (const [key, value] of entries) {
        expect(
          forbiddenAcronymsRegex.test(value),
          `Forbidden acronym found in ${localeLabel}.${key}: "${value}"`,
        ).toBe(false);
        expect(
          forbiddenJargonRegex.test(value),
          `Forbidden vendor/jargon term found in ${localeLabel}.${key}: "${value}"`,
        ).toBe(false);
      }
    }
  });
});

describe('Locale Cookie Parsing & Serialization', () => {
  it('strictly defaults to vi for missing, malformed, or hostile values', () => {
    expect(DEFAULT_LOCALE).toBe('vi');

    const invalidInputs = [
      undefined,
      null,
      '',
      'fr',
      'EN',
      'VI',
      'vi-VN',
      'en-US',
      '__proto__',
      'constructor',
      '"><script>alert(1)</script>',
      'en; evil=1',
      '%E0%A4%A',
      'x'.repeat(32),
    ];

    for (const raw of invalidInputs) {
      expect(parseLocaleCookie(raw)).toBe('vi');
    }

    expect(parseLocaleCookie('vi')).toBe('vi');
    expect(parseLocaleCookie('en')).toBe('en');
    expect(parseLocaleCookie(encodeURIComponent('en'))).toBe('en');
  });

  it('reads cookie headers and builds secure Set-Cookie strings cleanly', () => {
    expect(readLocaleFromCookieHeader(null)).toBe('vi');
    expect(readLocaleFromCookieHeader('tomato_ui_prefs=dark')).toBe('vi');
    expect(readLocaleFromCookieHeader(`a=1; ${LOCALE_COOKIE_NAME}=en; b=2`)).toBe('en');
    expect(readLocaleFromCookieHeader(`${LOCALE_COOKIE_NAME}=jp`)).toBe('vi');

    const httpsCookie = buildLocaleSetCookieString('en', { isHttps: true });
    expect(httpsCookie).toContain(`${LOCALE_COOKIE_NAME}=en`);
    expect(httpsCookie).toContain('Path=/');
    expect(httpsCookie).toContain(`Max-Age=${LOCALE_COOKIE_MAX_AGE_SECONDS}`);
    expect(httpsCookie).toContain('SameSite=Lax');
    expect(httpsCookie).toContain('Secure');
    expect(httpsCookie).not.toContain('Domain=');

    const httpCookie = buildLocaleSetCookieString('vi', { isHttps: false });
    expect(httpCookie).toContain(`${LOCALE_COOKIE_NAME}=vi`);
    expect(httpCookie).not.toContain('Secure');
  });
});

describe('Error-Code Translator & Zero English Bundle Leak', () => {
  it('translates all 43 ApiErrorCode values cleanly in both vi and en', () => {
    const apiCodes = Object.keys(API_ERROR_CODE_KEYS);
    expect(apiCodes.length).toBe(43);

    for (const code of apiCodes) {
      const viText = translateApiError({ code }, viMessages);
      const enText = translateApiError({ code }, enMessages);

      expect(viText.trim().length, `Missing vi error text for ${code}`).toBeGreaterThan(0);
      expect(enText.trim().length, `Missing en error text for ${code}`).toBeGreaterThan(0);
      expect(enText, `Expected localized en text to differ from vi for ${code}`).not.toBe(viText);
    }
  });

  it('translates all 14 E2eeErrorCode values cleanly in both vi and en', () => {
    const e2eeCodes = Object.keys(E2EE_ERROR_CODE_KEYS) as E2eeErrorCode[];
    expect(e2eeCodes.length).toBe(14);

    for (const code of e2eeCodes) {
      const err = new E2eeCryptoError(code, 'Synthetic error message');
      const viText = translateE2eeError(err, viMessages);
      const enText = translateE2eeError(err, enMessages);

      expect(viText.trim().length).toBeGreaterThan(0);
      expect(enText.trim().length).toBeGreaterThan(0);
      expect(enText).not.toBe(viText);
    }

    // Native browser NotReadableError DOMException must never leak raw English text in vi UI
    const notReadable = new DOMException(
      'The requested file could not be read, typically due to permission problems that have occurred after a reference to a file was acquired.',
      'NotReadableError',
    );
    expect(translateE2eeError(notReadable, viMessages)).toBe(
      viMessages.errors.e2ee.MEDIA_READ_FAILED,
    );
    expect(translateE2eeError(notReadable, enMessages)).toBe(
      enMessages.errors.e2ee.MEDIA_READ_FAILED,
    );
  });

  it('translates parameterized rate limits, OTP attempts, and Phase 1 password validation rules', () => {
    expect(translateApiError({ code: 'RATE_LIMITED', retryAfterSeconds: 1 }, enMessages)).toContain(
      '1 second',
    );
    expect(
      translateApiError({ code: 'RATE_LIMITED', retryAfterSeconds: 12 }, enMessages),
    ).toContain('12 seconds');
    expect(
      translateApiError(
        {
          code: 'TOKEN_INVALID',
          message: 'Mã xác minh không chính xác. Bạn còn 1 lần thử trước khi mã bị hủy.',
        },
        enMessages,
      ),
    ).toContain('1 attempt');
    expect(
      translateApiError(
        {
          code: 'TOKEN_INVALID',
          message: 'Mã xác minh không chính xác. Bạn còn 3 lần thử trước khi mã bị hủy.',
        },
        enMessages,
      ),
    ).toContain('3 attempts');
    expect(
      translateApiError(
        {
          code: 'RATE_LIMITED',
          message:
            'Bạn đã đạt giới hạn bắt đầu trò chuyện với 5 người mới trong ngày. Vui lòng thử lại sau 15 phút.',
        },
        enMessages,
      ),
    ).toContain('15 minutes');

    // Phase 1 Vietnamese diacritic-free password rule
    const enDiacriticMsg = translateValidationMessage(
      'Mật khẩu không được chứa dấu tiếng Việt.',
      enMessages,
    );
    expect(enDiacriticMsg).toBe(enMessages.errors.validation.passwordNoVietnameseDiacritics);

    const mappedFields = translateFieldDetails<'password' | 'email'>(
      [
        { field: 'password', message: 'Mật khẩu không được chứa dấu tiếng Việt.' },
        { field: 'email', message: 'Địa chỉ email không đúng định dạng.' },
      ],
      enMessages,
    );
    expect(mappedFields.password).toBe(enMessages.errors.validation.passwordNoVietnameseDiacritics);
    expect(mappedFields.email).toBe(enMessages.errors.validation.emailInvalid);
  });

  it('keeps error-translator.ts, formatters.ts, and index.ts free of static enMessages or server-only runtime imports', () => {
    const errorTranslatorSrc = readFileSync(
      join(process.cwd(), 'src/lib/i18n/error-translator.ts'),
      'utf8',
    );
    const formattersSrc = readFileSync(join(process.cwd(), 'src/lib/i18n/formatters.ts'), 'utf8');
    const indexSrc = readFileSync(join(process.cwd(), 'src/lib/i18n/index.ts'), 'utf8');

    const stripComments = (code: string) =>
      code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

    for (const src of [errorTranslatorSrc, formattersSrc, indexSrc]) {
      const codeOnly = stripComments(src);
      expect(codeOnly).not.toMatch(/from\s+['"]@\/lib\/i18n\/messages\/en['"]/);
      expect(codeOnly).not.toContain('enMessages');
    }

    // Ensure only `import type` is used for server-only http-response and never imports server message modules.
    expect(errorTranslatorSrc).not.toMatch(
      /^import\s+\{[^}]*\}\s+from\s+['"]@\/core\/security\/http-response['"]/m,
    );
    expect(errorTranslatorSrc).not.toContain('chat.messages');
    expect(errorTranslatorSrc).not.toContain('call.messages');
  });
});

describe('Intl Formatters, Defensive Presence & Dynamic Route Titles', () => {
  it('interpolates templates safely and supports singular/plural tCount', () => {
    expect(interpolateTemplate('Hello {name}, {count} items', { name: 'An', count: 3 })).toBe(
      'Hello An, 3 items',
    );
    expect(interpolateTemplate('Keep {missing}', { name: 'An' })).toBe('Keep {missing}');

    const enT = createTranslator(enMessages);
    expect(
      enT.tCount(
        'messages.dialogs.replaceHiddenPinDescriptionOne',
        'messages.dialogs.replaceHiddenPinDescriptionOther',
        1,
      ),
    ).toContain('1 older message');
    expect(
      enT.tCount(
        'messages.dialogs.replaceHiddenPinDescriptionOne',
        'messages.dialogs.replaceHiddenPinDescriptionOther',
        3,
      ),
    ).toContain('3 older messages');
  });

  it('formats dates, numbers, relative times, call cards, and chat timestamps in vi and en', () => {
    expect(formatLocalizedNumber(12345, 'en')).toBe('12,345');
    expect(formatLocalizedDate('2026-12-01T12:00:00Z', 'en')).toContain('2026');
    expect(formatLocalizedDate('2026-12-01T12:00:00Z', 'vi')).toContain('2026');

    const nowMs = Date.parse('2026-12-01T12:00:00Z');
    const fiveMinAgoIso = new Date(nowMs - 5 * 60_000).toISOString();
    expect(formatLocalizedRelativeTime(fiveMinAgoIso, 'en', enMessages, nowMs)).toContain('5');
    expect(formatLocalizedConversationShortTime(fiveMinAgoIso, 'en', enMessages, nowMs)).toBe('5m');
    expect(formatLocalizedConversationShortTime(fiveMinAgoIso, 'vi', viMessages, nowMs)).toBe(
      '5 phút',
    );

    const yesterdayIso = new Date(2026, 10, 30, 14, 25).toISOString();
    const todayDate = new Date(2026, 11, 1, 10, 0);
    expect(formatLocalizedMessageTimeDivider(yesterdayIso, 'en', enMessages, todayDate)).toBe(
      'Yesterday 14:25',
    );
    expect(formatLocalizedMessageTimeDivider(yesterdayIso, 'vi', viMessages, todayDate)).toBe(
      'Hôm qua 14:25',
    );

    expect(
      formatLocalizedCallEventLabel(
        {
          callPublicId: 'c1',
          callerPublicId: 'u1',
          callType: 'video',
          status: 'ended',
          durationSeconds: 252,
        },
        viMessages,
      ),
    ).toBe('Cuộc gọi video · 04:12');
    expect(
      formatLocalizedCallEventLabel(
        {
          callPublicId: 'c1',
          callerPublicId: 'u1',
          callType: 'video',
          status: 'ended',
          durationSeconds: 252,
        },
        enMessages,
      ),
    ).toBe('Video call · 04:12');
  });

  it('formats presence status with singular/plural English and never leaks NaN on malformed labels', () => {
    expect(
      formatLocalizedPresenceStatus(
        { isOnline: true, bucket: 'active_now', label: 'Đang hoạt động' },
        enMessages,
      ),
    ).toBe('Active now');
    expect(
      formatLocalizedPresenceStatus(
        { isOnline: false, bucket: 'few_minutes', label: 'Hoạt động vài phút trước' },
        enMessages,
      ),
    ).toBe('Active a few minutes ago');
    expect(
      formatLocalizedPresenceStatus(
        { isOnline: false, bucket: 'minutes', label: 'Hoạt động 5 phút trước' },
        enMessages,
      ),
    ).toBe('Active 5m ago');
    expect(
      formatLocalizedPresenceStatus(
        { isOnline: false, bucket: 'hours', label: 'Hoạt động 1 giờ trước' },
        enMessages,
      ),
    ).toBe('Active 1 hour ago');
    expect(
      formatLocalizedPresenceStatus(
        { isOnline: false, bucket: 'hours', label: 'Hoạt động 3 giờ trước' },
        enMessages,
      ),
    ).toBe('Active 3 hours ago');
    expect(
      formatLocalizedPresenceStatus(
        { isOnline: false, bucket: 'days', label: 'Hoạt động 1 ngày trước' },
        enMessages,
      ),
    ).toBe('Active 1 day ago');
    expect(
      formatLocalizedPresenceStatus(
        { isOnline: false, bucket: 'days', label: 'Hoạt động 4 ngày trước' },
        enMessages,
      ),
    ).toBe('Active 4 days ago');

    // Defensive NaN guard on unexpected/malformed labels
    for (const badLabel of ['', 'invalid', '0 phút', '-5 giờ']) {
      const formatted = formatLocalizedPresenceStatus(
        { isOnline: false, bucket: 'hours', label: badLabel },
        enMessages,
      );
      expect(formatted).not.toContain('NaN');
      expect(formatted).toBe('Active a few minutes ago');
    }
  });

  it('returns null route titles for /u/[handle] and localized titles for standard routes', () => {
    expect(getLocalizedRouteTitle('/u/alice', enMessages)).toBeNull();
    expect(getLocalizedRouteTitle('/u/bob_123', viMessages)).toBeNull();
    expect(getLocalizedRouteTitle('/unknown-path', enMessages)).toBeNull();

    expect(getLocalizedRouteTitle('/games/sudoku', viMessages)).toBe('Sudoku · Tomato');
    expect(getLocalizedRouteTitle('/games/sudoku', enMessages)).toBe('Sudoku · Tomato');
    expect(getLocalizedRouteTitle('/games/flappy-orbs', viMessages)).toBe('Flappy Orbs · Tomato');
    expect(getLocalizedRouteTitle('/games/flappy-orbs', enMessages)).toBe('Flappy Orbs · Tomato');

    for (const route of [
      '/',
      '/login',
      '/register',
      '/forgot-password',
      '/reset-password',
      '/verify-email',
      '/messages',
      '/games',
      '/settings/account',
      '/settings/profile',
      '/settings/privacy',
      '/settings/security',
      '/settings/devices',
      '/settings/display',
    ]) {
      const viTitle = getLocalizedRouteTitle(route, viMessages);
      const enTitle = getLocalizedRouteTitle(route, enMessages);
      expect(viTitle).toBeTruthy();
      expect(enTitle).toBeTruthy();
      expect(enTitle).not.toBe(viTitle);
    }
  });

  it('keeps global-error.tsx hydration-safe by reading cookie inside useEffect', () => {
    const globalErrorSrc = readFileSync(join(process.cwd(), 'src/app/global-error.tsx'), 'utf8');
    expect(globalErrorSrc).toContain('useEffect');
    expect(globalErrorSrc).not.toMatch(/useState\s*\(\s*\(\)\s*=>\s*readLocale/);
  });

  it('keeps src/lib/i18n/index.ts 100% Server-Component-safe (never re-exports React createContext)', () => {
    const indexSrc = readFileSync(join(process.cwd(), 'src/lib/i18n/index.ts'), 'utf8');
    expect(indexSrc).not.toContain('locale-context');
    expect(indexSrc).not.toContain('createContext');

    const walkFiles = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          out.push(...walkFiles(full));
        } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
          out.push(full);
        }
      }
      return out;
    };

    const serverFilesImportingLocaleContext: string[] = [];
    for (const rootDir of ['src/app', 'src/components']) {
      for (const filePath of walkFiles(join(process.cwd(), rootDir))) {
        const content = readFileSync(filePath, 'utf8');
        const isClient = /^['"]use client['"];?/m.test(content.trimStart());
        if (!isClient && /from\s+['"]@\/lib\/i18n\/locale-context['"]/.test(content)) {
          serverFilesImportingLocaleContext.push(filePath);
        }
      }
    }

    expect(serverFilesImportingLocaleContext).toEqual([]);
  });

  it('enforces clean Flappy Orbs start/leaderboard copy and 6-digit input labels in vi and en', () => {
    expect(viMessages.games.flappyOrbs.leaderboardSheetTitle).toBe('Bảng xếp hạng');
    expect(enMessages.games.flappyOrbs.leaderboardSheetTitle).toBe('Leaderboard');
    expect(viMessages.games.flappyOrbs.currentRankPrefix).not.toContain('toàn cầu');
    expect(enMessages.games.flappyOrbs.currentRankPrefix.toLowerCase()).not.toContain('global');
    expect(viMessages.games.flappyOrbs.readyHint).not.toContain('sao thưởng');
    expect(enMessages.games.flappyOrbs.readyHint.toLowerCase()).not.toContain('glowing stars');
    expect(viMessages.auth.verifyEmail.sendCodeButton).toBeTruthy();
    expect(enMessages.auth.verifyEmail.sendCodeButton).toBeTruthy();
    expect(viMessages.common.codeInput.digitSlotAria).toContain('{index}');
    expect(enMessages.common.codeInput.digitSlotAria).toContain('{index}');
  });

  it('enforces streamlined Science Museum v4.0 bilingual glossary keys in vi and en', () => {
    expect(viMessages.museum.intro.start).toBe('Bắt đầu hành trình');
    expect(enMessages.museum.intro.start).toBe('Begin the journey');
    expect(viMessages.museum.stage.exploreDossier).toBe('Hồ sơ chi tiết');
    expect(enMessages.museum.stage.exploreDossier).toBe('Explore dossier');

    expect(viMessages.museum.nav.themeToDark).toBe('Chuyển sang giao diện Tối');
    expect(viMessages.museum.nav.themeToLight).toBe('Chuyển sang giao diện Sáng');
    expect(enMessages.museum.nav.themeToDark).toBe('Switch to Dark appearance');
    expect(enMessages.museum.nav.themeToLight).toBe('Switch to Light appearance');

    expect(viMessages.museum.nav.soundOn).toBeTruthy();
    expect(viMessages.museum.nav.soundOff).toBeTruthy();
    expect(viMessages.museum.nav.map).toBeTruthy();
    expect(enMessages.museum.nav.soundOn).toBeTruthy();
    expect(enMessages.museum.nav.soundOff).toBeTruthy();
    expect(enMessages.museum.nav.map).toBeTruthy();

    expect(viMessages.museum.fallback.unsupported).toContain('bản đọc minh họa');
    expect(enMessages.museum.fallback.unsupported).toContain('illustrated edition');
  });
});
