import { handleCinemaRouteError } from '@/app/api/v1/cinema/_utils';
import {
  createAuthJsonResponse,
  enforceCsrfAndOrigin,
  getAuthCookiesFromRequest,
} from '@/core/security';
import { getSessionService } from '@/modules/auth';
import { getCinemaService } from '@/modules/cinema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface KickMemberRouteContext {
  readonly params: Promise<{
    readonly roomPublicId: string;
    readonly memberPublicId: string;
  }>;
}

export async function POST(request: Request, context: KickMemberRouteContext) {
  const csrfBlocked = enforceCsrfAndOrigin(request);
  if (csrfBlocked) {
    return csrfBlocked;
  }

  try {
    const { roomPublicId, memberPublicId } = await context.params;
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const result = await getCinemaService().kickMember(principal, roomPublicId, memberPublicId);
    return createAuthJsonResponse(result, { status: 200 });
  } catch (error) {
    return handleCinemaRouteError(
      error,
      'POST /api/v1/cinema/rooms/[roomPublicId]/members/[memberPublicId]/kick',
    );
  }
}
