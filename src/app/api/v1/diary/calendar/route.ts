import { extractDiarySearchParams, handleDiaryRouteError } from '@/app/api/v1/diary/_utils';
import { createAuthJsonResponse, getAuthCookiesFromRequest } from '@/core/security';
import { getSessionService } from '@/modules/auth';
import { getDiaryService } from '@/modules/diary';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const query = extractDiarySearchParams(request);
    const result = await getDiaryService().getCalendarMonth(principal, query);
    return createAuthJsonResponse(result, { status: 200 });
  } catch (error) {
    return handleDiaryRouteError(error, 'GET /api/v1/diary/calendar');
  }
}
