import { handleAuthRouteError, parseAuthJsonBody } from '@/app/api/v1/auth/_utils';
import {
  clearAuthCookies,
  createAuthJsonResponse,
  enforceCsrfAndOrigin,
  extractRequestClientContext,
} from '@/core/security';
import { getAuthService } from '@/modules/auth';

// Requires Node.js runtime for @node-rs/argon2 (native binary), pg, ioredis, and nodemailer.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  // Public endpoint authenticated via a 256-bit opaque reset token -> verify Origin + Sec-Fetch-Site layers.
  const csrfBlocked = enforceCsrfAndOrigin(request, { requireDoubleSubmit: false });
  if (csrfBlocked) {
    return csrfBlocked;
  }

  try {
    const body = await parseAuthJsonBody(request);
    const clientContext = extractRequestClientContext(request);
    const result = await getAuthService().resetPassword(body, clientContext);

    const response = createAuthJsonResponse(result, { status: 200 });
    // Clear all stale session cookies in the browser after revoking all DB sessions.
    clearAuthCookies(response, { clearCsrf: true });
    return response;
  } catch (error) {
    return handleAuthRouteError(error, 'POST /api/v1/auth/reset-password');
  }
}
