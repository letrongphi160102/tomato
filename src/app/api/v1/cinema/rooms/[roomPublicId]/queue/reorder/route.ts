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

interface CinemaRoomRouteContext {
  readonly params: Promise<{ readonly roomPublicId: string }>;
}

export async function PATCH(request: Request, context: CinemaRoomRouteContext) {
  const csrfBlocked = enforceCsrfAndOrigin(request);
  if (csrfBlocked) {
    return csrfBlocked;
  }

  try {
    const { roomPublicId } = await context.params;
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const body = await parseCinemaJsonBody(request);
    const result = await getCinemaService().reorderQueue(principal, roomPublicId, body);
    return createAuthJsonResponse(result, { status: 200 });
  } catch (error) {
    return handleCinemaRouteError(error, 'PATCH /api/v1/cinema/rooms/[roomPublicId]/queue/reorder');
  }
}
