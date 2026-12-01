import 'server-only';

import * as Sentry from '@sentry/nextjs';
import type { NextResponse } from 'next/server';
import { ZodError } from 'zod';

import { logger } from '@/core/logger';
import { clearAuthCookies, clearPasswordChangeTicketCookie } from '@/core/security/cookies';
import {
  createErrorResponse,
  formatZodErrorDetails,
  type ApiErrorPayload,
} from '@/core/security/http-response';
import { AuthDomainError } from '@/modules/auth/auth.errors';
import { AUTH_MESSAGES } from '@/modules/auth/auth.messages';

const MAX_AUTH_JSON_BODY_BYTES = 16 * 1024; // 16 KiB is sufficient for all Auth forms while blocking oversized-payload DoS.

async function readBoundedTextBody(request: Request): Promise<string> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredSize = Number(contentLengthHeader);
    if (Number.isFinite(declaredSize) && declaredSize > MAX_AUTH_JSON_BODY_BYTES) {
      throw new AuthDomainError({
        status: 413,
        code: 'VALIDATION_ERROR',
        message: AUTH_MESSAGES.payloadTooLarge,
      });
    }
  }

  // Read from a byte-capped stream to prevent memory-exhaustion attacks via chunked Transfer-Encoding
  // with an omitted Content-Length.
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
          if (totalBytes > MAX_AUTH_JSON_BODY_BYTES) {
            await reader.cancel().catch(() => undefined);
            throw new AuthDomainError({
              status: 413,
              code: 'VALIDATION_ERROR',
              message: AUTH_MESSAGES.payloadTooLarge,
            });
          }
          chunks.push(value);
        }
      }
    } catch (error) {
      if (error instanceof AuthDomainError) {
        throw error;
      }
      throw new AuthDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: AUTH_MESSAGES.invalidJsonBody,
      });
    } finally {
      reader.releaseLock();
    }

    return Buffer.concat(chunks, totalBytes).toString('utf8');
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    throw new AuthDomainError({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: AUTH_MESSAGES.invalidJsonBody,
    });
  }

  if (Buffer.byteLength(rawText, 'utf8') > MAX_AUTH_JSON_BODY_BYTES) {
    throw new AuthDomainError({
      status: 413,
      code: 'VALIDATION_ERROR',
      message: AUTH_MESSAGES.payloadTooLarge,
    });
  }

  return rawText;
}

/**
 * Read and parse a required Auth JSON request body under a strict byte-size limit.
 */
export async function parseAuthJsonBody(request: Request): Promise<unknown> {
  const rawText = await readBoundedTextBody(request);
  if (!rawText.trim()) {
    throw new AuthDomainError({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: AUTH_MESSAGES.invalidJsonBody,
    });
  }

  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    throw new AuthDomainError({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: AUTH_MESSAGES.invalidJsonBody,
    });
  }
}

/**
 * Read and parse an optional JSON request body (treats an empty body as `{}`, e.g. `POST /sessions/revoke-all`).
 */
export async function parseOptionalAuthJsonBody(request: Request): Promise<unknown> {
  const rawText = await readBoundedTextBody(request);
  if (!rawText.trim()) {
    return {};
  }

  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    throw new AuthDomainError({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: AUTH_MESSAGES.invalidJsonBody,
    });
  }
}

/**
 * Map Auth/Session domain exceptions to standardized HTTP Error Responses
 * with `Cache-Control: no-store, max-age=0`, clearing cookies when required by security errors.
 */
export function handleAuthRouteError(
  error: unknown,
  endpoint: string,
): NextResponse<ApiErrorPayload> {
  if (error instanceof AuthDomainError) {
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
    } else if (error.clearPasswordChangeTicket) {
      clearPasswordChangeTicketCookie(response);
    }

    return response;
  }

  if (error instanceof ZodError) {
    return createErrorResponse({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: AUTH_MESSAGES.validationFailed,
      details: formatZodErrorDetails(error),
    });
  }

  const errObj =
    typeof error === 'object' && error !== null
      ? (error as { readonly code?: unknown; readonly name?: unknown })
      : null;
  logger.error(
    {
      component: 'auth-api',
      endpoint,
      errorCode:
        typeof errObj?.code === 'string' || typeof errObj?.code === 'number'
          ? errObj.code
          : 'UNHANDLED_ERROR',
      errorName: typeof errObj?.name === 'string' ? errObj.name : 'Error',
    },
    'Lỗi không mong đợi tại Auth API endpoint',
  );

  // Only report genuine 500 server errors to Sentry (skip expected 4xx domain errors like wrong password or rate limits).
  // All PII, cookies, and tokens are scrubbed via `beforeSend` in `sentry.server.config.ts`.
  if (process.env.SENTRY_DSN) {
    Sentry.withScope((scope) => {
      scope.setTag('component', 'auth-api');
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
