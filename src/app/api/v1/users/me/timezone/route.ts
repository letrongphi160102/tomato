import {
  MAX_DIARY_SMALL_JSON_BODY_BYTES,
  handleDiaryRouteError,
  parseDiaryJsonBody,
} from '@/app/api/v1/diary/_utils';
import {
  createAuthJsonResponse,
  enforceCsrfAndOrigin,
  extractRequestClientContext,
  getAuthCookiesFromRequest,
} from '@/core/security';
import { getSessionService } from '@/modules/auth';
import { getDiaryService } from '@/modules/diary';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const result = await getDiaryService().getOwnTimezone(principal);
    return createAuthJsonResponse(result, { status: 200 });
  } catch (error) {
    return handleDiaryRouteError(error, 'GET /api/v1/users/me/timezone');
  }
}

export async function PATCH(request: Request) {
  const csrfBlocked = enforceCsrfAndOrigin(request);
  if (csrfBlocked) {
    return csrfBlocked;
  }

  try {
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const body = await parseDiaryJsonBody(request, MAX_DIARY_SMALL_JSON_BODY_BYTES);
    const clientContext = extractRequestClientContext(request);
    const result = await getDiaryService().updateOwnTimezone(principal, body, clientContext);
    return createAuthJsonResponse(result, { status: 200 });
  } catch (error) {
    return handleDiaryRouteError(error, 'PATCH /api/v1/users/me/timezone');
  }
}
