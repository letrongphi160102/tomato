/**
 * Normalizes an email address before storage or lookup to prevent duplicates via equivalent Unicode characters
 * (e.g. full-width characters or mixed casing).
 */
export function normalizeEmail(rawEmail: string): string {
  return rawEmail.trim().normalize('NFKC').toLowerCase();
}

/**
 * Normalizes an account handle (`@username`, TikTok/Instagram style):
 * applies Unicode NFKC normalization, strips a single leading `@` if typed, and lowercases the result.
 * Preserves whitespace so the validation layer can reject spaces with an explicit error.
 */
export function normalizeUsername(rawUsername: string): string {
  const normalized = rawUsername.normalize('NFKC');
  const withoutLeadingAt = normalized.startsWith('@') ? normalized.slice(1) : normalized;
  return withoutLeadingAt.toLowerCase();
}

/**
 * Normalizes a password with Unicode NFKC per NIST SP 800-63B recommendations.
 * NEVER call `.trim()`, as leading and trailing spaces are valid password characters.
 */
export function normalizePassword(rawPassword: string): string {
  return rawPassword.normalize('NFKC');
}
