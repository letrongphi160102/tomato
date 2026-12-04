import { cleanupDiaryClientOnLogout } from '@/lib/diary/diary-draft-store';

const CSRF_COOKIE_NAMES = ['__Host-tomato_csrf', 'tomato_csrf'] as const;
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/;

/** Server-side JWT Access Token lifetime (15 minutes). */
export const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000;
/** Proactively refresh the Access Token 90 seconds before expiry (at 13m30s) to avoid 401 noise in the Console. */
export const PROACTIVE_REFRESH_LEAD_MS = 90 * 1000;

const AUTH_FRESHNESS_STORAGE_KEY = 'tomato_auth_at_freshness_v1';
const AUTH_REFRESH_LOCK_NAME = 'tomato:auth:refresh';
const RECENT_CROSS_TAB_REFRESH_WINDOW_MS = 10_000;

interface StoredFreshnessState {
  readonly freshUntilMs: number;
  readonly refreshedAtMs: number;
}

let refreshInFlight: Promise<boolean> | null = null;
let memoryFreshness: StoredFreshnessState | null = null;

function readFreshnessState(): StoredFreshnessState | null {
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(AUTH_FRESHNESS_STORAGE_KEY);
      if (!raw) {
        memoryFreshness = null;
        return null;
      }
      const parsed: unknown = JSON.parse(raw);
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        typeof (parsed as Partial<StoredFreshnessState>).freshUntilMs === 'number' &&
        Number.isFinite((parsed as Partial<StoredFreshnessState>).freshUntilMs) &&
        typeof (parsed as Partial<StoredFreshnessState>).refreshedAtMs === 'number' &&
        Number.isFinite((parsed as Partial<StoredFreshnessState>).refreshedAtMs)
      ) {
        const state: StoredFreshnessState = {
          freshUntilMs: (parsed as StoredFreshnessState).freshUntilMs,
          refreshedAtMs: (parsed as StoredFreshnessState).refreshedAtMs,
        };
        memoryFreshness = state;
        return state;
      }
      return null;
    } catch {
      // Fall back to current-tab memory if localStorage is blocked by the browser.
    }
  }
  return memoryFreshness;
}

function writeFreshnessState(state: StoredFreshnessState): void {
  memoryFreshness = state;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(AUTH_FRESHNESS_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore localStorage write errors; current-tab in-memory state is still preserved.
    }
  }
}

/**
 * Record when a fresh Access Token was issued (stores only the estimated expiry timestamp, never tokens or PII).
 */
export function markAccessTokenFresh(
  ttlMs: number = ACCESS_TOKEN_TTL_MS,
  nowMs: number = Date.now(),
): void {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
    return;
  }
  const clampedTtl = Math.min(ttlMs, ACCESS_TOKEN_TTL_MS);
  writeFreshnessState({
    freshUntilMs: nowMs + clampedTtl,
    refreshedAtMs: nowMs,
  });
}

/**
 * Seed the estimated expiry timestamp from the remaining TTL passed down by SSR (immune to client-server clock skew).
 */
export function seedAccessTokenFreshness(remainingMs: number, nowMs: number = Date.now()): void {
  if (!Number.isFinite(remainingMs) || remainingMs < 0) {
    return;
  }
  const clampedRemaining = Math.min(remainingMs, ACCESS_TOKEN_TTL_MS);
  const candidateFreshUntilMs = nowMs + clampedRemaining;
  const existing = readFreshnessState();

  // If another tab refreshed the session while the SSR HTML was in flight,
  // keep the newer timestamp so we do not roll back to the stale expiry.
  if (
    existing &&
    existing.refreshedAtMs > 0 &&
    nowMs - existing.refreshedAtMs < RECENT_CROSS_TAB_REFRESH_WINDOW_MS &&
    existing.freshUntilMs > candidateFreshUntilMs
  ) {
    return;
  }

  writeFreshnessState({
    freshUntilMs: candidateFreshUntilMs,
    refreshedAtMs: existing?.refreshedAtMs ?? 0,
  });
}

/**
 * Clear the Access Token expiry timestamp on logout or when the session is revoked.
 */
export function clearAccessTokenFreshness(): void {
  memoryFreshness = null;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(AUTH_FRESHNESS_STORAGE_KEY);
    } catch {
      // Ignore errors when localStorage is inaccessible.
    }
  }
}

/**
 * Check whether the current Access Token is nearing expiry (<= `leadMs` remaining) or already past its estimated expiry.
 */
export function isAccessTokenExpiringSoon(
  leadMs: number = PROACTIVE_REFRESH_LEAD_MS,
  nowMs: number = Date.now(),
): boolean {
  const state = readFreshnessState();
  if (!state) {
    return false;
  }
  return state.freshUntilMs - nowMs <= leadMs;
}

async function withCrossTabRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.locks &&
    typeof navigator.locks.request === 'function'
  ) {
    let lockEntered = false;
    try {
      return await navigator.locks.request(AUTH_REFRESH_LOCK_NAME, async () => {
        lockEntered = true;
        return task();
      });
    } catch (error) {
      if (lockEntered) {
        throw error;
      }
    }
  }
  return task();
}

/**
 * Read the Double-Submit CSRF token from `document.cookie` in the browser.
 * Prioritizes the Production cookie name (`__Host-tomato_csrf`) before falling back to Local HTTP (`tomato_csrf`).
 */
export function getCsrfTokenFromDocumentCookie(
  rawCookie: string = typeof document !== 'undefined' ? document.cookie : '',
): string | null {
  if (!rawCookie) {
    return null;
  }

  const parsed = new Map<string, string>();
  for (const part of rawCookie.split(';')) {
    const separatorIndex = part.indexOf('=');
    if (separatorIndex <= 0) {
      continue;
    }
    const name = part.slice(0, separatorIndex).trim();
    const value = part.slice(separatorIndex + 1).trim();
    if (!name) {
      continue;
    }
    try {
      parsed.set(name, decodeURIComponent(value));
    } catch {
      parsed.set(name, value);
    }
  }

  for (const cookieName of CSRF_COOKIE_NAMES) {
    const token = parsed.get(cookieName);
    if (token && token.length > 0) {
      return token;
    }
  }

  return null;
}

/**
 * Prevent Open Redirect vulnerabilities in the `?next=` parameter:
 * accept only internal relative paths starting with a single `/` (reject `//`, `\`, and external schemes).
 */
export function sanitizeRedirectPath(rawPath: string | null | undefined, fallback = '/'): string {
  if (!rawPath) {
    return fallback;
  }

  const trimmed = rawPath.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    CONTROL_CHARS_REGEX.test(trimmed)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, 'https://tomato.local');
    if (parsed.origin !== 'https://tomato.local') {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

export interface RefreshAuthSessionOptions {
  /**
   * If another tab successfully refreshed the session at or after this timestamp (epoch ms),
   * skip calling `/refresh` again to avoid cross-tab Refresh Token Rotation collisions.
   */
  readonly skipIfRefreshedSinceMs?: number;
  /**
   * When enabled (`true`), re-checks inside the cross-tab lock whether the Access Token is already fresh;
   * returns immediately without firing a redundant request if another tab just refreshed it.
   */
  readonly onlyIfExpiringSoon?: boolean;
}

/**
 * Call `POST /api/v1/auth/refresh` guarded by an intra-tab Single-Flight lock plus cross-tab Web Locks (`navigator.locks`):
 * - Concurrent callers within the same tab or across multiple open tabs issue ONLY ONE `/refresh` request,
 *   completely preventing accidental self-triggered Refresh Token Reuse Detection.
 */
export async function refreshAuthSession(
  options: RefreshAuthSessionOptions = {},
): Promise<boolean> {
  if (options.onlyIfExpiringSoon && !isAccessTokenExpiringSoon()) {
    return true;
  }

  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = withCrossTabRefreshLock(async () => {
    const latestState = readFreshnessState();
    const nowMs = Date.now();

    if (
      options.onlyIfExpiringSoon &&
      latestState !== null &&
      latestState.freshUntilMs - nowMs > PROACTIVE_REFRESH_LEAD_MS
    ) {
      return true;
    }

    if (
      typeof options.skipIfRefreshedSinceMs === 'number' &&
      latestState !== null &&
      latestState.refreshedAtMs >= options.skipIfRefreshedSinceMs
    ) {
      return true;
    }

    const csrfToken = getCsrfTokenFromDocumentCookie();
    if (!csrfToken) {
      return false;
    }

    try {
      const response = await fetch('/api/v1/auth/refresh', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'X-CSRF-Token': csrfToken,
        },
      });
      if (response.ok) {
        markAccessTokenFresh();
        return true;
      }
      if (response.status === 401) {
        clearAccessTokenFreshness();
        void cleanupDiaryClientOnLogout();
      }
      return false;
    } catch {
      return false;
    }
  }).finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}

export interface AuthFetchOptions {
  /** Automatically call `/api/v1/auth/refresh` and retry once upon receiving a `401` (defaults to `true`). */
  readonly retryOnUnauthorized?: boolean;
  /** Proactively refresh the session before the 15-minute Access Token expires to avoid `401` round-trips (defaults to `true`). */
  readonly proactiveRefresh?: boolean;
}

/**
 * Authenticated `fetch` wrapper for all Web Client API requests:
 * - Always sends same-origin cookies (`credentials: 'same-origin'`).
 * - Automatically attaches the `X-CSRF-Token` header on state-changing methods (`POST`/`PUT`/`PATCH`/`DELETE`).
 * - Proactively refreshes the session 90 seconds before expiry via a cross-tab lock to avoid `401` console noise,
 *   while retaining a single-retry fallback on an actual `401`.
 */
export async function authFetch(
  input: string,
  init: RequestInit = {},
  options: AuthFetchOptions = {},
): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  const retryOnUnauthorized = options.retryOnUnauthorized ?? true;
  const proactiveRefresh = options.proactiveRefresh ?? true;

  let attemptedRefresh = false;
  if (retryOnUnauthorized && proactiveRefresh && isAccessTokenExpiringSoon()) {
    attemptedRefresh = true;
    await refreshAuthSession({ onlyIfExpiringSoon: true });
  }

  const buildInit = (): RequestInit => {
    const headers = new Headers(init.headers);
    if (MUTATING_METHODS.has(method) && !headers.has('X-CSRF-Token')) {
      const csrfToken = getCsrfTokenFromDocumentCookie();
      if (csrfToken) {
        headers.set('X-CSRF-Token', csrfToken);
      }
    }
    return {
      ...init,
      credentials: 'same-origin',
      headers,
    };
  };

  const requestStartedAtMs = Date.now();
  const firstResponse = await fetch(input, buildInit());
  if (firstResponse.status !== 401 || !retryOnUnauthorized || attemptedRefresh) {
    return firstResponse;
  }

  const refreshed = await refreshAuthSession({
    skipIfRefreshedSinceMs: requestStartedAtMs,
  });
  if (!refreshed) {
    return firstResponse;
  }

  return fetch(input, buildInit());
}
