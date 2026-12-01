export const LOCALE_COOKIE_NAME = 'tomato_locale';
export const LOCALE_COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

export const SUPPORTED_LOCALES = ['vi', 'en'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'vi';

export const LOCALE_BCP47_TAG: Readonly<Record<Locale, 'vi-VN' | 'en-US'>> = Object.freeze({
  vi: 'vi-VN',
  en: 'en-US',
});

export function isValidLocale(value: unknown): value is Locale {
  return value === 'vi' || value === 'en';
}

/**
 * Strictly parse the `tomato_locale` cookie value (`vi` | `en`).
 * Missing, malformed, or unexpected values always fall back to `DEFAULT_LOCALE` (`vi`).
 */
export function parseLocaleCookie(rawValue: string | null | undefined): Locale {
  if (typeof rawValue !== 'string' || rawValue.length === 0 || rawValue.length > 16) {
    return DEFAULT_LOCALE;
  }

  let decoded = rawValue.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    return DEFAULT_LOCALE;
  }

  return isValidLocale(decoded) ? decoded : DEFAULT_LOCALE;
}

export function readLocaleFromCookieHeader(rawCookieHeader: string | null | undefined): Locale {
  if (!rawCookieHeader) {
    return DEFAULT_LOCALE;
  }

  for (const segment of rawCookieHeader.split(';')) {
    const eqIndex = segment.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const name = segment.slice(0, eqIndex).trim();
    if (name === LOCALE_COOKIE_NAME) {
      return parseLocaleCookie(segment.slice(eqIndex + 1).trim());
    }
  }

  return DEFAULT_LOCALE;
}

export function readLocaleFromDocumentCookie(
  rawCookie: string = typeof document !== 'undefined' ? document.cookie : '',
): Locale {
  return readLocaleFromCookieHeader(rawCookie);
}

/**
 * Build a `document.cookie` assignment string (`Path=/; Max-Age=...; SameSite=Lax`,
 * automatically appending `Secure` over HTTPS and never setting `Domain=`).
 */
export function buildLocaleSetCookieString(
  locale: Locale,
  options: { readonly isHttps?: boolean; readonly maxAgeSeconds?: number } = {},
): string {
  const safeLocale = isValidLocale(locale) ? locale : DEFAULT_LOCALE;
  const maxAge = options.maxAgeSeconds ?? LOCALE_COOKIE_MAX_AGE_SECONDS;
  const parts = [
    `${LOCALE_COOKIE_NAME}=${safeLocale}`,
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(maxAge))}`,
    'SameSite=Lax',
  ];
  if (options.isHttps) {
    parts.push('Secure');
  }
  return parts.join('; ');
}
