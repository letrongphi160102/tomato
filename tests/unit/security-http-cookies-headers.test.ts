import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  clearAuthCookies,
  clearPasswordChangeTicketCookie,
  getCookieNames,
  getPasswordChangeTicketCookieName,
  setAuthCookies,
  setPasswordChangeTicketCookie,
} from '@/core/security/cookies';
import {
  HSTS_HEADER_VALUE,
  buildContentSecurityPolicy,
  buildSecurityHeaders,
  generateCspNonce,
} from '@/core/security/headers';
import {
  AUTH_CACHE_CONTROL_HEADER,
  createAuthJsonResponse,
  createErrorResponse,
  formatZodErrorDetails,
} from '@/core/security/http-response';
import { proxy } from '@/proxy';

describe('Security Headers, Cookies & HTTP Error Response', () => {
  it('CSP production dùng nonce chặt chẽ, không có unsafe-eval, bật HSTS khi HTTPS và tắt khi HTTP local', () => {
    const nonce = generateCspNonce();
    expect(nonce.length).toBeGreaterThanOrEqual(20);

    const prodHttpsHeaders = buildSecurityHeaders({
      nonce,
      isProduction: true,
      isHttps: true,
      isApiRoute: false,
      isAuthApiRoute: false,
    });

    expect(prodHttpsHeaders['Content-Security-Policy']).toContain(`'nonce-${nonce}'`);
    expect(prodHttpsHeaders['Content-Security-Policy']).not.toContain("'unsafe-eval'");
    expect(prodHttpsHeaders['Content-Security-Policy']).toContain("frame-ancestors 'none'");
    expect(prodHttpsHeaders['Content-Security-Policy']).toContain('upgrade-insecure-requests');
    expect(prodHttpsHeaders['Strict-Transport-Security']).toBe(HSTS_HEADER_VALUE);
    expect(prodHttpsHeaders['X-Content-Type-Options']).toBe('nosniff');
    expect(prodHttpsHeaders['X-Frame-Options']).toBe('DENY');
    expect(prodHttpsHeaders['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(prodHttpsHeaders['Permissions-Policy']).toBe(
      'camera=(self), microphone=(self), geolocation=()',
    );

    const devHttpHeaders = buildSecurityHeaders({
      nonce,
      isProduction: false,
      isHttps: false,
      isApiRoute: false,
      isAuthApiRoute: false,
    });

    expect(devHttpHeaders['Strict-Transport-Security']).toBeUndefined();
    expect(devHttpHeaders['Content-Security-Policy']).not.toContain('upgrade-insecure-requests');

    // Auth API routes always set Cache-Control: no-store, max-age=0 and a strict CSP of default-src 'none'.
    const authApiHeaders = buildSecurityHeaders({
      nonce,
      isProduction: true,
      isHttps: true,
      isApiRoute: true,
      isAuthApiRoute: true,
    });
    expect(authApiHeaders['Cache-Control']).toBe(AUTH_CACHE_CONTROL_HEADER);
    expect(authApiHeaders['Content-Security-Policy']).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    );
  });

  it('proxy() gắn Security Headers + x-nonce cho trang và gắn Cache-Control: no-store cho /api/v1/auth/*', () => {
    const pageReq = new NextRequest('http://localhost:3000/login');
    const pageRes = proxy(pageReq);

    expect(pageRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(pageRes.headers.get('X-Frame-Options')).toBe('DENY');
    expect(pageRes.headers.get('Content-Security-Policy')).toContain("'nonce-");

    const authApiReq = new NextRequest('http://localhost:3000/api/v1/auth/me');
    const authApiRes = proxy(authApiReq);
    expect(authApiRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
  });

  it('Cookie helper dùng prefix __Host- ở production và bỏ prefix ở dev/test, gắn HttpOnly/SameSite/Secure đúng chuẩn', () => {
    expect(getCookieNames(true)).toEqual({
      accessToken: '__Host-tomato_at',
      refreshToken: '__Host-tomato_rt',
      csrfToken: '__Host-tomato_csrf',
    });

    expect(getCookieNames(false)).toEqual({
      accessToken: 'tomato_at',
      refreshToken: 'tomato_rt',
      csrfToken: 'tomato_csrf',
    });

    const prodRes = createAuthJsonResponse({ ok: true });
    setAuthCookies(
      prodRes,
      {
        accessToken: 'synthetic-at',
        refreshToken: 'synthetic-rt',
        csrfToken: 'synthetic-csrf-token-value-at-least-32-chars',
      },
      { isProduction: true },
    );

    const setCookies = prodRes.headers.getSetCookie();
    expect(
      setCookies.some(
        (c) =>
          c.startsWith('__Host-tomato_at=') &&
          c.includes('HttpOnly') &&
          c.includes('Secure') &&
          c.includes('SameSite=lax'),
      ),
    ).toBe(true);
    expect(
      setCookies.some(
        (c) => c.startsWith('__Host-tomato_rt=') && c.includes('HttpOnly') && c.includes('Secure'),
      ),
    ).toBe(true);
    expect(
      setCookies.some(
        (c) =>
          c.startsWith('__Host-tomato_csrf=') && !c.includes('HttpOnly') && c.includes('Secure'),
      ),
    ).toBe(true);
    expect(setCookies.every((c) => !c.includes('Domain='))).toBe(true);

    const clearedRes = createAuthJsonResponse({ ok: true });
    clearAuthCookies(clearedRes, { isProduction: true, clearCsrf: true });
    const clearedHeaders = clearedRes.headers.getSetCookie();
    expect(clearedHeaders.every((c) => c.includes('Max-Age=0'))).toBe(true);
    expect(clearedHeaders.some((c) => c.startsWith('__Host-tomato_pwd_ticket='))).toBe(true);

    // Password-change Step 1 ticket cookie: HttpOnly, Path=/, SameSite=Lax, Max-Age=600, with __Host- prefix in prod.
    expect(getPasswordChangeTicketCookieName(true)).toBe('__Host-tomato_pwd_ticket');
    expect(getPasswordChangeTicketCookieName(false)).toBe('tomato_pwd_ticket');

    const ticketRes = createAuthJsonResponse({ verified: true });
    setPasswordChangeTicketCookie(ticketRes, 'synthetic-ticket-value-at-least-32-chars', {
      isProduction: true,
    });
    const ticketCookies = ticketRes.headers.getSetCookie();
    expect(
      ticketCookies.some(
        (c) =>
          c.startsWith('__Host-tomato_pwd_ticket=') &&
          c.includes('HttpOnly') &&
          c.includes('Secure') &&
          c.includes('SameSite=lax') &&
          c.includes('Max-Age=600') &&
          !c.includes('Domain='),
      ),
    ).toBe(true);

    const clearTicketRes = createAuthJsonResponse({ ok: true });
    clearPasswordChangeTicketCookie(clearTicketRes, { isProduction: true });
    expect(
      clearTicketRes.headers
        .getSetCookie()
        .some((c) => c.startsWith('__Host-tomato_pwd_ticket=') && c.includes('Max-Age=0')),
    ).toBe(true);
  });

  it('createErrorResponse trả đúng cấu trúc { error: { code, message, details } }, Cache-Control: no-store và Retry-After', async () => {
    const schema = z.object({ password: z.string().min(12, 'Tối thiểu 12 ký tự') });
    const parsed = schema.safeParse({ password: 'short' });
    expect(parsed.success).toBe(false);

    const details = parsed.success ? [] : formatZodErrorDetails(parsed.error);
    const res = createErrorResponse({
      status: 429,
      code: 'RATE_LIMITED',
      message: 'Quá nhiều yêu cầu, vui lòng thử lại sau.',
      details,
      retryAfterSeconds: 42,
    });

    expect(res.status).toBe(429);
    expect(res.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
    expect(res.headers.get('Retry-After')).toBe('42');

    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toEqual({
      error: {
        code: 'RATE_LIMITED',
        message: 'Quá nhiều yêu cầu, vui lòng thử lại sau.',
        details: [{ field: 'password', message: 'Tối thiểu 12 ký tự' }],
      },
    });
  });

  it('buildContentSecurityPolicy không bao giờ chứa unsafe-eval khi isProduction=true', () => {
    const csp = buildContentSecurityPolicy({
      nonce: 'abc123nonce',
      isProduction: true,
      isHttps: false,
      isApiRoute: false,
    });
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toContain('upgrade-insecure-requests');
  });

  it('trang /reset-password (isSensitiveTokenPage) ép Referrer-Policy: no-referrer và Cache-Control: no-store', () => {
    const headers = buildSecurityHeaders({
      nonce: generateCspNonce(),
      isProduction: true,
      isHttps: true,
      isApiRoute: false,
      isAuthApiRoute: false,
      isSensitiveTokenPage: true,
    });
    expect(headers['Referrer-Policy']).toBe('no-referrer');
    expect(headers['Cache-Control']).toBe(AUTH_CACHE_CONTROL_HEADER);
    expect(headers['Pragma']).toBe('no-cache');

    const resetReq = new NextRequest('http://localhost:3000/reset-password?token=sensitive-token');
    const resetRes = proxy(resetReq);
    expect(resetRes.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(resetRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
    expect(resetRes.headers.get('Pragma')).toBe('no-cache');
  });

  it('M5: CSP connect-src chỉ cho phép đúng origin HTTPS của Sentry DSN khi được cấu hình', () => {
    const withSentry = buildContentSecurityPolicy({
      nonce: 'nonce-m5',
      isProduction: true,
      isHttps: true,
      isApiRoute: false,
      sentryDsnOrigin: 'https://publickey@o123456.ingest.us.sentry.io/999',
    });
    expect(withSentry).toContain(
      "connect-src 'self' https://challenges.cloudflare.com https://o123456.ingest.us.sentry.io",
    );
    // Never allow wildcards or leak the DSN public key in the CSP header.
    expect(withSentry).not.toContain('publickey');
    expect(withSentry).not.toContain('https: ');

    const withInsecureDsn = buildContentSecurityPolicy({
      nonce: 'nonce-m5',
      isProduction: true,
      isHttps: true,
      isApiRoute: false,
      sentryDsnOrigin: 'http://insecure.sentry.local/1',
    });
    expect(withInsecureDsn).toContain("connect-src 'self' https://challenges.cloudflare.com;");
  });

  it('M6: CSP tách chặt style-src-elem (nonce) với style-src-attr, giữ script-src sạch và img-src cho phép blob + Vercel Blob', () => {
    const nonce = 'nonce-m6';
    const csp = buildContentSecurityPolicy({
      nonce,
      isProduction: true,
      isHttps: true,
      isApiRoute: false,
    });

    // 1. script-src must never include 'unsafe-inline' or 'unsafe-eval'.
    const scriptDirective = csp
      .split('; ')
      .find((directive) => directive.startsWith('script-src '));
    expect(scriptDirective).toBe(
      `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com https://www.youtube.com https://s.ytimg.com`,
    );
    expect(scriptDirective).not.toContain("'unsafe-inline'");
    expect(scriptDirective).not.toContain("'unsafe-eval'");

    // 2. Lock style-src & style-src-elem to nonce/'self'; only allow style-src-attr for dynamic inline attributes (pan/zoom).
    expect(csp).toContain(`style-src 'self' 'nonce-${nonce}' https://challenges.cloudflare.com`);
    expect(csp).toContain(
      `style-src-elem 'self' 'nonce-${nonce}' https://challenges.cloudflare.com`,
    );
    expect(csp).toContain("style-src-attr 'unsafe-inline'");

    // 3. Keep blob: in img-src (for local crop previews) and allow only the Vercel Blob avatar domain.
    expect(csp).toContain("img-src 'self' data: blob: https://*.public.blob.vercel-storage.com");
    expect(csp).not.toContain('img-src https:');

    const usersApiReq = new NextRequest('http://localhost:3000/api/v1/users/search?q=alice');
    const usersApiRes = proxy(usersApiReq);
    expect(usersApiRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
  });

  it('M8: CSP connect-src chỉ mở đúng các origin Ably chính thức khi allowAblyRealtime=true', () => {
    const withAbly = buildContentSecurityPolicy({
      nonce: 'nonce-m8',
      isProduction: true,
      isHttps: true,
      isApiRoute: false,
      allowAblyRealtime: true,
    });
    expect(withAbly).toContain('https://*.ably.io');
    expect(withAbly).toContain('wss://*.ably.io');
    expect(withAbly).toContain('https://*.ably-realtime.com');
    expect(withAbly).toContain('wss://*.ably-realtime.com');
    expect(withAbly).not.toContain('unsafe-eval');

    const withoutAbly = buildContentSecurityPolicy({
      nonce: 'nonce-m8',
      isProduction: true,
      isHttps: true,
      isApiRoute: false,
      allowAblyRealtime: false,
    });
    expect(withoutAbly).not.toContain('ably.io');
  });

  it('M11-M12: Permissions-Policy mở camera=(self) & microphone=(self), CSP có media-src blob:, allowVercelBlob mở đủ 4 origin và /api/v1/calls/* trả Cache-Control: no-store', () => {
    const defaultHeaders = buildSecurityHeaders({
      nonce: 'nonce-m11',
      isProduction: true,
      isHttps: true,
      isApiRoute: false,
      isAuthApiRoute: false,
    });
    expect(defaultHeaders['Permissions-Policy']).toBe(
      'camera=(self), microphone=(self), geolocation=()',
    );
    const defaultCsp = defaultHeaders['Content-Security-Policy'] ?? '';
    expect(defaultCsp).toContain("media-src 'self' blob:");
    const defaultConnectDirective = defaultCsp
      .split('; ')
      .find((d) => d.startsWith('connect-src '));
    expect(defaultConnectDirective).not.toContain('blob.vercel-storage.com');
    expect(defaultConnectDirective).not.toContain('https://vercel.com');

    const withBlob = buildContentSecurityPolicy({
      nonce: 'nonce-m11',
      isProduction: true,
      isHttps: true,
      isApiRoute: false,
      allowVercelBlob: true,
    });
    expect(withBlob).toContain("media-src 'self' blob:");
    expect(withBlob).toContain('https://vercel.com');
    expect(withBlob).toContain('https://blob.vercel-storage.com');
    expect(withBlob).toContain('https://*.blob.vercel-storage.com');
    expect(withBlob).toContain('https://*.public.blob.vercel-storage.com');
    expect(withBlob).not.toContain('unsafe-eval');

    const withoutBlob = buildContentSecurityPolicy({
      nonce: 'nonce-m11',
      isProduction: true,
      isHttps: true,
      isApiRoute: false,
      allowVercelBlob: false,
    });
    const connectDirective = withoutBlob.split('; ').find((d) => d.startsWith('connect-src '));
    expect(connectDirective).not.toContain('blob.vercel-storage.com');
    expect(connectDirective).not.toContain('https://vercel.com');

    const localChatUploadReq = new NextRequest(
      'http://localhost:3000/api/v1/media/local/chat/11111111-1111-4111-8111-111111111111',
    );
    const localChatUploadRes = proxy(localChatUploadReq);
    expect(localChatUploadRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);

    const callsIceReq = new NextRequest('http://localhost:3000/api/v1/calls/ice-servers');
    const callsIceRes = proxy(callsIceReq);
    expect(callsIceRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
  });

  it('Diary: CSP mở worker-src self/blob cho Web Worker xử lý ảnh, bảo vệ /diary và no-store cho /api/v1/diary/*, /api/v1/media/local/diary/*, /api/schedules/*', () => {
    const pageCsp = buildContentSecurityPolicy({
      nonce: 'nonce-diary',
      isProduction: true,
      isHttps: true,
      isApiRoute: false,
    });
    expect(pageCsp).toContain("worker-src 'self' blob:");

    const apiCsp = buildContentSecurityPolicy({
      nonce: 'nonce-diary',
      isProduction: true,
      isHttps: true,
      isApiRoute: true,
    });
    expect(apiCsp).toBe("default-src 'none'; frame-ancestors 'none'");

    const unauthDiaryRes = proxy(new NextRequest('http://localhost:3000/diary'));
    expect(unauthDiaryRes.status).toBe(307);
    expect(unauthDiaryRes.headers.get('location')).toBe(
      'http://localhost:3000/login?next=%2Fdiary',
    );
    expect(unauthDiaryRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);

    for (const apiPath of [
      '/api/v1/diary/today',
      '/api/v1/media/local/diary/11111111-1111-4111-8111-111111111111',
      '/api/schedules/diary-cleanup',
    ]) {
      const res = proxy(new NextRequest(`http://localhost:3000${apiPath}`));
      expect(res.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
    }
  });

  it("V4-MS-01: chỉ cấp 'wasm-unsafe-eval' cục bộ cho /science_museum/** và giữ production tuyệt đối không có 'unsafe-eval'", () => {
    const extractScriptTokens = (csp: string | null | undefined): string[] => {
      const directive = (csp ?? '').split('; ').find((entry) => entry.startsWith('script-src '));
      return directive ? directive.split(/\s+/) : [];
    };
    const extractConnectTokens = (csp: string | null | undefined): string[] => {
      const directive = (csp ?? '').split('; ').find((entry) => entry.startsWith('connect-src '));
      return directive ? directive.split(/\s+/) : [];
    };

    // 1. Default & allowWasm=false omit 'wasm-unsafe-eval' and connect-src blob: in both production and dev.
    const prodDefaultCsp = buildContentSecurityPolicy({
      nonce: 'nonce-v4-default',
      isProduction: true,
      isHttps: true,
      isApiRoute: false,
    });
    const prodDefaultTokens = extractScriptTokens(prodDefaultCsp);
    expect(prodDefaultTokens).not.toContain("'wasm-unsafe-eval'");
    expect(prodDefaultTokens).not.toContain("'unsafe-eval'");
    expect(extractConnectTokens(prodDefaultCsp)).not.toContain('blob:');

    const prodExplicitFalseCsp = buildContentSecurityPolicy({
      nonce: 'nonce-v4-false',
      isProduction: true,
      isHttps: true,
      isApiRoute: false,
      allowWasm: false,
    });
    const prodExplicitFalseTokens = extractScriptTokens(prodExplicitFalseCsp);
    expect(prodExplicitFalseTokens).not.toContain("'wasm-unsafe-eval'");
    expect(prodExplicitFalseTokens).not.toContain("'unsafe-eval'");
    expect(extractConnectTokens(prodExplicitFalseCsp)).not.toContain('blob:');

    // 2. allowWasm=true in production enables 'wasm-unsafe-eval' + connect-src blob: while still forbidding 'unsafe-eval'.
    const prodWasmCsp = buildContentSecurityPolicy({
      nonce: 'nonce-v4-prod',
      isProduction: true,
      isHttps: true,
      isApiRoute: false,
      allowWasm: true,
    });
    const prodWasmTokens = extractScriptTokens(prodWasmCsp);
    expect(prodWasmTokens).toContain("'self'");
    expect(prodWasmTokens).toContain("'nonce-nonce-v4-prod'");
    expect(prodWasmTokens).toContain("'strict-dynamic'");
    expect(prodWasmTokens).toContain("'wasm-unsafe-eval'");
    expect(prodWasmTokens).not.toContain("'unsafe-eval'");
    expect(extractConnectTokens(prodWasmCsp)).toContain('blob:');

    // 3. allowWasm=true in development includes 'wasm-unsafe-eval' and connect-src blob: alongside dev eval.
    const devWasmCsp = buildContentSecurityPolicy({
      nonce: 'nonce-v4-dev',
      isProduction: false,
      isHttps: false,
      isApiRoute: false,
      allowWasm: true,
    });
    const devWasmTokens = extractScriptTokens(devWasmCsp);
    expect(devWasmTokens).toContain("'wasm-unsafe-eval'");
    expect(devWasmTokens).toContain("'unsafe-eval'");
    expect(extractConnectTokens(devWasmCsp)).toContain('blob:');

    // 4. API routes always stay locked to default-src 'none' regardless of allowWasm.
    expect(
      buildContentSecurityPolicy({
        nonce: 'nonce-v4-api',
        isProduction: true,
        isHttps: true,
        isApiRoute: true,
        allowWasm: true,
      }),
    ).toBe("default-src 'none'; frame-ancestors 'none'");

    // 5. proxy() grants 'wasm-unsafe-eval' + connect-src blob: exclusively to /science_museum and /science_museum/*
    //    (tested on authenticated pass-through requests) and denies all other & lookalike routes.
    const authHeaders = { cookie: 'tomato_at=synthetic-at' };

    for (const museumPath of ['/science_museum', '/science_museum/human']) {
      const res = proxy(
        new NextRequest(`http://localhost:3000${museumPath}`, { headers: authHeaders }),
      );
      expect(res.status).toBe(200);
      const csp = res.headers.get('Content-Security-Policy');
      const tokens = extractScriptTokens(csp);
      expect(tokens, `Expected 'wasm-unsafe-eval' on ${museumPath}`).toContain(
        "'wasm-unsafe-eval'",
      );
      expect(extractConnectTokens(csp), `Expected connect-src blob: on ${museumPath}`).toContain(
        'blob:',
      );
    }

    for (const nonMuseumPath of [
      '/login',
      '/messages',
      '/settings',
      '/science_museum_fake',
      '/science_museum-preview',
      '/api/v1/auth/me',
    ]) {
      const res = proxy(
        new NextRequest(`http://localhost:3000${nonMuseumPath}`, { headers: authHeaders }),
      );
      const csp = res.headers.get('Content-Security-Policy');
      const tokens = extractScriptTokens(csp);
      expect(tokens, `Unexpected 'wasm-unsafe-eval' on ${nonMuseumPath}`).not.toContain(
        "'wasm-unsafe-eval'",
      );
      expect(
        extractConnectTokens(csp),
        `Unexpected connect-src blob: on ${nonMuseumPath}`,
      ).not.toContain('blob:');
    }
  });
});
