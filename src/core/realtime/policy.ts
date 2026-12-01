import 'server-only';

import type { AuthenticatedPrincipal } from '@/modules/auth/auth.policy';
import { isActiveSocialActor } from '@/modules/social/social.policy';

export type RealtimeAction = 'realtime:token' | 'realtime:subscribe';

/**
 * Centralized Realtime authorization policy (deny-by-default, fail-closed):
 * only active accounts with non-revoked sessions may obtain tokens or subscribe to their private channel.
 */
export function authorizeRealtimeAction(
  actor: AuthenticatedPrincipal | null | undefined,
  action: RealtimeAction,
): boolean {
  if (!isActiveSocialActor(actor)) {
    return false;
  }
  switch (action) {
    case 'realtime:token':
    case 'realtime:subscribe':
      return Boolean(actor.user.publicId);
    default:
      return false;
  }
}
