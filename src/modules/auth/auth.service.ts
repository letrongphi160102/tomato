import 'server-only';

import { randomInt } from 'node:crypto';

import { getCaptchaProvider, type CaptchaProvider } from '@/core/captcha';
import { getEnv } from '@/core/config/env';
import { generatePublicId, generateUuidV7 } from '@/core/crypto/id';
import { generateOtpCode, hashOtpCode, verifyOtpCode } from '@/core/crypto/otp';
import {
  EnvPepperSecretProvider,
  hashPassword,
  verifyDummyPassword,
  verifyPassword,
  type PepperSecretProvider,
} from '@/core/crypto/password';
import {
  generateSecureToken,
  hashScopedTokenSha256,
  hashTokenSha256,
  timingSafeEqualHex,
} from '@/core/crypto/token';
import { isPostgresUniqueViolation } from '@/core/db';
import type { UserGender, UserRow, UserStatus } from '@/core/db/schema';
import {
  EmailDeliveryError,
  buildAccountLockedAlertEmail,
  buildPasswordChangeOtpEmail,
  buildPasswordChangedAlertEmail,
  buildPasswordResetAlertEmail,
  buildPasswordResetLinkEmail,
  buildVerificationOtpEmail,
  getEmailProvider,
  type EmailProvider,
} from '@/core/email';
import { logger } from '@/core/logger';
import {
  AUTH_RATE_LIMITS,
  getLoginBruteForceGuard,
  getRateLimiter,
  type LoginBruteForceStore,
  type RateLimiter,
} from '@/core/redis';
import { getAuditLogService, type AuditLogService } from '@/core/security/audit-log.service';
import type { RequestClientContext } from '@/core/security/client-context';
import { formatZodErrorDetails } from '@/core/security/http-response';
import { AuthDomainError } from '@/modules/auth/auth.errors';
import { AUTH_MESSAGES } from '@/modules/auth/auth.messages';
import {
  assertCanChangeOwnPassword,
  type AuthenticatedPrincipal,
} from '@/modules/auth/auth.policy';
import { AuthRepository, type IdentityWithUser } from '@/modules/auth/auth.repository';
import {
  changePasswordInputSchema,
  createRegisterInputSchema,
  forgotPasswordInputSchema,
  getWeakPasswordContextViolation,
  loginInputSchema,
  resendVerificationInputSchema,
  resetPasswordInputSchema,
  verifyEmailInputSchema,
  verifyPasswordChangeOtpInputSchema,
} from '@/modules/auth/auth.schemas';
import { parseDeviceInfo } from '@/modules/auth/device-info';
import {
  SessionService,
  isSessionCurrentlyActive,
  toPublicUserProfile,
  type CreatedSessionResult,
  type IssuedSessionTokens,
  type PublicUserProfile,
} from '@/modules/auth/session.service';

export const EMAIL_VERIFY_OTP_TTL_MINUTES = 15;
export const EMAIL_VERIFY_OTP_TTL_MS = EMAIL_VERIFY_OTP_TTL_MINUTES * 60 * 1000;
export const EMAIL_VERIFY_OTP_MAX_ATTEMPTS = 5;
export const RESEND_COOLDOWN_SECONDS = AUTH_RATE_LIMITS.resendVerificationCooldown.windowSeconds;
export const PASSWORD_RESET_TOKEN_TTL_MINUTES = 15;
export const PASSWORD_RESET_TOKEN_TTL_MS = PASSWORD_RESET_TOKEN_TTL_MINUTES * 60 * 1000;
export const PASSWORD_CHANGE_OTP_TTL_MINUTES = 10;
export const PASSWORD_CHANGE_OTP_TTL_MS = PASSWORD_CHANGE_OTP_TTL_MINUTES * 60 * 1000;
export const PASSWORD_CHANGE_OTP_MAX_ATTEMPTS = 5;
export const PASSWORD_CHANGE_TICKET_TTL_MINUTES = 10;
export const PASSWORD_CHANGE_TICKET_TTL_MS = PASSWORD_CHANGE_TICKET_TTL_MINUTES * 60 * 1000;
export const PASSWORD_CHANGE_TICKET_MAX_ATTEMPTS = 5;
export const CHANGE_PASSWORD_OTP_COOLDOWN_SECONDS =
  AUTH_RATE_LIMITS.changePasswordOtpCooldown.windowSeconds;
// Consecutive failed login threshold per account (aggregated across all IPs) that triggers automatic `locked` status (Section 4.2).
export const ACCOUNT_LOCK_FAILED_ATTEMPTS_THRESHOLD = 50;
// After 24 hours without verification, a pending_verification account can be overwritten by a new registration (Section 4.1).
export const PENDING_VERIFICATION_EXPIRY_MS = 24 * 60 * 60 * 1000;
// Minimum response time floor + jitter for `/resend-verification` and `/verify-email` to eliminate timing oracles
// between non-existent emails (~5ms) and `pending_verification` emails (SMTP dispatch / DB transaction).
export const DEFAULT_MIN_RESEND_RESPONSE_MS = 250;
// Minimum response time floor + jitter for `/login` 401 INVALID_CREDENTIALS branches
// to mask timing differences between a single INSERT (non-existent email) and a full DB transaction (wrong password).
export const DEFAULT_MIN_LOGIN_FAILURE_RESPONSE_MS = 350;
const RESEND_TIMING_JITTER_MS = 75;

export interface RegisterResult {
  readonly message: string;
  readonly verificationRequired: true;
}

export interface VerifyEmailResult {
  readonly verified: true;
  readonly message: string;
}

export interface ResendVerificationResult {
  readonly message: string;
  readonly cooldownSeconds: number;
}

export interface LoginResult {
  readonly user: PublicUserProfile;
  readonly message: string;
  readonly tokens: IssuedSessionTokens;
}

export interface ForgotPasswordResult {
  readonly message: string;
  readonly expiresInMinutes: number;
}

export interface ResetPasswordResult {
  readonly reset: true;
  readonly message: string;
}

export interface RequestPasswordChangeOtpResult {
  readonly message: string;
  readonly cooldownSeconds: number;
  readonly expiresInMinutes: number;
}

export interface VerifyPasswordChangeOtpResult {
  readonly verified: true;
  readonly expiresInMinutes: number;
  readonly message: string;
  /** Opaque 256-bit ticket returned to the Route Handler layer to set as an `HttpOnly` cookie (NEVER exposed in web JSON bodies). */
  readonly ticket: string;
}

export interface ChangePasswordResult {
  readonly changed: true;
  readonly revokedOtherSessionsCount: number;
  readonly message: string;
  readonly tokens: IssuedSessionTokens;
}

export interface AuthServiceDependencies {
  readonly repository?: AuthRepository;
  readonly sessionService?: SessionService;
  readonly rateLimiter?: RateLimiter;
  readonly loginProtection?: LoginBruteForceStore;
  readonly emailProvider?: EmailProvider;
  readonly captchaProvider?: CaptchaProvider;
  readonly auditLogService?: AuditLogService;
  readonly pepperProvider?: PepperSecretProvider;
  readonly appUrl?: string;
  readonly now?: () => Date;
  /** Minimum response time floor (ms) for `/resend-verification` & `/verify-email` (defaults to 250ms in prod/dev, 0ms in test). */
  readonly minResendResponseMs?: number;
  /** Minimum response time floor (ms) for `/login` 401 branches (defaults to 350ms in prod/dev, 0ms in test). */
  readonly minLoginFailureResponseMs?: number;
}

type VerifyOtpTransactionOutcome =
  | { readonly kind: 'verified' }
  | { readonly kind: 'invalid' }
  | { readonly kind: 'expired' }
  | { readonly kind: 'max_attempts' }
  | { readonly kind: 'wrong_code'; readonly remainingAttempts: number };

type LoginTransactionOutcome =
  | { readonly kind: 'created'; readonly created: CreatedSessionResult; readonly user: UserRow }
  | { readonly kind: 'status_changed'; readonly status: UserStatus };

type ForgotPasswordTransactionOutcome =
  | { readonly kind: 'issued'; readonly user: UserRow }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'not_verified' }
  | { readonly kind: 'suspended' };

type ResetPasswordTransactionOutcome =
  | {
      readonly kind: 'reset';
      readonly user: UserRow;
      readonly email: string;
      readonly unlockedFromLocked: boolean;
      readonly revokedSessionsCount: number;
    }
  | { readonly kind: 'invalid' }
  | { readonly kind: 'expired' }
  | { readonly kind: 'password_violation'; readonly message: string };

type RequestPasswordChangeOtpTransactionOutcome =
  | { readonly kind: 'issued'; readonly user: UserRow; readonly email: string }
  | { readonly kind: 'unauthorized' };

type VerifyPasswordChangeOtpTransactionOutcome =
  | { readonly kind: 'issued'; readonly rawTicket: string }
  | { readonly kind: 'unauthorized' }
  | { readonly kind: 'otp_invalid' }
  | { readonly kind: 'otp_expired' }
  | { readonly kind: 'otp_max_attempts' }
  | { readonly kind: 'otp_wrong'; readonly remainingAttempts: number };

type ChangePasswordTransactionOutcome =
  | {
      readonly kind: 'changed';
      readonly user: UserRow;
      readonly email: string;
      readonly created: CreatedSessionResult;
      readonly revokedOtherSessionsCount: number;
    }
  | { readonly kind: 'unauthorized' }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'ticket_invalid' }
  | { readonly kind: 'ticket_expired' }
  | { readonly kind: 'ticket_max_attempts' };

/**
 * Core Auth domain service (completely decoupled from Next.js HTTP/cookies).
 */
export class AuthService {
  private readonly repository: AuthRepository;
  private readonly sessionService: SessionService;
  private readonly rateLimiter: RateLimiter;
  private readonly loginProtection: LoginBruteForceStore;
  private readonly emailProvider: EmailProvider;
  private readonly captchaProvider: CaptchaProvider;
  private readonly auditLogService: AuditLogService;
  private readonly pepperProvider: PepperSecretProvider;
  private readonly appUrlOverride?: string;
  private readonly now: () => Date;
  private readonly minResendResponseMs: number;
  private readonly minLoginFailureResponseMs: number;

  constructor(deps: AuthServiceDependencies = {}) {
    this.repository = deps.repository ?? new AuthRepository();
    this.rateLimiter = deps.rateLimiter ?? getRateLimiter();
    this.loginProtection = deps.loginProtection ?? getLoginBruteForceGuard();
    this.emailProvider = deps.emailProvider ?? getEmailProvider();
    this.captchaProvider = deps.captchaProvider ?? getCaptchaProvider();
    this.auditLogService = deps.auditLogService ?? getAuditLogService();
    this.pepperProvider = deps.pepperProvider ?? new EnvPepperSecretProvider();
    this.appUrlOverride = deps.appUrl;
    this.now = deps.now ?? (() => new Date());
    this.minResendResponseMs =
      deps.minResendResponseMs ??
      (process.env.NODE_ENV === 'test' ? 0 : DEFAULT_MIN_RESEND_RESPONSE_MS);
    this.minLoginFailureResponseMs =
      deps.minLoginFailureResponseMs ??
      (process.env.NODE_ENV === 'test' ? 0 : DEFAULT_MIN_LOGIN_FAILURE_RESPONSE_MS);
    this.sessionService =
      deps.sessionService ??
      new SessionService({
        repository: this.repository,
        rateLimiter: this.rateLimiter,
        auditLogService: this.auditLogService,
        now: this.now,
      });
  }

  /**
   * Register a new account and issue an email verification OTP (Section 4.1).
   * - Enforce IP rate limiting BEFORE heavy validation, Turnstile verification, Argon2id hashing, or DB queries.
   * - If the email already exists (active/locked/suspended/deleted): return an explicit `409 CONFLICT` to redirect to Login.
   * - If the email is `pending_verification`: prevent password overwrite within the 24h window and issue a fresh OTP.
   * - Guard against concurrent registration race conditions by catching PostgreSQL error `23505`.
   */
  async register(rawInput: unknown, context: RequestClientContext): Promise<RegisterResult> {
    // 1. Enforce IP rate limit first (Section 6.4: 5 requests / 15 minutes per IP).
    const ipLimit = await this.rateLimiter.consume(
      `register:ip:${context.rateLimitIpKey}`,
      AUTH_RATE_LIMITS.registerByIp,
    );
    if (!ipLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(ipLimit.retryAfterSeconds),
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    // 2. Strictly validate input payload with Zod.
    const parsed = createRegisterInputSchema(this.now).safeParse(rawInput);
    if (!parsed.success) {
      throw new AuthDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: AUTH_MESSAGES.validationFailed,
        details: formatZodErrorDetails(parsed.error),
      });
    }
    const input = parsed.data;

    // 3. Verify Cloudflare Turnstile server-side before spending CPU on Argon2id or writing to the DB.
    const captchaResult = await this.captchaProvider.verify({
      token: input.captchaToken,
      remoteIp: context.ipAddress,
    });
    if (!captchaResult.success) {
      throw new AuthDomainError({
        status: 400,
        code: 'CAPTCHA_INVALID',
        message: AUTH_MESSAGES.captchaInvalid,
      });
    }

    const currentTime = this.now();
    const existing = await this.repository.findEmailIdentityWithUser(input.email);

    if (existing) {
      await this.handleExistingAccountRegistration(existing, input, context, currentTime);
      return {
        message: AUTH_MESSAGES.registerAccepted,
        verificationRequired: true,
      };
    }

    const existingUsername = await this.repository.findUserByUsername(input.username);
    if (existingUsername) {
      // Guard against TOCTOU race condition when 2 concurrent requests register the same (email, username):
      // if request A committed right between request B's `findEmailIdentityWithUser` and `findUserByUsername`,
      // re-check by email so concurrent duplicate registrations follow the proper flow (returning 202 for pending).
      const concurrentByEmail = await this.repository.findEmailIdentityWithUser(input.email);
      if (concurrentByEmail) {
        await this.handleConcurrentDuplicateRegistration(input.email, context, concurrentByEmail);
        return {
          message: AUTH_MESSAGES.registerAccepted,
          verificationRequired: true,
        };
      }

      throw new AuthDomainError({
        status: 409,
        code: 'CONFLICT',
        message: AUTH_MESSAGES.usernameAlreadyExists,
        details: [{ field: 'username', message: AUTH_MESSAGES.usernameAlreadyExists }],
      });
    }

    if (
      typeof this.repository.isHandleReservedByOtherUser === 'function' &&
      (await this.repository.isHandleReservedByOtherUser(input.username, null, currentTime))
    ) {
      throw new AuthDomainError({
        status: 409,
        code: 'CONFLICT',
        message: AUTH_MESSAGES.usernameAlreadyExists,
        details: [{ field: 'username', message: AUTH_MESSAGES.usernameAlreadyExists }],
      });
    }

    // 4. Hash password with Argon2id + Pepper outside the DB transaction to avoid holding a PG connection during CPU work.
    const { hash: passwordHash, pepperVersion } = await hashPassword(
      input.password,
      this.pepperProvider,
    );
    const userId = generateUuidV7();
    const publicId = generatePublicId();
    const identityId = generateUuidV7();
    const otpCode = generateOtpCode();
    const otpTokenHash = hashOtpCode(otpCode, { userId, purpose: 'email_verify' });
    const otpExpiresAt = new Date(currentTime.getTime() + EMAIL_VERIFY_OTP_TTL_MS);

    try {
      await this.repository.getDb().transaction(async (tx) => {
        await this.repository.createPendingUserWithIdentityAndOtp(
          {
            userId,
            publicId,
            identityId,
            emailNormalized: input.email,
            username: input.username,
            fullName: input.fullName,
            gender: input.gender,
            dateOfBirth: input.dateOfBirth,
            passwordHash,
            pepperVersion,
            otpTokenHash,
            otpExpiresAt,
            now: currentTime,
          },
          tx,
        );

        await this.auditLogService.record(
          {
            userId,
            action: 'REGISTER',
            ipAddress: context.ipAddress,
            userAgent: context.userAgent,
            metadata: {
              provider: 'email_password',
              outcome: 'created',
            },
          },
          tx,
        );
      });
    } catch (error) {
      // Handle concurrent registration race condition (PostgreSQL 23505):
      // distinguish username collision with a different email (409 username) vs. same-email double submit.
      if (isPostgresUniqueViolation(error)) {
        if (
          isPostgresUniqueViolation(error, 'users_username_unique') ||
          isPostgresUniqueViolation(error, 'idx_users_handle_norm')
        ) {
          const winnerByEmail = await this.repository.findEmailIdentityWithUser(input.email);
          if (!winnerByEmail || winnerByEmail.user.username !== input.username) {
            throw new AuthDomainError({
              status: 409,
              code: 'CONFLICT',
              message: AUTH_MESSAGES.usernameAlreadyExists,
              details: [{ field: 'username', message: AUTH_MESSAGES.usernameAlreadyExists }],
            });
          }
        }
        await this.handleConcurrentDuplicateRegistration(input.email, context);
        return {
          message: AUTH_MESSAGES.registerAccepted,
          verificationRequired: true,
        };
      }
      throw error;
    }

    // Record a 60s cooldown to prevent immediate OTP resend right after initial OTP dispatch.
    await this.rateLimiter.consume(
      `resend:cooldown:${input.email}`,
      AUTH_RATE_LIMITS.resendVerificationCooldown,
    );

    await this.sendVerificationOtpEmail(input.email, input.fullName, otpCode);

    return {
      message: AUTH_MESSAGES.registerAccepted,
      verificationRequired: true,
    };
  }

  /**
   * Verify email address using a 6-digit OTP code (Section 4.1).
   * - Uses `SELECT ... FOR UPDATE` inside a transaction to increment failed attempts atomically.
   * - Immediately invalidates the OTP after 5 failed attempts (`consumed_at = NOW()`).
   * - On match: transitions user to `active`, sets `verified_at` & `consumed_at`, and records `EMAIL_VERIFIED` audit log.
   */
  async verifyEmail(rawInput: unknown, context: RequestClientContext): Promise<VerifyEmailResult> {
    const ipLimit = await this.rateLimiter.consume(
      `verify-email:ip:${context.rateLimitIpKey}`,
      AUTH_RATE_LIMITS.verifyEmailByIp,
    );
    if (!ipLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(ipLimit.retryAfterSeconds),
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    const parsed = verifyEmailInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AuthDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: AUTH_MESSAGES.validationFailed,
        details: formatZodErrorDetails(parsed.error),
      });
    }
    const input = parsed.data;

    // Additional per-email rate limit runs BEFORE DB queries to block distributed multi-IP OTP exhaustion attacks.
    const emailLimit = await this.rateLimiter.consume(
      `verify-email:email:${input.email}`,
      AUTH_RATE_LIMITS.verifyEmailByEmail,
    );
    if (!emailLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(emailLimit.retryAfterSeconds),
        retryAfterSeconds: emailLimit.retryAfterSeconds,
      });
    }

    const startedAtMs = Date.now();
    const existing = await this.repository.findEmailIdentityWithUser(input.email);
    if (!existing || existing.user.status !== 'pending_verification') {
      await this.equalizeResponseDuration(startedAtMs, this.minResendResponseMs);
      throw new AuthDomainError({
        status: 400,
        code: 'TOKEN_INVALID',
        message: AUTH_MESSAGES.otpInvalidOrExpired,
      });
    }

    const currentTime = this.now();

    // Important: return a discriminated result instead of throwing inside the transaction,
    // so `attempt_count` increments or `consumed_at` updates on invalid attempts are NOT rolled back by PostgreSQL.
    // Always lock `users FOR UPDATE` BEFORE `verification_tokens` to maintain a consistent lock order
    // (preventing deadlocks and race conditions with concurrent OTP resends).
    const outcome = await this.repository
      .getDb()
      .transaction<VerifyOtpTransactionOutcome>(async (tx) => {
        const lockedUser = await this.repository.lockUserById(existing.user.id, tx, 'update');
        if (!lockedUser || lockedUser.status !== 'pending_verification') {
          return { kind: 'invalid' };
        }

        const token = await this.repository.lockLatestUnconsumedEmailVerifyToken(
          existing.user.id,
          tx,
        );

        if (!token) {
          return { kind: 'invalid' };
        }

        if (token.expiresAt.getTime() <= currentTime.getTime()) {
          await this.repository.consumeVerificationToken(
            token.id,
            existing.user.id,
            currentTime,
            tx,
          );
          return { kind: 'expired' };
        }

        if (token.attemptCount >= EMAIL_VERIFY_OTP_MAX_ATTEMPTS) {
          await this.repository.consumeVerificationToken(
            token.id,
            existing.user.id,
            currentTime,
            tx,
          );
          return { kind: 'max_attempts' };
        }

        const matched = verifyOtpCode(input.otpCode, token.tokenHash, {
          userId: existing.user.id,
          purpose: 'email_verify',
        });

        if (!matched) {
          const nextAttempts = token.attemptCount + 1;
          const exhausted = nextAttempts >= EMAIL_VERIFY_OTP_MAX_ATTEMPTS;
          await this.repository.updateVerificationTokenAttempt(
            token.id,
            existing.user.id,
            nextAttempts,
            exhausted ? currentTime : null,
            tx,
          );

          if (exhausted) {
            return { kind: 'max_attempts' };
          }
          return {
            kind: 'wrong_code',
            remainingAttempts: EMAIL_VERIFY_OTP_MAX_ATTEMPTS - nextAttempts,
          };
        }

        const activated = await this.repository.activateUserAndConsumeEmailVerifyTokens(
          existing.user.id,
          existing.identity.id,
          currentTime,
          tx,
        );

        if (!activated) {
          return { kind: 'invalid' };
        }

        await this.auditLogService.record(
          {
            userId: existing.user.id,
            action: 'EMAIL_VERIFIED',
            ipAddress: context.ipAddress,
            userAgent: context.userAgent,
            metadata: {
              provider: 'email_password',
            },
          },
          tx,
        );

        return { kind: 'verified' };
      });

    switch (outcome.kind) {
      case 'verified':
        return {
          verified: true,
          message: AUTH_MESSAGES.emailVerified,
        };
      case 'expired':
        await this.equalizeResponseDuration(startedAtMs, this.minResendResponseMs);
        throw new AuthDomainError({
          status: 400,
          code: 'TOKEN_EXPIRED',
          message: AUTH_MESSAGES.otpExpired,
        });
      case 'max_attempts':
        await this.equalizeResponseDuration(startedAtMs, this.minResendResponseMs);
        throw new AuthDomainError({
          status: 400,
          code: 'TOKEN_INVALID',
          message: AUTH_MESSAGES.otpRevokedMaxAttempts,
        });
      case 'wrong_code':
        await this.equalizeResponseDuration(startedAtMs, this.minResendResponseMs);
        throw new AuthDomainError({
          status: 400,
          code: 'TOKEN_INVALID',
          message: AUTH_MESSAGES.otpIncorrectWithRemaining(outcome.remainingAttempts),
        });
      case 'invalid':
        await this.equalizeResponseDuration(startedAtMs, this.minResendResponseMs);
        throw new AuthDomainError({
          status: 400,
          code: 'TOKEN_INVALID',
          message: AUTH_MESSAGES.otpInvalidOrExpired,
        });
    }
  }

  /**
   * Resend email verification OTP code (Section 4.1 & Section 6.4):
   * - Enforces all rate-limit tiers BEFORE DB queries: 3/15m per IP, 60s cooldown per email,
   *   3/15m per email, and 5/hour per email.
   * - Invalidates all prior OTPs before issuing a new one.
   */
  async resendVerification(
    rawInput: unknown,
    context: RequestClientContext,
  ): Promise<ResendVerificationResult> {
    const ipLimit = await this.rateLimiter.consume(
      `resend:ip:${context.rateLimitIpKey}`,
      AUTH_RATE_LIMITS.resendVerificationByIp,
    );
    if (!ipLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(ipLimit.retryAfterSeconds),
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    const parsed = resendVerificationInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AuthDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: AUTH_MESSAGES.validationFailed,
        details: formatZodErrorDetails(parsed.error),
      });
    }
    const { email } = parsed.data;

    // Check the 60s cooldown before 15m / 1h counters so repeated clicks do not burn hourly quota.
    const cooldownLimit = await this.rateLimiter.consume(
      `resend:cooldown:${email}`,
      AUTH_RATE_LIMITS.resendVerificationCooldown,
    );
    if (!cooldownLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.resendCooldown(cooldownLimit.retryAfterSeconds),
        retryAfterSeconds: cooldownLimit.retryAfterSeconds,
      });
    }

    const emailBurstLimit = await this.rateLimiter.consume(
      `resend:email15m:${email}`,
      AUTH_RATE_LIMITS.resendVerificationByEmail,
    );
    if (!emailBurstLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(emailBurstLimit.retryAfterSeconds),
        retryAfterSeconds: emailBurstLimit.retryAfterSeconds,
      });
    }

    const emailHourlyLimit = await this.rateLimiter.consume(
      `resend:email1h:${email}`,
      AUTH_RATE_LIMITS.resendVerificationHourlyByEmail,
    );
    if (!emailHourlyLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(emailHourlyLimit.retryAfterSeconds),
        retryAfterSeconds: emailHourlyLimit.retryAfterSeconds,
      });
    }

    const startedAtMs = Date.now();
    const existing = await this.repository.findEmailIdentityWithUser(email);
    if (existing && existing.user.status === 'pending_verification') {
      const currentTime = this.now();
      const otpCode = generateOtpCode();
      const otpTokenHash = hashOtpCode(otpCode, {
        userId: existing.user.id,
        purpose: 'email_verify',
      });
      const otpExpiresAt = new Date(currentTime.getTime() + EMAIL_VERIFY_OTP_TTL_MS);

      // Lock `users FOR UPDATE` inside the transaction to guarantee at most one unconsumed OTP
      // at any time (preventing concurrent resend races) and never issue an OTP for an already active user.
      const reissued = await this.repository.getDb().transaction(async (tx) => {
        const lockedUser = await this.repository.lockUserById(existing.user.id, tx, 'update');
        if (!lockedUser || lockedUser.status !== 'pending_verification') {
          return false;
        }

        await this.repository.reissueEmailVerifyToken(
          {
            userId: existing.user.id,
            otpTokenHash,
            otpExpiresAt,
            now: currentTime,
          },
          tx,
        );
        return true;
      });

      if (reissued) {
        try {
          await this.sendVerificationOtpEmail(email, existing.user.fullName, otpCode);
        } catch (error) {
          // SMTP failures are already safely logged by SmtpEmailAdapter (without exposing the OTP).
          // Do not surface 503 from `/resend-verification` so attackers cannot exploit SMTP outages
          // as an oracle to distinguish `pending_verification` emails from non-existent ones.
          if (!(error instanceof AuthDomainError && error.status === 503)) {
            throw error;
          }
        }
      }
    }

    // Pad response time to the minimum floor + CSPRNG jitter to mitigate timing oracles on `/resend-verification`.
    await this.equalizeResponseDuration(startedAtMs, this.minResendResponseMs);

    return {
      message: AUTH_MESSAGES.resendAccepted,
      cooldownSeconds: RESEND_COOLDOWN_SECONDS,
    };
  }

  /**
   * Authenticate with Email + Password and create a new device session (Section 4.2 & Sections 6.1-6.4):
   * 1. Run IP rate limiting (`10 requests / 15 minutes`) BEFORE heavy validation, DB queries, or Argon2id.
   * 2. Check smart brute-force counters per `(email + IP)` pair in Redis BEFORE DB/Argon2id:
   *    - From the 3rd failure: enforce exponential backoff (`1s -> 2s -> 4s -> 8s`, returning `429 Retry-After`).
   *    - From the 5th failure: require Cloudflare Turnstile verification (`requireCaptcha: true`).
   *    - Isolated by `(email + IP)` so an attacker from an unknown IP cannot throttle the legitimate owner on a known IP/device.
   * 3. If no identity is found -> still run `verifyDummyPassword()` and increment the `(email + IP)` counter
   *    to keep behavior and response timing strictly uniform (anti-enumeration).
   * 4. Wrong password on an `active` account: atomically increment `failed_login_attempts` in the DB;
   *    at 50 consecutive failures -> transition to `locked`, log `ACCOUNT_LOCKED`, and send a security alert email
   *    (still returning `401 INVALID_CREDENTIALS` for wrong passwords to avoid leaking lock state).
   * 5. Inspect account status ONLY AFTER verifying the correct password.
   * 6. On success: rehash if Pepper/Argon2 parameters are outdated, reset `failed_login_attempts = 0`,
   *    issue a new session, and clear the `(email + IP)` failure counter in Redis.
   */
  async login(rawInput: unknown, context: RequestClientContext): Promise<LoginResult> {
    // 1. Enforce IP rate limit first before spending Argon2id CPU or querying the DB.
    const ipLimit = await this.rateLimiter.consume(
      `login:ip:${context.rateLimitIpKey}`,
      AUTH_RATE_LIMITS.loginByIp,
    );
    if (!ipLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(ipLimit.retryAfterSeconds),
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    // 2. Validate input schema with Zod.
    const parsed = loginInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AuthDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: AUTH_MESSAGES.validationFailed,
        details: formatZodErrorDetails(parsed.error),
      });
    }
    const input = parsed.data;

    // 3. Smart brute-force defense per `(email + IP)` runs BEFORE DB queries and Argon2id:
    //    reject early during exponential backoff (1s->2s->4s->8s) and require Turnstile from the 5th failure.
    const pairState = await this.loginProtection.checkPair(input.email, context.rateLimitIpKey);
    if (pairState.backoffRemainingMs > 0) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(pairState.retryAfterSeconds),
        retryAfterSeconds: pairState.retryAfterSeconds,
        requireCaptcha: pairState.requireCaptcha ? true : undefined,
      });
    }

    if (pairState.requireCaptcha) {
      const captchaToken = input.captchaToken?.trim() ?? '';
      if (!captchaToken) {
        throw new AuthDomainError({
          status: 400,
          code: 'CAPTCHA_REQUIRED',
          message: AUTH_MESSAGES.captchaRequired,
          details: [{ field: 'captchaToken', message: AUTH_MESSAGES.captchaRequired }],
          requireCaptcha: true,
        });
      }

      const captchaResult = await this.captchaProvider.verify({
        token: captchaToken,
        remoteIp: context.ipAddress,
      });
      if (!captchaResult.success) {
        throw new AuthDomainError({
          status: 400,
          code: 'CAPTCHA_INVALID',
          message: AUTH_MESSAGES.captchaInvalid,
          details: [{ field: 'captchaToken', message: AUTH_MESSAGES.captchaInvalid }],
          requireCaptcha: true,
        });
      }
    }

    // 4. Look up identity by normalized email (recording start timestamp against timing side-channels).
    const loginStartedAtMs = Date.now();
    const existing = await this.repository.findEmailIdentityWithUser(input.email);
    if (!existing || !existing.identity.passwordHash) {
      // Run equal-cost dummy Argon2id verification so response timing stays uniform when the email does not exist.
      await verifyDummyPassword();

      // Record `(email + IP)` failure identically to the wrong-password branch to eliminate email enumeration oracles
      // via observable backoff / `requireCaptcha: true` thresholds.
      const pairFailure = await this.loginProtection.recordPairFailure(
        input.email,
        context.rateLimitIpKey,
      );

      await this.auditLogService.record({
        userId: existing?.user.id ?? null,
        action: 'LOGIN_FAILED',
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
        metadata: {
          provider: 'email_password',
          reason: 'identity_not_found',
          pairFailureCount: pairFailure.failureCount,
        },
      });

      await this.equalizeResponseDuration(loginStartedAtMs, this.minLoginFailureResponseMs);

      throw new AuthDomainError({
        status: 401,
        code: 'INVALID_CREDENTIALS',
        message: AUTH_MESSAGES.invalidCredentials,
        requireCaptcha: pairFailure.requireCaptcha ? true : undefined,
      });
    }

    // 5. Verify password using Argon2id + the matching Pepper version.
    const verification = await verifyPassword(
      input.password,
      existing.identity.passwordHash,
      existing.identity.pepperVersion,
      this.pepperProvider,
    );

    if (!verification.valid) {
      const pairFailure = await this.loginProtection.recordPairFailure(
        input.email,
        context.rateLimitIpKey,
      );
      const failedAt = this.now();
      const deviceInfo = parseDeviceInfo(context.userAgent);

      // Atomically increment `failed_login_attempts` and transition `active -> locked` upon hitting 50
      // within the same DB transaction locking `users FOR UPDATE` (preventing duplicate lock-alert email races).
      const lockOutcome = await this.repository.getDb().transaction(async (tx) => {
        const incremented = await this.repository.incrementFailedLoginAttemptsAndMaybeLock(
          {
            identityId: existing.identity.id,
            userId: existing.user.id,
            lockThreshold: ACCOUNT_LOCK_FAILED_ATTEMPTS_THRESHOLD,
            now: failedAt,
          },
          tx,
        );

        await this.auditLogService.record(
          {
            userId: existing.user.id,
            action: 'LOGIN_FAILED',
            ipAddress: context.ipAddress,
            userAgent: context.userAgent,
            metadata: {
              provider: 'email_password',
              reason: 'invalid_password',
              pairFailureCount: pairFailure.failureCount,
              failedLoginAttempts: incremented?.failedLoginAttempts ?? null,
            },
          },
          tx,
        );

        if (incremented?.lockedNow) {
          await this.auditLogService.record(
            {
              userId: existing.user.id,
              action: 'ACCOUNT_LOCKED',
              ipAddress: context.ipAddress,
              userAgent: context.userAgent,
              metadata: {
                provider: 'email_password',
                reason: 'brute_force_threshold_reached',
                failedLoginAttempts: incremented.failedLoginAttempts,
                deviceInfo,
              },
            },
            tx,
          );
        }

        return incremented;
      });

      if (lockOutcome?.lockedNow) {
        await this.sendAccountLockedAlertEmailSafe({
          toEmail: existing.identity.identifierNormalized,
          displayName: existing.user.fullName,
          occurredAt: failedAt,
          ipAddress: context.ipAddress,
          deviceInfo,
          failedAttempts: lockOutcome.failedLoginAttempts,
        });
      }

      await this.equalizeResponseDuration(loginStartedAtMs, this.minLoginFailureResponseMs);

      // Even when hitting the 50-failure lockout threshold, still return `401 INVALID_CREDENTIALS` for wrong passwords
      // so attackers cannot tell whether the email exists or was just locked (anti-enumeration).
      throw new AuthDomainError({
        status: 401,
        code: 'INVALID_CREDENTIALS',
        message: AUTH_MESSAGES.invalidCredentials,
        requireCaptcha: pairFailure.requireCaptcha ? true : undefined,
      });
    }

    // 6. Only disclose account status after the caller proves knowledge of the valid password.
    // Specifically, `deleted` accounts must behave identically to non-existent emails (recording pairFailure,
    // triggering Backoff/requireCaptcha, and padding response time to prevent deleted-account enumeration).
    if (existing.user.status === 'deleted') {
      const pairFailure = await this.loginProtection.recordPairFailure(
        input.email,
        context.rateLimitIpKey,
      );
      await this.recordFailedLoginForStatus(existing.user.id, 'deleted', context);
      await this.equalizeResponseDuration(loginStartedAtMs, this.minLoginFailureResponseMs);
      throw new AuthDomainError({
        status: 401,
        code: 'INVALID_CREDENTIALS',
        message: AUTH_MESSAGES.invalidCredentials,
        requireCaptcha: pairFailure.requireCaptcha ? true : undefined,
      });
    }

    if (existing.user.status !== 'active') {
      await this.recordFailedLoginForStatus(existing.user.id, existing.user.status, context);
      this.throwForNonActiveLoginStatus(existing.user.status);
    }

    // 7. If the Pepper version or Argon2id parameters are outdated -> compute the upgraded hash outside the DB transaction.
    const rehashed = verification.needsRehash
      ? await hashPassword(input.password, this.pepperProvider)
      : null;

    const currentTime = this.now();

    const loginOutcome = await this.repository
      .getDb()
      .transaction<LoginTransactionOutcome>(async (tx) => {
        // Lock `users FOR SHARE` and re-verify `active` status inside the transaction
        // to prevent TOCTOU if the account was locked/suspended/deleted while Argon2id was running (~100-250ms).
        const freshUser = await this.repository.lockUserById(existing.user.id, tx, 'share');
        if (!freshUser) {
          await this.recordFailedLoginForStatus(existing.user.id, 'deleted', context, tx);
          return { kind: 'status_changed', status: 'deleted' };
        }
        if (freshUser.status !== 'active') {
          await this.recordFailedLoginForStatus(existing.user.id, freshUser.status, context, tx);
          return { kind: 'status_changed', status: freshUser.status };
        }

        let rehashApplied = false;
        if (rehashed) {
          // Compare-And-Swap on current `password_hash` + `user_id` so we never overwrite
          // a newer password if the user changed their password concurrently while Argon2id was computing.
          rehashApplied = await this.repository.updateIdentityPasswordHash(
            {
              identityId: existing.identity.id,
              userId: existing.user.id,
              passwordHash: rehashed.hash,
              pepperVersion: rehashed.pepperVersion,
              expectedCurrentPasswordHash: existing.identity.passwordHash ?? undefined,
              now: currentTime,
            },
            tx,
          );
        }

        // Always reset `failed_login_attempts = 0` (even if a concurrent failed login just incremented it).
        await this.repository.resetFailedLoginAttempts(
          existing.identity.id,
          existing.user.id,
          currentTime,
          tx,
        );

        const issued = await this.sessionService.createSessionForUser(freshUser, context, tx);

        await this.auditLogService.record(
          {
            userId: freshUser.id,
            action: 'LOGIN_SUCCESS',
            ipAddress: context.ipAddress,
            userAgent: context.userAgent,
            metadata: {
              provider: 'email_password',
              sessionPublicId: issued.session.publicId,
              deviceInfo: issued.session.deviceInfo,
              authUpgradePerformed: rehashApplied,
            },
          },
          tx,
        );

        return { kind: 'created', created: issued, user: freshUser };
      });

    if (loginOutcome.kind === 'status_changed') {
      if (loginOutcome.status === 'deleted') {
        const pairFailure = await this.loginProtection.recordPairFailure(
          input.email,
          context.rateLimitIpKey,
        );
        await this.equalizeResponseDuration(loginStartedAtMs, this.minLoginFailureResponseMs);
        throw new AuthDomainError({
          status: 401,
          code: 'INVALID_CREDENTIALS',
          message: AUTH_MESSAGES.invalidCredentials,
          requireCaptcha: pairFailure.requireCaptcha ? true : undefined,
        });
      }
      this.throwForNonActiveLoginStatus(loginOutcome.status);
    }

    // Login succeeded -> clear `(email + IP)` failure counter & backoff in Redis (fail-safe).
    await this.loginProtection
      .clearPair(input.email, context.rateLimitIpKey)
      .catch(() => undefined);

    return {
      user: toPublicUserProfile(loginOutcome.user),
      message: AUTH_MESSAGES.loginSuccess,
      tokens: loginOutcome.created.tokens,
    };
  }

  /**
   * Request a one-time password reset link (Section 4.4 - Option B Facebook-style UX):
   * 1. Enforce IP rate limit first (3/15m), then per-email rate limit (3/15m) after normalizing email.
   * 2. Unknown email or `deleted` account -> explicit `404 NOT_FOUND`;
   *    `pending_verification` / `suspended` -> corresponding `403`.
   * 3. `active` or `locked` account -> lock `users FOR UPDATE`, invalidate all existing
   *    `password_reset` tokens, generate a 256-bit token (stored as SHA-256, 15m TTL), and email the link.
   */
  async forgotPassword(
    rawInput: unknown,
    context: RequestClientContext,
  ): Promise<ForgotPasswordResult> {
    const ipLimit = await this.rateLimiter.consume(
      `forgot-password:ip:${context.rateLimitIpKey}`,
      AUTH_RATE_LIMITS.forgotPasswordByIp,
    );
    if (!ipLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(ipLimit.retryAfterSeconds),
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    const parsed = forgotPasswordInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AuthDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: AUTH_MESSAGES.validationFailed,
        details: formatZodErrorDetails(parsed.error),
      });
    }
    const { email } = parsed.data;

    const emailLimit = await this.rateLimiter.consume(
      `forgot-password:email:${email}`,
      AUTH_RATE_LIMITS.forgotPasswordByEmail,
    );
    if (!emailLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(emailLimit.retryAfterSeconds),
        retryAfterSeconds: emailLimit.retryAfterSeconds,
      });
    }

    const existing = await this.repository.findEmailIdentityWithUser(email);
    if (!existing || existing.user.status === 'deleted') {
      throw new AuthDomainError({
        status: 404,
        code: 'NOT_FOUND',
        message: AUTH_MESSAGES.forgotPasswordEmailNotFound,
        details: [{ field: 'email', message: AUTH_MESSAGES.forgotPasswordEmailNotFound }],
      });
    }

    if (existing.user.status === 'pending_verification') {
      throw new AuthDomainError({
        status: 403,
        code: 'EMAIL_NOT_VERIFIED',
        message: AUTH_MESSAGES.emailNotVerified,
      });
    }

    if (existing.user.status === 'suspended') {
      throw new AuthDomainError({
        status: 403,
        code: 'ACCOUNT_SUSPENDED',
        message: AUTH_MESSAGES.accountSuspended,
      });
    }

    const currentTime = this.now();
    const rawResetToken = generateSecureToken(32);
    const resetTokenHash = hashTokenSha256(rawResetToken);
    const expiresAt = new Date(currentTime.getTime() + PASSWORD_RESET_TOKEN_TTL_MS);

    // Lock `users FOR UPDATE` inside the transaction to guarantee at most one active
    // `password_reset` token at any time and prevent TOCTOU if the account was just suspended/deleted.
    const outcome = await this.repository
      .getDb()
      .transaction<ForgotPasswordTransactionOutcome>(async (tx) => {
        const lockedUser = await this.repository.lockUserById(existing.user.id, tx, 'update');
        if (!lockedUser || lockedUser.status === 'deleted') {
          return { kind: 'not_found' };
        }
        if (lockedUser.status === 'pending_verification') {
          return { kind: 'not_verified' };
        }
        if (lockedUser.status === 'suspended') {
          return { kind: 'suspended' };
        }

        await this.repository.reissueVerificationToken(
          {
            userId: lockedUser.id,
            purpose: 'password_reset',
            tokenHash: resetTokenHash,
            expiresAt,
            now: currentTime,
          },
          tx,
        );

        return { kind: 'issued', user: lockedUser };
      });

    switch (outcome.kind) {
      case 'not_found':
        throw new AuthDomainError({
          status: 404,
          code: 'NOT_FOUND',
          message: AUTH_MESSAGES.forgotPasswordEmailNotFound,
          details: [{ field: 'email', message: AUTH_MESSAGES.forgotPasswordEmailNotFound }],
        });
      case 'not_verified':
        throw new AuthDomainError({
          status: 403,
          code: 'EMAIL_NOT_VERIFIED',
          message: AUTH_MESSAGES.emailNotVerified,
        });
      case 'suspended':
        throw new AuthDomainError({
          status: 403,
          code: 'ACCOUNT_SUSPENDED',
          message: AUTH_MESSAGES.accountSuspended,
        });
      case 'issued':
        break;
    }

    const resetUrl = this.buildPasswordResetUrl(rawResetToken);
    await this.sendPasswordResetLinkEmail(email, outcome.user.fullName, resetUrl);

    return {
      message: AUTH_MESSAGES.forgotPasswordSent,
      expiresInMinutes: PASSWORD_RESET_TOKEN_TTL_MINUTES,
    };
  }

  /**
   * Reset password using a one-time random token (Section 4.4):
   * 1. Enforce IP rate limit BEFORE DB queries or Argon2id hashing.
   * 2. Verify token is unconsumed and unexpired, and validate new password policy (12-128 chars).
   * 3. Hash with Argon2id + CURRENT_PEPPER_VERSION outside the transaction.
   * 4. Inside DB transaction (locking `users FOR UPDATE` -> `verification_tokens FOR UPDATE`):
   *    - Re-verify token + account status (`active` or `locked`), unlock `locked -> active`,
   *      reset `failed_login_attempts = 0`, and consume all `password_reset`/`password_change` tokens.
   *    - Revoke ALL existing sessions in the DB (`reason: 'password_reset'`) and record `PASSWORD_RESET` audit log.
   * 5. Send a security alert email (with timestamp, IP, and device).
   */
  async resetPassword(
    rawInput: unknown,
    context: RequestClientContext,
  ): Promise<ResetPasswordResult> {
    const ipLimit = await this.rateLimiter.consume(
      `reset-password:ip:${context.rateLimitIpKey}`,
      AUTH_RATE_LIMITS.resetPasswordByIp,
    );
    if (!ipLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(ipLimit.retryAfterSeconds),
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    const parsed = resetPasswordInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AuthDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: AUTH_MESSAGES.validationFailed,
        details: formatZodErrorDetails(parsed.error),
      });
    }
    const input = parsed.data;

    const currentTime = this.now();
    const tokenHash = hashTokenSha256(input.token);

    // Pre-check token before Argon2id hashing to prevent CPU DoS using forged or expired tokens.
    const candidateToken = await this.repository.findVerificationTokenByHash(
      'password_reset',
      tokenHash,
    );
    if (
      !candidateToken ||
      candidateToken.consumedAt !== null ||
      !timingSafeEqualHex(tokenHash, candidateToken.tokenHash)
    ) {
      throw new AuthDomainError({
        status: 400,
        code: 'TOKEN_INVALID',
        message: AUTH_MESSAGES.resetTokenInvalidOrExpired,
      });
    }

    if (candidateToken.expiresAt.getTime() <= currentTime.getTime()) {
      throw new AuthDomainError({
        status: 400,
        code: 'TOKEN_EXPIRED',
        message: AUTH_MESSAGES.resetTokenExpired,
      });
    }

    const candidateUser = await this.repository.findUserById(candidateToken.userId);
    const candidateIdentity = candidateUser
      ? await this.repository.findEmailIdentityByUserId(candidateUser.id)
      : null;

    if (
      !candidateUser ||
      !candidateIdentity ||
      (candidateUser.status !== 'active' && candidateUser.status !== 'locked')
    ) {
      throw new AuthDomainError({
        status: 400,
        code: 'TOKEN_INVALID',
        message: AUTH_MESSAGES.resetTokenInvalidOrExpired,
      });
    }

    const contextViolation = getWeakPasswordContextViolation(input.newPassword, {
      email: candidateIdentity.identifierNormalized,
      fullName: candidateUser.fullName,
      username: candidateUser.username,
    });
    if (contextViolation) {
      throw new AuthDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: AUTH_MESSAGES.validationFailed,
        details: [{ field: 'newPassword', message: contextViolation }],
      });
    }

    // Hash the new password outside the DB transaction to avoid holding PG locks/connections during Argon2id.
    const { hash: passwordHash, pepperVersion } = await hashPassword(
      input.newPassword,
      this.pepperProvider,
    );
    const deviceInfo = parseDeviceInfo(context.userAgent);

    // Follow global lock ordering (`users FOR UPDATE` -> `verification_tokens FOR UPDATE`
    // -> `auth_identities` -> `sessions`) to prevent deadlocks and concurrent replay of the same token.
    const outcome = await this.repository
      .getDb()
      .transaction<ResetPasswordTransactionOutcome>(async (tx) => {
        const lockedUser = await this.repository.lockUserById(candidateToken.userId, tx, 'update');
        if (!lockedUser || (lockedUser.status !== 'active' && lockedUser.status !== 'locked')) {
          return { kind: 'invalid' };
        }

        const lockedToken = await this.repository.lockVerificationTokenById(
          candidateToken.id,
          lockedUser.id,
          tx,
        );
        if (
          !lockedToken ||
          lockedToken.purpose !== 'password_reset' ||
          lockedToken.consumedAt !== null ||
          !timingSafeEqualHex(tokenHash, lockedToken.tokenHash)
        ) {
          return { kind: 'invalid' };
        }

        if (lockedToken.expiresAt.getTime() <= currentTime.getTime()) {
          await this.repository.consumeVerificationToken(
            lockedToken.id,
            lockedUser.id,
            currentTime,
            tx,
          );
          return { kind: 'expired' };
        }

        const identity = await this.repository.findEmailIdentityByUserId(lockedUser.id, tx);
        if (!identity) {
          return { kind: 'invalid' };
        }

        const freshViolation = getWeakPasswordContextViolation(input.newPassword, {
          email: identity.identifierNormalized,
          fullName: lockedUser.fullName,
          username: lockedUser.username,
        });
        if (freshViolation) {
          return { kind: 'password_violation', message: freshViolation };
        }

        const wasLocked = lockedUser.status === 'locked';
        if (wasLocked) {
          await this.repository.unlockLockedUser(lockedUser.id, currentTime, tx);
        }

        await this.repository.updateIdentityPasswordHash(
          {
            identityId: identity.id,
            userId: lockedUser.id,
            passwordHash,
            pepperVersion,
            now: currentTime,
          },
          tx,
        );

        await this.repository.resetFailedLoginAttempts(identity.id, lockedUser.id, currentTime, tx);

        await this.repository.consumeAllUnconsumedTokensByPurpose(
          lockedUser.id,
          'password_reset',
          currentTime,
          tx,
        );
        await this.repository.consumeAllUnconsumedTokensByPurpose(
          lockedUser.id,
          'password_change',
          currentTime,
          tx,
        );
        await this.repository.consumeAllUnconsumedTokensByPurpose(
          lockedUser.id,
          'password_change_ticket',
          currentTime,
          tx,
        );

        const revokedSessionsCount = await this.repository.revokeAllUserSessions(
          {
            userId: lockedUser.id,
            revokedAt: currentTime,
            reason: 'password_reset',
          },
          tx,
        );

        await this.auditLogService.record(
          {
            userId: lockedUser.id,
            action: 'PASSWORD_RESET',
            ipAddress: context.ipAddress,
            userAgent: context.userAgent,
            metadata: {
              provider: 'email_password',
              unlockedFromLocked: wasLocked,
              revokedSessionsCount,
              deviceInfo,
            },
          },
          tx,
        );

        return {
          kind: 'reset',
          user: lockedUser,
          email: identity.identifierNormalized,
          unlockedFromLocked: wasLocked,
          revokedSessionsCount,
        };
      });

    switch (outcome.kind) {
      case 'invalid':
        throw new AuthDomainError({
          status: 400,
          code: 'TOKEN_INVALID',
          message: AUTH_MESSAGES.resetTokenInvalidOrExpired,
        });
      case 'expired':
        throw new AuthDomainError({
          status: 400,
          code: 'TOKEN_EXPIRED',
          message: AUTH_MESSAGES.resetTokenExpired,
        });
      case 'password_violation':
        throw new AuthDomainError({
          status: 400,
          code: 'VALIDATION_ERROR',
          message: AUTH_MESSAGES.validationFailed,
          details: [{ field: 'newPassword', message: outcome.message }],
        });
      case 'reset':
        break;
    }

    // Clear the `(email + IP)` failure counter for the current IP after successful unlock/password reset.
    await this.loginProtection
      .clearPair(outcome.email, context.rateLimitIpKey)
      .catch(() => undefined);

    await this.sendPasswordAlertEmailSafe('reset', {
      toEmail: outcome.email,
      displayName: outcome.user.fullName,
      occurredAt: currentTime,
      ipAddress: context.ipAddress,
      deviceInfo,
    });

    return {
      reset: true,
      message: AUTH_MESSAGES.passwordResetSuccess,
    };
  }

  /**
   * Issue a 6-digit OTP to confirm password change for an authenticated user (Section 4.5):
   * - Enforces ownership via `auth.policy.ts` (deny by default).
   * - Enforces a mandatory 60-second cooldown + per-IP and hourly per-`user.id` rate limits.
   * - Invalidates all unconsumed `password_change` OTPs, generates a new OTP (10m TTL, HMAC-SHA256),
   *   and emails it to the account owner.
   */
  async requestPasswordChangeOtp(
    principal: AuthenticatedPrincipal,
    context: RequestClientContext,
  ): Promise<RequestPasswordChangeOtpResult> {
    assertCanChangeOwnPassword(principal);

    const ipLimit = await this.rateLimiter.consume(
      `change-password-otp:ip:${context.rateLimitIpKey}`,
      AUTH_RATE_LIMITS.changePasswordOtpByIp,
    );
    if (!ipLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(ipLimit.retryAfterSeconds),
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    // Check the 60-second cooldown before the hourly limit so repeated clicks do not consume hourly quota.
    const cooldownLimit = await this.rateLimiter.consume(
      `change-password-otp:cooldown:${principal.user.id}`,
      AUTH_RATE_LIMITS.changePasswordOtpCooldown,
    );
    if (!cooldownLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.changePasswordOtpCooldown(cooldownLimit.retryAfterSeconds),
        retryAfterSeconds: cooldownLimit.retryAfterSeconds,
      });
    }

    const hourlyLimit = await this.rateLimiter.consume(
      `change-password-otp:user1h:${principal.user.id}`,
      AUTH_RATE_LIMITS.changePasswordOtpByUserHourly,
    );
    if (!hourlyLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(hourlyLimit.retryAfterSeconds),
        retryAfterSeconds: hourlyLimit.retryAfterSeconds,
      });
    }

    const currentTime = this.now();
    const otpCode = generateOtpCode();
    const otpTokenHash = hashOtpCode(otpCode, {
      userId: principal.user.id,
      purpose: 'password_change',
    });
    const otpExpiresAt = new Date(currentTime.getTime() + PASSWORD_CHANGE_OTP_TTL_MS);

    const outcome = await this.repository
      .getDb()
      .transaction<RequestPasswordChangeOtpTransactionOutcome>(async (tx) => {
        const lockedUser = await this.repository.lockUserById(principal.user.id, tx, 'update');
        if (!lockedUser || lockedUser.status !== 'active') {
          return { kind: 'unauthorized' };
        }

        const currentSession = await this.repository.findSessionByPublicIdForUser(
          principal.session.publicId,
          lockedUser.id,
          tx,
        );
        if (!currentSession || !isSessionCurrentlyActive(currentSession, currentTime)) {
          return { kind: 'unauthorized' };
        }

        const identity = await this.repository.findEmailIdentityByUserId(lockedUser.id, tx);
        if (!identity) {
          return { kind: 'unauthorized' };
        }

        await this.repository.reissueVerificationToken(
          {
            userId: lockedUser.id,
            purpose: 'password_change',
            tokenHash: otpTokenHash,
            expiresAt: otpExpiresAt,
            now: currentTime,
          },
          tx,
        );
        // Invalidate any existing Step 2 tickets when the user starts a fresh OTP verification cycle.
        await this.repository.consumeAllUnconsumedTokensByPurpose(
          lockedUser.id,
          'password_change_ticket',
          currentTime,
          tx,
        );

        return {
          kind: 'issued',
          user: lockedUser,
          email: identity.identifierNormalized,
        };
      });

    if (outcome.kind === 'unauthorized') {
      throw new AuthDomainError({
        status: 401,
        code: 'UNAUTHORIZED',
        message: AUTH_MESSAGES.unauthorized,
      });
    }

    await this.sendPasswordChangeOtpEmail(outcome.email, outcome.user.fullName, otpCode);

    return {
      message: AUTH_MESSAGES.changePasswordOtpSent,
      cooldownSeconds: CHANGE_PASSWORD_OTP_COOLDOWN_SECONDS,
      expiresInMinutes: PASSWORD_CHANGE_OTP_TTL_MINUTES,
    };
  }

  /**
   * Password change Step 1b: verify the emailed `password_change` OTP and issue a single-use ticket
   * (10m TTL, cryptographically bound to `(userId, session.familyId)` via SHA-256) to unlock Step 2.
   * - Bound to `session.familyId` rather than `session.id` so Silent Refresh RT rotation between Step 1 and Step 2
   *   on the same device preserves ticket validity, while strictly rejecting other devices or accounts.
   */
  async verifyPasswordChangeOtp(
    principal: AuthenticatedPrincipal,
    rawInput: unknown,
    context: RequestClientContext,
  ): Promise<VerifyPasswordChangeOtpResult> {
    assertCanChangeOwnPassword(principal);

    const ipLimit = await this.rateLimiter.consume(
      `change-password-verify:ip:${context.rateLimitIpKey}`,
      AUTH_RATE_LIMITS.changePasswordVerifyOtpByIp,
    );
    if (!ipLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(ipLimit.retryAfterSeconds),
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    const userLimit = await this.rateLimiter.consume(
      `change-password-verify:user:${principal.user.id}`,
      AUTH_RATE_LIMITS.changePasswordVerifyOtpByUser,
    );
    if (!userLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(userLimit.retryAfterSeconds),
        retryAfterSeconds: userLimit.retryAfterSeconds,
      });
    }

    const parsed = verifyPasswordChangeOtpInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AuthDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: AUTH_MESSAGES.validationFailed,
        details: formatZodErrorDetails(parsed.error),
      });
    }
    const input = parsed.data;
    const currentTime = this.now();

    // Return a discriminated result (do not throw inside tx) so `attempt_count` increments / OTP invalidation after 5 failures
    // are durably committed to PostgreSQL.
    const outcome = await this.repository
      .getDb()
      .transaction<VerifyPasswordChangeOtpTransactionOutcome>(async (tx) => {
        const lockedUser = await this.repository.lockUserById(principal.user.id, tx, 'update');
        if (!lockedUser || lockedUser.status !== 'active') {
          return { kind: 'unauthorized' };
        }

        const currentSession = await this.repository.findSessionByPublicIdForUser(
          principal.session.publicId,
          lockedUser.id,
          tx,
        );
        if (!currentSession || !isSessionCurrentlyActive(currentSession, currentTime)) {
          return { kind: 'unauthorized' };
        }

        const token = await this.repository.lockLatestUnconsumedTokenByPurpose(
          lockedUser.id,
          'password_change',
          tx,
        );
        if (!token) {
          return { kind: 'otp_invalid' };
        }

        if (token.expiresAt.getTime() <= currentTime.getTime()) {
          await this.repository.consumeVerificationToken(token.id, lockedUser.id, currentTime, tx);
          return { kind: 'otp_expired' };
        }

        if (token.attemptCount >= PASSWORD_CHANGE_OTP_MAX_ATTEMPTS) {
          await this.repository.consumeVerificationToken(token.id, lockedUser.id, currentTime, tx);
          return { kind: 'otp_max_attempts' };
        }

        const matched = verifyOtpCode(input.otpCode, token.tokenHash, {
          userId: lockedUser.id,
          purpose: 'password_change',
        });
        if (!matched) {
          const nextAttempts = token.attemptCount + 1;
          const exhausted = nextAttempts >= PASSWORD_CHANGE_OTP_MAX_ATTEMPTS;
          await this.repository.updateVerificationTokenAttempt(
            token.id,
            lockedUser.id,
            nextAttempts,
            exhausted ? currentTime : null,
            tx,
          );
          if (exhausted) {
            return { kind: 'otp_max_attempts' };
          }
          return {
            kind: 'otp_wrong',
            remainingAttempts: PASSWORD_CHANGE_OTP_MAX_ATTEMPTS - nextAttempts,
          };
        }

        // Permanently consume the Step 1 OTP and issue a single-use 256-bit ticket for Step 2.
        await this.repository.consumeAllUnconsumedTokensByPurpose(
          lockedUser.id,
          'password_change',
          currentTime,
          tx,
        );

        const rawTicket = generateSecureToken(32);
        const ticketHash = hashScopedTokenSha256(rawTicket, {
          purpose: 'password_change_ticket',
          userId: lockedUser.id,
          sessionFamilyId: currentSession.familyId,
        });

        await this.repository.reissueVerificationToken(
          {
            userId: lockedUser.id,
            purpose: 'password_change_ticket',
            tokenHash: ticketHash,
            expiresAt: new Date(currentTime.getTime() + PASSWORD_CHANGE_TICKET_TTL_MS),
            now: currentTime,
          },
          tx,
        );

        return { kind: 'issued', rawTicket };
      });

    switch (outcome.kind) {
      case 'unauthorized':
        throw new AuthDomainError({
          status: 401,
          code: 'UNAUTHORIZED',
          message: AUTH_MESSAGES.unauthorized,
        });
      case 'otp_invalid':
        throw new AuthDomainError({
          status: 400,
          code: 'TOKEN_INVALID',
          message: AUTH_MESSAGES.otpInvalidOrExpired,
          details: [{ field: 'otpCode', message: AUTH_MESSAGES.otpInvalidOrExpired }],
        });
      case 'otp_expired':
        throw new AuthDomainError({
          status: 400,
          code: 'TOKEN_EXPIRED',
          message: AUTH_MESSAGES.otpExpired,
          details: [{ field: 'otpCode', message: AUTH_MESSAGES.otpExpired }],
        });
      case 'otp_max_attempts':
        throw new AuthDomainError({
          status: 400,
          code: 'TOKEN_INVALID',
          message: AUTH_MESSAGES.otpRevokedMaxAttempts,
          details: [{ field: 'otpCode', message: AUTH_MESSAGES.otpRevokedMaxAttempts }],
        });
      case 'otp_wrong': {
        const wrongMsg = AUTH_MESSAGES.otpIncorrectWithRemaining(outcome.remainingAttempts);
        throw new AuthDomainError({
          status: 400,
          code: 'TOKEN_INVALID',
          message: wrongMsg,
          details: [{ field: 'otpCode', message: wrongMsg }],
        });
      }
      case 'issued':
        return {
          verified: true,
          expiresInMinutes: PASSWORD_CHANGE_TICKET_TTL_MINUTES,
          message: AUTH_MESSAGES.changePasswordOtpVerified,
          ticket: outcome.rawTicket,
        };
    }
  }

  /**
   * Password change Step 2 for authenticated users (server-enforced 2-step flow):
   * 1. Enforce IP + User rate limits BEFORE any heavy crypto/DB work.
   * 2. Require a valid single-use ticket from Step 1 (`HttpOnly` cookie, bound to `(userId, session.familyId)`).
   *    Strictly block skipping directly to Step 2 without completing Step 1.
   * 3. Validate `currentPassword` and `newPassword`, ensuring `newPassword !== currentPassword` and strong password policy.
   * 4. Pre-check ticket before Argon2id to avoid wasting CPU; wrong `currentPassword` increments the ticket failure
   *    counter (max 5 attempts -> auto-invalidates ticket, requiring Step 1 re-verification).
   * 5. Inside DB transaction:
   *    - Lock `users FOR UPDATE` -> `advisory(familyId)` -> `verification_tokens FOR UPDATE` -> `sessions`.
   *    - Re-verify ticket + CAS on current `password_hash`.
   *    - Update `password_hash` + `pepper_version`, consume all tickets/OTPs/reset tokens,
   *      revoke all other device sessions, and fully rotate the current session (preventing session fixation).
   *    - Record `PASSWORD_CHANGED` audit log and send a security alert email (fail-safe).
   */
  async changePassword(
    principal: AuthenticatedPrincipal,
    rawInput: unknown,
    rawTicket: string | null,
    context: RequestClientContext,
  ): Promise<ChangePasswordResult> {
    assertCanChangeOwnPassword(principal);

    const ipLimit = await this.rateLimiter.consume(
      `change-password:ip:${context.rateLimitIpKey}`,
      AUTH_RATE_LIMITS.changePasswordByIp,
    );
    if (!ipLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(ipLimit.retryAfterSeconds),
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    const userLimit = await this.rateLimiter.consume(
      `change-password:user:${principal.user.id}`,
      AUTH_RATE_LIMITS.changePasswordByUser,
    );
    if (!userLimit.allowed) {
      throw new AuthDomainError({
        status: 429,
        code: 'RATE_LIMITED',
        message: AUTH_MESSAGES.rateLimited(userLimit.retryAfterSeconds),
        retryAfterSeconds: userLimit.retryAfterSeconds,
      });
    }

    // Strictly reject any attempt to bypass Step 1 before running Zod/Argon2id.
    const normalizedTicket = rawTicket?.trim() ?? '';
    if (normalizedTicket.length < 32 || normalizedTicket.length > 256) {
      throw new AuthDomainError({
        status: 403,
        code: 'TOKEN_INVALID',
        message: AUTH_MESSAGES.changePasswordTicketRequired,
        clearPasswordChangeTicket: true,
      });
    }

    const parsed = changePasswordInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AuthDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: AUTH_MESSAGES.validationFailed,
        details: formatZodErrorDetails(parsed.error),
      });
    }
    const input = parsed.data;

    const identity = await this.repository.findEmailIdentityByUserId(principal.user.id);
    if (!identity || !identity.passwordHash) {
      throw new AuthDomainError({
        status: 401,
        code: 'UNAUTHORIZED',
        message: AUTH_MESSAGES.unauthorized,
      });
    }

    const contextViolation = getWeakPasswordContextViolation(input.newPassword, {
      email: identity.identifierNormalized,
      fullName: principal.user.fullName,
      username: principal.user.username,
    });
    if (contextViolation) {
      throw new AuthDomainError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: AUTH_MESSAGES.validationFailed,
        details: [{ field: 'newPassword', message: contextViolation }],
      });
    }

    // Bind ticket to `(purpose, userId, session.familyId)` to prevent cross-user or cross-device reuse.
    const ticketHash = hashScopedTokenSha256(normalizedTicket, {
      purpose: 'password_change_ticket',
      userId: principal.user.id,
      sessionFamilyId: principal.session.familyId,
    });

    // Pre-check ticket before spending CPU on Argon2id.
    const precheckTime = this.now();
    const candidateTicket = await this.repository.findVerificationTokenByHashForUser(
      principal.user.id,
      'password_change_ticket',
      ticketHash,
    );
    if (
      !candidateTicket ||
      candidateTicket.consumedAt !== null ||
      !timingSafeEqualHex(candidateTicket.tokenHash, ticketHash)
    ) {
      throw new AuthDomainError({
        status: 403,
        code: 'TOKEN_INVALID',
        message: AUTH_MESSAGES.changePasswordTicketInvalid,
        clearPasswordChangeTicket: true,
      });
    }
    if (candidateTicket.expiresAt.getTime() <= precheckTime.getTime()) {
      throw new AuthDomainError({
        status: 403,
        code: 'TOKEN_EXPIRED',
        message: AUTH_MESSAGES.changePasswordTicketExpired,
        clearPasswordChangeTicket: true,
      });
    }
    if (candidateTicket.attemptCount >= PASSWORD_CHANGE_TICKET_MAX_ATTEMPTS) {
      throw new AuthDomainError({
        status: 403,
        code: 'TOKEN_INVALID',
        message: AUTH_MESSAGES.changePasswordTicketRevokedMaxAttempts,
        clearPasswordChangeTicket: true,
      });
    }

    // Verify current password outside the DB transaction to avoid holding row locks during Argon2id.
    const currentVerification = await verifyPassword(
      input.currentPassword,
      identity.passwordHash,
      identity.pepperVersion,
      this.pepperProvider,
    );
    if (!currentVerification.valid) {
      const failNow = this.now();
      const attemptOutcome = await this.repository
        .getDb()
        .transaction<
          'unauthorized' | 'ticket_invalid' | 'ticket_expired' | 'ticket_max_attempts' | 'wrong'
        >(async (tx) => {
          const lockedUser = await this.repository.lockUserById(principal.user.id, tx, 'update');
          if (!lockedUser || lockedUser.status !== 'active') {
            return 'unauthorized';
          }
          const currentSession = await this.repository.findSessionByPublicIdForUser(
            principal.session.publicId,
            lockedUser.id,
            tx,
          );
          if (
            !currentSession ||
            !isSessionCurrentlyActive(currentSession, failNow) ||
            currentSession.familyId !== principal.session.familyId
          ) {
            return 'unauthorized';
          }
          const ticket = await this.repository.lockVerificationTokenByHashForUser(
            lockedUser.id,
            'password_change_ticket',
            ticketHash,
            tx,
          );
          if (!ticket || ticket.consumedAt !== null) {
            return 'ticket_invalid';
          }
          if (ticket.expiresAt.getTime() <= failNow.getTime()) {
            await this.repository.consumeVerificationToken(ticket.id, lockedUser.id, failNow, tx);
            return 'ticket_expired';
          }
          if (ticket.attemptCount >= PASSWORD_CHANGE_TICKET_MAX_ATTEMPTS) {
            await this.repository.consumeVerificationToken(ticket.id, lockedUser.id, failNow, tx);
            return 'ticket_max_attempts';
          }
          const nextAttempts = ticket.attemptCount + 1;
          const exhausted = nextAttempts >= PASSWORD_CHANGE_TICKET_MAX_ATTEMPTS;
          await this.repository.updateVerificationTokenAttempt(
            ticket.id,
            lockedUser.id,
            nextAttempts,
            exhausted ? failNow : null,
            tx,
          );
          return exhausted ? 'ticket_max_attempts' : 'wrong';
        });

      if (attemptOutcome === 'unauthorized') {
        throw new AuthDomainError({
          status: 401,
          code: 'UNAUTHORIZED',
          message: AUTH_MESSAGES.unauthorized,
        });
      }
      if (attemptOutcome === 'ticket_invalid') {
        throw new AuthDomainError({
          status: 403,
          code: 'TOKEN_INVALID',
          message: AUTH_MESSAGES.changePasswordTicketInvalid,
          clearPasswordChangeTicket: true,
        });
      }
      if (attemptOutcome === 'ticket_expired') {
        throw new AuthDomainError({
          status: 403,
          code: 'TOKEN_EXPIRED',
          message: AUTH_MESSAGES.changePasswordTicketExpired,
          clearPasswordChangeTicket: true,
        });
      }
      if (attemptOutcome === 'ticket_max_attempts') {
        throw new AuthDomainError({
          status: 403,
          code: 'TOKEN_INVALID',
          message: AUTH_MESSAGES.changePasswordTicketRevokedMaxAttempts,
          clearPasswordChangeTicket: true,
        });
      }

      throw new AuthDomainError({
        status: 400,
        code: 'INVALID_CREDENTIALS',
        message: AUTH_MESSAGES.currentPasswordIncorrect,
        details: [{ field: 'currentPassword', message: AUTH_MESSAGES.currentPasswordIncorrect }],
      });
    }

    // Hash new password with Argon2id + CURRENT_PEPPER_VERSION outside the transaction.
    const { hash: newPasswordHash, pepperVersion } = await hashPassword(
      input.newPassword,
      this.pepperProvider,
    );

    const currentTime = this.now();
    const expectedPreviousHash = identity.passwordHash;

    // Important: return discriminated results for ticket-failure branches prior to writing new state
    // so ticket expiration/invalidation updates are committed. Any error AFTER updating the password must `throw` to ROLLBACK.
    const outcome = await this.repository
      .getDb()
      .transaction<ChangePasswordTransactionOutcome>(async (tx) => {
        const lockedUser = await this.repository.lockUserById(principal.user.id, tx, 'update');
        if (!lockedUser || lockedUser.status !== 'active') {
          return { kind: 'unauthorized' };
        }

        const currentSession = await this.repository.findSessionByPublicIdForUser(
          principal.session.publicId,
          lockedUser.id,
          tx,
        );
        if (
          !currentSession ||
          !isSessionCurrentlyActive(currentSession, currentTime) ||
          currentSession.familyId !== principal.session.familyId
        ) {
          return { kind: 'unauthorized' };
        }

        // Follow global lock ordering (`users FOR UPDATE` -> `advisory(familyId)` -> `verification_tokens` -> `sessions`)
        // BEFORE performing any writes.
        await this.repository.acquireSessionFamilyLock(currentSession.familyId, tx);

        const freshIdentity = await this.repository.findEmailIdentityByUserId(lockedUser.id, tx);
        if (!freshIdentity || freshIdentity.passwordHash !== expectedPreviousHash) {
          return { kind: 'conflict' };
        }

        const ticket = await this.repository.lockVerificationTokenByHashForUser(
          lockedUser.id,
          'password_change_ticket',
          ticketHash,
          tx,
        );
        if (
          !ticket ||
          ticket.consumedAt !== null ||
          !timingSafeEqualHex(ticket.tokenHash, ticketHash)
        ) {
          return { kind: 'ticket_invalid' };
        }

        if (ticket.expiresAt.getTime() <= currentTime.getTime()) {
          await this.repository.consumeVerificationToken(ticket.id, lockedUser.id, currentTime, tx);
          return { kind: 'ticket_expired' };
        }

        if (ticket.attemptCount >= PASSWORD_CHANGE_TICKET_MAX_ATTEMPTS) {
          await this.repository.consumeVerificationToken(ticket.id, lockedUser.id, currentTime, tx);
          return { kind: 'ticket_max_attempts' };
        }

        const updatedPassword = await this.repository.updateIdentityPasswordHash(
          {
            identityId: freshIdentity.id,
            userId: lockedUser.id,
            passwordHash: newPasswordHash,
            pepperVersion,
            expectedCurrentPasswordHash: expectedPreviousHash,
            now: currentTime,
          },
          tx,
        );
        if (!updatedPassword) {
          return { kind: 'conflict' };
        }

        await this.repository.resetFailedLoginAttempts(
          freshIdentity.id,
          lockedUser.id,
          currentTime,
          tx,
        );

        await this.repository.consumeAllUnconsumedTokensByPurpose(
          lockedUser.id,
          'password_change_ticket',
          currentTime,
          tx,
        );
        await this.repository.consumeAllUnconsumedTokensByPurpose(
          lockedUser.id,
          'password_change',
          currentTime,
          tx,
        );
        // Also invalidate any outstanding password-reset links once the owner proactively changes their password.
        await this.repository.consumeAllUnconsumedTokensByPurpose(
          lockedUser.id,
          'password_reset',
          currentTime,
          tx,
        );

        // 1. Revoke all sessions on other devices.
        const revokedOtherSessionsCount = await this.repository.revokeAllUserSessions(
          {
            userId: lockedUser.id,
            excludeSessionId: currentSession.id,
            revokedAt: currentTime,
            reason: 'password_changed',
          },
          tx,
        );

        // 2. Fully rotate the current device's session (preventing session fixation):
        //    revoke the old session so prior AT/RT tokens cannot be reused, then issue a new session + family_id.
        const rotatedOldSession = await this.repository.revokeSessionById(
          currentSession.id,
          lockedUser.id,
          currentTime,
          'password_changed_rotated',
          tx,
        );
        if (!rotatedOldSession) {
          // Must `throw` so PostgreSQL rolls back all password updates & session revocations
          // rather than half-committing without issuing a replacement session for the current device.
          throw new AuthDomainError({
            status: 401,
            code: 'UNAUTHORIZED',
            message: AUTH_MESSAGES.unauthorized,
          });
        }

        const created = await this.sessionService.createSessionForUser(lockedUser, context, tx);

        await this.auditLogService.record(
          {
            userId: lockedUser.id,
            action: 'PASSWORD_CHANGED',
            ipAddress: context.ipAddress,
            userAgent: context.userAgent,
            metadata: {
              provider: 'email_password',
              revokedOtherSessionsCount,
              previousSessionPublicId: currentSession.publicId,
              newSessionPublicId: created.session.publicId,
              deviceInfo: created.session.deviceInfo,
            },
          },
          tx,
        );

        return {
          kind: 'changed',
          user: lockedUser,
          email: freshIdentity.identifierNormalized,
          created,
          revokedOtherSessionsCount,
        };
      });

    switch (outcome.kind) {
      case 'unauthorized':
        throw new AuthDomainError({
          status: 401,
          code: 'UNAUTHORIZED',
          message: AUTH_MESSAGES.unauthorized,
        });
      case 'conflict':
        throw new AuthDomainError({
          status: 409,
          code: 'CONFLICT',
          message: AUTH_MESSAGES.passwordChangeConcurrentConflict,
        });
      case 'ticket_invalid':
        throw new AuthDomainError({
          status: 403,
          code: 'TOKEN_INVALID',
          message: AUTH_MESSAGES.changePasswordTicketInvalid,
          clearPasswordChangeTicket: true,
        });
      case 'ticket_expired':
        throw new AuthDomainError({
          status: 403,
          code: 'TOKEN_EXPIRED',
          message: AUTH_MESSAGES.changePasswordTicketExpired,
          clearPasswordChangeTicket: true,
        });
      case 'ticket_max_attempts':
        throw new AuthDomainError({
          status: 403,
          code: 'TOKEN_INVALID',
          message: AUTH_MESSAGES.changePasswordTicketRevokedMaxAttempts,
          clearPasswordChangeTicket: true,
        });
      case 'changed':
        break;
    }

    await this.sendPasswordAlertEmailSafe('changed', {
      toEmail: outcome.email,
      displayName: outcome.user.fullName,
      occurredAt: currentTime,
      ipAddress: context.ipAddress,
      deviceInfo: outcome.created.session.deviceInfo ?? parseDeviceInfo(context.userAgent),
    });

    return {
      changed: true,
      revokedOtherSessionsCount: outcome.revokedOtherSessionsCount,
      message: AUTH_MESSAGES.passwordChangedSuccess,
      tokens: outcome.created.tokens,
    };
  }

  private async handleExistingAccountRegistration(
    existing: IdentityWithUser,
    input: {
      readonly email: string;
      readonly password: string;
      readonly username: string;
      readonly fullName: string;
      readonly gender: UserGender;
      readonly dateOfBirth: string;
    },
    context: RequestClientContext,
    currentTime: Date,
  ): Promise<void> {
    if (existing.user.status === 'pending_verification') {
      const ageMs = currentTime.getTime() - existing.user.updatedAt.getTime();

      if (ageMs >= PENDING_VERIFICATION_EXPIRY_MS) {
        if (input.username !== existing.user.username) {
          const usernameOwner = await this.repository.findUserByUsername(input.username);
          const reservedByOther =
            typeof this.repository.isHandleReservedByOtherUser === 'function'
              ? await this.repository.isHandleReservedByOtherUser(
                  input.username,
                  existing.user.id,
                  currentTime,
                )
              : false;
          if ((usernameOwner && usernameOwner.id !== existing.user.id) || reservedByOther) {
            throw new AuthDomainError({
              status: 409,
              code: 'CONFLICT',
              message: AUTH_MESSAGES.usernameAlreadyExists,
              details: [{ field: 'username', message: AUTH_MESSAGES.usernameAlreadyExists }],
            });
          }
        }

        // Unverified account has expired (>= 24 hours): allow a clean overwrite registration (Section 4.1).
        const { hash: passwordHash, pepperVersion } = await hashPassword(
          input.password,
          this.pepperProvider,
        );
        const otpCode = generateOtpCode();
        const otpTokenHash = hashOtpCode(otpCode, {
          userId: existing.user.id,
          purpose: 'email_verify',
        });
        const otpExpiresAt = new Date(currentTime.getTime() + EMAIL_VERIFY_OTP_TTL_MS);
        const expiryCutoff = new Date(currentTime.getTime() - PENDING_VERIFICATION_EXPIRY_MS);

        let overwriteOutcome;
        try {
          overwriteOutcome = await this.repository.getDb().transaction(async (tx) => {
            const outcome = await this.repository.overwriteExpiredPendingUserWithOtp(
              {
                userId: existing.user.id,
                identityId: existing.identity.id,
                username: input.username,
                fullName: input.fullName,
                gender: input.gender,
                dateOfBirth: input.dateOfBirth,
                passwordHash,
                pepperVersion,
                otpTokenHash,
                otpExpiresAt,
                expiryCutoff,
                now: currentTime,
              },
              tx,
            );

            if (outcome === 'overwritten') {
              await this.auditLogService.record(
                {
                  userId: existing.user.id,
                  action: 'REGISTER',
                  ipAddress: context.ipAddress,
                  userAgent: context.userAgent,
                  metadata: {
                    provider: 'email_password',
                    outcome: 'pending_expired_overwritten',
                  },
                },
                tx,
              );
            }

            return outcome;
          });
        } catch (error) {
          if (
            isPostgresUniqueViolation(error, 'users_username_unique') ||
            isPostgresUniqueViolation(error, 'idx_users_handle_norm')
          ) {
            throw new AuthDomainError({
              status: 409,
              code: 'CONFLICT',
              message: AUTH_MESSAGES.usernameAlreadyExists,
              details: [{ field: 'username', message: AUTH_MESSAGES.usernameAlreadyExists }],
            });
          }
          throw error;
        }

        if (overwriteOutcome === 'not_pending') {
          await this.auditLogService.record({
            userId: existing.user.id,
            action: 'REGISTER',
            ipAddress: context.ipAddress,
            userAgent: context.userAgent,
            metadata: {
              provider: 'email_password',
              outcome: 'duplicate_existing_account',
            },
          });

          throw new AuthDomainError({
            status: 409,
            code: 'CONFLICT',
            message: AUTH_MESSAGES.emailAlreadyExists,
            details: [{ field: 'email', message: AUTH_MESSAGES.emailAlreadyExists }],
          });
        }

        if (overwriteOutcome === 'overwritten') {
          await this.rateLimiter.consume(
            `resend:cooldown:${input.email}`,
            AUTH_RATE_LIMITS.resendVerificationCooldown,
          );
          await this.sendVerificationOtpEmail(input.email, input.fullName, otpCode);
        }
        return;
      }

      // `pending_verification` account still within window (< 24 hours): NEVER overwrite the password
      // (preventing pre-account takeover); only issue a new OTP (if cooldown elapsed) and invalidate prior OTPs.
      const cooldown = await this.rateLimiter.consume(
        `resend:cooldown:${input.email}`,
        AUTH_RATE_LIMITS.resendVerificationCooldown,
      );

      if (!cooldown.allowed) {
        // Run a dummy Argon2id pass to equalize 202 response timing with the new-account creation flow
        // (IP rate limit + Turnstile were already verified above).
        await verifyDummyPassword();
        await this.auditLogService.record({
          userId: existing.user.id,
          action: 'REGISTER',
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
          metadata: {
            provider: 'email_password',
            outcome: 'pending_cooldown_suppressed',
          },
        });
        return;
      }

      const otpCode = generateOtpCode();
      const otpTokenHash = hashOtpCode(otpCode, {
        userId: existing.user.id,
        purpose: 'email_verify',
      });
      const otpExpiresAt = new Date(currentTime.getTime() + EMAIL_VERIFY_OTP_TTL_MS);

      const reissueOutcome = await this.repository.getDb().transaction(async (tx) => {
        const lockedUser = await this.repository.lockUserById(existing.user.id, tx, 'update');
        if (!lockedUser || lockedUser.status !== 'pending_verification') {
          return 'not_pending' as const;
        }

        await this.repository.reissueEmailVerifyToken(
          {
            userId: existing.user.id,
            otpTokenHash,
            otpExpiresAt,
            now: currentTime,
          },
          tx,
        );

        await this.auditLogService.record(
          {
            userId: existing.user.id,
            action: 'REGISTER',
            ipAddress: context.ipAddress,
            userAgent: context.userAgent,
            metadata: {
              provider: 'email_password',
              outcome: 'pending_reissued',
            },
          },
          tx,
        );

        return 'reissued' as const;
      });

      if (reissueOutcome === 'not_pending') {
        await this.auditLogService.record({
          userId: existing.user.id,
          action: 'REGISTER',
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
          metadata: {
            provider: 'email_password',
            outcome: 'duplicate_existing_account',
          },
        });

        throw new AuthDomainError({
          status: 409,
          code: 'CONFLICT',
          message: AUTH_MESSAGES.emailAlreadyExists,
          details: [{ field: 'email', message: AUTH_MESSAGES.emailAlreadyExists }],
        });
      }

      await verifyDummyPassword();
      await this.sendVerificationOtpEmail(input.email, existing.user.fullName, otpCode);
      return;
    }

    // Email is already registered (active / locked / suspended / deleted): return an explicit 409 to redirect to Login (Section 4.1).
    await this.auditLogService.record({
      userId: existing.user.id,
      action: 'REGISTER',
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
      metadata: {
        provider: 'email_password',
        outcome: 'duplicate_existing_account',
        accountStatus: existing.user.status,
      },
    });

    throw new AuthDomainError({
      status: 409,
      code: 'CONFLICT',
      message: AUTH_MESSAGES.emailAlreadyExists,
      details: [{ field: 'email', message: AUTH_MESSAGES.emailAlreadyExists }],
    });
  }

  private async handleConcurrentDuplicateRegistration(
    emailNormalized: string,
    context: RequestClientContext,
    preloadedWinner?: IdentityWithUser | null,
  ): Promise<void> {
    const winner =
      preloadedWinner !== undefined
        ? preloadedWinner
        : await this.repository.findEmailIdentityWithUser(emailNormalized);

    await this.auditLogService.record({
      userId: winner?.user.id ?? null,
      action: 'REGISTER',
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
      metadata: {
        provider: 'email_password',
        outcome: 'race_condition_duplicate',
      },
    });

    if (winner && winner.user.status !== 'pending_verification') {
      throw new AuthDomainError({
        status: 409,
        code: 'CONFLICT',
        message: AUTH_MESSAGES.emailAlreadyExists,
        details: [{ field: 'email', message: AUTH_MESSAGES.emailAlreadyExists }],
      });
    }
  }

  private async recordFailedLoginForStatus(
    userId: string,
    status: Exclude<UserStatus, 'active'>,
    context: RequestClientContext,
    tx?: Parameters<AuditLogService['record']>[1],
  ): Promise<void> {
    const reasonByStatus: Record<Exclude<UserStatus, 'active'>, string> = {
      deleted: 'account_deleted',
      pending_verification: 'pending_verification',
      locked: 'account_locked',
      suspended: 'account_suspended',
    };

    await this.auditLogService.record(
      {
        userId,
        action: 'LOGIN_FAILED',
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
        metadata: {
          provider: 'email_password',
          reason: reasonByStatus[status],
        },
      },
      tx,
    );
  }

  private throwForNonActiveLoginStatus(status: UserStatus): never {
    switch (status) {
      case 'pending_verification':
        throw new AuthDomainError({
          status: 403,
          code: 'EMAIL_NOT_VERIFIED',
          message: AUTH_MESSAGES.emailNotVerified,
        });
      case 'locked':
        throw new AuthDomainError({
          status: 403,
          code: 'ACCOUNT_LOCKED',
          message: AUTH_MESSAGES.accountLocked,
        });
      case 'suspended':
        throw new AuthDomainError({
          status: 403,
          code: 'ACCOUNT_SUSPENDED',
          message: AUTH_MESSAGES.accountSuspended,
        });
      case 'deleted':
      case 'active':
      default:
        throw new AuthDomainError({
          status: 401,
          code: 'INVALID_CREDENTIALS',
          message: AUTH_MESSAGES.invalidCredentials,
        });
    }
  }

  private async equalizeResponseDuration(
    startedAtMs: number,
    minDurationMs: number,
  ): Promise<void> {
    if (minDurationMs <= 0) {
      return;
    }
    const targetDurationMs = minDurationMs + randomInt(0, RESEND_TIMING_JITTER_MS + 1);
    const remainingMs = targetDurationMs - (Date.now() - startedAtMs);
    if (remainingMs > 0) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, remainingMs);
      });
    }
  }

  private resolveAppUrl(): string {
    return this.appUrlOverride ?? getEnv().APP_URL;
  }

  private buildPasswordResetUrl(rawResetToken: string): string {
    const url = new URL('/reset-password', this.resolveAppUrl());
    url.searchParams.set('token', rawResetToken);
    return url.toString();
  }

  private async sendVerificationOtpEmail(
    toEmail: string,
    displayName: string,
    otpCode: string,
  ): Promise<void> {
    const template = buildVerificationOtpEmail({
      displayName,
      otpCode,
      expiresInMinutes: EMAIL_VERIFY_OTP_TTL_MINUTES,
    });

    try {
      await this.emailProvider.send({
        to: toEmail,
        subject: template.subject,
        html: template.html,
        text: template.text,
      });
    } catch (error) {
      if (error instanceof EmailDeliveryError) {
        throw new AuthDomainError({
          status: 503,
          code: 'INTERNAL_ERROR',
          message: AUTH_MESSAGES.emailDeliveryUnavailable,
          cause: error,
        });
      }
      throw error;
    }
  }

  private async sendPasswordResetLinkEmail(
    toEmail: string,
    displayName: string,
    resetUrl: string,
  ): Promise<void> {
    const template = buildPasswordResetLinkEmail({
      displayName,
      resetUrl,
      expiresInMinutes: PASSWORD_RESET_TOKEN_TTL_MINUTES,
    });

    try {
      await this.emailProvider.send({
        to: toEmail,
        subject: template.subject,
        html: template.html,
        text: template.text,
      });
    } catch (error) {
      if (error instanceof EmailDeliveryError) {
        throw new AuthDomainError({
          status: 503,
          code: 'INTERNAL_ERROR',
          message: AUTH_MESSAGES.emailDeliveryUnavailable,
          cause: error,
        });
      }
      throw error;
    }
  }

  private async sendPasswordChangeOtpEmail(
    toEmail: string,
    displayName: string,
    otpCode: string,
  ): Promise<void> {
    const template = buildPasswordChangeOtpEmail({
      displayName,
      otpCode,
      expiresInMinutes: PASSWORD_CHANGE_OTP_TTL_MINUTES,
    });

    try {
      await this.emailProvider.send({
        to: toEmail,
        subject: template.subject,
        html: template.html,
        text: template.text,
      });
    } catch (error) {
      if (error instanceof EmailDeliveryError) {
        throw new AuthDomainError({
          status: 503,
          code: 'INTERNAL_ERROR',
          message: AUTH_MESSAGES.emailDeliveryUnavailable,
          cause: error,
        });
      }
      throw error;
    }
  }

  /**
   * Send a security alert email after the password reset/change transaction HAS COMMITTED:
   * if SMTP is temporarily unavailable, only log a redacted warning (no sensitive data)
   * so we do not fail the HTTP response or drop the newly issued session cookies for the current device.
   */
  private async sendPasswordAlertEmailSafe(
    kind: 'reset' | 'changed',
    data: {
      readonly toEmail: string;
      readonly displayName: string;
      readonly occurredAt: Date;
      readonly ipAddress: string | null;
      readonly deviceInfo: string;
    },
  ): Promise<void> {
    const templateData = {
      displayName: data.displayName,
      occurredAt: data.occurredAt,
      ipAddress: data.ipAddress,
      deviceInfo: data.deviceInfo,
      appUrl: this.resolveAppUrl(),
    };
    const template =
      kind === 'reset'
        ? buildPasswordResetAlertEmail(templateData)
        : buildPasswordChangedAlertEmail(templateData);

    try {
      await this.emailProvider.send({
        to: data.toEmail,
        subject: template.subject,
        html: template.html,
        text: template.text,
      });
    } catch (error) {
      logger.warn(
        {
          component: 'auth-service',
          event:
            kind === 'reset'
              ? 'password_reset_alert_email_failed'
              : 'password_changed_alert_email_failed',
          errorName: error instanceof Error ? error.name : 'Error',
        },
        'Không thể gửi email cảnh báo thay đổi mật khẩu sau khi giao dịch đã hoàn tất',
      );
    }
  }

  /**
   * Send a security alert email when an account hits 50 consecutive failures and auto-locks (`locked`).
   * Runs fail-safe after the DB transaction HAS COMMITTED so SMTP outages cannot break the `401` response
   * or create a side-channel for attackers to infer account status.
   */
  private async sendAccountLockedAlertEmailSafe(data: {
    readonly toEmail: string;
    readonly displayName: string;
    readonly occurredAt: Date;
    readonly ipAddress: string | null;
    readonly deviceInfo: string;
    readonly failedAttempts: number;
  }): Promise<void> {
    const template = buildAccountLockedAlertEmail({
      displayName: data.displayName,
      occurredAt: data.occurredAt,
      ipAddress: data.ipAddress,
      deviceInfo: data.deviceInfo,
      failedAttempts: data.failedAttempts,
      appUrl: this.resolveAppUrl(),
    });

    try {
      await this.emailProvider.send({
        to: data.toEmail,
        subject: template.subject,
        html: template.html,
        text: template.text,
      });
    } catch (error) {
      logger.warn(
        {
          component: 'auth-service',
          event: 'account_locked_alert_email_failed',
          errorName: error instanceof Error ? error.name : 'Error',
        },
        'Không thể gửi email cảnh báo khóa tài khoản sau khi đã khóa thành công',
      );
    }
  }
}

export function createAuthService(deps: AuthServiceDependencies = {}): AuthService {
  return new AuthService(deps);
}

const globalForAuthService = globalThis as typeof globalThis & {
  __tomatoAuthService?: AuthService;
};

export function getAuthService(): AuthService {
  if (!globalForAuthService.__tomatoAuthService) {
    globalForAuthService.__tomatoAuthService = createAuthService();
  }
  return globalForAuthService.__tomatoAuthService;
}

export function setAuthServiceForTesting(service: AuthService): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('setAuthServiceForTesting chỉ được phép gọi trong môi trường test');
  }
  globalForAuthService.__tomatoAuthService = service;
}

export function resetAuthServiceForTesting(): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('resetAuthServiceForTesting chỉ được phép gọi trong môi trường test');
  }
  globalForAuthService.__tomatoAuthService = undefined;
}
