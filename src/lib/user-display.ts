/**
 * Pure display helpers safe for both Server and Client Components.
 * Must NOT be marked `'use client'` to avoid RSC client-reference proxy issues.
 */
export function getUserInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  if (parts.length === 0) {
    return 'T';
  }
  if (parts.length === 1) {
    return (parts[0] ?? 'T').slice(0, 2).toUpperCase();
  }
  const first = parts[0]?.[0] ?? '';
  const last = parts[parts.length - 1]?.[0] ?? '';
  return `${first}${last}`.toUpperCase() || 'T';
}
