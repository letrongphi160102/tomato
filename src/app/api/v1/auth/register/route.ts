import { handleAuthRouteError, parseAuthJsonBody } from '@/app/api/v1/auth/_utils';
import {
  createAuthJsonResponse,
  enforceCsrfAndOrigin,
  extractRequestClientContext,
} from '@/core/security';
import { getAuthService } from '@/modules/auth';

// Requires Node.js runtime for @node-rs/argon2 (native binary), pg, ioredis, and nodemailer.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  // Public endpoint without a session cookie: verify Origin + Sec-Fetch-Site layers.
  const csrfBlocked = enforceCsrfAndOrigin(request, { requireDoubleSubmit: false });
  if (csrfBlocked) {
    return csrfBlocked;
  }

  try {
    const body = await parseAuthJsonBody(request);
    const clientContext = extractRequestClientContext(request);
    const result = await getAuthService().register(body, clientContext);

    // Return 202 Accepted when creating a new account or re-issuing an OTP for `pending_verification`;
    // emails belonging to an existing account (`active`/`locked`/`suspended`/`deleted`) throw 409 CONFLICT per Section 4.1.
    return createAuthJsonResponse(result, { status: 202 });
  } catch (error) {
    return handleAuthRouteError(error, 'POST /api/v1/auth/register');
  }
}
