import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as registerPost } from '@/app/api/v1/auth/register/route';
import { POST as resendPost } from '@/app/api/v1/auth/resend-verification/route';
import { POST as verifyPost } from '@/app/api/v1/auth/verify-email/route';
import { getCaptchaProvider } from '@/core/captcha';
import { getEnv } from '@/core/config/env';
import { verifyPassword } from '@/core/crypto/password';
import { closeDatabasePool, getDb } from '@/core/db';
import { auditLogs, authIdentities, users, verificationTokens } from '@/core/db/schema';
import {
  closeEmailProvider,
  getEmailProvider,
  type EmailMessage,
  type EmailProvider,
} from '@/core/email';
import { AUTH_RATE_LIMITS, RateLimiter, closeRedisClient, getRedisClient } from '@/core/redis';
import { AuditLogService } from '@/core/security/audit-log.service';
import { AUTH_CACHE_CONTROL_HEADER } from '@/core/security/http-response';
import {
  AUTH_MESSAGES,
  AuthRepository,
  AuthService,
  PENDING_VERIFICATION_EXPIRY_MS,
  resetAuthServiceForTesting,
  setAuthServiceForTesting,
} from '@/modules/auth';

const MAILPIT_API_BASE = 'http://127.0.0.1:8025';

function getTestOrigin(): string {
  // Read the allowed Origin from live config to stay in sync across CI (`http://127.0.0.1:3000`) and `.env.local` (`http://localhost:3000`).
  return getEnv().ALLOWED_ORIGINS[0] ?? 'http://127.0.0.1:3000';
}

let ipCounter = 1;
function nextTestIp(): string {
  ipCounter += 1;
  return `198.51.100.${(ipCounter % 240) + 10}`;
}

function makeUniqueEmail(label: string): string {
  return `m2-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@tomato.test`;
}

function makeUniqueUsername(label: string): string {
  const safeLabel = label
    .replace(/[^a-z0-9_]/gi, '_')
    .slice(0, 10)
    .toLowerCase();
  return `${safeLabel}_${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 6)}`;
}

function makeAuthRequest(pathname: string, body: unknown, ip: string): Request {
  const origin = getTestOrigin();
  return new Request(`${origin}${pathname}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: origin,
      'Sec-Fetch-Site': 'same-origin',
      'x-forwarded-for': ip,
      'user-agent': 'Vitest-M2-Integration/1.0',
    },
    body: JSON.stringify(body),
  });
}

function extractSixDigitOtp(text: string): string {
  const match = /\b(\d{6})\b/.exec(text);
  if (!match?.[1]) {
    throw new Error('Không tìm thấy mã OTP 6 chữ số trong nội dung email');
  }
  return match[1];
}

class MemoryCaptureEmailProvider implements EmailProvider {
  public readonly provider = 'memory' as const;
  public readonly sent: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<void> {
    this.sent.push(message);
  }

  getLatestFor(to: string): EmailMessage | undefined {
    for (let i = this.sent.length - 1; i >= 0; i -= 1) {
      if (this.sent[i]?.to === to) {
        return this.sent[i];
      }
    }
    return undefined;
  }

  getAllFor(to: string): EmailMessage[] {
    return this.sent.filter((msg) => msg.to === to);
  }
}

describe('Integration & Security M2: Đăng ký & Xác minh Email (PostgreSQL + Redis + Mailpit)', () => {
  const testRunPrefix = `tomato:m2:itest:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  const createdEmails = new Set<string>();
  const usedRateLimitIps = new Set<string>();
  let testClockMs = Date.now();
  let emailSpy: MemoryCaptureEmailProvider;
  let testRateLimiter: RateLimiter;

  function installIsolatedAuthService(options?: { readonly useRealSmtp?: boolean }) {
    const db = getDb();
    const redis = getRedisClient();
    testRateLimiter = new RateLimiter(redis, {
      keyPrefix: testRunPrefix,
      now: () => testClockMs,
    });
    emailSpy = new MemoryCaptureEmailProvider();

    const service = new AuthService({
      repository: new AuthRepository(() => db),
      rateLimiter: testRateLimiter,
      emailProvider: options?.useRealSmtp ? getEmailProvider() : emailSpy,
      captchaProvider: getCaptchaProvider(),
      auditLogService: new AuditLogService(() => db),
      appUrl: getTestOrigin(),
      now: () => new Date(testClockMs),
    });

    setAuthServiceForTesting(service);
    return service;
  }

  beforeEach(() => {
    testClockMs = Date.now();
    installIsolatedAuthService();
  });

  afterAll(async () => {
    resetAuthServiceForTesting();
    const db = getDb();
    const redis = getRedisClient();

    for (const email of createdEmails) {
      const rows = await db
        .select({ userId: authIdentities.userId })
        .from(authIdentities)
        .where(eq(authIdentities.identifierNormalized, email));

      for (const row of rows) {
        await db.delete(auditLogs).where(eq(auditLogs.userId, row.userId));
        await db.delete(users).where(eq(users.id, row.userId));
      }

      const limiter = new RateLimiter(redis, {
        keyPrefix: testRunPrefix,
        now: () => testClockMs,
      });
      await limiter.reset(`verify-email:email:${email}`, AUTH_RATE_LIMITS.verifyEmailByEmail);
      await limiter.reset(`resend:cooldown:${email}`, AUTH_RATE_LIMITS.resendVerificationCooldown);
      await limiter.reset(`resend:email15m:${email}`, AUTH_RATE_LIMITS.resendVerificationByEmail);
      await limiter.reset(
        `resend:email1h:${email}`,
        AUTH_RATE_LIMITS.resendVerificationHourlyByEmail,
      );
      await limiter.reset(`register:dup-notice:${email}`, {
        windowSeconds: 15 * 60,
        strategy: 'fixed_window',
      });
    }

    for (const ip of usedRateLimitIps) {
      const limiter = new RateLimiter(redis, {
        keyPrefix: testRunPrefix,
        now: () => testClockMs,
      });
      await limiter.reset(`register:ip:${ip}`, AUTH_RATE_LIMITS.registerByIp);
      await limiter.reset(`verify-email:ip:${ip}`, AUTH_RATE_LIMITS.verifyEmailByIp);
      await limiter.reset(`resend:ip:${ip}`, AUTH_RATE_LIMITS.resendVerificationByIp);
    }

    await Promise.all([closeDatabasePool(), closeRedisClient(), closeEmailProvider()]);
  });

  it('Luồng chuẩn end-to-end (SMTP thật tới Mailpit): Đăng ký -> Nhận OTP qua Mailpit -> Xác minh OTP -> Tài khoản active + Audit Log sạch', async () => {
    installIsolatedAuthService({ useRealSmtp: true });

    const email = makeUniqueEmail('happy-mailpit');
    const username = makeUniqueUsername('happy');
    createdEmails.add(email);
    const ip = nextTestIp();
    usedRateLimitIps.add(ip);
    const rawPassword = 'Safe mailpit integration password 2026!';

    const regRes = await registerPost(
      makeAuthRequest(
        '/api/v1/auth/register',
        {
          email: `  ${email.toUpperCase()}  `,
          password: rawPassword,
          fullName: 'Nguyễn Minh Anh',
          username: `@${username.toUpperCase()}`,
          gender: 'female',
          dateOfBirth: '1999-08-20',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        ip,
      ),
    );

    expect(regRes.status).toBe(202);
    expect(regRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
    const regJson = (await regRes.json()) as Record<string, unknown>;
    expect(regJson).toEqual({
      message: AUTH_MESSAGES.registerAccepted,
      verificationRequired: true,
    });
    // Never expose id or public_id in the registration response.
    expect(regJson).not.toHaveProperty('id');
    expect(regJson).not.toHaveProperty('public_id');
    expect(regJson).not.toHaveProperty('publicId');

    // Verify the email reached Mailpit (HTTP port 8025) and extract the 6-digit OTP.
    const mailpitSearchRes = await fetch(
      `${MAILPIT_API_BASE}/api/v1/search?query=${encodeURIComponent(email)}`,
    );
    expect(mailpitSearchRes.ok).toBe(true);
    const searchData = (await mailpitSearchRes.json()) as {
      messages?: { ID: string; Subject: string }[];
    };
    expect(searchData.messages && searchData.messages.length).toBeGreaterThanOrEqual(1);
    const latestMessageId = searchData.messages![0]!.ID;

    const mailpitMsgRes = await fetch(`${MAILPIT_API_BASE}/api/v1/message/${latestMessageId}`);
    expect(mailpitMsgRes.ok).toBe(true);
    const mailpitMsg = (await mailpitMsgRes.json()) as { Text: string; HTML: string };
    expect(mailpitMsg.HTML).toContain('Nguyễn Minh Anh');
    const otpCode = extractSixDigitOtp(mailpitMsg.Text);

    // Check DB state before verification: pending_verification.
    const db = getDb();
    const [identityBefore] = await db
      .select()
      .from(authIdentities)
      .where(eq(authIdentities.identifierNormalized, email));
    expect(identityBefore).toBeDefined();
    expect(identityBefore!.verifiedAt).toBeNull();
    const [userBefore] = await db.select().from(users).where(eq(users.id, identityBefore!.userId));
    expect(userBefore?.status).toBe('pending_verification');

    // Send POST /api/v1/auth/verify-email with the valid OTP.
    const verifyRes = await verifyPost(
      makeAuthRequest('/api/v1/auth/verify-email', { email, otpCode }, ip),
    );
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
    const verifyJson = (await verifyRes.json()) as { verified: boolean; message: string };
    expect(verifyJson).toEqual({
      verified: true,
      message: AUTH_MESSAGES.emailVerified,
    });

    // Confirm DB state after verification: active, verified_at != null, consumed_at != null.
    const [userAfter] = await db.select().from(users).where(eq(users.id, identityBefore!.userId));
    expect(userAfter?.status).toBe('active');
    const [identityAfter] = await db
      .select()
      .from(authIdentities)
      .where(eq(authIdentities.id, identityBefore!.id));
    expect(identityAfter?.verifiedAt).not.toBeNull();

    const tokensAfter = await db
      .select()
      .from(verificationTokens)
      .where(eq(verificationTokens.userId, identityBefore!.userId));
    expect(tokensAfter).toHaveLength(1);
    expect(tokensAfter[0]?.consumedAt).not.toBeNull();

    // Confirm audit logs record both REGISTER and EMAIL_VERIFIED with no password or OTP leaked.
    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.userId, identityBefore!.userId));
    const actions = logs.map((log) => log.action);
    expect(actions).toContain('REGISTER');
    expect(actions).toContain('EMAIL_VERIFIED');
    const serializedLogs = JSON.stringify(logs);
    expect(serializedLogs).not.toContain(rawPassword);
    expect(serializedLogs).not.toContain(otpCode);

    // Security: reusing an already-verified OTP must fail.
    const reuseRes = await verifyPost(
      makeAuthRequest('/api/v1/auth/verify-email', { email, otpCode }, ip),
    );
    expect(reuseRes.status).toBe(400);
    const reuseJson = (await reuseRes.json()) as { error: { code: string } };
    expect(reuseJson.error.code).toBe('TOKEN_INVALID');
  });

  it('Bảo mật: chặn tuổi < 13 và chặn mật khẩu < 12 hoặc > 128 ký tự (không cắt ngắn)', async () => {
    const db = getDb();

    // 1. Under 13 years old
    const underageEmail = makeUniqueEmail('underage');
    createdEmails.add(underageEmail);
    const ip1 = nextTestIp();
    usedRateLimitIps.add(ip1);
    const underageDob = new Date(testClockMs);
    underageDob.setUTCFullYear(underageDob.getUTCFullYear() - 12);
    const underageIso = underageDob.toISOString().slice(0, 10);

    const underageRes = await registerPost(
      makeAuthRequest(
        '/api/v1/auth/register',
        {
          email: underageEmail,
          password: 'safe passphrase valid length 2026',
          fullName: 'Bạn Nhỏ',
          username: makeUniqueUsername('underage'),
          gender: 'male',
          dateOfBirth: underageIso,
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        ip1,
      ),
    );
    expect(underageRes.status).toBe(400);
    const underageJson = (await underageRes.json()) as {
      error: { code: string; details: { field?: string }[] };
    };
    expect(underageJson.error.code).toBe('VALIDATION_ERROR');
    expect(underageJson.error.details.some((d) => d.field === 'dateOfBirth')).toBe(true);

    // 2. Password < 12 characters
    const shortPassEmail = makeUniqueEmail('short-pass');
    createdEmails.add(shortPassEmail);
    const shortRes = await registerPost(
      makeAuthRequest(
        '/api/v1/auth/register',
        {
          email: shortPassEmail,
          password: '11charsOnly',
          fullName: 'Người Dùng',
          username: makeUniqueUsername('shortp'),
          gender: 'other',
          dateOfBirth: '1998-01-01',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        ip1,
      ),
    );
    expect(shortRes.status).toBe(400);

    // 3. Password > 128 characters (must never silently truncate to 128)
    const longPassEmail = makeUniqueEmail('long-pass');
    createdEmails.add(longPassEmail);
    const longRes = await registerPost(
      makeAuthRequest(
        '/api/v1/auth/register',
        {
          email: longPassEmail,
          password: `Ab3!`.repeat(32) + 'X', // 129 characters
          fullName: 'Người Dùng',
          username: makeUniqueUsername('longp'),
          gender: 'female',
          dateOfBirth: '1998-01-01',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        ip1,
      ),
    );
    expect(longRes.status).toBe(400);

    // Ensure no account was created in the DB.
    for (const blockedEmail of [underageEmail, shortPassEmail, longPassEmail]) {
      const rows = await db
        .select()
        .from(authIdentities)
        .where(eq(authIdentities.identifierNormalized, blockedEmail));
      expect(rows).toHaveLength(0);
    }
  });

  it('Bảo mật: nhập sai OTP 5 lần hủy OTP ngay lập tức (lần thứ 6 nhập đúng OTP cũ vẫn thất bại)', async () => {
    const email = makeUniqueEmail('otp-5-strikes');
    createdEmails.add(email);
    const ip = nextTestIp();
    usedRateLimitIps.add(ip);

    const regRes = await registerPost(
      makeAuthRequest(
        '/api/v1/auth/register',
        {
          email,
          password: 'safe passphrase for otp 2026!',
          fullName: 'Tester OTP',
          username: makeUniqueUsername('otp5'),
          gender: 'male',
          dateOfBirth: '1997-04-12',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        ip,
      ),
    );
    expect(regRes.status).toBe(202);

    const realOtp = extractSixDigitOtp(emailSpy.getLatestFor(email)!.text);
    const wrongOtp = realOtp === '000000' ? '111111' : '000000';

    // Submit 5 consecutive wrong attempts.
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const res = await verifyPost(
        makeAuthRequest('/api/v1/auth/verify-email', { email, otpCode: wrongOtp }, ip),
      );
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('TOKEN_INVALID');
      if (attempt === 5) {
        expect(body.error.message).toContain('đã bị hủy');
      }
    }

    // Check DB: attempt_count === 5 and consumed_at != null.
    const db = getDb();
    const [identity] = await db
      .select()
      .from(authIdentities)
      .where(eq(authIdentities.identifierNormalized, email));
    const [tokenRow] = await db
      .select()
      .from(verificationTokens)
      .where(eq(verificationTokens.userId, identity!.userId));
    expect(tokenRow?.attemptCount).toBe(5);
    expect(tokenRow?.consumedAt).not.toBeNull();

    // Retry with the real OTP after invalidation -> must fail.
    const sixthRes = await verifyPost(
      makeAuthRequest('/api/v1/auth/verify-email', { email, otpCode: realOtp }, ip),
    );
    expect(sixthRes.status).toBe(400);
    const [userRow] = await db.select().from(users).where(eq(users.id, identity!.userId));
    expect(userRow?.status).toBe('pending_verification');
  });

  it('Bảo mật: mã OTP quá hạn 15 phút bị từ chối với TOKEN_EXPIRED', async () => {
    const email = makeUniqueEmail('otp-expired');
    createdEmails.add(email);
    const ip = nextTestIp();
    usedRateLimitIps.add(ip);

    const regRes = await registerPost(
      makeAuthRequest(
        '/api/v1/auth/register',
        {
          email,
          password: 'safe passphrase expired otp 2026!',
          fullName: 'Expired OTP',
          username: makeUniqueUsername('expotp'),
          gender: 'female',
          dateOfBirth: '1997-04-12',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        ip,
      ),
    );
    expect(regRes.status).toBe(202);
    const realOtp = extractSixDigitOtp(emailSpy.getLatestFor(email)!.text);

    // Advance the clock by 15 minutes and 1 second.
    testClockMs += 15 * 60 * 1000 + 1000;

    const verifyRes = await verifyPost(
      makeAuthRequest('/api/v1/auth/verify-email', { email, otpCode: realOtp }, ip),
    );
    expect(verifyRes.status).toBe(400);
    const body = (await verifyRes.json()) as { error: { code: string } };
    expect(body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('Đăng ký trùng email đã active trả 409 CONFLICT rõ ràng để chuyển sang Đăng nhập và giữ nguyên mật khẩu chủ tài khoản', async () => {
    const email = makeUniqueEmail('dup-active');
    createdEmails.add(email);
    const ip = nextTestIp();
    usedRateLimitIps.add(ip);
    const originalPassword = 'original owner password 2026';

    // Step 1: Register and verify so the account becomes `active`.
    const firstReg = await registerPost(
      makeAuthRequest(
        '/api/v1/auth/register',
        {
          email,
          password: originalPassword,
          fullName: 'Chủ Sở Hữu',
          username: makeUniqueUsername('owner'),
          gender: 'male',
          dateOfBirth: '1995-07-07',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        ip,
      ),
    );
    expect(firstReg.status).toBe(202);

    const otp = extractSixDigitOtp(emailSpy.getLatestFor(email)!.text);
    const verified = await verifyPost(
      makeAuthRequest('/api/v1/auth/verify-email', { email, otpCode: otp }, ip),
    );
    expect(verified.status).toBe(200);

    // Step 2: Another user tries to register with the same active email -> returns an explicit 409 CONFLICT.
    const dupReg = await registerPost(
      makeAuthRequest(
        '/api/v1/auth/register',
        {
          email,
          password: 'duplicate attempt password 2026',
          fullName: 'Kẻ Thử Trùng',
          username: makeUniqueUsername('duptry'),
          gender: 'female',
          dateOfBirth: '2001-01-01',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        ip,
      ),
    );

    expect(dupReg.status).toBe(409);
    const dupJson = (await dupReg.json()) as {
      error: { code: string; message: string; details: { field?: string }[] };
    };
    expect(dupJson.error.code).toBe('CONFLICT');
    expect(dupJson.error.message).toBe(AUTH_MESSAGES.emailAlreadyExists);
    expect(dupJson.error.details.some((d) => d.field === 'email')).toBe(true);

    // Do not send any additional email.
    const allMails = emailSpy.getAllFor(email);
    expect(allMails).toHaveLength(1);

    // The account owner's password and status remain unchanged.
    const db = getDb();
    const [identity] = await db
      .select()
      .from(authIdentities)
      .where(eq(authIdentities.identifierNormalized, email));
    const checkOriginal = await verifyPassword(
      originalPassword,
      identity!.passwordHash!,
      identity!.pepperVersion,
    );
    expect(checkOriginal.valid).toBe(true);
  });

  it('Bảo mật (Race Condition): 2 request đăng ký trùng đồng thời (Promise.all) không gây lỗi 500 và chỉ tạo đúng 1 tài khoản', async () => {
    const email = makeUniqueEmail('race-cond');
    createdEmails.add(email);
    const ip1 = nextTestIp();
    const ip2 = nextTestIp();
    usedRateLimitIps.add(ip1);
    usedRateLimitIps.add(ip2);

    const payload = {
      email,
      password: 'strong password anti race 2026',
      fullName: 'Race User',
      username: makeUniqueUsername('race'),
      gender: 'other',
      dateOfBirth: '1996-06-15',
      acceptedTerms: true,
      captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
    };

    const [resA, resB] = await Promise.all([
      registerPost(makeAuthRequest('/api/v1/auth/register', payload, ip1)),
      registerPost(makeAuthRequest('/api/v1/auth/register', payload, ip2)),
    ]);

    expect(resA.status).toBe(202);
    expect(resB.status).toBe(202);
    expect(resA.status).not.toBe(500);
    expect(resB.status).not.toBe(500);

    const db = getDb();
    const identities = await db
      .select()
      .from(authIdentities)
      .where(eq(authIdentities.identifierNormalized, email));
    expect(identities).toHaveLength(1);
  });

  it('Resend OTP: ép cooldown 60s, vô hiệu hóa OTP cũ khi cấp OTP mới và chặn khi vượt 5 lần/giờ', async () => {
    // Align the test clock to the start of a full hour (+10s) for deterministic 1-hour window testing.
    testClockMs = Math.ceil(Date.now() / 3_600_000) * 3_600_000 + 10_000;

    const email = makeUniqueEmail('resend-flow');
    createdEmails.add(email);
    const ip = nextTestIp();
    usedRateLimitIps.add(ip);

    const regRes = await registerPost(
      makeAuthRequest(
        '/api/v1/auth/register',
        {
          email,
          password: 'safe password for resend test 2026',
          fullName: 'Resend User',
          username: makeUniqueUsername('resend'),
          gender: 'male',
          dateOfBirth: '1998-02-14',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        ip,
      ),
    );
    expect(regRes.status).toBe(202);
    const firstOtp = extractSixDigitOtp(emailSpy.getLatestFor(email)!.text);

    // 1. Immediate resend (< 60s) -> blocked with 429 + Retry-After.
    const tooEarlyRes = await resendPost(
      makeAuthRequest('/api/v1/auth/resend-verification', { email }, ip),
    );
    expect(tooEarlyRes.status).toBe(429);
    expect(Number(tooEarlyRes.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);

    // 2. After 61s (simulating Redis 60s TTL expiration): resend succeeds and invalidates the old OTP.
    testClockMs += 61_000;
    await testRateLimiter.reset(
      `resend:cooldown:${email}`,
      AUTH_RATE_LIMITS.resendVerificationCooldown,
    );
    const resend1 = await resendPost(
      makeAuthRequest('/api/v1/auth/resend-verification', { email }, ip),
    );
    expect(resend1.status).toBe(200);
    const secondOtp = extractSixDigitOtp(emailSpy.getLatestFor(email)!.text);

    // On a rare collision (1/10^6 chance), at minimum verify the tokens table marked the old token consumed_at != null.
    const db = getDb();
    const [identity] = await db
      .select()
      .from(authIdentities)
      .where(eq(authIdentities.identifierNormalized, email));
    const allTokens = await db
      .select()
      .from(verificationTokens)
      .where(eq(verificationTokens.userId, identity!.userId));
    expect(allTokens).toHaveLength(2);
    const consumedCount = allTokens.filter((t) => t.consumedAt !== null).length;
    expect(consumedCount).toBe(1);

    if (firstOtp !== secondOtp) {
      const oldOtpRes = await verifyPost(
        makeAuthRequest('/api/v1/auth/verify-email', { email, otpCode: firstOtp }, ip),
      );
      expect(oldOtpRes.status).toBe(400);
    }

    // 3. Keep resending across distinct 15-minute windows to verify the per-email 5/hour cap.
    // 1 resend already succeeded (resend1). Perform 4 more (5/hour total) from different IPs.
    for (let i = 0; i < 4; i += 1) {
      // Shift 31 minutes after the 2nd attempt to clear two 15-minute windows (weightedPrev = 0) while staying in the same 1-hour window.
      testClockMs += i === 2 ? 31 * 60 * 1000 : 65_000;
      await testRateLimiter.reset(
        `resend:cooldown:${email}`,
        AUTH_RATE_LIMITS.resendVerificationCooldown,
      );
      const resendIp = nextTestIp();
      usedRateLimitIps.add(resendIp);

      const res = await resendPost(
        makeAuthRequest('/api/v1/auth/resend-verification', { email }, resendIp),
      );
      expect(res.status).toBe(200);
    }

    // The 6th resend within the same hour (even after the 65s cooldown and IP change) must return 429 RATE_LIMITED.
    testClockMs += 65_000;
    await testRateLimiter.reset(
      `resend:cooldown:${email}`,
      AUTH_RATE_LIMITS.resendVerificationCooldown,
    );
    const sixthIp = nextTestIp();
    usedRateLimitIps.add(sixthIp);
    const sixthResend = await resendPost(
      makeAuthRequest('/api/v1/auth/resend-verification', { email }, sixthIp),
    );
    expect(sixthResend.status).toBe(429);
    const sixthBody = (await sixthResend.json()) as { error: { code: string } };
    expect(sixthBody.error.code).toBe('RATE_LIMITED');

    // Finally, verify with the latest OTP -> the account transitions to `active`.
    const latestOtp = extractSixDigitOtp(emailSpy.getLatestFor(email)!.text);
    const finalVerify = await verifyPost(
      makeAuthRequest('/api/v1/auth/verify-email', { email, otpCode: latestOtp }, ip),
    );
    expect(finalVerify.status).toBe(200);
  });

  it('Bảo mật: vượt ngưỡng Rate Limit trên /register (> 5 lần / 15 phút theo IP) trả về 429 + Retry-After', async () => {
    const sharedIp = nextTestIp();
    usedRateLimitIps.add(sharedIp);

    for (let i = 1; i <= 5; i += 1) {
      const email = makeUniqueEmail(`rl-${i}`);
      createdEmails.add(email);
      const res = await registerPost(
        makeAuthRequest(
          '/api/v1/auth/register',
          {
            email,
            password: 'safe password rate limit test 2026',
            fullName: `RL User ${i}`,
            username: makeUniqueUsername(`rl${i}`),
            gender: 'other',
            dateOfBirth: '1999-09-09',
            acceptedTerms: true,
            captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
          },
          sharedIp,
        ),
      );
      expect(res.status).toBe(202);
    }

    const sixthEmail = makeUniqueEmail('rl-6-blocked');
    createdEmails.add(sixthEmail);
    const blockedRes = await registerPost(
      makeAuthRequest(
        '/api/v1/auth/register',
        {
          email: sixthEmail,
          password: 'safe password rate limit test 2026',
          fullName: 'RL User 6',
          username: makeUniqueUsername('rl6'),
          gender: 'other',
          dateOfBirth: '1999-09-09',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        sharedIp,
      ),
    );

    expect(blockedRes.status).toBe(429);
    expect(blockedRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
    expect(Number(blockedRes.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
    const body = (await blockedRes.json()) as { error: { code: string } };
    expect(body.error.code).toBe('RATE_LIMITED');
  });

  it('Bảo mật: đăng ký trùng tài khoản pending_verification (< 24h không bị tráo mật khẩu; >= 24h cho phép đăng ký đè)', async () => {
    const email = makeUniqueEmail('pending-takeover');
    createdEmails.add(email);
    const ip = nextTestIp();
    usedRateLimitIps.add(ip);
    const victimPassword = 'original victim password 2026!';
    const attackerPassword = 'attacker replacement password 2026!';
    const victimUsername = makeUniqueUsername('victim');

    // 1. Victim registers (pending_verification).
    const first = await registerPost(
      makeAuthRequest(
        '/api/v1/auth/register',
        {
          email,
          password: victimPassword,
          fullName: 'Nạn Nhân',
          username: victimUsername,
          gender: 'female',
          dateOfBirth: '1999-01-01',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        ip,
      ),
    );
    expect(first.status).toBe(202);

    // 2. After 2 minutes (< 24h), attacker registers with the same email and a different password.
    testClockMs += 2 * 60 * 1000;
    await testRateLimiter.reset(
      `resend:cooldown:${email}`,
      AUTH_RATE_LIMITS.resendVerificationCooldown,
    );
    const second = await registerPost(
      makeAuthRequest(
        '/api/v1/auth/register',
        {
          email,
          password: attackerPassword,
          fullName: 'Kẻ Tấn Công',
          username: makeUniqueUsername('attacker'),
          gender: 'male',
          dateOfBirth: '2000-02-02',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        ip,
      ),
    );
    expect(second.status).toBe(202);

    const db = getDb();
    const [identityMid] = await db
      .select()
      .from(authIdentities)
      .where(eq(authIdentities.identifierNormalized, email));
    // The victim's password stays intact and is not overwritten.
    expect(
      (await verifyPassword(victimPassword, identityMid!.passwordHash!, identityMid!.pepperVersion))
        .valid,
    ).toBe(true);
    expect(
      (
        await verifyPassword(
          attackerPassword,
          identityMid!.passwordHash!,
          identityMid!.pepperVersion,
        )
      ).valid,
    ).toBe(false);

    // 3. After 25 hours (>= 24h unverified expiry), a new user is allowed to cleanly overwrite the registration.
    testClockMs += PENDING_VERIFICATION_EXPIRY_MS + 60 * 60 * 1000;
    const newOwnerPassword = 'new valid owner password after 24h!';
    const thirdIp = nextTestIp();
    usedRateLimitIps.add(thirdIp);

    const third = await registerPost(
      makeAuthRequest(
        '/api/v1/auth/register',
        {
          email,
          password: newOwnerPassword,
          fullName: 'Người Dùng Mới',
          username: makeUniqueUsername('newowner'),
          gender: 'other',
          dateOfBirth: '1998-08-08',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        thirdIp,
      ),
    );
    expect(third.status).toBe(202);

    const [identityAfter] = await db
      .select()
      .from(authIdentities)
      .where(eq(authIdentities.identifierNormalized, email));
    expect(
      (
        await verifyPassword(
          newOwnerPassword,
          identityAfter!.passwordHash!,
          identityAfter!.pepperVersion,
        )
      ).valid,
    ).toBe(true);
  });

  it('Lưu đúng fullName, username (@handle duy nhất), gender và chặn trùng username khác email với 409 CONFLICT trên PostgreSQL thật', async () => {
    const email1 = makeUniqueEmail('uname-1');
    const email2 = makeUniqueEmail('uname-2');
    const sharedUsername = makeUniqueUsername('shared');
    createdEmails.add(email1);
    createdEmails.add(email2);
    const ip = nextTestIp();
    usedRateLimitIps.add(ip);

    const first = await registerPost(
      makeAuthRequest(
        '/api/v1/auth/register',
        {
          email: email1,
          password: 'safe password user one 2026!',
          fullName: 'Trần Gia Huy',
          username: `@${sharedUsername.toUpperCase()}`,
          gender: 'male',
          dateOfBirth: '1999-05-05',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        ip,
      ),
    );
    expect(first.status).toBe(202);

    const db = getDb();
    const [createdUser] = await db.select().from(users).where(eq(users.username, sharedUsername));
    expect(createdUser).toBeDefined();
    expect(createdUser?.username).toBe(sharedUsername);
    expect(createdUser?.fullName).toBe('Trần Gia Huy');
    expect(createdUser?.gender).toBe('male');

    const second = await registerPost(
      makeAuthRequest(
        '/api/v1/auth/register',
        {
          email: email2,
          password: 'safe password user two 2026!',
          fullName: 'Người Khác',
          username: sharedUsername,
          gender: 'female',
          dateOfBirth: '2000-01-01',
          acceptedTerms: true,
          captchaToken: 'XXXX.DUMMY.TOKEN.XXXX',
        },
        ip,
      ),
    );
    expect(second.status).toBe(409);
    const secondJson = (await second.json()) as {
      error: { code: string; message: string; details: { field?: string }[] };
    };
    expect(secondJson.error.code).toBe('CONFLICT');
    expect(secondJson.error.message).toBe(AUTH_MESSAGES.usernameAlreadyExists);
    expect(secondJson.error.details.some((d) => d.field === 'username')).toBe(true);
  });
});
