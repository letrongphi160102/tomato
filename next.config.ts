import { withSentryConfig } from '@sentry/nextjs/config';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Suppress X-Powered-By header to reduce server fingerprinting.
  poweredByHeader: false,

  // Keep native/socket packages external to the Next.js bundler:
  // - @node-rs/argon2 ships a native Rust addon (.node) that breaks if bundled.
  // - sharp ships native libvips C++ binaries required at runtime on Node.js.
  // - pino & pino-pretty spawn worker threads (thread-stream) resolving on-disk file paths.
  // - nodemailer uses raw Node.js TCP/TLS sockets that trigger bundler warnings on Turbopack.
  serverExternalPackages: [
    '@node-rs/argon2',
    'sharp',
    'pino',
    'pino-pretty',
    'nodemailer',
    '@ably/pubsub-server',
  ],

  async headers() {
    return [
      {
        source: '/science-museum/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        // Unversioned attribution manifest uses a short SWR cache so credit updates propagate cleanly.
        source: '/science-museum/credits.json',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, stale-while-revalidate=86400',
          },
        ],
      },
    ];
  },
};

const hasSentryUploadAuth = Boolean(
  process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT,
);

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !hasSentryUploadAuth,
  telemetry: false,
  // Only create/finalize Sentry releases when upload credentials are configured.
  release: {
    create: hasSentryUploadAuth,
    finalize: hasSentryUploadAuth,
  },
  // Only generate/upload source maps when Sentry credentials exist (keeps local/CI builds clean),
  // and delete `.map` files after upload so original source code is never exposed publicly.
  sourcemaps: {
    disable: !hasSentryUploadAuth,
    deleteSourcemapsAfterUpload: true,
  },
  // Strip debug logging and Session Replay code from the client bundle.
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
    excludeReplayShadowDom: true,
    excludeReplayIframe: true,
    excludeReplayWorker: true,
  },
});
