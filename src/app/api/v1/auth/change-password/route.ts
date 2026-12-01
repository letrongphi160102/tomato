import { handleAuthRouteError, parseAuthJsonBody } from '@/app/api/v1/auth/_utils';
import {
  clearPasswordChangeTicketCookie,
  createAuthJsonResponse,
  enforceCsrfAndOrigin,
  extractRequestClientContext,
  getAuthCookiesFromRequest,
  getPasswordChangeTicketFromRequest,
  setAuthCookies,
} from '@/core/security';
import { getAuthService, getSessionService } from '@/modules/auth';

// Requires Node.js runtime for @node-rs/argon2 (native binary), pg, ioredis, and nodemailer.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  // Password change Step 2 (authenticated): enforce all 3 CSRF layers (Sec-Fetch-Site + Origin + Double-Submit).
  const csrfBlocked = enforceCsrfAndOrigin(request);
  if (csrfBlocked) {
    return csrfBlocked;
  }

  try {
    const cookies = getAuthCookiesFromRequest(request);
    const rawTicket = getPasswordChangeTicketFromRequest(request);
    const clientContext = extractRequestClientContext(request);
    const body = await parseAuthJsonBody(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);

    const result = await getAuthService().changePassword(principal, body, rawTicket, clientContext);

    const response = createAuthJsonResponse(
      {
        changed: result.changed,
        revokedOtherSessionsCount: result.revokedOtherSessionsCount,
        message: result.message,
      },
      { status: 200 },
    );

    // Atomically rotate AT, RT, and CSRF cookies to the newly issued session (prevents session fixation),
    // and immediately clear the Step 1 ticket cookie once the password change succeeds.
    setAuthCookies(response, result.tokens);
    clearPasswordChangeTicketCookie(response);
    return response;
  } catch (error) {
    return handleAuthRouteError(error, 'POST /api/v1/auth/change-password');
  }
}
