import { handleDiaryRouteError } from '@/app/api/v1/diary/_utils';
import { createAuthJsonResponse, getAuthCookiesFromRequest } from '@/core/security';
import { getSessionService } from '@/modules/auth';
import { getDiaryService } from '@/modules/diary';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const result = await getDiaryService().getTodayState(principal);
    return createAuthJsonResponse(result.data, {
      status: 200,
      ...(result.etag ? { headers: { ETag: result.etag } } : {}),
    });
  } catch (error) {
    return handleDiaryRouteError(error, 'GET /api/v1/diary/today');
  }
}
