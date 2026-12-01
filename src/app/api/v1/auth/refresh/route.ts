import { handleAuthRouteError } from '@/app/api/v1/auth/_utils';
import {
  REFRESH_TOKEN_COOKIE_MAX_AGE_SECONDS,
  createAuthJsonResponse,
  enforceCsrfAndOrigin,
  extractRequestClientContext,
  getAuthCookiesFromRequest,
  setAuthCookies,
} from '@/core/security';
import { getSessionService } from '@/modules/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  // Require all 3 CSRF defense layers (Origin + Sec-Fetch-Site + Double-Submit X-CSRF-Token)
  // to prevent cross-site attackers from forcing rotation or invalidating the user's Refresh Token family.
  const csrfBlocked = enforceCsrfAndOrigin(request);
  if (csrfBlocked) {
    return csrfBlocked;
  }

  try {
    const cookies = getAuthCookiesFromRequest(request);
    const clientContext = extractRequestClientContext(request);
    const result = await getSessionService().refreshSession(cookies.refreshToken, clientContext);

    const response = createAuthJsonResponse(
      {
        refreshed: result.refreshed,
        user: result.user,
      },
      { status: 200 },
    );

    // Set persistent Max-Age matching the session's remaining absolute lifetime (up to 30 days)
    // so users stay signed in across browser restarts.
    const remainingSeconds = Math.max(
      60,
      Math.min(
        REFRESH_TOKEN_COOKIE_MAX_AGE_SECONDS,
        Math.floor((result.expiresAt.getTime() - Date.now()) / 1000),
      ),
    );

    setAuthCookies(
      response,
      {
        accessToken: result.tokens.accessToken,
        refreshToken: result.tokens.refreshToken,
        csrfToken: cookies.csrfToken ?? undefined,
      },
      {
        refreshTokenMaxAgeSeconds: remainingSeconds,
        csrfTokenMaxAgeSeconds: remainingSeconds,
      },
    );

    return response;
  } catch (error) {
    return handleAuthRouteError(error, 'POST /api/v1/auth/refresh');
  }
}
