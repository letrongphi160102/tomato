import * as Sentry from '@sentry/nextjs';

import {
  SENTRY_PRIVACY_DATA_COLLECTION,
  scrubSentryBreadcrumb,
  scrubSentryEvent,
} from '@/core/monitoring/sentry-scrub';

const dsn = process.env.SENTRY_DSN?.trim() || undefined;
const isProduction = process.env.NODE_ENV === 'production';

Sentry.init({
  dsn,
  // Disable completely when SENTRY_DSN is unset so local dev/test runs make zero outbound requests.
  enabled: Boolean(dsn),
  environment: process.env.NODE_ENV ?? 'development',
  // Disable automatic collection of cookies, headers, bodies, query params, DB params, and PII (Sentry v11).
  dataCollection: SENTRY_PRIVACY_DATA_COLLECTION,
  // Sample 10% of production traces to stay within the Sentry Free tier quota.
  tracesSampleRate: isProduction ? 0.1 : 0,
  beforeSend: (event) => scrubSentryEvent(event),
  beforeBreadcrumb: (breadcrumb) => scrubSentryBreadcrumb(breadcrumb),
});
