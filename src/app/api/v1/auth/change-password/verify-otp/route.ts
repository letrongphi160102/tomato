import { handleAuthRouteError, parseAuthJsonBody } from '@/app/api/v1/auth/_utils';
import {
  createAuthJsonResponse,
  enforceCsrfAndOrigin,
  extractRequestClientContext,
  getAuthCookiesFromRequest,
  setPasswordChangeTicketCookie,
} from '@/core/security';
import { getAuthService, getSessionService } from '@/modules/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  // Password change Step 1b (authenticated): enforce all 3 CSRF layers (Origin + Sec-Fetch-Site + Double-Submit).
  const csrfBlocked = enforceCsrfAndOrigin(request);
  if (csrfBlocked) {
    return csrfBlocked;
  }

  try {
    const cookies = getAuthCookiesFromRequest(request);
    const clientContext = extractRequestClientContext(request);
    const body = await parseAuthJsonBody(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const result = await getAuthService().verifyPasswordChangeOtp(principal, body, clientContext);

    const response = createAuthJsonResponse(
      {
        verified: result.verified,
        expiresInMinutes: result.expiresInMinutes,
        message: result.message,
      },
      { status: 200 },
    );

    // Deliver the short-lived (10-minute) single-use ticket via an HttpOnly cookie to prevent XSS theft.
    setPasswordChangeTicketCookie(response, result.ticket);
    return response;
  } catch (error) {
    return handleAuthRouteError(error, 'POST /api/v1/auth/change-password/verify-otp');
  }
}
