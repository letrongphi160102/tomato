/**
 * Build the canonical share URL for a `/u/[handle]` profile page.
 * Kept outside `'use client'` modules so it can be safely imported by both Server and Client Components.
 */
export function buildProfileShareUrl(origin: string, handle: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/u/${encodeURIComponent(handle)}`;
}
