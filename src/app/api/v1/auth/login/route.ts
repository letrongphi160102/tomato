import { handleAuthRouteError, parseAuthJsonBody } from '@/app/api/v1/auth/_utils';
import {
  createAuthJsonResponse,
  enforceCsrfAndOrigin,
  extractRequestClientContext,
  setAuthCookies,
} from '@/core/security';
import { getAuthService } from '@/modules/auth';

// Requires Node.js runtime for @node-rs/argon2 (native binary), pg, and ioredis.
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
    const result = await getAuthService().login(body, clientContext);

    const response = createAuthJsonResponse(
      {
        user: result.user,
        message: result.message,
      },
      { status: 200 },
    );

    // Set the 3 session cookies (HttpOnly AT + RT and Double-Submit CSRF cookie);
    // never return raw tokens in the JSON body for Web Client requests.
    setAuthCookies(response, result.tokens);
    return response;
  } catch (error) {
    return handleAuthRouteError(error, 'POST /api/v1/auth/login');
  }
}
