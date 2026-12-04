import {
  MAX_DIARY_SMALL_JSON_BODY_BYTES,
  handleDiaryRouteError,
  parseDiaryJsonBody,
} from '@/app/api/v1/diary/_utils';
import {
  createAuthJsonResponse,
  enforceCsrfAndOrigin,
  getAuthCookiesFromRequest,
} from '@/core/security';
import { getSessionService } from '@/modules/auth';
import { getDiaryService } from '@/modules/diary';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const csrfBlocked = enforceCsrfAndOrigin(request);
  if (csrfBlocked) {
    return csrfBlocked;
  }

  try {
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const body = await parseDiaryJsonBody(request, MAX_DIARY_SMALL_JSON_BODY_BYTES);
    const result = await getDiaryService().createImageUploadToken(principal, body);
    return createAuthJsonResponse(result, { status: 200 });
  } catch (error) {
    return handleDiaryRouteError(error, 'POST /api/v1/diary/images/upload-token');
  }
}
