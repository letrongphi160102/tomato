import type { ApiErrorCode, ApiErrorDetail } from '@/core/security/http-response';

export const CINEMA_DOMAIN_ERROR_BRAND = Symbol.for('tomato.cinema.CinemaDomainError');

export interface CinemaDomainErrorOptions {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly message: string;
  readonly details?: readonly ApiErrorDetail[];
  readonly retryAfterSeconds?: number;
  readonly activeRoomPublicId?: string;
}

export class CinemaDomainError extends Error {
  public readonly [CINEMA_DOMAIN_ERROR_BRAND] = true as const;
  public readonly status: number;
  public readonly code: ApiErrorCode;
  public readonly details?: readonly ApiErrorDetail[];
  public readonly retryAfterSeconds?: number;
  public readonly activeRoomPublicId?: string;

  constructor(options: CinemaDomainErrorOptions) {
    super(options.message);
    this.name = 'CinemaDomainError';
    this.status = options.status;
    this.code = options.code;
    this.details = options.details;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.activeRoomPublicId = options.activeRoomPublicId;
  }
}

/**
 * Cross-chunk safe guard for `CinemaDomainError`.
 * Necessary because Next.js Turbopack dev mode can bundle route handlers into separate server
 * chunks while `globalThis.__tomatoCinemaService` holds a singleton from an earlier chunk.
 */
export function isCinemaDomainError(error: unknown): error is CinemaDomainError {
  if (error instanceof CinemaDomainError) {
    return true;
  }
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const candidate = error as Record<PropertyKey, unknown>;
  if (candidate[CINEMA_DOMAIN_ERROR_BRAND] === true) {
    return (
      typeof candidate.status === 'number' &&
      typeof candidate.code === 'string' &&
      typeof candidate.message === 'string'
    );
  }
  return (
    candidate.name === 'CinemaDomainError' &&
    typeof candidate.status === 'number' &&
    typeof candidate.code === 'string' &&
    typeof candidate.message === 'string'
  );
}
