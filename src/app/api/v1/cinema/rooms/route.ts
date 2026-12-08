import { handleCinemaRouteError, parseCinemaJsonBody } from '@/app/api/v1/cinema/_utils';
import {
  createAuthJsonResponse,
  enforceCsrfAndOrigin,
  getAuthCookiesFromRequest,
} from '@/core/security';
import { getSessionService } from '@/modules/auth';
import { getCinemaService } from '@/modules/cinema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const result = await getCinemaService().listLobby(principal);
    return createAuthJsonResponse(result, { status: 200 });
  } catch (error) {
    return handleCinemaRouteError(error, 'GET /api/v1/cinema/rooms');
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
    const body = await parseCinemaJsonBody(request);
    const snapshot = await getCinemaService().createRoom(principal, body);
    return createAuthJsonResponse(snapshot, { status: 201 });
  } catch (error) {
    return handleCinemaRouteError(error, 'POST /api/v1/cinema/rooms');
  }
}
