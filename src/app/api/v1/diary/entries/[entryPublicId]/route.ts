import { handleDiaryRouteError, parseDiaryJsonBody } from '@/app/api/v1/diary/_utils';
import {
  createAuthJsonResponse,
  enforceCsrfAndOrigin,
  getAuthCookiesFromRequest,
} from '@/core/security';
import { getSessionService } from '@/modules/auth';
import { getDiaryService } from '@/modules/diary';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { readonly params: Promise<{ readonly entryPublicId: string }> },
) {
  try {
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const { entryPublicId } = await context.params;
    const result = await getDiaryService().getEntry(principal, entryPublicId);
    return createAuthJsonResponse(
      { entry: result.entry },
      {
        status: 200,
        headers: { ETag: result.etag },
      },
    );
  } catch (error) {
    return handleDiaryRouteError(error, 'GET /api/v1/diary/entries/[entryPublicId]');
  }
}

export async function PATCH(
  request: Request,
  context: { readonly params: Promise<{ readonly entryPublicId: string }> },
) {
  const csrfBlocked = enforceCsrfAndOrigin(request);
  if (csrfBlocked) {
    return csrfBlocked;
  }

  try {
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const { entryPublicId } = await context.params;
    const body = await parseDiaryJsonBody(request);
    const ifMatch = request.headers.get('if-match');
    const result = await getDiaryService().updateEntry(principal, entryPublicId, body, ifMatch);
    return createAuthJsonResponse(
      { entry: result.entry },
      {
        status: 200,
        headers: { ETag: result.etag },
      },
    );
  } catch (error) {
    return handleDiaryRouteError(error, 'PATCH /api/v1/diary/entries/[entryPublicId]');
  }
}

export async function DELETE(
  request: Request,
  context: { readonly params: Promise<{ readonly entryPublicId: string }> },
) {
  const csrfBlocked = enforceCsrfAndOrigin(request);
  if (csrfBlocked) {
    return csrfBlocked;
  }

  try {
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const { entryPublicId } = await context.params;
    const result = await getDiaryService().deleteEntry(principal, entryPublicId);
    return createAuthJsonResponse(result, { status: 200 });
  } catch (error) {
    return handleDiaryRouteError(error, 'DELETE /api/v1/diary/entries/[entryPublicId]');
  }
}
