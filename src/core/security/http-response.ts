import 'server-only';

import { NextResponse } from 'next/server';
import type { ZodError } from 'zod';

export const AUTH_CACHE_CONTROL_HEADER = 'no-store, max-age=0';

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_NOT_VERIFIED'
  | 'ACCOUNT_LOCKED'
  | 'ACCOUNT_SUSPENDED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'CSRF_VALIDATION_FAILED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'CAPTCHA_REQUIRED'
  | 'CAPTCHA_INVALID'
  | 'TOKEN_INVALID'
  | 'TOKEN_EXPIRED'
  | 'CHAT_PENDING_TEXT_ONLY'
  | 'CHAT_PENDING_LIMIT_REACHED'
  | 'CHAT_SELF_CONVERSATION_FORBIDDEN'
  | 'CHAT_MESSAGE_EDIT_WINDOW_EXPIRED'
  | 'CHAT_MESSAGE_RECALL_WINDOW_EXPIRED'
  | 'CHAT_MESSAGE_EDIT_LIMIT_REACHED'
  | 'CHAT_MESSAGE_ALREADY_RECALLED'
  | 'CHAT_MESSAGE_EDIT_UNSUPPORTED_TYPE'
  | 'CHAT_MESSAGE_RECALL_UNSUPPORTED_TYPE'
  | 'CHAT_MESSAGE_ACTION_UNSUPPORTED_TYPE'
  | 'CHAT_FORWARD_TARGET_NOT_ELIGIBLE'
  | 'CHAT_PINNED_MESSAGES_LIMIT_REACHED'
  | 'CHAT_PINNED_CONVERSATIONS_LIMIT_REACHED'
  | 'CALL_BUSY'
  | 'CALL_ALREADY_ENDED'
  | 'CALL_INVALID_STATE'
  | 'DIARY_ENTRY_LOCKED'
  | 'DIARY_VERSION_CONFLICT'
  | 'DIARY_ALREADY_EXISTS_TODAY'
  | 'DIARY_IMAGE_LIMIT_REACHED'
  | 'DIARY_TIMEZONE_COOLDOWN'
  | 'CINEMA_ACTIVE_ROOM_EXISTS'
  | 'CINEMA_ROOM_FULL'
  | 'CINEMA_QUEUE_LIMIT_REACHED'
  | 'CINEMA_ROOM_ENDED'
  | 'CINEMA_HOST_CONTROL_ONLY'
  | 'PAYLOAD_TOO_LARGE'
  | 'INTERNAL_ERROR';

export interface ApiErrorDetail {
  readonly field?: string;
  readonly message: string;
}

export interface ApiErrorPayload {
  readonly error: {
    readonly code: ApiErrorCode;
    readonly message: string;
    readonly details: readonly ApiErrorDetail[];
    /** Present only when `true`: instructs the frontend to render the Cloudflare Turnstile widget. */
    readonly requireCaptcha?: true;
  };
}

export interface CreateErrorResponseInput {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly message: string;
  readonly details?: readonly ApiErrorDetail[];
  readonly retryAfterSeconds?: number;
  readonly requireCaptcha?: boolean;
  readonly headers?: HeadersInit;
}

export function applyNoStoreHeaders(headers: Headers): void {
  headers.set('Cache-Control', AUTH_CACHE_CONTROL_HEADER);
  headers.set('Pragma', 'no-cache');
}

/**
 * Builds a standardized system-wide HTTP Error Response (`{ error: { code, message, details } }`)
 * and always attaches `Cache-Control: no-store, max-age=0` to prevent browsers/proxies from caching Auth responses.
 */
export function createErrorResponse(
  input: CreateErrorResponseInput,
): NextResponse<ApiErrorPayload> {
  const headers = new Headers(input.headers);
  applyNoStoreHeaders(headers);

  if (input.retryAfterSeconds !== undefined && input.retryAfterSeconds > 0) {
    headers.set('Retry-After', String(Math.ceil(input.retryAfterSeconds)));
  }

  const payload: ApiErrorPayload = {
    error: {
      code: input.code,
      message: input.message,
      details: input.details ? [...input.details] : [],
      ...(input.requireCaptcha ? { requireCaptcha: true as const } : {}),
    },
  };

  return NextResponse.json(payload, {
    status: input.status,
    headers,
  });
}

/**
 * Builds a successful HTTP JSON Response for Auth APIs with `Cache-Control: no-store, max-age=0`.
 */
export function createAuthJsonResponse<T>(
  data: T,
  init: { readonly status?: number; readonly headers?: HeadersInit } = {},
): NextResponse<T> {
  const headers = new Headers(init.headers);
  applyNoStoreHeaders(headers);

  return NextResponse.json(data, {
    status: init.status ?? 200,
    headers,
  });
}

/**
 * Converts a Zod error into a safe `details` array (exposing only field paths and messages,
 * never echoing back sensitive input values such as passwords or OTPs).
 */
export function formatZodErrorDetails(error: ZodError): ApiErrorDetail[] {
  return error.issues.map((issue) => {
    const field = issue.path.map(String).join('.');
    return field ? { field, message: issue.message } : { message: issue.message };
  });
}
