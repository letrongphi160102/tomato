import type { ApiErrorCode, ApiErrorDetail } from '@/core/security/http-response';

export interface AuthDomainErrorOptions {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly message: string;
  readonly details?: readonly ApiErrorDetail[];
  readonly retryAfterSeconds?: number;
  /** When `true`, signals the frontend to automatically render the Cloudflare Turnstile widget. */
  readonly requireCaptcha?: boolean;
  /** When `true`, instructs the Route Handler to clear all session cookies (e.g., on refresh token reuse detection). */
  readonly clearCookies?: boolean;
  /** When `true`, instructs the Route Handler to clear the short-lived password change ticket cookie (`__Host-tomato_pwd_ticket`). */
  readonly clearPasswordChangeTicket?: boolean;
  readonly cause?: unknown;
}

/**
 * Controlled domain error thrown by `AuthService` / `SessionService` so Route Handlers can map it
 * directly to an HTTP status and standard JSON Error Contract without leaking internal details.
 */
export class AuthDomainError extends Error {
  public readonly status: number;
  public readonly code: ApiErrorCode;
  public readonly details: readonly ApiErrorDetail[];
  public readonly retryAfterSeconds?: number;
  public readonly requireCaptcha?: boolean;
  public readonly clearCookies: boolean;
  public readonly clearPasswordChangeTicket: boolean;

  constructor(options: AuthDomainErrorOptions) {
    super(options.message, { cause: options.cause });
    this.name = 'AuthDomainError';
    this.status = options.status;
    this.code = options.code;
    this.details = options.details ?? [];
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.requireCaptcha = options.requireCaptcha;
    this.clearCookies = options.clearCookies ?? false;
    this.clearPasswordChangeTicket = options.clearPasswordChangeTicket ?? false;
  }
}
