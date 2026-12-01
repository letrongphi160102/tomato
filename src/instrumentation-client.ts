import '@/core/validation/zod-config';
import * as Sentry from '@sentry/nextjs';

import {
  SENTRY_PRIVACY_DATA_COLLECTION,
  isThirdPartyBrowserNoiseEvent,
  scrubSentryBreadcrumb,
  scrubSentryEvent,
} from '@/core/monitoring/sentry-scrub';

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() || undefined;
const isProduction = process.env.NODE_ENV === 'production';

// Disable Session Replay across authentication flows to eliminate any risk of recording
// password entry, OTP codes, or account recovery tokens.
Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: process.env.NODE_ENV ?? 'development',
  dataCollection: SENTRY_PRIVACY_DATA_COLLECTION,
  tracesSampleRate: isProduction ? 0.1 : 0,
  ignoreErrors: [
    /\bzaloJSV2\s+is\s+not\s+defined\b/i,
    /\bWeixinJSBridge\s+is\s+not\s+defined\b/i,
    /\b__gCrWeb\b/i,
  ],
  beforeSend: (event) => (isThirdPartyBrowserNoiseEvent(event) ? null : scrubSentryEvent(event)),
  beforeBreadcrumb: (breadcrumb) => scrubSentryBreadcrumb(breadcrumb),
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
