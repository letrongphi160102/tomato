import 'server-only';

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const MIN_SECURE_TOKEN_BYTES = 32;
const HEX_REGEX = /^[0-9a-f]+$/i;
const SHA256_HEX_LENGTH = 64;

/**
 * Generates a cryptographically random token of at least 256 bits (32 bytes) encoded as URL-safe base64url.
 * Used for Refresh Tokens, Password Reset Tokens, and CSRF Tokens.
 */
export function generateSecureToken(byteLength = MIN_SECURE_TOKEN_BYTES): string {
  if (!Number.isInteger(byteLength) || byteLength < MIN_SECURE_TOKEN_BYTES) {
    throw new RangeError(
      `Độ dài token mật mã học phải là số nguyên tối thiểu ${MIN_SECURE_TOKEN_BYTES} bytes (256-bit)`,
    );
  }
  return randomBytes(byteLength).toString('base64url');
}

/**
 * Computes a 64-character SHA-256 hex digest (matching PostgreSQL CHAR(64) columns).
 * Only use for high-entropy random tokens (>= 256 bits); NEVER use for passwords or short OTPs.
 */
export function hashTokenSha256(token: string): string {
  if (token.length === 0) {
    throw new Error('Token không được rỗng khi băm SHA-256');
  }
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Computes a domain-separated SHA-256 hash using NUL delimiters to cryptographically bind
 * a 256-bit token to `(purpose, userId, sessionFamilyId)`, preventing cross-user or cross-session ticket replay.
 */
export function hashScopedTokenSha256(
  token: string,
  scope: { readonly purpose: string; readonly userId: string; readonly sessionFamilyId: string },
): string {
  if (token.length === 0) {
    throw new Error('Token không được rỗng khi băm SHA-256 theo ngữ cảnh');
  }
  return createHash('sha256')
    .update(
      `${scope.purpose}\u0000${scope.userId}\u0000${scope.sessionFamilyId}\u0000${token}`,
      'utf8',
    )
    .digest('hex');
}

/**
 * Constant-time comparison for two hex strings (prevents timing side-channels).
 */
export function timingSafeEqualHex(leftHex: string, rightHex: string): boolean {
  if (
    leftHex.length === 0 ||
    leftHex.length !== rightHex.length ||
    leftHex.length % 2 !== 0 ||
    !HEX_REGEX.test(leftHex) ||
    !HEX_REGEX.test(rightHex)
  ) {
    return false;
  }

  const leftBuf = Buffer.from(leftHex.toLowerCase(), 'hex');
  const rightBuf = Buffer.from(rightHex.toLowerCase(), 'hex');
  if (leftBuf.length !== rightBuf.length) {
    return false;
  }

  return timingSafeEqual(leftBuf, rightBuf);
}

/**
 * Constant-time comparison for two UTF-8 strings (e.g. Double-Submit CSRF Tokens).
 */
export function timingSafeEqualUtf8(left: string, right: string): boolean {
  if (left.length === 0 || right.length === 0) {
    return false;
  }
  const leftBuf = Buffer.from(left, 'utf8');
  const rightBuf = Buffer.from(right, 'utf8');
  if (leftBuf.length !== rightBuf.length) {
    return false;
  }
  return timingSafeEqual(leftBuf, rightBuf);
}

/**
 * Verifies an opaque token against its stored SHA-256 hex hash using constant-time comparison.
 */
export function verifyTokenHash(token: string, expectedHashHex: string): boolean {
  if (token.length === 0 || expectedHashHex.length !== SHA256_HEX_LENGTH) {
    return false;
  }
  const computedHex = hashTokenSha256(token);
  return timingSafeEqualHex(computedHex, expectedHashHex);
}
