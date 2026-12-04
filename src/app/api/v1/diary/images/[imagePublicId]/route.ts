import { NextResponse } from 'next/server';

import { extractDiarySearchParams, handleDiaryRouteError } from '@/app/api/v1/diary/_utils';
import {
  AUTH_CACHE_CONTROL_HEADER,
  createAuthJsonResponse,
  getAuthCookiesFromRequest,
} from '@/core/security';
import { getSessionService } from '@/modules/auth';
import { getDiaryService } from '@/modules/diary';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { readonly params: Promise<{ readonly imagePublicId: string }> },
) {
  try {
    const cookies = getAuthCookiesFromRequest(request);
    const principal = await getSessionService().authenticateAccessToken(cookies.accessToken);
    const { imagePublicId } = await context.params;
    const query = extractDiarySearchParams(request);
    const result = await getDiaryService().getImageDownload(principal, imagePublicId, query);

    if (result.kind === 'binary') {
      return new NextResponse(new Uint8Array(result.body), {
        status: 200,
        headers: {
          'Content-Type': result.contentType,
          'Content-Length': String(result.body.byteLength),
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'Cache-Control': AUTH_CACHE_CONTROL_HEADER,
          Pragma: 'no-cache',
        },
      });
    }

    return createAuthJsonResponse(result.image, { status: 200 });
  } catch (error) {
    return handleDiaryRouteError(error, 'GET /api/v1/diary/images/[imagePublicId]');
  }
}
