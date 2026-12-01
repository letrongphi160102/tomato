export const HANDLE_MIN_LENGTH = 3;
export const HANDLE_MAX_LENGTH = 30;
export const BIO_MAX_LENGTH = 160;
export const BIO_MAX_LINES = 4;
export const SEARCH_QUERY_MIN_LENGTH = 2;
export const SEARCH_QUERY_MAX_LENGTH = 64;
export const SEARCH_RESULT_MAX_LIMIT = 20;

export const HANDLE_ALLOWED_REGEX = /^[a-z0-9._]+$/;
const WHITESPACE_REGEX = /\s/;

// Reject ASCII control characters and dangerous Bidi/RTL override characters (OWASP XSS / UI spoofing).
export const UNSAFE_SINGLE_LINE_CHARS_REGEX =
  /[\u0000-\u001F\u007F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/;
export const UNSAFE_MULTILINE_CHARS_REGEX =
  /[\u0000-\u0009\u000B-\u001F\u007F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/;

/**
 * Reserved system handles (merged Phase 1 + Phase 2)
 * to prevent impersonation and route collisions.
 */
export const RESERVED_HANDLES: ReadonlySet<string> = new Set([
  'admin',
  'administrator',
  'api',
  'auth',
  'login',
  'logout',
  'register',
  'signup',
  'signin',
  'settings',
  'security',
  'profile',
  'account',
  'privacy',
  'devices',
  'messages',
  'message',
  'chat',
  'calls',
  'call',
  'explore',
  'search',
  'notifications',
  'notification',
  'home',
  'feed',
  'u',
  'user',
  'users',
  'me',
  'media',
  'uploads',
  'static',
  'assets',
  'health',
  'status',
  'verify-email',
  'verify_email',
  'forgot-password',
  'reset-password',
  'support',
  'help',
  'system',
  'root',
  'tomato',
  'official',
  'moderator',
  'mod',
  'staff',
  'null',
  'undefined',
]);

/**
 * Normalizes `@user_id`: NFKC -> strip at most one leading `@` -> lowercase.
 * Preserves internal whitespace so the validation layer reports a clear error.
 */
export function normalizeHandle(rawHandle: string): string {
  const nfkc = rawHandle.normalize('NFKC');
  const withoutLeadingAt = nfkc.startsWith('@') ? nfkc.slice(1) : nfkc;
  return withoutLeadingAt.toLowerCase();
}

export type HandleValidationErrorCode =
  | 'REQUIRED'
  | 'NO_SPACES'
  | 'TOO_SHORT'
  | 'TOO_LONG'
  | 'INVALID_CHARS'
  | 'INVALID_DOTS'
  | 'RESERVED';

export type HandleValidationResult =
  | { readonly valid: true; readonly normalized: string }
  | { readonly valid: false; readonly code: HandleValidationErrorCode };

export function validateNormalizedHandle(rawHandle: string): HandleValidationResult {
  const normalized = normalizeHandle(rawHandle);
  if (normalized.length === 0) {
    return { valid: false, code: 'REQUIRED' };
  }
  if (WHITESPACE_REGEX.test(normalized)) {
    return { valid: false, code: 'NO_SPACES' };
  }
  if (normalized.length < HANDLE_MIN_LENGTH) {
    return { valid: false, code: 'TOO_SHORT' };
  }
  if (normalized.length > HANDLE_MAX_LENGTH) {
    return { valid: false, code: 'TOO_LONG' };
  }
  if (!HANDLE_ALLOWED_REGEX.test(normalized)) {
    return { valid: false, code: 'INVALID_CHARS' };
  }
  if (normalized.startsWith('.') || normalized.endsWith('.') || normalized.includes('..')) {
    return { valid: false, code: 'INVALID_DOTS' };
  }
  if (RESERVED_HANDLES.has(normalized)) {
    return { valid: false, code: 'RESERVED' };
  }
  return { valid: true, normalized };
}

export function isReservedHandle(rawHandle: string): boolean {
  return RESERVED_HANDLES.has(normalizeHandle(rawHandle));
}

/**
 * Normalizes profile `bio`: NFKC, canonicalizes `\r\n`/`\r` line breaks to `\n`, and trims leading/trailing whitespace.
 */
export function normalizeBio(rawBio: string): string {
  return rawBio.normalize('NFKC').replace(/\r\n?/g, '\n').trim();
}

/**
 * Normalizes search query: NFKC, strips control/Bidi chars, trims, and removes a leading `@` if present.
 */
export function normalizeSearchQuery(rawQuery: string): string {
  const cleaned = rawQuery
    .normalize('NFKC')
    .replace(new RegExp(UNSAFE_SINGLE_LINE_CHARS_REGEX.source, 'g'), '')
    .trim();
  const withoutLeadingAt = cleaned.startsWith('@') ? cleaned.slice(1).trim() : cleaned;
  return withoutLeadingAt;
}

/**
 * Escapes SQL `LIKE`/`ILIKE` wildcards (`\`, `%`, `_`) to prevent wildcard injection / DoS.
 */
export function escapeSqlLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
