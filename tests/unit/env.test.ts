import { describe, expect, it } from 'vitest';

import { EnvValidationError, parseEnv } from '@/core/config/env';

function createBaseEnv(overrides: Record<string, string | undefined> = {}) {
  return {
    NODE_ENV: 'development',
    APP_URL: 'http://localhost:3000',
    ALLOWED_ORIGINS: 'http://localhost:3000, http://127.0.0.1:3000/callback',
    LOG_LEVEL: 'debug',
    DATABASE_URL: 'postgresql://tomato:tomato_dev_password@127.0.0.1:5432/tomato_dev',
    DB_POOL_MAX: '10',
    REDIS_PROVIDER: 'local',
    REDIS_URL: 'redis://127.0.0.1:6379',
    UPSTASH_REDIS_REST_URL: '',
    UPSTASH_REDIS_REST_TOKEN: '',
    JWT_SECRET: 'unit-test-only-jwt-secret-value-at-least-32-chars',
    OTP_SECRET: 'unit-test-only-otp-secret-value-at-least-32-chars',
    CURRENT_PEPPER_VERSION: '1',
    PASSWORD_PEPPER_SECRETS: JSON.stringify({
      '1': 'unit-test-only-pepper-v1-secret-at-least-32-chars',
    }),
    EMAIL_PROVIDER: 'smtp',
    EMAIL_FROM: 'Tomato <no-reply@tomato.local>',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '1025',
    SMTP_SECURE: 'false',
    SMTP_USER: '',
    SMTP_PASS: '',
    BREVO_API_KEY: '',
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
    SENTRY_DSN: '',
    NEXT_PUBLIC_SENTRY_DSN: '',
    ...overrides,
  };
}

describe('parseEnv (fail-fast Zod validation)', () => {
  it('chấp nhận cấu hình local dev đầy đủ và chuẩn hóa giá trị', () => {
    const env = parseEnv(createBaseEnv());

    expect(env.NODE_ENV).toBe('development');
    expect(env.REDIS_PROVIDER).toBe('local');
    expect(env.SMTP_SECURE).toBe(false);
    expect(env.ALLOWED_ORIGINS).toEqual(['http://localhost:3000', 'http://127.0.0.1:3000']);
    expect(env.PASSWORD_PEPPER_SECRETS[1]).toBe(
      'unit-test-only-pepper-v1-secret-at-least-32-chars',
    );
    expect(env.SENTRY_DSN).toBeUndefined();

    const withDefaultSecure = parseEnv(createBaseEnv({ SMTP_SECURE: '' }));
    expect(withDefaultSecure.SMTP_SECURE).toBe(false);

    const withTrueSecure = parseEnv(createBaseEnv({ SMTP_SECURE: 'true' }));
    expect(withTrueSecure.SMTP_SECURE).toBe(true);
  });

  it('chấp nhận cấu hình production hợp lệ với Upstash và Brevo', () => {
    const env = parseEnv(
      createBaseEnv({
        NODE_ENV: 'production',
        APP_URL: 'https://tomato.example.com',
        ALLOWED_ORIGINS: undefined,
        LOG_LEVEL: undefined,
        REDIS_PROVIDER: 'upstash',
        REDIS_URL: undefined,
        UPSTASH_REDIS_REST_URL: 'https://example-upstash.upstash.io',
        UPSTASH_REDIS_REST_TOKEN: 'synthetic-upstash-token-for-unit-test',
        EMAIL_PROVIDER: 'brevo',
        SMTP_HOST: undefined,
        SMTP_PORT: undefined,
        BREVO_API_KEY: 'synthetic-brevo-key-for-unit-test',
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'prod-site-key-non-dummy',
        TURNSTILE_SECRET_KEY: 'prod-secret-key-non-dummy',
      }),
    );

    expect(env.NODE_ENV).toBe('production');
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.REDIS_PROVIDER).toBe('upstash');
    expect(env.EMAIL_PROVIDER).toBe('brevo');
    expect(env.ALLOWED_ORIGINS).toEqual(['https://tomato.example.com']);
  });

  it('fail-fast khi JWT_SECRET ngắn hơn 32 ký tự và không in giá trị secret ra lỗi', () => {
    const shortSecret = 'too-short-secret-value';

    try {
      parseEnv(createBaseEnv({ JWT_SECRET: shortSecret }));
      expect.unreachable('Phải ném EnvValidationError');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      const err = error as EnvValidationError;
      expect(err.issues.some((issue) => issue.path === 'JWT_SECRET')).toBe(true);
      expect(err.message).not.toContain(shortSecret);
    }
  });

  it('fail-fast khi OTP_SECRET trùng với JWT_SECRET', () => {
    const sharedSecret = 'unit-test-shared-secret-value-at-least-32-chars';

    expect(() =>
      parseEnv(createBaseEnv({ JWT_SECRET: sharedSecret, OTP_SECRET: sharedSecret })),
    ).toThrow(EnvValidationError);
  });

  it('fail-fast khi CURRENT_PEPPER_VERSION không có trong PASSWORD_PEPPER_SECRETS', () => {
    expect(() =>
      parseEnv(
        createBaseEnv({
          CURRENT_PEPPER_VERSION: '2',
          PASSWORD_PEPPER_SECRETS: JSON.stringify({
            '1': 'unit-test-only-pepper-v1-secret-at-least-32-chars',
          }),
        }),
      ),
    ).toThrow(EnvValidationError);

    // Every Pepper version (including legacy versions during key rotation) must be distinct from JWT_SECRET/OTP_SECRET.
    const sharedJwtSecret = 'unit-test-shared-jwt-and-old-pepper-at-least-32-chars';
    expect(() =>
      parseEnv(
        createBaseEnv({
          JWT_SECRET: sharedJwtSecret,
          CURRENT_PEPPER_VERSION: '2',
          PASSWORD_PEPPER_SECRETS: JSON.stringify({
            '1': sharedJwtSecret,
            '2': 'unit-test-only-pepper-v2-secret-at-least-32-chars',
          }),
        }),
      ),
    ).toThrow(EnvValidationError);
  });

  it('fail-fast khi REDIS_PROVIDER=upstash nhưng thiếu thông tin kết nối Upstash', () => {
    expect(() =>
      parseEnv(
        createBaseEnv({
          REDIS_PROVIDER: 'upstash',
          UPSTASH_REDIS_REST_URL: '',
          UPSTASH_REDIS_REST_TOKEN: '',
        }),
      ),
    ).toThrow(EnvValidationError);
  });

  it('chặn APP_URL dùng http://, SMTP thiếu credentials và Turnstile dummy key trong production', () => {
    try {
      parseEnv(
        createBaseEnv({
          NODE_ENV: 'production',
          APP_URL: 'http://tomato.example.com',
          SMTP_USER: '',
          SMTP_PASS: '',
          NEXT_PUBLIC_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
          TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
        }),
      );
      expect.unreachable('Phải ném EnvValidationError');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      const paths = (error as EnvValidationError).issues.map((i) => i.path);
      expect(paths).toContain('APP_URL');
      expect(paths).toContain('SMTP_USER');
      expect(paths).toContain('NEXT_PUBLIC_TURNSTILE_SITE_KEY');
      expect(paths).toContain('TURNSTILE_SECRET_KEY');
    }
  });

  it('M5: hỗ trợ EMAIL_PROVIDER=mailpit|gmail|brevo, chặn mailpit trên production và ép credentials cho gmail', () => {
    const localMailpit = parseEnv(
      createBaseEnv({
        EMAIL_PROVIDER: 'mailpit',
        SMTP_HOST: '',
        SMTP_PORT: '',
      }),
    );
    expect(localMailpit.EMAIL_PROVIDER).toBe('mailpit');

    const prodGmail = parseEnv(
      createBaseEnv({
        NODE_ENV: 'production',
        APP_URL: 'https://tomato.example.com',
        EMAIL_PROVIDER: 'gmail',
        SMTP_HOST: '',
        SMTP_PORT: '',
        SMTP_USER: 'tomato.demo@gmail.com',
        SMTP_PASS: 'synthetic-app-password-16ch',
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'prod-site-key-non-dummy',
        TURNSTILE_SECRET_KEY: 'prod-secret-key-non-dummy',
      }),
    );
    expect(prodGmail.EMAIL_PROVIDER).toBe('gmail');

    expect(() =>
      parseEnv(
        createBaseEnv({
          NODE_ENV: 'production',
          APP_URL: 'https://tomato.example.com',
          EMAIL_PROVIDER: 'mailpit',
          NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'prod-site-key-non-dummy',
          TURNSTILE_SECRET_KEY: 'prod-secret-key-non-dummy',
        }),
      ),
    ).toThrow(EnvValidationError);

    expect(() =>
      parseEnv(
        createBaseEnv({
          EMAIL_PROVIDER: 'gmail',
          SMTP_USER: '',
          SMTP_PASS: '',
        }),
      ),
    ).toThrow(EnvValidationError);
  });

  it('M6: hỗ trợ STORAGE_PROVIDER=local|vercel_blob và fail-fast khi vercel_blob thiếu BLOB_READ_WRITE_TOKEN', () => {
    const defaultLocal = parseEnv(createBaseEnv());
    expect(defaultLocal.STORAGE_PROVIDER).toBe('local');
    expect(defaultLocal.LOCAL_STORAGE_DIR).toBe('.tomato-storage');

    const autoBlob = parseEnv(
      createBaseEnv({
        BLOB_READ_WRITE_TOKEN: 'synthetic-vercel-blob-token-for-unit-test',
      }),
    );
    expect(autoBlob.STORAGE_PROVIDER).toBe('vercel_blob');

    expect(() =>
      parseEnv(
        createBaseEnv({
          STORAGE_PROVIDER: 'vercel_blob',
          BLOB_READ_WRITE_TOKEN: '',
        }),
      ),
    ).toThrow(EnvValidationError);
  });

  it('M8: hỗ trợ REALTIME_PROVIDER=local|ably, tự chọn local ở NODE_ENV=test và fail-fast khi ably thiếu/sai key', () => {
    const defaultLocal = parseEnv(createBaseEnv());
    expect(defaultLocal.REALTIME_PROVIDER).toBe('local');

    // In development, a valid ABLY_API_KEY automatically enables ably.
    const autoAblyDev = parseEnv(
      createBaseEnv({
        NODE_ENV: 'development',
        ABLY_API_KEY: 'syntheticApp.syntheticKey:syntheticSecretValueNotReal',
      }),
    );
    expect(autoAblyDev.REALTIME_PROVIDER).toBe('ably');

    // Under NODE_ENV=test, default to local even if ABLY_API_KEY is set in .env.local to avoid network calls.
    const testDefaultLocal = parseEnv(
      createBaseEnv({
        NODE_ENV: 'test',
        ABLY_API_KEY: 'syntheticApp.syntheticKey:syntheticSecretValueNotReal',
      }),
    );
    expect(testDefaultLocal.REALTIME_PROVIDER).toBe('local');

    // Explicitly setting REALTIME_PROVIDER=ably with a missing or malformed key must fail fast without leaking the key value.
    expect(() =>
      parseEnv(
        createBaseEnv({
          REALTIME_PROVIDER: 'ably',
          ABLY_API_KEY: '',
        }),
      ),
    ).toThrow(EnvValidationError);

    const malformedKey = 'malformed-key-without-colon';
    try {
      parseEnv(
        createBaseEnv({
          REALTIME_PROVIDER: 'ably',
          ABLY_API_KEY: malformedKey,
        }),
      );
      expect.unreachable('Phải ném EnvValidationError');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as EnvValidationError).message).not.toContain(malformedKey);
    }
  });

  it('M12: hỗ trợ 3 biến Metered phía Server dạng optional, kiểm tra domain chặt chống SSRF và không lộ giá trị lỗi', () => {
    const withoutMetered = parseEnv(createBaseEnv());
    expect(withoutMetered.METERED_DOMAIN).toBeUndefined();
    expect(withoutMetered.METERED_SECRET_KEY).toBeUndefined();
    expect(withoutMetered.METERED_TURN_API_KEY).toBeUndefined();

    const withMetered = parseEnv(
      createBaseEnv({
        METERED_DOMAIN: 'TOMATO-SOCIAL.METERED.LIVE',
        METERED_SECRET_KEY: 'synthetic-metered-secret-key-for-test',
        METERED_TURN_API_KEY: 'synthetic-metered-turn-api-key-for-test',
      }),
    );
    expect(withMetered.METERED_DOMAIN).toBe('tomato-social.metered.live');
    expect(withMetered.METERED_SECRET_KEY).toBe('synthetic-metered-secret-key-for-test');
    expect(withMetered.METERED_TURN_API_KEY).toBe('synthetic-metered-turn-api-key-for-test');

    for (const invalidDomain of [
      'https://tomato-social.metered.live',
      'tomato-social.metered.live/path',
      '127.0.0.1',
      'localhost',
      '169.254.169.254',
    ]) {
      try {
        parseEnv(createBaseEnv({ METERED_DOMAIN: invalidDomain }));
        expect.unreachable(`Phải từ chối METERED_DOMAIN không hợp lệ: ${invalidDomain}`);
      } catch (error) {
        expect(error).toBeInstanceOf(EnvValidationError);
        expect((error as EnvValidationError).message).not.toContain(invalidDomain);
      }
    }
  });

  it('E1: chỉ tự động thêm VERCEL_BRANCH_URL & VERCEL_URL vào ALLOWED_ORIGINS khi VERCEL_ENV=preview (giữ nguyên 100% ở Production)', () => {
    const previewEnv = parseEnv(
      createBaseEnv({
        NODE_ENV: 'production',
        VERCEL_ENV: 'preview',
        APP_URL: 'https://tomato-theta-livid.vercel.app',
        ALLOWED_ORIGINS: 'https://tomato-theta-livid.vercel.app',
        VERCEL_BRANCH_URL: 'tomato-git-feature-mini-fishing-demo.vercel.app',
        VERCEL_URL: 'https://tomato-abc123-demo.vercel.app',
        EMAIL_PROVIDER: 'brevo',
        BREVO_API_KEY: 'synthetic-brevo-key-for-unit-test',
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'prod-site-key-non-dummy',
        TURNSTILE_SECRET_KEY: 'prod-secret-key-non-dummy',
      }),
    );

    expect(previewEnv.ALLOWED_ORIGINS).toEqual([
      'https://tomato-theta-livid.vercel.app',
      'https://tomato-git-feature-mini-fishing-demo.vercel.app',
      'https://tomato-abc123-demo.vercel.app',
    ]);

    // Production MUST ignore VERCEL_BRANCH_URL / VERCEL_URL completely.
    const prodEnv = parseEnv(
      createBaseEnv({
        NODE_ENV: 'production',
        VERCEL_ENV: 'production',
        APP_URL: 'https://tomato-theta-livid.vercel.app',
        ALLOWED_ORIGINS: 'https://tomato-theta-livid.vercel.app',
        VERCEL_BRANCH_URL: 'tomato-git-feature-mini-fishing-demo.vercel.app',
        VERCEL_URL: 'tomato-abc123-demo.vercel.app',
        EMAIL_PROVIDER: 'brevo',
        BREVO_API_KEY: 'synthetic-brevo-key-for-unit-test',
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'prod-site-key-non-dummy',
        TURNSTILE_SECRET_KEY: 'prod-secret-key-non-dummy',
      }),
    );

    expect(prodEnv.ALLOWED_ORIGINS).toEqual(['https://tomato-theta-livid.vercel.app']);

    // Malformed preview hostnames (paths, ports, IPs) are safely ignored.
    const malformedPreview = parseEnv(
      createBaseEnv({
        NODE_ENV: 'production',
        VERCEL_ENV: 'preview',
        APP_URL: 'https://tomato-theta-livid.vercel.app',
        ALLOWED_ORIGINS: 'https://tomato-theta-livid.vercel.app',
        VERCEL_BRANCH_URL: 'evil.example/path',
        VERCEL_URL: '127.0.0.1',
        EMAIL_PROVIDER: 'brevo',
        BREVO_API_KEY: 'synthetic-brevo-key-for-unit-test',
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'prod-site-key-non-dummy',
        TURNSTILE_SECRET_KEY: 'prod-secret-key-non-dummy',
      }),
    );

    expect(malformedPreview.ALLOWED_ORIGINS).toEqual(['https://tomato-theta-livid.vercel.app']);
  });
});
