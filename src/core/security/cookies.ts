import 'server-only';

import type { NextResponse } from 'next/server';

export const ACCESS_TOKEN_COOKIE_MAX_AGE_SECONDS = 15 * 60;
export const REFRESH_TOKEN_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
export const CSRF_TOKEN_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
export const PASSWORD_CHANGE_TICKET_COOKIE_MAX_AGE_SECONDS = 10 * 60;

export interface TomatoCookieNames {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly csrfToken: string;
}

export interface CookieSecurityAttributes {
  readonly httpOnly: boolean;
  readonly sameSite: 'lax';
  readonly path: '/';
  readonly secure: boolean;
  readonly maxAge: number;
}

export function isProductionCookieEnv(nodeEnv: string | undefined = process.env.NODE_ENV): boolean {
  return nodeEnv === 'production';
}

/**
 * Uses the `__Host-` prefix on Production HTTPS to prevent subdomain cookie tossing.
 * Automatically omits the prefix on Local HTTP (`development`/`test`) so browsers do not reject the cookies.
 */
export function getCookieNames(isProduction = isProductionCookieEnv()): TomatoCookieNames {
  const prefix = isProduction ? '__Host-' : '';
  return {
    accessToken: `${prefix}tomato_at`,
    refreshToken: `${prefix}tomato_rt`,
    csrfToken: `${prefix}tomato_csrf`,
  };
}

/**
 * Name of the short-lived (10-minute) `HttpOnly` cookie carrying the Step 1 -> Step 2 password-change verification ticket.
 * Always uses `Path=/` to satisfy `__Host-` cookie prefix requirements on Production HTTPS.
 */
export function getPasswordChangeTicketCookieName(isProduction = isProductionCookieEnv()): string {
  return `${isProduction ? '__Host-' : ''}tomato_pwd_ticket`;
}

/**
 * Standard cookie attributes for Access and Refresh Tokens.
 * Never set the `domain` attribute because the `__Host-` prefix specification forbids `Domain`.
 */
export function buildAuthCookieOptions(
  maxAgeSeconds: number,
  isProduction = isProductionCookieEnv(),
): CookieSecurityAttributes {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: isProduction,
    maxAge: maxAgeSeconds,
  };
}

/**
 * Double-Submit CSRF cookie; requires `httpOnly: false`
 * so the same-origin frontend can read it and echo it back in the `X-CSRF-Token` header.
 */
export function buildCsrfCookieOptions(
  maxAgeSeconds = CSRF_TOKEN_COOKIE_MAX_AGE_SECONDS,
  isProduction = isProductionCookieEnv(),
): CookieSecurityAttributes {
  return {
    httpOnly: false,
    sameSite: 'lax',
    path: '/',
    secure: isProduction,
    maxAge: maxAgeSeconds,
  };
}

export interface SetAuthCookiesInput {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly csrfToken?: string;
}

export interface SetAuthCookiesOptions {
  readonly isProduction?: boolean;
  readonly accessTokenMaxAgeSeconds?: number;
  readonly refreshTokenMaxAgeSeconds?: number;
  readonly csrfTokenMaxAgeSeconds?: number;
}

export function setAuthCookies(
  response: NextResponse,
  tokens: SetAuthCookiesInput,
  options: SetAuthCookiesOptions = {},
): void {
  const isProduction = options.isProduction ?? isProductionCookieEnv();
  const names = getCookieNames(isProduction);

  response.cookies.set(
    names.accessToken,
    tokens.accessToken,
    buildAuthCookieOptions(
      options.accessTokenMaxAgeSeconds ?? ACCESS_TOKEN_COOKIE_MAX_AGE_SECONDS,
      isProduction,
    ),
  );

  response.cookies.set(
    names.refreshToken,
    tokens.refreshToken,
    buildAuthCookieOptions(
      options.refreshTokenMaxAgeSeconds ?? REFRESH_TOKEN_COOKIE_MAX_AGE_SECONDS,
      isProduction,
    ),
  );

  if (tokens.csrfToken) {
    response.cookies.set(
      names.csrfToken,
      tokens.csrfToken,
      buildCsrfCookieOptions(
        options.csrfTokenMaxAgeSeconds ?? CSRF_TOKEN_COOKIE_MAX_AGE_SECONDS,
        isProduction,
      ),
    );
  }
}

export function setCsrfCookie(
  response: NextResponse,
  csrfToken: string,
  options: { readonly isProduction?: boolean; readonly maxAgeSeconds?: number } = {},
): void {
  const isProduction = options.isProduction ?? isProductionCookieEnv();
  const names = getCookieNames(isProduction);

  response.cookies.set(
    names.csrfToken,
    csrfToken,
    buildCsrfCookieOptions(
      options.maxAgeSeconds ?? CSRF_TOKEN_COOKIE_MAX_AGE_SECONDS,
      isProduction,
    ),
  );
}

export function setPasswordChangeTicketCookie(
  response: NextResponse,
  rawTicket: string,
  options: { readonly isProduction?: boolean; readonly maxAgeSeconds?: number } = {},
): void {
  const isProduction = options.isProduction ?? isProductionCookieEnv();
  const cookieName = getPasswordChangeTicketCookieName(isProduction);
  response.cookies.set(
    cookieName,
    rawTicket,
    buildAuthCookieOptions(
      options.maxAgeSeconds ?? PASSWORD_CHANGE_TICKET_COOKIE_MAX_AGE_SECONDS,
      isProduction,
    ),
  );
}

export function clearPasswordChangeTicketCookie(
  response: NextResponse,
  options: { readonly isProduction?: boolean } = {},
): void {
  const isProduction = options.isProduction ?? isProductionCookieEnv();
  const cookieName = getPasswordChangeTicketCookieName(isProduction);
  response.cookies.set(cookieName, '', buildAuthCookieOptions(0, isProduction));
}

export function clearAuthCookies(
  response: NextResponse,
  options: { readonly isProduction?: boolean; readonly clearCsrf?: boolean } = {},
): void {
  const isProduction = options.isProduction ?? isProductionCookieEnv();
  const names = getCookieNames(isProduction);

  response.cookies.set(names.accessToken, '', buildAuthCookieOptions(0, isProduction));
  response.cookies.set(names.refreshToken, '', buildAuthCookieOptions(0, isProduction));
  clearPasswordChangeTicketCookie(response, { isProduction });

  if (options.clearCsrf) {
    response.cookies.set(names.csrfToken, '', buildCsrfCookieOptions(0, isProduction));
  }
}

/**
 * Parses the raw `Cookie` header per RFC 6265 so behavior is identical across standard `Request` and `NextRequest`.
 */
export function parseCookieHeader(cookieHeader: string | null): Map<string, string> {
  const map = new Map<string, string>();
  if (!cookieHeader) {
    return map;
  }

  for (const part of cookieHeader.split(';')) {
    const separatorIndex = part.indexOf('=');
    if (separatorIndex <= 0) {
      continue;
    }

    const rawName = part.slice(0, separatorIndex).trim();
    const rawValue = part.slice(separatorIndex + 1).trim();
    if (!rawName) {
      continue;
    }

    try {
      map.set(rawName, decodeURIComponent(rawValue));
    } catch {
      map.set(rawName, rawValue);
    }
  }

  return map;
}

export function getCookieFromRequest(request: Request, cookieName: string): string | null {
  const cookies = parseCookieHeader(request.headers.get('cookie'));
  return cookies.get(cookieName) ?? null;
}

export interface ParsedAuthCookies {
  readonly accessToken: string | null;
  readonly refreshToken: string | null;
  readonly csrfToken: string | null;
}

/**
 * Synchronously reads all 3 session cookies (`accessToken`, `refreshToken`, `csrfToken`) using
 * environment-appropriate names (`__Host-` on Production HTTPS, unprefixed on Local HTTP).
 */
export function getAuthCookiesFromRequest(
  request: Request,
  isProduction = isProductionCookieEnv(),
): ParsedAuthCookies {
  const names = getCookieNames(isProduction);
  const cookies = parseCookieHeader(request.headers.get('cookie'));

  return {
    accessToken: cookies.get(names.accessToken) ?? null,
    refreshToken: cookies.get(names.refreshToken) ?? null,
    csrfToken: cookies.get(names.csrfToken) ?? null,
  };
}

export function getPasswordChangeTicketFromRequest(
  request: Request,
  isProduction = isProductionCookieEnv(),
): string | null {
  return getCookieFromRequest(request, getPasswordChangeTicketCookieName(isProduction));
}
