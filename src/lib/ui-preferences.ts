export const UI_PREFS_COOKIE_NAME = 'tomato_ui_prefs';
export const UI_PREFS_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

export const UI_THEME_MODES = ['light', 'dark', 'system'] as const;
export type UiThemeMode = (typeof UI_THEME_MODES)[number];
export type ResolvedUiTheme = 'light' | 'dark';

export interface UiPreferences {
  readonly theme: UiThemeMode;
}

export const DEFAULT_UI_PREFERENCES: UiPreferences = Object.freeze({
  theme: 'light',
});

// Support reading both the compact `light|dark|system` format and legacy `dark.0.1` cookies to preserve existing browser preferences.
const UI_PREFS_COOKIE_REGEX = /^(light|dark|system)(?:\.[01]\.[01])?$/;

export function isValidUiThemeMode(value: unknown): value is UiThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

/**
 * Parse the `tomato_ui_prefs` cookie value (`light` | `dark` | `system`).
 * Empty, malformed, or unexpected values safely fall back to `DEFAULT_UI_PREFERENCES` (`light`).
 */
export function parseUiPreferencesCookie(rawValue: string | null | undefined): UiPreferences {
  if (typeof rawValue !== 'string' || rawValue.length === 0 || rawValue.length > 32) {
    return DEFAULT_UI_PREFERENCES;
  }

  let decoded = rawValue.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    return DEFAULT_UI_PREFERENCES;
  }

  const match = UI_PREFS_COOKIE_REGEX.exec(decoded);
  if (!match) {
    return DEFAULT_UI_PREFERENCES;
  }

  return {
    theme: match[1] as UiThemeMode,
  };
}

/**
 * Serialize color mode into a fixed enum string (`light` | `dark` | `system`, zero PII).
 */
export function serializeUiPreferencesCookie(prefs: UiPreferences): string {
  return isValidUiThemeMode(prefs.theme) ? prefs.theme : DEFAULT_UI_PREFERENCES.theme;
}

/**
 * Build a `document.cookie` assignment string with `SameSite=Lax; Path=/` (automatically appending `Secure` over HTTPS).
 */
export function buildUiPreferencesSetCookieString(
  prefs: UiPreferences,
  options: { readonly isHttps?: boolean; readonly maxAgeSeconds?: number } = {},
): string {
  const encoded = serializeUiPreferencesCookie(prefs);
  const maxAge = options.maxAgeSeconds ?? UI_PREFS_MAX_AGE_SECONDS;
  const parts = [
    `${UI_PREFS_COOKIE_NAME}=${encoded}`,
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(maxAge))}`,
    'SameSite=Lax',
  ];
  if (options.isHttps) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function readUiPreferencesFromCookieHeader(
  rawCookieHeader: string | null | undefined,
): UiPreferences {
  if (!rawCookieHeader) {
    return DEFAULT_UI_PREFERENCES;
  }

  for (const segment of rawCookieHeader.split(';')) {
    const eqIndex = segment.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const name = segment.slice(0, eqIndex).trim();
    if (name === UI_PREFS_COOKIE_NAME) {
      return parseUiPreferencesCookie(segment.slice(eqIndex + 1).trim());
    }
  }

  return DEFAULT_UI_PREFERENCES;
}
