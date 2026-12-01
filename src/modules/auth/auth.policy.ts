import 'server-only';

import type { SessionRow, UserRow } from '@/core/db/schema';
import { AuthDomainError } from '@/modules/auth/auth.errors';
import { AUTH_MESSAGES } from '@/modules/auth/auth.messages';

/**
 * Server-verified authenticated principal (contains internal UUIDv7 primary keys).
 * NEVER serialize or return this object directly in an HTTP response.
 */
export interface AuthenticatedPrincipal {
  readonly user: UserRow;
  readonly session: SessionRow;
  /** Expiration timestamp of the current Access Token JWT (Unix ms) for proactive client refresh. */
  readonly accessTokenExpiresAtMs?: number;
}

function isActivePrincipal(
  principal: AuthenticatedPrincipal | null | undefined,
): principal is AuthenticatedPrincipal {
  if (!principal) {
    return false;
  }
  return (
    principal.user.status === 'active' &&
    principal.session.revokedAt === null &&
    principal.session.userId === principal.user.id
  );
}

/**
 * Deny-by-default policy (Section 6.5):
 * Only allow viewing or managing sessions belonging to the active account owner.
 */
export function canAccessUserSessions(
  principal: AuthenticatedPrincipal | null | undefined,
  targetUserId: string | null | undefined,
): boolean {
  if (!isActivePrincipal(principal) || !targetUserId) {
    return false;
  }
  return principal.user.id === targetUserId;
}

/**
 * Deny-by-default anti-IDOR / BOLA policy:
 * Only allow session revocation when the session exists and `targetSession.userId === principal.user.id`.
 */
export function canRevokeSession(
  principal: AuthenticatedPrincipal | null | undefined,
  targetSession: Pick<SessionRow, 'userId'> | null | undefined,
): boolean {
  if (!isActivePrincipal(principal) || !targetSession) {
    return false;
  }
  return targetSession.userId === principal.user.id;
}

/**
 * Verify session ownership before revoking a specific device session.
 * Returns a uniform `404 Not Found` whether the session does not exist OR belongs to another user
 * to prevent cross-account session enumeration (IDOR / BOLA).
 */
export function assertCanRevokeSession(
  principal: AuthenticatedPrincipal | null | undefined,
  targetSession: SessionRow | null | undefined,
): asserts targetSession is SessionRow {
  if (!canRevokeSession(principal, targetSession)) {
    throw new AuthDomainError({
      status: 404,
      code: 'NOT_FOUND',
      message: AUTH_MESSAGES.sessionNotFound,
    });
  }
}

export function assertCanAccessUserSessions(
  principal: AuthenticatedPrincipal | null | undefined,
  targetUserId: string | null | undefined,
): void {
  if (!canAccessUserSessions(principal, targetUserId)) {
    throw new AuthDomainError({
      status: 403,
      code: 'FORBIDDEN',
      message: AUTH_MESSAGES.forbidden,
    });
  }
}

export function assertCanRevokeUserSessions(
  principal: AuthenticatedPrincipal | null | undefined,
  targetUserId: string | null | undefined,
): void {
  if (!canAccessUserSessions(principal, targetUserId)) {
    throw new AuthDomainError({
      status: 403,
      code: 'FORBIDDEN',
      message: AUTH_MESSAGES.forbidden,
    });
  }
}

/**
 * Deny-by-default policy: only allow an `active` account owner with a valid session
 * to request an OTP and change their own password.
 */
export function canChangeOwnPassword(
  principal: AuthenticatedPrincipal | null | undefined,
): boolean {
  return isActivePrincipal(principal);
}

export function assertCanChangeOwnPassword(
  principal: AuthenticatedPrincipal | null | undefined,
): asserts principal is AuthenticatedPrincipal {
  if (!canChangeOwnPassword(principal)) {
    throw new AuthDomainError({
      status: 403,
      code: 'FORBIDDEN',
      message: AUTH_MESSAGES.forbidden,
    });
  }
}
