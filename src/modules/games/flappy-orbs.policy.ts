import 'server-only';

import type { FlappyOrbsRunRow } from '@/core/db/schema';
import type { AuthenticatedPrincipal } from '@/modules/auth/auth.policy';
import { FlappyOrbsDomainError } from '@/modules/games/flappy-orbs.errors';
import { FLAPPY_ORBS_MESSAGES } from '@/modules/games/flappy-orbs.messages';
import { isActiveSocialActor } from '@/modules/social/social.policy';

export type FlappyOrbsAction =
  | 'flappy_orbs:run:start'
  | 'flappy_orbs:run:finish'
  | 'flappy_orbs:records:read'
  | 'flappy_orbs:leaderboard:read';

export interface FlappyOrbsPolicyResource {
  readonly run?: Pick<FlappyOrbsRunRow, 'id' | 'userId'> | null;
}

export function authorizeFlappyOrbsAction(
  actor: AuthenticatedPrincipal | null | undefined,
  action: FlappyOrbsAction,
  resource: FlappyOrbsPolicyResource = {},
): boolean {
  if (!isActiveSocialActor(actor)) {
    return false;
  }

  switch (action) {
    case 'flappy_orbs:run:start':
    case 'flappy_orbs:records:read':
    case 'flappy_orbs:leaderboard:read':
      return true;

    case 'flappy_orbs:run:finish': {
      const run = resource.run;
      if (!run) {
        return false;
      }
      return run.userId === actor.user.id;
    }

    default:
      return false;
  }
}

export function assertFlappyOrbsAuthorized(
  actor: AuthenticatedPrincipal | null | undefined,
  action: FlappyOrbsAction,
  resource: FlappyOrbsPolicyResource = {},
): void {
  if (!authorizeFlappyOrbsAction(actor, action, resource)) {
    throw new FlappyOrbsDomainError({
      status: 404,
      code: 'NOT_FOUND',
      message: FLAPPY_ORBS_MESSAGES.notFound,
    });
  }
}
