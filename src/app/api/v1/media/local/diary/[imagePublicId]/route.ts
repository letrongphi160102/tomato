import { handleDiaryRouteError, readBoundedDiaryBinaryBody } from '@/app/api/v1/diary/_utils';
import {
  createAuthJsonResponse,
  enforceCsrfAndOrigin,
  getAuthCookiesFromRequest,
} from '@/core/security';
import { getSessionService } from '@/modules/auth';
import { MAX_DIARY_IMAGE_CIPHERTEXT_BYTES, getDiaryService } from '@/modules/diary';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PUT(
  request: Request,
  context: { readonly params: Promise<{ readonly imagePublicId: string }> },
) {
  const csrfBlocked = enforceCsrfAndOrigin(request);
  if (csrfBlocked) {
    return csrfBlocked;
  }

  try {
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const { imagePublicId } = await context.params;
    const body = await readBoundedDiaryBinaryBody(request, MAX_DIARY_IMAGE_CIPHERTEXT_BYTES);

    const result = await getDiaryService().uploadLocalEncryptedImage(
      principal,
      imagePublicId,
      body,
      request.headers.get('content-type'),
    );
    return createAuthJsonResponse(result, { status: 200 });
  } catch (error) {
    return handleDiaryRouteError(error, 'PUT /api/v1/media/local/diary/[imagePublicId]');
  }
}
