import 'server-only';

import { cache } from 'react';
import { cookies } from 'next/headers';

import { getCookieNames } from '@/core/security/cookies';
import {
  getSessionService,
  toPublicUserProfile,
  type AuthenticatedPrincipal,
  type PublicUserProfile,
} from '@/modules/auth';
import { toUserProfileDto, type UserProfileDto } from '@/modules/profile';

export type ServerAuthState =
  | {
      readonly status: 'authenticated';
      readonly user: PublicUserProfile;
      readonly profile: UserProfileDto;
      readonly principal: AuthenticatedPrincipal;
      /** Remaining TTL (ms) of the current Access Token so the client can refresh proactively without clock-skew issues. */
      readonly accessTokenRemainingMs?: number;
    }
  | { readonly status: 'needs_refresh' }
  | { readonly status: 'unauthenticated' };

/**
 * Resolve authentication session state inside a Server Component (Next.js App Router) WITHOUT rotating
 * the Refresh Token during a GET request:
 * - If the Access Token cookie is still valid in PostgreSQL -> immediately return `authenticated` (zero UI flicker).
 * - If the Access Token is expired/missing but a Refresh Token cookie is present -> return `needs_refresh` so the Client
 *   runs Single-Flight Silent Refresh via `POST /api/v1/auth/refresh` (preserving all 3 CSRF defense layers).
 * - Otherwise -> `unauthenticated`.
 */
export const resolveServerAuthState = cache(async (): Promise<ServerAuthState> => {
  const cookieStore = await cookies();
  const names = getCookieNames();
  const accessToken = cookieStore.get(names.accessToken)?.value ?? null;
  const refreshToken = cookieStore.get(names.refreshToken)?.value ?? null;

  if (accessToken) {
    try {
      const principal = await getSessionService().authenticateAccessToken(accessToken);
      const accessTokenRemainingMs =
        typeof principal.accessTokenExpiresAtMs === 'number'
          ? Math.max(0, principal.accessTokenExpiresAtMs - Date.now())
          : undefined;
      return {
        status: 'authenticated',
        user: toPublicUserProfile(principal.user),
        profile: toUserProfileDto(principal.user, principal.user.id),
        principal,
        accessTokenRemainingMs,
      };
    } catch {
      // The 15-minute Access Token may have just expired; fall through to check the Refresh Token below.
    }
  }

  if (refreshToken) {
    return { status: 'needs_refresh' };
  }

  return { status: 'unauthenticated' };
});
