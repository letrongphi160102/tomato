import 'server-only';

import { normalizeIpAddress } from '@/core/security/audit-log.service';

export interface RequestClientContext {
  /** Validated IP address for PostgreSQL INET columns (null if no valid IP could be extracted). */
  readonly ipAddress: string | null;
  /** Safe IP identifier key for the Rate Limiter (never empty). */
  readonly rateLimitIpKey: string;
  readonly userAgent: string | null;
}

/**
 * Extracts normalized client context from HTTP headers across both Vercel and local environments.
 * Prioritizes headers overwritten by the target reverse proxy (`x-vercel-forwarded-for`, `x-real-ip`,
 * `x-forwarded-for`) BEFORE `cf-connecting-ip` to prevent `CF-Connecting-IP` header spoofing
 * from bypassing rate limits when deployed directly on Vercel (without Cloudflare Reverse Proxy).
 * Always validates via `normalizeIpAddress` to keep malformed characters out of INET columns and Redis keys.
 */
export function extractRequestClientContext(request: Request): RequestClientContext {
  const candidates = [
    request.headers.get('x-vercel-forwarded-for'),
    request.headers.get('x-real-ip'),
    request.headers.get('x-forwarded-for'),
    request.headers.get('cf-connecting-ip'),
  ];

  let ipAddress: string | null = null;
  for (const candidate of candidates) {
    const normalized = normalizeIpAddress(candidate);
    if (normalized) {
      ipAddress = normalized;
      break;
    }
  }

  const rawUserAgent = request.headers.get('user-agent')?.trim();
  const userAgent = rawUserAgent && rawUserAgent.length > 0 ? rawUserAgent : null;

  return {
    ipAddress,
    rateLimitIpKey: ipAddress ?? 'unknown',
    userAgent,
  };
}
