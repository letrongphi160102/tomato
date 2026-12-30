import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { resetEnvCacheForTesting } from '@/core/config/env';
import {
  DB_POOL_DEFAULTS,
  buildDatabasePoolConfig,
  checkDatabaseHealth,
  closeDatabasePool,
  getDatabasePool,
} from '@/core/db';

const FALLBACK_TEST_ENV: Readonly<Record<string, string>> = {
  APP_URL: 'http://127.0.0.1:3000',
  ALLOWED_ORIGINS: 'http://127.0.0.1:3000',
  DATABASE_URL:
    'postgresql://tomato:synthetic@ep-synthetic-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
  DB_POOL_MAX: '5',
  REDIS_PROVIDER: 'local',
  REDIS_URL: 'redis://127.0.0.1:6379',
  JWT_SECRET: 'test-only-synthetic-jwt-secret-value-at-least-32-chars',
  OTP_SECRET: 'test-only-synthetic-otp-secret-value-at-least-32-chars',
  CURRENT_PEPPER_VERSION: '1',
  PASSWORD_PEPPER_SECRETS: '{"1":"test-only-synthetic-pepper-secret-v1-at-least-32-chars"}',
  EMAIL_PROVIDER: 'smtp',
  EMAIL_FROM: 'Tomato Test <no-reply@tomato.local>',
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: '1025',
  SMTP_SECURE: 'false',
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
  TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
};

describe('Unit: PostgreSQL pool config & cold-start resilience (TOMATO-WEB-8)', () => {
  const originalEnvValues = new Map<string, string | undefined>();

  beforeAll(() => {
    for (const [key, value] of Object.entries(FALLBACK_TEST_ENV)) {
      originalEnvValues.set(key, process.env[key]);
      process.env[key] = value;
    }
    resetEnvCacheForTesting();
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    await closeDatabasePool();
  });

  afterAll(() => {
    for (const [key, originalValue] of originalEnvValues.entries()) {
      if (originalValue === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalValue;
      }
    }
    resetEnvCacheForTesting();
  });

  it('cấu hình connectionTimeoutMillis đủ cho Neon scale-to-zero cold start và bật TCP keepalive', () => {
    const config = buildDatabasePoolConfig({
      DATABASE_URL:
        'postgresql://tomato:synthetic@ep-synthetic-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
      DB_POOL_MAX: 5,
    });

    expect(config).toEqual({
      connectionString:
        'postgresql://tomato:synthetic@ep-synthetic-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=verify-full',
      max: 5,
      idleTimeoutMillis: DB_POOL_DEFAULTS.idleTimeoutMillis,
      connectionTimeoutMillis: DB_POOL_DEFAULTS.connectionTimeoutMillis,
      statement_timeout: DB_POOL_DEFAULTS.statementTimeoutMs,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
      allowExitOnIdle: true,
    });

    const pool = getDatabasePool();

    expect(pool.options.connectionString).toBe(
      'postgresql://tomato:synthetic@ep-synthetic-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=verify-full',
    );
    expect(pool.options.max).toBe(5);
    expect(pool.options.connectionTimeoutMillis).toBe(10_000);
    expect(pool.options.idleTimeoutMillis).toBe(30_000);
    expect(pool.options.statement_timeout).toBe(5_000);
    expect(pool.options.keepAlive).toBe(true);
    expect(pool.options.keepAliveInitialDelayMillis).toBe(10_000);
    expect(pool.options.allowExitOnIdle).toBe(true);
  });

  it('checkDatabaseHealth chờ đủ thời gian cold start (> 3s) thay vì báo lỗi sớm ở 2s', async () => {
    vi.useFakeTimers();
    const pool = getDatabasePool();

    let resolveQuery: ((value: unknown) => void) | undefined;
    vi.spyOn(pool, 'query').mockImplementation(
      (() =>
        new Promise((resolve) => {
          resolveQuery = resolve;
        })) as typeof pool.query,
    );

    const healthPromise = checkDatabaseHealth();

    await vi.advanceTimersByTimeAsync(4_000);
    resolveQuery?.({ rows: [{ '?column?': 1 }] });

    await expect(healthPromise).resolves.toBe(true);
  });

  it('checkDatabaseHealth trả false khi quá timeout và không rò rỉ unhandledRejection khi query reject sau đó', async () => {
    const unhandledRejections: unknown[] = [];
    const onUnhandledRejection = (reason: unknown) => {
      unhandledRejections.push(reason);
    };
    process.on('unhandledRejection', onUnhandledRejection);

    try {
      const pool = getDatabasePool();
      let rejectQuery: ((reason?: unknown) => void) | undefined;
      vi.spyOn(pool, 'query').mockImplementation(
        (() =>
          new Promise((_, reject) => {
            rejectQuery = reject;
          })) as typeof pool.query,
      );

      const healthy = await checkDatabaseHealth(20);
      expect(healthy).toBe(false);

      rejectQuery?.(new Error('Connection terminated due to connection timeout'));
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(unhandledRejections).toHaveLength(0);
    } finally {
      process.off('unhandledRejection', onUnhandledRejection);
    }
  });
});
