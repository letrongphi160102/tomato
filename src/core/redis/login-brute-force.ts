import 'server-only';

import { createHash } from 'node:crypto';

import type { RedisClient } from '@/core/redis/types';

export const LOGIN_BACKOFF_START_ATTEMPT = 3;
export const LOGIN_CAPTCHA_REQUIRED_ATTEMPT = 5;
export const LOGIN_BACKOFF_SCHEDULE_SECONDS = [1, 2, 4, 8] as const;
export const LOGIN_PAIR_FAILURE_TTL_SECONDS = 15 * 60;

export interface LoginBruteForceState {
  readonly failureCount: number;
  readonly backoffRemainingMs: number;
  readonly retryAfterSeconds: number;
  readonly requireCaptcha: boolean;
}

export interface LoginFailureRecordResult {
  readonly failureCount: number;
  readonly backoffSeconds: number;
  readonly requireCaptcha: boolean;
}

export interface LoginBruteForceStore {
  checkPair(emailNormalized: string, ipKey: string): Promise<LoginBruteForceState>;
  recordPairFailure(emailNormalized: string, ipKey: string): Promise<LoginFailureRecordResult>;
  clearPair(emailNormalized: string, ipKey: string): Promise<void>;
}

export interface LoginBruteForceGuardOptions {
  readonly keyPrefix?: string;
  readonly pairTtlSeconds?: number;
  readonly now?: () => number;
}

/**
 * Computes Exponential Backoff delay (in seconds) for an `(email + IP)` pair per Sections 4.2 & 6.4:
 * - Failures 1-2: 0s
 * - Failure 3: 1s
 * - Failure 4: 2s
 * - Failure 5: 4s
 * - Failure >= 6: 8s (capped at 8s)
 */
export function computeLoginBackoffSeconds(failureCount: number): number {
  if (!Number.isInteger(failureCount) || failureCount < LOGIN_BACKOFF_START_ATTEMPT) {
    return 0;
  }
  const index = Math.min(
    failureCount - LOGIN_BACKOFF_START_ATTEMPT,
    LOGIN_BACKOFF_SCHEDULE_SECONDS.length - 1,
  );
  return LOGIN_BACKOFF_SCHEDULE_SECONDS[index] ?? 8;
}

/**
 * Starting from the 5th failed attempt on the same `(email + IP)` pair, Cloudflare Turnstile verification is required.
 */
export function isCaptchaRequiredForFailureCount(failureCount: number): boolean {
  return Number.isInteger(failureCount) && failureCount >= LOGIN_CAPTCHA_REQUIRED_ATTEMPT;
}

/**
 * Hashes the `(email + IP)` pair with SHA-256 using a NUL delimiter to:
 * 1. Avoid storing plaintext emails (PII) in Redis key names.
 * 2. Prevent key collisions across distinct `(email, IP)` pairs.
 */
export function hashLoginPairKey(emailNormalized: string, ipKey: string): string {
  return createHash('sha256').update(`${emailNormalized}\u0000${ipKey}`, 'utf8').digest('hex');
}

// Atomically read the failure count and remaining backoff duration for an `(email + IP)` pair.
// Storing `backoffUntilMs` alongside a `PX` TTL keeps timing accurate under both wall-clock time
// and simulated clocks (`now`) in automated tests without holding serverless connections open (preventing Slowloris DoS).
const CHECK_PAIR_LUA = `
local failKey = KEYS[1]
local backoffKey = KEYS[2]
local nowMs = tonumber(ARGV[1])

local count = tonumber(redis.call('GET', failKey) or '0')
local rawUntil = redis.call('GET', backoffKey)
local remainingMs = 0

if rawUntil then
  local untilMs = tonumber(rawUntil)
  if untilMs and untilMs > nowMs then
    remainingMs = untilMs - nowMs
  else
    redis.call('DEL', backoffKey)
  end
end

return { count, remainingMs }
`;

// Atomically increment the `(email + IP)` failure counter, refresh the 15-minute TTL, and set the
// Exponential Backoff lock (1s -> 2s -> 4s -> 8s) in a single Lua round-trip to prevent race conditions.
const RECORD_FAILURE_LUA = `
local failKey = KEYS[1]
local backoffKey = KEYS[2]
local pairTtlMs = tonumber(ARGV[1])
local nowMs = tonumber(ARGV[2])

local count = tonumber(redis.call('INCR', failKey))
redis.call('PEXPIRE', failKey, pairTtlMs)

local backoffSec = 0
if count == 3 then
  backoffSec = 1
elseif count == 4 then
  backoffSec = 2
elseif count == 5 then
  backoffSec = 4
elseif count >= 6 then
  backoffSec = 8
end

if backoffSec > 0 then
  local backoffMs = backoffSec * 1000
  local backoffUntil = nowMs + backoffMs
  redis.call('SET', backoffKey, tostring(backoffUntil), 'PX', backoffMs)
end

return { count, backoffSec }
`;

function parsePairTuple(raw: unknown): [number, number] {
  if (!Array.isArray(raw) || raw.length < 2) {
    throw new Error('Kết quả Lua script LoginBruteForceGuard không hợp lệ');
  }
  const first = Number(raw[0]);
  const second = Number(raw[1]);
  if (!Number.isFinite(first) || !Number.isFinite(second)) {
    throw new Error('Giá trị số trả về từ Lua script LoginBruteForceGuard không hợp lệ');
  }
  return [first, second];
}

/**
 * Redis-backed brute-force protector scoped to `(email + IP)` pairs (Sections 4.2 & 6.4):
 * - Strictly isolated per `(email + IP)` so an attacker from a foreign IP cannot slow down (DoS)
 *   the legitimate account owner signing in from a familiar IP/device.
 * - Uses a stateless backoff lock (`429 Retry-After`) instead of server-side `sleep()` to avoid exhausting
 *   serverless concurrency on Vercel Hobby.
 */
export class LoginBruteForceGuard implements LoginBruteForceStore {
  private readonly redis: RedisClient;
  private readonly keyPrefix: string;
  private readonly pairTtlMs: number;
  private readonly now: () => number;

  constructor(redis: RedisClient, options: LoginBruteForceGuardOptions = {}) {
    this.redis = redis;
    this.keyPrefix = options.keyPrefix ?? 'tomato:bf';
    this.pairTtlMs = (options.pairTtlSeconds ?? LOGIN_PAIR_FAILURE_TTL_SECONDS) * 1000;
    this.now = options.now ?? (() => Date.now());
  }

  private buildKeys(emailNormalized: string, ipKey: string): [string, string] {
    const pairHash = hashLoginPairKey(emailNormalized, ipKey);
    return [`${this.keyPrefix}:fail:${pairHash}`, `${this.keyPrefix}:backoff:${pairHash}`];
  }

  async checkPair(emailNormalized: string, ipKey: string): Promise<LoginBruteForceState> {
    const [failKey, backoffKey] = this.buildKeys(emailNormalized, ipKey);
    const raw = await this.redis.eval<unknown>(CHECK_PAIR_LUA, [failKey, backoffKey], [this.now()]);
    const [failureCount, remainingMs] = parsePairTuple(raw);
    const safeRemainingMs = Math.max(0, remainingMs);

    return {
      failureCount: Math.max(0, Math.floor(failureCount)),
      backoffRemainingMs: safeRemainingMs,
      retryAfterSeconds: safeRemainingMs > 0 ? Math.max(1, Math.ceil(safeRemainingMs / 1000)) : 0,
      requireCaptcha: isCaptchaRequiredForFailureCount(Math.floor(failureCount)),
    };
  }

  async recordPairFailure(
    emailNormalized: string,
    ipKey: string,
  ): Promise<LoginFailureRecordResult> {
    const [failKey, backoffKey] = this.buildKeys(emailNormalized, ipKey);
    const raw = await this.redis.eval<unknown>(
      RECORD_FAILURE_LUA,
      [failKey, backoffKey],
      [this.pairTtlMs, this.now()],
    );
    const [failureCount, backoffSeconds] = parsePairTuple(raw);
    const safeCount = Math.max(0, Math.floor(failureCount));

    return {
      failureCount: safeCount,
      backoffSeconds: Math.max(0, Math.floor(backoffSeconds)),
      requireCaptcha: isCaptchaRequiredForFailureCount(safeCount),
    };
  }

  async clearPair(emailNormalized: string, ipKey: string): Promise<void> {
    const [failKey, backoffKey] = this.buildKeys(emailNormalized, ipKey);
    await this.redis.del(failKey, backoffKey);
  }
}
