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

interface QueueItemRouteContext {
  readonly params: Promise<{
    readonly roomPublicId: string;
    readonly itemPublicId: string;
  }>;
}

export async function DELETE(request: Request, context: QueueItemRouteContext) {
  const csrfBlocked = enforceCsrfAndOrigin(request);
  if (csrfBlocked) {
    return csrfBlocked;
  }

  try {
    const { roomPublicId, itemPublicId } = await context.params;
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const result = await getCinemaService().removeQueueItem(principal, roomPublicId, itemPublicId);
    return createAuthJsonResponse(result, { status: 200 });
  } catch (error) {
    return handleCinemaRouteError(
      error,
      'DELETE /api/v1/cinema/rooms/[roomPublicId]/queue/[itemPublicId]',
    );
  }
}
