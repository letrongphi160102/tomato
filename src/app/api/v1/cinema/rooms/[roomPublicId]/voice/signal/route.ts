import {
  MAX_CINEMA_JSON_BODY_BYTES,
  handleCinemaRouteError,
  parseCinemaJsonBody,
} from '@/app/api/v1/cinema/_utils';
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

export async function POST(request: Request, context: CinemaRoomRouteContext) {
  const csrfBlocked = enforceCsrfAndOrigin(request);
  if (csrfBlocked) {
    return csrfBlocked;
  }

  try {
    const { roomPublicId } = await context.params;
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const body = await parseCinemaJsonBody(request, { maxBytes: MAX_CINEMA_JSON_BODY_BYTES });
    const result = await getCinemaService().sendVoiceSignal(principal, roomPublicId, body);
    return createAuthJsonResponse(result, { status: 200 });
  } catch (error) {
    return handleCinemaRouteError(error, 'POST /api/v1/cinema/rooms/[roomPublicId]/voice/signal');
  }
}
