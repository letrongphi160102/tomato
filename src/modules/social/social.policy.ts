import 'server-only';

import type { FollowStatus, UserRow } from '@/core/db/schema';
import type { AuthenticatedPrincipal } from '@/modules/auth/auth.policy';
import { SocialDomainError } from '@/modules/social/social.errors';
import { SOCIAL_MESSAGES } from '@/modules/social/social.messages';

export type SocialFollowStatus = 'none' | FollowStatus;

export type SocialPolicyTargetUser = Pick<UserRow, 'id' | 'status' | 'deletedAt' | 'isPrivate'>;

export interface SocialRelationshipSnapshot {
  readonly blockedByActor: boolean;
  readonly blockedByTarget: boolean;
  /** Follow state from actor -> target (`'none' | 'requested' | 'following'`). */
  readonly actorFollowStatus: SocialFollowStatus;
  /** Follow state from target -> actor (`'none' | 'requested' | 'following'`). */
  readonly targetFollowStatus: SocialFollowStatus;
}

export type SocialAction =
  | 'profile:view'
  | 'profile:view_connections'
  | 'social:follow'
  | 'social:unfollow'
  | 'social:follow_request:list'
  | 'social:follow_request:accept'
  | 'social:follow_request:decline'
  | 'social:follower:remove'
  | 'social:block:list'
  | 'social:block'
  | 'social:unblock'
  | 'privacy:read'
  | 'privacy:update';

export interface SocialPolicyResource {
  readonly targetUser?: SocialPolicyTargetUser | null;
  readonly relationship?: SocialRelationshipSnapshot | null;
}

export const EMPTY_SOCIAL_RELATIONSHIP: SocialRelationshipSnapshot = Object.freeze({
  blockedByActor: false,
  blockedByTarget: false,
  actorFollowStatus: 'none',
  targetFollowStatus: 'none',
});

export function isActiveSocialActor(
  actor: AuthenticatedPrincipal | null | undefined,
): actor is AuthenticatedPrincipal {
  if (!actor) {
    return false;
  }
  return (
    actor.user.status === 'active' &&
    actor.user.deletedAt === null &&
    actor.session.revokedAt === null &&
    actor.session.userId === actor.user.id
  );
}

export function isActiveSocialTarget(
  target: Pick<UserRow, 'id' | 'status' | 'deletedAt'> | null | undefined,
): target is Pick<UserRow, 'id' | 'status' | 'deletedAt'> {
  if (!target) {
    return false;
  }
  return target.status === 'active' && target.deletedAt === null;
}

export function isBidirectionallyBlocked(
  relationship:
    Pick<SocialRelationshipSnapshot, 'blockedByActor' | 'blockedByTarget'> | null | undefined,
): boolean {
  if (!relationship) {
    // Fail-closed: treat missing block state as unsafe.
    return true;
  }
  return relationship.blockedByActor || relationship.blockedByTarget;
}

/**
 * Checks whether the viewer may access the full profile and Followers/Following lists of the target account.
 * Allowed only for the owner, public accounts, or approved followers (`status = 'following'`).
 */
export function canViewTargetConnections(
  actorUserId: string,
  target: SocialPolicyTargetUser,
  relationship: SocialRelationshipSnapshot,
): boolean {
  if (actorUserId === target.id) {
    return true;
  }
  if (isBidirectionallyBlocked(relationship)) {
    return false;
  }
  if (!target.isPrivate) {
    return true;
  }
  return relationship.actorFollowStatus === 'following';
}

/**
 * Centralized ReBAC Policy layer for the Social Graph, Private Accounts & Bidirectional Blocking module.
 * Strict invariants: deny-by-default, fail-closed.
 */
export function authorizeSocialAction(
  actor: AuthenticatedPrincipal | null | undefined,
  action: SocialAction,
  resource: SocialPolicyResource = {},
): boolean {
  if (!isActiveSocialActor(actor)) {
    return false;
  }

  const target = resource.targetUser;
  const relationship = resource.relationship;

  switch (action) {
    case 'social:follow_request:list':
    case 'social:block:list':
    case 'privacy:read':
    case 'privacy:update': {
      if (target !== undefined) {
        return isActiveSocialTarget(target) && target.id === actor.user.id;
      }
      return true;
    }

    case 'profile:view': {
      if (!isActiveSocialTarget(target)) {
        return false;
      }
      if (target.id === actor.user.id) {
        return true;
      }
      if (!relationship) {
        return false;
      }
      return !isBidirectionallyBlocked(relationship);
    }

    case 'profile:view_connections': {
      if (!isActiveSocialTarget(target)) {
        return false;
      }
      if (target.id === actor.user.id) {
        return true;
      }
      if (!relationship) {
        return false;
      }
      return canViewTargetConnections(actor.user.id, target, relationship);
    }

    case 'social:follow':
    case 'social:unfollow':
    case 'social:follow_request:accept':
    case 'social:follow_request:decline':
    case 'social:follower:remove': {
      if (!isActiveSocialTarget(target) || target.id === actor.user.id || !relationship) {
        return false;
      }
      return !isBidirectionallyBlocked(relationship);
    }

    case 'social:block': {
      if (!isActiveSocialTarget(target) || target.id === actor.user.id || !relationship) {
        return false;
      }
      // If target already blocked actor and actor has not blocked target -> deny with 404 (prevents probing who blocked you).
      if (relationship.blockedByTarget && !relationship.blockedByActor) {
        return false;
      }
      return true;
    }

    case 'social:unblock': {
      if (!target || target.id === actor.user.id || !relationship) {
        return false;
      }
      // Always allow removing actor's own block record even if the other account is locked/suspended.
      if (relationship.blockedByActor) {
        return true;
      }
      // When not currently blocked: allow idempotent success only if target is active and has not blocked actor.
      return isActiveSocialTarget(target) && !relationship.blockedByTarget;
    }

    default:
      return false;
  }
}

/**
 * Centralized authorization guard: always throws a uniform `404 Not Found` when blocked or unauthorized.
 */
export function assertSocialAuthorized(
  actor: AuthenticatedPrincipal | null | undefined,
  action: SocialAction,
  resource: SocialPolicyResource = {},
): void {
  if (!authorizeSocialAction(actor, action, resource)) {
    throw new SocialDomainError({
      status: 404,
      code: 'NOT_FOUND',
      message: SOCIAL_MESSAGES.notFound,
    });
  }
}
