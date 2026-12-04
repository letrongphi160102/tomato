import type { ApiErrorCode, ApiErrorDetail } from '@/core/security/http-response';

export class DiaryDomainError extends Error {
  public readonly status: number;
  public readonly code: ApiErrorCode;
  public readonly details?: readonly ApiErrorDetail[];
  public readonly retryAfterSeconds?: number;
  public readonly etag?: string;

  constructor(options: {
    readonly status: number;
    readonly code: ApiErrorCode;
    readonly message: string;
    readonly details?: readonly ApiErrorDetail[];
    readonly retryAfterSeconds?: number;
    readonly etag?: string;
  }) {
    super(options.message);
    this.name = 'DiaryDomainError';
    this.status = options.status;
    this.code = options.code;
    this.details = options.details;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.etag = options.etag;
  }
}
