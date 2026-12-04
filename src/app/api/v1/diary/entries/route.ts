import {
  extractDiarySearchParams,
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

export async function GET(request: Request) {
  try {
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const query = extractDiarySearchParams(request);
    const result = await getDiaryService().listEntries(principal, query);
    return createAuthJsonResponse(result, { status: 200 });
  } catch (error) {
    return handleDiaryRouteError(error, 'GET /api/v1/diary/entries');
  }
}

export async function POST(request: Request) {
  const csrfBlocked = enforceCsrfAndOrigin(request);
  if (csrfBlocked) {
    return csrfBlocked;
  }

  try {
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const body = await parseDiaryJsonBody(request);
    const result = await getDiaryService().createEntry(principal, body);
    return createAuthJsonResponse(
      { entry: result.entry },
      {
        status: 201,
        headers: { ETag: result.etag },
      },
    );
  } catch (error) {
    return handleDiaryRouteError(error, 'POST /api/v1/diary/entries');
  }
}
