import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { POST as registerPost, runtime as registerRuntime } from '@/app/api/v1/auth/register/route';
import {
  POST as resendPost,
  runtime as resendRuntime,
} from '@/app/api/v1/auth/resend-verification/route';
import { POST as verifyPost, runtime as verifyRuntime } from '@/app/api/v1/auth/verify-email/route';
import type { CaptchaProvider } from '@/core/captcha';
import { getEnv, resetEnvCacheForTesting } from '@/core/config/env';
import { isPostgresUniqueViolation } from '@/core/db/errors';
import { EmailDeliveryError, type EmailMessage, type EmailProvider } from '@/core/email';
import { RateLimiter } from '@/core/redis/rate-limiter';
import type { AuditLogService } from '@/core/security/audit-log.service';
import { extractRequestClientContext } from '@/core/security/client-context';
import { AUTH_CACHE_CONTROL_HEADER } from '@/core/security/http-response';
import {
  AUTH_MESSAGES,
  AuthDomainError,
  AuthService,
  resetAuthServiceForTesting,
  setAuthServiceForTesting,
  type AuthRepository,
} from '@/modules/auth';

const FALLBACK_TEST_ENV: Readonly<Record<string, string>> = {
  APP_URL: 'http://127.0.0.1:3000',
  ALLOWED_ORIGINS: 'http://127.0.0.1:3000',
  DATABASE_URL: 'postgresql://tomato:synthetic@127.0.0.1:5432/tomato_test',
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

describe('Security M2: CSRF/Origin Guard, Anti-Enumeration, Rate-Limit-First & PG 23505 Detection', () => {
  const injectedEnvKeys: string[] = [];
  let allowedOrigin = 'http://127.0.0.1:3000';

  beforeAll(() => {
    // Ensure tests run independently across CI (ALLOWED_ORIGINS=http://127.0.0.1:3000),
    // local machines with `.env.local` (http://localhost:3000), and clean environments without `.env.local`.
    for (const [key, fallbackValue] of Object.entries(FALLBACK_TEST_ENV)) {
      if (!process.env[key]) {
        process.env[key] = fallbackValue;
        injectedEnvKeys.push(key);
      }
    }
    resetEnvCacheForTesting();
    allowedOrigin = getEnv().ALLOWED_ORIGINS[0] ?? 'http://127.0.0.1:3000';
  });

  afterAll(() => {
    for (const key of injectedEnvKeys) {
      delete process.env[key];
    }
    resetEnvCacheForTesting();
  });

  afterEach(() => {
    resetAuthServiceForTesting();
  });

  it('chặn 403 CSRF_VALIDATION_FAILED kèm Cache-Control: no-store khi gọi /register, /verify-email, /resend-verification sai Origin hoặc cross-site', async () => {
    const endpoints = [
      { url: `${allowedOrigin}/api/v1/auth/register`, handler: registerPost },
      { url: `${allowedOrigin}/api/v1/auth/verify-email`, handler: verifyPost },
      { url: `${allowedOrigin}/api/v1/auth/resend-verification`, handler: resendPost },
    ];

    for (const { url, handler } of endpoints) {
      // 1. Missing Origin
      const noOriginRes = await handler(
        new Request(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        }),
      );
      expect(noOriginRes.status).toBe(403);
      expect(noOriginRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
      const noOriginJson = (await noOriginRes.json()) as { error: { code: string } };
      expect(noOriginJson.error.code).toBe('CSRF_VALIDATION_FAILED');

      // 2. Sai Origin (evil domain)
      const evilOriginRes = await handler(
        new Request(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://evil-attacker.invalid',
            'Sec-Fetch-Site': 'same-origin',
          },
          body: JSON.stringify({}),
        }),
      );
      expect(evilOriginRes.status).toBe(403);

      // 3. Cross-site Fetch Metadata
      const crossSiteRes = await handler(
        new Request(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: allowedOrigin,
            'Sec-Fetch-Site': 'cross-site',
          },
          body: JSON.stringify({}),
        }),
      );
      expect(crossSiteRes.status).toBe(403);
    }
  });

  it('chặn JSON payload vượt quá 16 KiB (413) và JSON hỏng (400)', async () => {
    const hugeBody = JSON.stringify({ padding: 'x'.repeat(20_000) });
    const largeRes = await registerPost(
      new Request(`${allowedOrigin}/api/v1/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: allowedOrigin,
          'Sec-Fetch-Site': 'same-origin',
        },
        body: hugeBody,
      }),
    );
    expect(largeRes.status).toBe(413);
    expect(largeRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);

    // Also block streaming bodies > 16 KiB without a Content-Length header to prevent RAM exhaustion.
    const chunkedStream = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        for (let i = 0; i < 20; i += 1) {
          controller.enqueue(encoder.encode('a'.repeat(1024)));
        }
        controller.close();
      },
    });
    const streamedLargeRes = await registerPost(
      new Request(`${allowedOrigin}/api/v1/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: allowedOrigin,
          'Sec-Fetch-Site': 'same-origin',
        },
        body: chunkedStream,
        duplex: 'half',
      } as RequestInit),
    );
    expect(streamedLargeRes.status).toBe(413);

    const invalidJsonRes = await registerPost(
      new Request(`${allowedOrigin}/api/v1/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: allowedOrigin,
          'Sec-Fetch-Site': 'same-origin',
        },
        body: '{not-valid-json',
      }),
    );
    expect(invalidJsonRes.status).toBe(400);
  });

  it('isPostgresUniqueViolation phát hiện đúng cả lỗi pg trực tiếp lẫn lỗi bọc DrizzleQueryError.cause', () => {
    const directPgError = Object.assign(new Error('duplicate key'), {
      code: '23505',
      constraint: 'idx_identities_provider_identifier',
    });
    expect(isPostgresUniqueViolation(directPgError)).toBe(true);
    expect(isPostgresUniqueViolation(directPgError, 'idx_identities_provider_identifier')).toBe(
      true,
    );
    expect(isPostgresUniqueViolation(directPgError, 'other_constraint')).toBe(false);

    const wrappedDrizzleError = new Error('Failed query', { cause: directPgError });
    expect(isPostgresUniqueViolation(wrappedDrizzleError)).toBe(true);

    const unrelatedError = new Error('Connection lost', {
      cause: Object.assign(new Error('timeout'), { code: '57014' }),
    });
    expect(isPostgresUniqueViolation(unrelatedError)).toBe(false);
  });

  it('Rate Limit chạy TRƯỚC khi gọi Turnstile, truy vấn DB hay băm Argon2id', async () => {
    const mockConsume = vi.fn().mockResolvedValue({
      allowed: false,
      limit: 5,
      remaining: 0,
      resetAt: Date.now() + 45_000,
      retryAfterSeconds: 45,
    });
    const mockVerifyCaptcha = vi.fn();
    const mockFindUser = vi.fn();
    const mockSendEmail = vi.fn();

    const service = new AuthService({
      rateLimiter: { consume: mockConsume } as unknown as RateLimiter,
      captchaProvider: { provider: 'stub', verify: mockVerifyCaptcha } as CaptchaProvider,
      repository: { findEmailIdentityWithUser: mockFindUser } as unknown as AuthRepository,
      emailProvider: { provider: 'memory', send: mockSendEmail } as EmailProvider,
      auditLogService: { record: vi.fn() } as unknown as AuditLogService,
      appUrl: allowedOrigin,
    });

    setAuthServiceForTesting(service);

    const response = await registerPost(
      new Request(`${allowedOrigin}/api/v1/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: allowedOrigin,
          'Sec-Fetch-Site': 'same-origin',
          'x-forwarded-for': '198.51.100.77',
        },
        body: JSON.stringify({
          email: 'rate-limited@example.com',
          password: 'short', // Intentionally invalid to confirm rate limiting triggers before Zod validation.
        }),
      }),
    );

    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('45');
    expect(response.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
    const json = (await response.json()) as { error: { code: string; message: string } };
    expect(json.error.code).toBe('RATE_LIMITED');
    expect(mockVerifyCaptcha).not.toHaveBeenCalled();
    expect(mockFindUser).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('Turnstile thất bại bị chặn 400 CAPTCHA_INVALID trước khi truy vấn DB', async () => {
    const mockFindUser = vi.fn();
    const service = new AuthService({
      rateLimiter: {
        consume: vi.fn().mockResolvedValue({
          allowed: true,
          limit: 5,
          remaining: 4,
          resetAt: Date.now() + 60_000,
          retryAfterSeconds: 0,
        }),
      } as unknown as RateLimiter,
      captchaProvider: {
        provider: 'stub',
        verify: vi
          .fn()
          .mockResolvedValue({ success: false, errorCodes: ['invalid-input-response'] }),
      },
      repository: { findEmailIdentityWithUser: mockFindUser } as unknown as AuthRepository,
      emailProvider: { provider: 'memory', send: vi.fn() },
      auditLogService: { record: vi.fn() } as unknown as AuditLogService,
      appUrl: allowedOrigin,
    });

    await expect(
      service.register(
        {
          email: 'bot@example.com',
          password: 'secure passphrase valid 2026',
          fullName: 'Test User',
          username: 'test_bot_user',
          gender: 'male',
          dateOfBirth: '1999-01-01',
          acceptedTerms: true,
          captchaToken: 'invalid-captcha',
        },
        { ipAddress: '198.51.100.12', rateLimitIpKey: '198.51.100.12', userAgent: 'Vitest' },
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthDomainError && err.status === 400 && err.code === 'CAPTCHA_INVALID',
    );

    expect(mockFindUser).not.toHaveBeenCalled();
  });

  it('đăng ký trùng email đã active trả lỗi 409 CONFLICT rõ ràng để điều hướng sang Đăng nhập và ghi Audit Log', async () => {
    const sentMessages: EmailMessage[] = [];
    const auditRecord = vi.fn().mockResolvedValue({ id: 'audit-1' });

    const service = new AuthService({
      rateLimiter: {
        consume: vi.fn().mockResolvedValue({
          allowed: true,
          limit: 5,
          remaining: 4,
          resetAt: Date.now() + 60_000,
          retryAfterSeconds: 0,
        }),
      } as unknown as RateLimiter,
      captchaProvider: {
        provider: 'stub',
        verify: vi.fn().mockResolvedValue({ success: true, errorCodes: [] }),
      },
      repository: {
        findEmailIdentityWithUser: vi.fn().mockResolvedValue({
          user: {
            id: '01950000-0000-7000-8000-000000000001',
            publicId: 'f5c8043b-4661-4c8b-848f-f520c1adb0f7',
            username: 'existing_owner',
            fullName: 'Chủ Tài Khoản',
            gender: 'male',
            dateOfBirth: '1998-05-05',
            status: 'active',
            createdAt: new Date('2025-01-01T00:00:00Z'),
            updatedAt: new Date('2025-01-01T00:00:00Z'),
            deletedAt: null,
          },
          identity: {
            id: '01950000-0000-7000-8000-000000000002',
            userId: '01950000-0000-7000-8000-000000000001',
            provider: 'email_password',
            identifierNormalized: 'existing-active@example.com',
            passwordHash: '$argon2id$v=19$m=19456,t=2,p=1$salt$hash',
            pepperVersion: 1,
            verifiedAt: new Date('2025-01-01T00:00:00Z'),
            failedLoginAttempts: 0,
            createdAt: new Date('2025-01-01T00:00:00Z'),
            updatedAt: new Date('2025-01-01T00:00:00Z'),
          },
        }),
      } as unknown as AuthRepository,
      emailProvider: {
        provider: 'memory',
        send: vi.fn(async (msg: EmailMessage) => {
          sentMessages.push(msg);
        }),
      },
      auditLogService: { record: auditRecord } as unknown as AuditLogService,
      appUrl: allowedOrigin,
    });

    await expect(
      service.register(
        {
          email: 'EXISTING-ACTIVE@example.com',
          password: 'another safe passphrase 2026',
          fullName: 'Người Thử Trùng',
          username: 'another_handle_2026',
          gender: 'female',
          dateOfBirth: '1999-03-03',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        { ipAddress: '198.51.100.20', rateLimitIpKey: '198.51.100.20', userAgent: 'Vitest' },
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthDomainError &&
        err.status === 409 &&
        err.code === 'CONFLICT' &&
        err.message === AUTH_MESSAGES.emailAlreadyExists,
    );

    expect(sentMessages).toHaveLength(0);
    expect(auditRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'REGISTER',
        metadata: expect.objectContaining({ outcome: 'duplicate_existing_account' }),
      }),
    );
  });

  it('khai báo runtime="nodejs" trên mọi route đăng ký/xác minh và chống giả mạo CF-Connecting-IP vượt Rate Limit', () => {
    expect(registerRuntime).toBe('nodejs');
    expect(verifyRuntime).toBe('nodejs');
    expect(resendRuntime).toBe('nodejs');

    // On Vercel, proxy-overwritten `x-vercel-forwarded-for` / `x-real-ip` / `x-forwarded-for` headers
    // must take precedence over client-spoofable `cf-connecting-ip`.
    const spoofedReq = new Request(`${allowedOrigin}/api/v1/auth/register`, {
      method: 'POST',
      headers: {
        'cf-connecting-ip': '198.51.100.250',
        'x-vercel-forwarded-for': '203.0.113.42',
        'x-real-ip': '203.0.113.42',
        'x-forwarded-for': '203.0.113.42',
      },
    });
    expect(extractRequestClientContext(spoofedReq).rateLimitIpKey).toBe('203.0.113.42');

    const realIpReq = new Request(`${allowedOrigin}/api/v1/auth/register`, {
      method: 'POST',
      headers: {
        'cf-connecting-ip': '198.51.100.250',
        'x-real-ip': '203.0.113.55',
      },
    });
    expect(extractRequestClientContext(realIpReq).rateLimitIpKey).toBe('203.0.113.55');
  });

  it('chống TOCTOU Account Takeover: khi tài khoản pending quá hạn vừa được xác minh thành active trong lúc Argon2id chạy -> trả 409 và không gửi OTP', async () => {
    const sendSpy = vi.fn();
    const auditRecord = vi.fn().mockResolvedValue({ id: 'audit-toctou' });
    const fakeTx = {};

    const service = new AuthService({
      rateLimiter: {
        consume: vi.fn().mockResolvedValue({
          allowed: true,
          limit: 5,
          remaining: 4,
          resetAt: Date.now() + 60_000,
          retryAfterSeconds: 0,
        }),
      } as unknown as RateLimiter,
      captchaProvider: {
        provider: 'stub',
        verify: vi.fn().mockResolvedValue({ success: true, errorCodes: [] }),
      },
      repository: {
        getDb: () => ({
          transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(fakeTx),
        }),
        findEmailIdentityWithUser: vi.fn().mockResolvedValue({
          user: {
            id: '01950000-0000-7000-8000-000000000901',
            publicId: 'a5c8043b-4661-4c8b-848f-f520c1adb0f7',
            username: 'pending_expired_user',
            fullName: 'Pending Expired',
            gender: 'other',
            dateOfBirth: '1998-05-05',
            status: 'pending_verification',
            createdAt: new Date('2025-01-01T00:00:00Z'),
            updatedAt: new Date('2025-01-01T00:00:00Z'),
            deletedAt: null,
          },
          identity: {
            id: '01950000-0000-7000-8000-000000000902',
            userId: '01950000-0000-7000-8000-000000000901',
            provider: 'email_password',
            identifierNormalized: 'racing-user@example.com',
            passwordHash: '$argon2id$v=19$m=19456,t=2,p=1$salt$hash',
            pepperVersion: 1,
            verifiedAt: null,
            failedLoginAttempts: 0,
            createdAt: new Date('2025-01-01T00:00:00Z'),
            updatedAt: new Date('2025-01-01T00:00:00Z'),
          },
        }),
        findUserByUsername: vi.fn().mockResolvedValue(null),
        // Simulate the original user completing verification to `active` while Argon2id is running.
        overwriteExpiredPendingUserWithOtp: vi.fn().mockResolvedValue('not_pending'),
      } as unknown as AuthRepository,
      emailProvider: { provider: 'memory', send: sendSpy },
      auditLogService: { record: auditRecord } as unknown as AuditLogService,
      appUrl: allowedOrigin,
    });

    await expect(
      service.register(
        {
          email: 'racing-user@example.com',
          password: 'attacker toctou password 2026!',
          fullName: 'Attacker',
          username: 'attacker_handle',
          gender: 'male',
          dateOfBirth: '1999-03-03',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        { ipAddress: '198.51.100.31', rateLimitIpKey: '198.51.100.31', userAgent: 'Vitest' },
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthDomainError && err.status === 409 && err.code === 'CONFLICT',
    );

    expect(sendSpy).not.toHaveBeenCalled();
  });

  it('/resend-verification cân bằng sàn thời gian phản hồi và không lộ tồn tại email qua lỗi SMTP 503', async () => {
    const allowLimiter = {
      consume: vi.fn().mockResolvedValue({
        allowed: true,
        limit: 5,
        remaining: 4,
        resetAt: Date.now() + 60_000,
        retryAfterSeconds: 0,
      }),
    } as unknown as RateLimiter;

    const fakeTx = {};
    const pendingUser = {
      id: '01950000-0000-7000-8000-000000000911',
      publicId: 'b5c8043b-4661-4c8b-848f-f520c1adb0f7',
      username: 'pending_smtp_user',
      fullName: 'Pending User',
      gender: 'other' as const,
      dateOfBirth: '1998-05-05',
      status: 'pending_verification' as const,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    };

    const service = new AuthService({
      rateLimiter: allowLimiter,
      minResendResponseMs: 60,
      repository: {
        getDb: () => ({
          transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(fakeTx),
        }),
        findEmailIdentityWithUser: vi.fn(async (email: string) =>
          email === 'pending-smtp-fail@example.com'
            ? {
                user: pendingUser,
                identity: {
                  id: '01950000-0000-7000-8000-000000000912',
                  userId: pendingUser.id,
                  provider: 'email_password' as const,
                  identifierNormalized: email,
                  passwordHash: null,
                  pepperVersion: 1,
                  verifiedAt: null,
                  failedLoginAttempts: 0,
                  createdAt: new Date(),
                  updatedAt: new Date(),
                },
              }
            : null,
        ),
        lockUserById: vi.fn().mockResolvedValue(pendingUser),
        reissueEmailVerifyToken: vi.fn().mockResolvedValue(undefined),
      } as unknown as AuthRepository,
      emailProvider: {
        provider: 'smtp',
        send: vi.fn().mockRejectedValue(new EmailDeliveryError('smtp', 'SMTP down')),
      },
      auditLogService: { record: vi.fn() } as unknown as AuditLogService,
      appUrl: allowedOrigin,
    });

    const ctx = {
      ipAddress: '198.51.100.32',
      rateLimitIpKey: '198.51.100.32',
      userAgent: 'Vitest',
    };

    // 1. Non-existent email still enforces the minimum response time floor (>= 60ms).
    const startMissing = Date.now();
    const missingRes = await service.resendVerification({ email: 'missing@example.com' }, ctx);
    const missingElapsed = Date.now() - startMissing;
    expect(missingRes.message).toBe(AUTH_MESSAGES.resendAccepted);
    expect(missingElapsed).toBeGreaterThanOrEqual(50);

    // 2. A pending_verification email encountering an SMTP error still returns the same neutral response as a non-existent email.
    const smtpFailRes = await service.resendVerification(
      { email: 'pending-smtp-fail@example.com' },
      ctx,
    );
    expect(smtpFailRes).toEqual(missingRes);
  });

  it('Audit Q2: /verify-email áp dụng Rate Limit theo email TRƯỚC DB và cân bằng sàn thời gian phản hồi khi email không tồn tại', async () => {
    const findIdentitySpy = vi.fn().mockResolvedValue(null);
    const consumeSpy = vi
      .fn()
      .mockResolvedValueOnce({
        allowed: true,
        limit: 30,
        remaining: 29,
        resetAt: Date.now() + 60_000,
        retryAfterSeconds: 0,
      })
      .mockResolvedValueOnce({
        allowed: false,
        limit: 15,
        remaining: 0,
        resetAt: Date.now() + 45_000,
        retryAfterSeconds: 45,
      });

    const rateLimitedService = new AuthService({
      rateLimiter: { consume: consumeSpy } as unknown as RateLimiter,
      repository: { findEmailIdentityWithUser: findIdentitySpy } as unknown as AuthRepository,
      emailProvider: { provider: 'memory', send: vi.fn() },
      auditLogService: { record: vi.fn() } as unknown as AuditLogService,
      appUrl: allowedOrigin,
    });

    await expect(
      rateLimitedService.verifyEmail(
        { email: 'target@example.com', otpCode: '123456' },
        { ipAddress: '198.51.100.40', rateLimitIpKey: '198.51.100.40', userAgent: 'Vitest' },
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthDomainError &&
        err.status === 429 &&
        err.code === 'RATE_LIMITED' &&
        err.retryAfterSeconds === 45,
    );
    expect(findIdentitySpy).not.toHaveBeenCalled();

    const timingService = new AuthService({
      rateLimiter: {
        consume: vi.fn().mockResolvedValue({
          allowed: true,
          limit: 30,
          remaining: 29,
          resetAt: Date.now() + 60_000,
          retryAfterSeconds: 0,
        }),
      } as unknown as RateLimiter,
      repository: {
        findEmailIdentityWithUser: vi.fn().mockResolvedValue(null),
      } as unknown as AuthRepository,
      emailProvider: { provider: 'memory', send: vi.fn() },
      auditLogService: { record: vi.fn() } as unknown as AuditLogService,
      appUrl: allowedOrigin,
      minResendResponseMs: 60,
    });

    const started = Date.now();
    await expect(
      timingService.verifyEmail(
        { email: 'missing-verify@example.com', otpCode: '123456' },
        { ipAddress: '198.51.100.41', rateLimitIpKey: '198.51.100.41', userAgent: 'Vitest' },
      ),
    ).rejects.toMatchObject({ status: 400, code: 'TOKEN_INVALID' });
    expect(Date.now() - started).toBeGreaterThanOrEqual(50);
  });

  it('đăng ký trùng ID tài khoản (username) trả 409 CONFLICT với lỗi gắn trường username', async () => {
    const service = new AuthService({
      rateLimiter: {
        consume: vi.fn().mockResolvedValue({
          allowed: true,
          limit: 5,
          remaining: 4,
          resetAt: Date.now() + 60_000,
          retryAfterSeconds: 0,
        }),
      } as unknown as RateLimiter,
      captchaProvider: {
        provider: 'stub',
        verify: vi.fn().mockResolvedValue({ success: true, errorCodes: [] }),
      },
      repository: {
        findEmailIdentityWithUser: vi.fn().mockResolvedValue(null),
        findUserByUsername: vi.fn().mockResolvedValue({
          id: '01950000-0000-7000-8000-000000000921',
          publicId: 'c5c8043b-4661-4c8b-848f-f520c1adb0f7',
          username: 'taken_handle',
          fullName: 'Owner',
          gender: 'male',
          dateOfBirth: '1998-05-05',
          status: 'active',
          createdAt: new Date(),
          updatedAt: new Date(),
          deletedAt: null,
        }),
      } as unknown as AuthRepository,
      emailProvider: { provider: 'memory', send: vi.fn() },
      auditLogService: { record: vi.fn() } as unknown as AuditLogService,
      appUrl: allowedOrigin,
    });

    await expect(
      service.register(
        {
          email: 'new-email@example.com',
          password: 'another safe passphrase 2026!',
          fullName: 'New User',
          username: '@TAKEN_HANDLE',
          gender: 'female',
          dateOfBirth: '1999-03-03',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        { ipAddress: '198.51.100.33', rateLimitIpKey: '198.51.100.33', userAgent: 'Vitest' },
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthDomainError &&
        err.status === 409 &&
        err.code === 'CONFLICT' &&
        err.message === AUTH_MESSAGES.usernameAlreadyExists &&
        err.details.some((d) => d.field === 'username'),
    );
  });

  it('TOCTOU Race Condition giữa findEmailIdentityWithUser và findUserByUsername: khi request đồng thời cùng (email, username) vừa commit ở giữa 2 lệnh đọc, vẫn trả 202 thay vì 409', async () => {
    const now = new Date();
    const pendingWinnerUser = {
      id: '01950000-0000-7000-8000-000000000999',
      publicId: 'd5c8043b-4661-4c8b-848f-f520c1adb0f9',
      username: 'race_handle',
      handle: 'race_handle',
      handleNormalized: 'race_handle',
      fullName: 'Race Winner',
      gender: 'other' as const,
      dateOfBirth: '1996-06-15',
      status: 'pending_verification' as const,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };

    // Call 1 (before request A commits): returns null.
    // Call 2 (right after findUserByUsername sees the user committed by request A): returns user + identity with the same email.
    const findEmailSpy = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValue({
        user: pendingWinnerUser,
        identity: {
          id: '01950000-0000-7000-8000-000000000998',
          userId: pendingWinnerUser.id,
          provider: 'email_password',
          identifierNormalized: 'race@tomato.test',
          passwordHash: 'hash',
          pepperVersion: 1,
          verifiedAt: null,
          failedLoginAttempts: 0,
          createdAt: now,
          updatedAt: now,
        },
      });

    const service = new AuthService({
      rateLimiter: {
        consume: vi.fn().mockResolvedValue({
          allowed: true,
          limit: 5,
          remaining: 4,
          resetAt: Date.now() + 60_000,
          retryAfterSeconds: 0,
        }),
      } as unknown as RateLimiter,
      captchaProvider: {
        provider: 'stub',
        verify: vi.fn().mockResolvedValue({ success: true, errorCodes: [] }),
      },
      repository: {
        findEmailIdentityWithUser: findEmailSpy,
        findUserByUsername: vi.fn().mockResolvedValue(pendingWinnerUser),
      } as unknown as AuthRepository,
      emailProvider: { provider: 'memory', send: vi.fn() },
      auditLogService: { record: vi.fn() } as unknown as AuditLogService,
      appUrl: allowedOrigin,
    });

    const result = await service.register(
      {
        email: 'race@tomato.test',
        password: 'strong password anti race 2026',
        fullName: 'Race Winner',
        username: 'race_handle',
        gender: 'other',
        dateOfBirth: '1996-06-15',
        acceptedTerms: true,
        captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
      },
      { ipAddress: '198.51.100.55', rateLimitIpKey: '198.51.100.55', userAgent: 'Vitest' },
    );

    expect(result).toEqual({
      message: AUTH_MESSAGES.registerAccepted,
      verificationRequired: true,
    });
    expect(findEmailSpy).toHaveBeenCalledTimes(2);
  });
});
