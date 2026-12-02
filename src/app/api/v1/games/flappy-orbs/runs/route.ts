import {
  MAX_FLAPPY_ORBS_START_BODY_BYTES,
  handleFlappyOrbsRouteError,
  parseFlappyOrbsJsonBody,
} from '@/app/api/v1/games/flappy-orbs/_utils';
import {
  createAuthJsonResponse,
  enforceCsrfAndOrigin,
  getAuthCookiesFromRequest,
} from '@/core/security';
import { getSessionService } from '@/modules/auth';
import { getFlappyOrbsService } from '@/modules/games';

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
    const body = await parseFlappyOrbsJsonBody(request, MAX_FLAPPY_ORBS_START_BODY_BYTES);

    const result = await getFlappyOrbsService().startNewRun(principal, body);
    return createAuthJsonResponse(result, { status: 201 });
  } catch (error) {
    return handleFlappyOrbsRouteError(error, 'POST /api/v1/games/flappy-orbs/runs');
  }
}
