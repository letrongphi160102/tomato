import 'server-only';

import * as Sentry from '@sentry/nextjs';
import { NextResponse } from 'next/server';
import '@/core/validation/zod-config';
import { ZodError } from 'zod';

import { logger } from '@/core/logger';
import { clearAuthCookies } from '@/core/security/cookies';
import {
  applyNoStoreHeaders,
  createErrorResponse,
  formatZodErrorDetails,
  type ApiErrorPayload,
} from '@/core/security/http-response';
import { AuthDomainError } from '@/modules/auth/auth.errors';
import { AUTH_MESSAGES } from '@/modules/auth/auth.messages';
import { CINEMA_MESSAGES, CinemaDomainError, isCinemaDomainError } from '@/modules/cinema';

function isAuthDomainErrorLike(error: unknown): error is AuthDomainError {
  if (error instanceof AuthDomainError) {
    return true;
  }
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const candidate = error as Record<string, unknown>;
  return (
    candidate.name === 'AuthDomainError' &&
    typeof candidate.status === 'number' &&
    typeof candidate.code === 'string' &&
    typeof candidate.message === 'string'
  );
}

export const MAX_CINEMA_JSON_BODY_BYTES = 48 * 1024; // 48 KB (accommodates WebRTC SDP signals cleanly)
export const MAX_CINEMA_SMALL_JSON_BODY_BYTES = 8 * 1024;

export function extractCinemaSearchParams(request: Request): Record<string, string> {
  const url = new URL(request.url);
  const query: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    query[key] = value;
  });
  return query;
}

export async function parseCinemaJsonBody(
  request: Request,
  options?: { readonly maxBytes?: number; readonly allowEmpty?: boolean },
): Promise<unknown> {
  const maxBytes = options?.maxBytes ?? MAX_CINEMA_SMALL_JSON_BODY_BYTES;
  const allowEmpty = options?.allowEmpty ?? false;

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredSize = Number(contentLengthHeader);
    if (Number.isFinite(declaredSize) && declaredSize > maxBytes) {
      throw new CinemaDomainError({
        status: 413,
        code: 'PAYLOAD_TOO_LARGE',
        message: AUTH_MESSAGES.payloadTooLarge,
      });
    }
  }

  let rawText: string;
  if (request.body) {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel().catch(() => undefined);
            throw new CinemaDomainError({
              status: 413,
              code: 'PAYLOAD_TOO_LARGE',
              message: AUTH_MESSAGES.payloadTooLarge,
            });
          }
          chunks.push(value);
        }
      }
    } catch (error) {
      if (isCinemaDomainError(error)) {
        throw error;
      }
      throw new CinemaDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: AUTH_MESSAGES.invalidJsonBody,
      });
    } finally {
      reader.releaseLock();
    }

    rawText = Buffer.concat(chunks, totalBytes).toString('utf8');
  } else {
    try {
      rawText = await request.text();
    } catch {
      throw new CinemaDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: AUTH_MESSAGES.invalidJsonBody,
      });
    }
    if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
      throw new CinemaDomainError({
        status: 413,
        code: 'PAYLOAD_TOO_LARGE',
        message: AUTH_MESSAGES.payloadTooLarge,
      });
    }
  }

  if (!rawText.trim()) {
    if (allowEmpty) {
      return {};
    }
    throw new CinemaDomainError({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: AUTH_MESSAGES.invalidJsonBody,
    });
  }

  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    throw new CinemaDomainError({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: AUTH_MESSAGES.invalidJsonBody,
    });
  }
}

export function handleCinemaRouteError(
  error: unknown,
  endpoint: string,
): NextResponse<ApiErrorPayload | Record<string, unknown>> {
  if (isCinemaDomainError(error)) {
    if (error.activeRoomPublicId) {
      const headers = new Headers();
      applyNoStoreHeaders(headers);
      return NextResponse.json(
        {
          error: {
            code: error.code,
            message: error.message,
            details: error.details ? [...error.details] : [],
          },
          activeRoomPublicId: error.activeRoomPublicId,
        },
        { status: error.status, headers },
      );
    }

    return createErrorResponse({
      status: error.status,
      code: error.code,
      message: error.message,
      details: error.details,
      retryAfterSeconds: error.retryAfterSeconds,
    });
  }

  if (isAuthDomainErrorLike(error)) {
    const response = createErrorResponse({
      status: error.status,
      code: error.code,
      message: error.message,
      details: error.details,
      retryAfterSeconds: error.retryAfterSeconds,
      requireCaptcha: error.requireCaptcha,
    });
    if (error.clearCookies) {
      clearAuthCookies(response, { clearCsrf: true });
    }
    return response;
  }

  if (error instanceof ZodError) {
    return createErrorResponse({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: CINEMA_MESSAGES.validationFailed,
      details: formatZodErrorDetails(error),
    });
  }

  const errObj =
    typeof error === 'object' && error !== null
      ? (error as { readonly code?: unknown; readonly name?: unknown })
      : null;

  logger.error(
    {
      component: 'cinema-api',
      endpoint,
      errorCode:
        typeof errObj?.code === 'string' || typeof errObj?.code === 'number'
          ? errObj.code
          : 'UNHANDLED_ERROR',
      errorName: typeof errObj?.name === 'string' ? errObj.name : 'Error',
    },
    'Lỗi không mong đợi tại Cinema API endpoint',
  );

  if (process.env.SENTRY_DSN) {
    Sentry.withScope((scope) => {
      scope.setTag('component', 'cinema-api');
      scope.setTag('endpoint', endpoint);
      Sentry.captureException(error);
    });
  }

  return createErrorResponse({
    status: 500,
    code: 'INTERNAL_ERROR',
    message: AUTH_MESSAGES.internalError,
  });
}
