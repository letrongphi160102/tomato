const LEGACY_VERIFY_FULL_ALIAS_MODES = new Set(['prefer', 'require', 'verify-ca']);

/**
 * Normalizes a PostgreSQL connection string for `pg` v8+:
 * - Automatically upgrades `sslmode=require` / `prefer` / `verify-ca` to `sslmode=verify-full`
 *   (enforcing full certificate + hostname verification and silencing `pg-connection-string` security warnings
 *   on default Neon URLs).
 * - Leaves local URLs without `sslmode` (Docker), `sslmode=disable`, `sslmode=verify-full`,
 *   or explicit `uselibpqcompat=true` untouched.
 */
export function normalizePostgresConnectionString(rawConnectionString: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawConnectionString);
  } catch {
    return rawConnectionString;
  }

  const useLibpqCompat = parsed.searchParams.get('uselibpqcompat')?.trim().toLowerCase();
  if (useLibpqCompat === 'true') {
    return rawConnectionString;
  }

  const sslMode = parsed.searchParams.get('sslmode')?.trim().toLowerCase();
  if (!sslMode || !LEGACY_VERIFY_FULL_ALIAS_MODES.has(sslMode)) {
    return rawConnectionString;
  }

  parsed.searchParams.set('sslmode', 'verify-full');
  return parsed.toString();
}
