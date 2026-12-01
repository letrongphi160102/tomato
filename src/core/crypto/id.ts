import 'server-only';

import { randomUUID } from 'node:crypto';
import { uuidv7 } from 'uuidv7';

/**
 * Generates a time-ordered UUIDv7 for internal primary keys (`id`) to keep B-Tree index inserts sequential.
 * NEVER expose this value in public APIs or URLs.
 */
export function generateUuidV7(): string {
  return uuidv7();
}

/**
 * Generates a cryptographically random UUIDv4 (CSPRNG, 36 chars matching VARCHAR(36)) for `public_id`
 * so public APIs/URLs never leak creation order or system scale.
 */
export function generatePublicId(): string {
  return randomUUID();
}
