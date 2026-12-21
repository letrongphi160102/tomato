import 'server-only';

import { randomBytes } from 'node:crypto';

import { extractSentryIngestOrigin } from '@/core/monitoring/sentry-scrub';
import { AUTH_CACHE_CONTROL_HEADER } from '@/core/security/http-response';

export const HSTS_HEADER_VALUE = 'max-age=31536000; includeSubDomains';
export const PERMISSIONS_POLICY_VALUE = 'camera=(self), microphone=(self), geolocation=()';
export const REFERRER_POLICY_VALUE = 'strict-origin-when-cross-origin';
export const NO_REFERRER_POLICY_VALUE = 'no-referrer';
export const API_CSP_VALUE = "default-src 'none'; frame-ancestors 'none'";

const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';
const YOUTUBE_SCRIPT_ORIGINS = ['https://www.youtube.com', 'https://s.ytimg.com'] as const;
const YOUTUBE_FRAME_ORIGINS = [
  'https://www.youtube-nocookie.com',
  'https://www.youtube.com',
] as const;
const YOUTUBE_IMAGE_ORIGIN = 'https://i.ytimg.com';
const VERCEL_BLOB_IMAGE_ORIGIN = 'https://*.public.blob.vercel-storage.com';
const VERCEL_BLOB_CONNECT_ORIGINS = [
  'https://vercel.com',
  'https://blob.vercel-storage.com',
  'https://*.blob.vercel-storage.com',
  'https://*.public.blob.vercel-storage.com',
] as const;
const ABLY_CONNECT_ORIGINS = [
  'https://*.ably.io',
  'wss://*.ably.io',
  'https://*.ably-realtime.com',
  'wss://*.ably-realtime.com',
  'https://*.ably.net',
  'wss://*.ably.net',
] as const;

export interface SecurityHeadersContext {
  readonly nonce: string;
  readonly isProduction: boolean;
  readonly isHttps: boolean;
  readonly isApiRoute: boolean;
  readonly isAuthApiRoute: boolean;
  /** Enables `Referrer-Policy: no-referrer` + `Cache-Control: no-store` for pages carrying sensitive tokens in the URL (e.g. `/reset-password`). */
  readonly isSensitiveTokenPage?: boolean;
  /** Exact HTTPS Sentry ingest origin (extracted from `NEXT_PUBLIC_SENTRY_DSN`) to allowlist in CSP `connect-src`. */
  readonly sentryDsnOrigin?: string | null;
  /** Only allowlists official Ably WSS/HTTPS origins in `connect-src` when Ably Realtime is enabled. */
  readonly allowAblyRealtime?: boolean;
  /** Only allowlists official Vercel Blob origins in `connect-src` when Vercel Blob storage is enabled. */
  readonly allowVercelBlob?: boolean;
  /** Narrowly enables `'wasm-unsafe-eval'` in `script-src` and `blob:` in `connect-src` exclusively for `/science_museum/**` (self-hosted Meshopt WASM + embedded GLB `ImageBitmapLoader` textures). */
  readonly allowWasm?: boolean;
}

/**
 * Generates a unique cryptographically random 128-bit CSP nonce per HTTP request.
 */
export function generateCspNonce(): string {
  return randomBytes(16).toString('base64');
}

/**
 * Builds a strict Content-Security-Policy per Section 6.3:
 * - Production: enforces nonce + strict-dynamic, with NO `'unsafe-eval'` or `'unsafe-inline'` in script-src.
 * - Allows `https://challenges.cloudflare.com` for the Cloudflare Turnstile widget.
 * - Adds only the single HTTPS Sentry ingest origin (when `NEXT_PUBLIC_SENTRY_DSN` is configured).
 * - Enables `upgrade-insecure-requests` only on Production HTTPS (avoiding broken Local HTTP).
 */
export function buildContentSecurityPolicy(
  context: Pick<
    SecurityHeadersContext,
    | 'nonce'
    | 'isProduction'
    | 'isHttps'
    | 'isApiRoute'
    | 'sentryDsnOrigin'
    | 'allowAblyRealtime'
    | 'allowVercelBlob'
    | 'allowWasm'
  >,
): string {
  if (context.isApiRoute) {
    return API_CSP_VALUE;
  }

  const scriptSources = [
    "'self'",
    `'nonce-${context.nonce}'`,
    "'strict-dynamic'",
    TURNSTILE_ORIGIN,
    ...YOUTUBE_SCRIPT_ORIGINS,
  ];
  if (context.allowWasm === true) {
    // Scoped strictly to `/science_museum/**` so Three.js's inline self-hosted MeshoptDecoder WASM instantiates without `'unsafe-eval'`.
    scriptSources.push("'wasm-unsafe-eval'");
  }
  if (!context.isProduction) {
    // React/Next.js dev mode requires eval for the dev error stack overlay; strictly forbidden in production.
    scriptSources.push("'unsafe-eval'");
  }

  const styleSources = context.isProduction
    ? ["'self'", `'nonce-${context.nonce}'`, TURNSTILE_ORIGIN]
    : ["'self'", "'unsafe-inline'", TURNSTILE_ORIGIN];

  const connectSources = ["'self'", TURNSTILE_ORIGIN];
  if (context.allowWasm === true) {
    // Scoped strictly to `/science_museum/**` so Three.js GLTFLoader (`ImageBitmapLoader`) can fetch embedded GLB `blob:` textures.
    connectSources.push('blob:');
  }
  const safeSentryOrigin = extractSentryIngestOrigin(context.sentryDsnOrigin);
  if (safeSentryOrigin) {
    connectSources.push(safeSentryOrigin);
  }
  if (context.allowAblyRealtime) {
    connectSources.push(...ABLY_CONNECT_ORIGINS);
  }
  if (context.allowVercelBlob) {
    connectSources.push(...VERCEL_BLOB_CONNECT_ORIGINS);
  }
  if (!context.isProduction) {
    // Allow Next.js HMR WebSockets during local development.
    connectSources.push('ws:', 'wss:');
  }

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSources.join(' ')}`,
    `style-src ${styleSources.join(' ')}`,
    // Explicitly split `style-src-elem` (locking `<style>` elements to nonce/'self') and only open `style-src-attr` for dynamic `style="..."` attributes (pan/zoom, Radix, Turnstile).
    `style-src-elem ${styleSources.join(' ')}`,
    "style-src-attr 'unsafe-inline'",
    // Keep `blob:` for URL.createObjectURL when rendering decrypted HD images / local image crops, and allowlist only exact trusted image origins.
    `img-src 'self' data: blob: ${VERCEL_BLOB_IMAGE_ORIGIN} ${YOUTUBE_IMAGE_ORIGIN}`,
    // Allow playback of in-memory decrypted voice messages via ObjectURL (`blob:`).
    "media-src 'self' blob:",
    // Allow same-origin and blob Web Workers for client-side Diary image resizing/EXIF stripping.
    "worker-src 'self' blob:",
    "font-src 'self'",
    `connect-src ${connectSources.join(' ')}`,
    `frame-src 'self' ${TURNSTILE_ORIGIN} ${YOUTUBE_FRAME_ORIGINS.join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];

  if (context.isProduction && context.isHttps) {
    directives.push('upgrade-insecure-requests');
  }

  return directives.join('; ');
}

/**
 * Complete set of mandatory HTTP security headers per Section 6.3.
 */
export function buildSecurityHeaders(context: SecurityHeadersContext): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Security-Policy': buildContentSecurityPolicy(context),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': context.isSensitiveTokenPage
      ? NO_REFERRER_POLICY_VALUE
      : REFERRER_POLICY_VALUE,
    'Permissions-Policy': PERMISSIONS_POLICY_VALUE,
  };

  // Enable HSTS only on Production HTTPS so browsers do not pin HTTPS on localhost.
  if (context.isProduction && context.isHttps) {
    headers['Strict-Transport-Security'] = HSTS_HEADER_VALUE;
  }

  if (context.isAuthApiRoute || context.isSensitiveTokenPage) {
    headers['Cache-Control'] = AUTH_CACHE_CONTROL_HEADER;
    headers['Pragma'] = 'no-cache';
  }

  return headers;
}
