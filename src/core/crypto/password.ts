import 'server-only';

import {
  hash as argon2Hash,
  parseOptions as argon2ParseOptions,
  verify as argon2Verify,
  type Algorithm,
  type Options as Argon2Options,
  type Version,
} from '@node-rs/argon2';
import { createHmac } from 'node:crypto';

import { getEnv } from '@/core/config/env';
import { normalizePassword } from '@/core/crypto/normalize';

// Use explicit numeric literals matching `@node-rs/argon2`'s `const enum Algorithm/Version`
// for full compatibility with TypeScript `isolatedModules: true` and the Next.js bundler.
const ARGON2ID_ALGORITHM = 2 as Algorithm;
const ARGON2_VERSION_19 = 1 as Version;

/**
 * OWASP-aligned Argon2id parameters (Section 6.1):
 * - memoryCost = 19456 KiB (19 MiB)
 * - timeCost = 2 iterations
 * - parallelism = 1 lane
 * - outputLen = 32 bytes (hashLength = 32)
 * - 16-byte random salt (`@node-rs/argon2` CSPRNG default)
 */
export const PASSWORD_HASH_POLICY = Object.freeze({
  algorithm: ARGON2ID_ALGORITHM,
  version: ARGON2_VERSION_19,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
  minSaltLen: 16,
});

// Pre-generated valid dummy Argon2id PHC string with exact m=19456,t=2,p=1 parameters (32-byte digest)
// so `verifyDummyPassword()` always runs a single real verification pass (avoiding 2x cost on cold start).
const DUMMY_ARGON2ID_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$W+lgLFNQvU11yYvb7bsSMw$/7EVqGio701sOrIEF4AqC+M2yV3EzWt0GzL5Xmjov1A';
const DUMMY_MISMATCH_INPUT = 'tomato-non-matching-dummy-verification-probe';

/**
 * Abstract port for retrieving Pepper keys (Section 1.1), allowing seamless migration from env vars to KMS.
 */
export interface PepperSecretProvider {
  getCurrentVersion(): number;
  getPepper(version: number): string | undefined;
}

export class EnvPepperSecretProvider implements PepperSecretProvider {
  getCurrentVersion(): number {
    return getEnv().CURRENT_PEPPER_VERSION;
  }

  getPepper(version: number): string | undefined {
    return getEnv().PASSWORD_PEPPER_SECRETS[version];
  }
}

const defaultPepperProvider: PepperSecretProvider = new EnvPepperSecretProvider();

export interface HashedPasswordResult {
  readonly hash: string;
  readonly pepperVersion: number;
}

export interface PasswordVerificationResult {
  readonly valid: boolean;
  readonly needsRehash: boolean;
}

function computePepperedInput(rawPassword: string, pepperSecret: string): string {
  const normalized = normalizePassword(rawPassword);
  // Use a 64-char ASCII hex digest to avoid any NUL-byte truncation risk in the native binding.
  return createHmac('sha256', pepperSecret).update(normalized, 'utf8').digest('hex');
}

function buildArgon2Options(): Argon2Options {
  return {
    algorithm: PASSWORD_HASH_POLICY.algorithm,
    version: PASSWORD_HASH_POLICY.version,
    memoryCost: PASSWORD_HASH_POLICY.memoryCost,
    timeCost: PASSWORD_HASH_POLICY.timeCost,
    parallelism: PASSWORD_HASH_POLICY.parallelism,
    outputLen: PASSWORD_HASH_POLICY.outputLen,
  };
}

/**
 * Hashes a password using two-stage defense: NFKC (no trim) -> HMAC-SHA256(pepper[version]) -> Argon2id.
 */
export async function hashPassword(
  rawPassword: string,
  provider: PepperSecretProvider = defaultPepperProvider,
): Promise<HashedPasswordResult> {
  if (rawPassword.length === 0) {
    throw new Error('Mật khẩu không được rỗng khi băm');
  }

  const pepperVersion = provider.getCurrentVersion();
  const pepperSecret = provider.getPepper(pepperVersion);
  if (!pepperSecret) {
    throw new Error(`Không tìm thấy khóa Pepper cho phiên bản ${pepperVersion}`);
  }

  const peppered = computePepperedInput(rawPassword, pepperSecret);
  const hash = await argon2Hash(peppered, buildArgon2Options());

  return { hash, pepperVersion };
}

/**
 * Checks whether an existing password hash needs transparent rehashing after a successful login:
 * - Stored Pepper version is older than `CURRENT_PEPPER_VERSION` (key rotation).
 * - Argon2id PHC parameters are weaker than the current policy (`m`, `t`, `p`, `outputLen`, `saltLen`, `algorithm`, `version`).
 */
export function needsPasswordRehash(
  phcHash: string,
  storedPepperVersion: number,
  currentPepperVersion: number = defaultPepperProvider.getCurrentVersion(),
): boolean {
  if (storedPepperVersion !== currentPepperVersion) {
    return true;
  }

  try {
    const parsed = argon2ParseOptions(phcHash);
    return (
      parsed.algorithm !== PASSWORD_HASH_POLICY.algorithm ||
      parsed.version !== PASSWORD_HASH_POLICY.version ||
      parsed.memoryCost < PASSWORD_HASH_POLICY.memoryCost ||
      parsed.timeCost < PASSWORD_HASH_POLICY.timeCost ||
      parsed.parallelism !== PASSWORD_HASH_POLICY.parallelism ||
      parsed.outputLen < PASSWORD_HASH_POLICY.outputLen ||
      parsed.saltLen < PASSWORD_HASH_POLICY.minSaltLen
    );
  } catch {
    return true;
  }
}

/**
 * Verifies a user password against the stored Argon2id + Pepper hash.
 * Also returns `needsRehash` so the Auth layer can transparently upgrade outdated hashes on login.
 */
export async function verifyPassword(
  rawPassword: string,
  storedHash: string,
  storedPepperVersion: number,
  provider: PepperSecretProvider = defaultPepperProvider,
): Promise<PasswordVerificationResult> {
  if (rawPassword.length === 0 || storedHash.length === 0) {
    await verifyDummyPassword();
    return { valid: false, needsRehash: false };
  }

  const pepperSecret = provider.getPepper(storedPepperVersion);
  if (!pepperSecret) {
    // Always run a dummy Argon2id pass to maintain uniform response timing even if the pepper version is missing.
    await verifyDummyPassword();
    return { valid: false, needsRehash: false };
  }

  const peppered = computePepperedInput(rawPassword, pepperSecret);

  let valid = false;
  try {
    valid = await argon2Verify(storedHash, peppered);
  } catch {
    // Still run a dummy verification if the stored PHC string is malformed to avoid timing leaks.
    await verifyDummyPassword();
    return { valid: false, needsRehash: false };
  }

  if (!valid) {
    return { valid: false, needsRehash: false };
  }

  const needsRehash = needsPasswordRehash(
    storedHash,
    storedPepperVersion,
    provider.getCurrentVersion(),
  );

  return { valid: true, needsRehash };
}

/**
 * Runs a dummy Argon2id verification pass with identical memory/CPU cost (`m=19456,t=2,p=1`)
 * when an account does not exist to mitigate timing attacks and user enumeration.
 */
export async function verifyDummyPassword(): Promise<void> {
  await argon2Verify(DUMMY_ARGON2ID_HASH, DUMMY_MISMATCH_INPUT);
}
