import { NextResponse, type NextRequest } from 'next/server';

import { extractSentryIngestOrigin } from '@/core/monitoring/sentry-scrub';
import { getCookieNames } from '@/core/security/cookies';
import { buildSecurityHeaders, generateCspNonce } from '@/core/security/headers';
import { AUTH_CACHE_CONTROL_HEADER } from '@/core/security/http-response';
import { sanitizeRedirectPath } from '@/lib/auth-client';

function isHttpsRequest(request: NextRequest): boolean {
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  if (forwardedProto) {
    return forwardedProto.toLowerCase() === 'https';
  }
  if (request.nextUrl.protocol === 'https:') {
    return true;
  }
  return process.env.APP_URL?.startsWith('https://') ?? false;
}

function isScienceMuseumRoute(pathname: string): boolean {
  return pathname === '/science_museum' || pathname.startsWith('/science_museum/');
}

function isProtectedAppRoute(pathname: string): boolean {
  return (
    pathname === '/settings' ||
    pathname.startsWith('/settings/') ||
    pathname === '/profile' ||
    pathname.startsWith('/profile/') ||
    pathname === '/u' ||
    pathname.startsWith('/u/') ||
    pathname === '/messages' ||
    pathname.startsWith('/messages/') ||
    pathname === '/diary' ||
    pathname.startsWith('/diary/') ||
    isScienceMuseumRoute(pathname)
  );
}

function isNoStoreApiRoute(pathname: string): boolean {
  return (
    pathname === '/api/v1/auth' ||
    pathname.startsWith('/api/v1/auth/') ||
    pathname === '/api/v1/users' ||
    pathname.startsWith('/api/v1/users/') ||
    pathname === '/api/v1/social' ||
    pathname.startsWith('/api/v1/social/') ||
    pathname === '/api/v1/notifications' ||
    pathname.startsWith('/api/v1/notifications/') ||
    pathname === '/api/v1/realtime' ||
    pathname.startsWith('/api/v1/realtime/') ||
    pathname === '/api/v1/presence' ||
    pathname.startsWith('/api/v1/presence/') ||
    pathname === '/api/v1/e2ee' ||
    pathname.startsWith('/api/v1/e2ee/') ||
    pathname === '/api/v1/conversations' ||
    pathname.startsWith('/api/v1/conversations/') ||
    pathname === '/api/v1/messages' ||
    pathname.startsWith('/api/v1/messages/') ||
    pathname === '/api/v1/calls' ||
    pathname.startsWith('/api/v1/calls/') ||
    pathname === '/api/v1/games' ||
    pathname.startsWith('/api/v1/games/') ||
    pathname === '/api/v1/diary' ||
    pathname.startsWith('/api/v1/diary/') ||
    pathname === '/api/v1/media/local/chat' ||
    pathname.startsWith('/api/v1/media/local/chat/') ||
    pathname === '/api/v1/media/local/diary' ||
    pathname.startsWith('/api/v1/media/local/diary/') ||
    pathname === '/api/schedules' ||
    pathname.startsWith('/api/schedules/')
  );
}

function isAblyRealtimeEnabledInEnv(): boolean {
  const configured = process.env.REALTIME_PROVIDER?.trim();
  if (configured === 'ably') {
    return true;
  }
  if (configured === 'local') {
    return false;
  }
  return process.env.NODE_ENV !== 'test' && Boolean(process.env.ABLY_API_KEY?.trim());
}

function isVercelBlobStorageEnabledInEnv(): boolean {
  const configured = process.env.STORAGE_PROVIDER?.trim();
  if (configured === 'vercel_blob') {
    return true;
  }
  if (configured === 'local') {
    return false;
  }
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

function isSensitiveTokenPageRoute(pathname: string): boolean {
  return pathname === '/reset-password' || pathname.startsWith('/reset-password/');
}

/**
 * Next.js 16 Proxy (replaces deprecated `middleware.ts`):
 * - Generates a unique per-request CSP nonce and forwards it via the `x-nonce` header for SSR.
 * - Attaches all Security Headers (CSP, X-Content-Type-Options, X-Frame-Options,
 *   Referrer-Policy, Permissions-Policy, and HSTS on Production HTTPS).
 * - Forces `Referrer-Policy: no-referrer` + `Cache-Control: no-store` on `/reset-password` to prevent token leakage via Referer/cache.
 * - Defensively sets `Cache-Control: no-store, max-age=0` on all `/api/v1/auth/*`, `/api/v1/users/*`, and protected routes.
 * - Guards `/settings/*` and `/u/*`: redirects to `/login?next=...` (sanitized against Open Redirect)
 *   when neither the Access Token nor Refresh Token cookie is present.
 */
export function proxy(request: NextRequest): NextResponse {
  const pathname = request.nextUrl.pathname;
  const isProduction = process.env.NODE_ENV === 'production';
  const isHttps = isHttpsRequest(request);
  const isApiRoute = pathname.startsWith('/api/');
  const isAuthApiRoute = isNoStoreApiRoute(pathname);
  const isProtectedRoute = isProtectedAppRoute(pathname);
  const isSensitiveTokenPage = isSensitiveTokenPageRoute(pathname);

  const nonce = generateCspNonce();
  const securityHeaders = buildSecurityHeaders({
    nonce,
    isProduction,
    isHttps,
    isApiRoute,
    isAuthApiRoute,
    isSensitiveTokenPage,
    sentryDsnOrigin: extractSentryIngestOrigin(process.env.NEXT_PUBLIC_SENTRY_DSN),
    allowAblyRealtime: isAblyRealtimeEnabledInEnv(),
    allowVercelBlob: isVercelBlobStorageEnabledInEnv(),
    allowWasm: isScienceMuseumRoute(pathname),
  });

  // Strictly sanitize the current path against Open Redirect before embedding in `?next=` or internal headers.
  const safeCurrentPath = sanitizeRedirectPath(`${pathname}${request.nextUrl.search}`, '/');

  if (isProtectedRoute) {
    const cookieNames = getCookieNames(isProduction);
    const hasAccessCookie = Boolean(request.cookies.get(cookieNames.accessToken)?.value);
    const hasRefreshCookie = Boolean(request.cookies.get(cookieNames.refreshToken)?.value);

    if (!hasAccessCookie && !hasRefreshCookie) {
      const loginUrl = new URL('/login', request.url);
      if (safeCurrentPath !== '/') {
        loginUrl.searchParams.set('next', safeCurrentPath);
      }

      const redirectResponse = NextResponse.redirect(loginUrl, 307);
      for (const [headerName, headerValue] of Object.entries(securityHeaders)) {
        redirectResponse.headers.set(headerName, headerValue);
      }
      redirectResponse.headers.set('Cache-Control', AUTH_CACHE_CONTROL_HEADER);
      redirectResponse.headers.set('Pragma', 'no-cache');
      return redirectResponse;
    }
  }

  const requestHeaders = new Headers(request.headers);
  if (!isApiRoute) {
    // Next.js extracts the nonce from the request's Content-Security-Policy header to attach it automatically to framework scripts.
    requestHeaders.set('x-nonce', nonce);
    requestHeaders.set('x-tomato-pathname', safeCurrentPath);
    requestHeaders.set('Content-Security-Policy', securityHeaders['Content-Security-Policy'] ?? '');
  }

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  for (const [headerName, headerValue] of Object.entries(securityHeaders)) {
    response.headers.set(headerName, headerValue);
  }

  if (isProtectedRoute) {
    response.headers.set('Cache-Control', AUTH_CACHE_CONTROL_HEADER);
    response.headers.set('Pragma', 'no-cache');
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Applies to all pages and API routes, skipping static assets that do not need proxy handling.
     */
    '/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|images/|science-museum/|sitemap.xml|robots.txt).*)',
  ],
};
