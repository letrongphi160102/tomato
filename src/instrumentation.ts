import * as Sentry from '@sentry/nextjs';

export async function register(): Promise<void> {
  // 1. Fail-fast environment variable validation on Node.js server startup (without requiring secrets during `next build`).
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.NEXT_PHASE !== 'phase-production-build'
  ) {
    const { EnvValidationError, getEnv } = await import('@/core/config/env');
    try {
      getEnv();
    } catch (error) {
      // Next.js may catch errors thrown by register() yet leave the HTTP server listening.
      // Terminate the process immediately to guarantee strict fail-fast behavior on misconfiguration.
      // Only print the message for EnvValidationError (guaranteed to contain variable names only, never secret values).
      console.error(
        error instanceof EnvValidationError
          ? error.message
          : 'Lỗi cấu hình biến môi trường khi khởi động ứng dụng',
      );
      process.exit(1);
    }

    await import('../sentry.server.config');
  }

  if (process.env.NEXT_RUNTIME === 'edge') {
    await import('../sentry.edge.config');
  }
}

export const onRequestError = Sentry.captureRequestError;
