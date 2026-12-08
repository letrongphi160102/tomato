import 'server-only';

import type { CinemaRoomControlMode, CinemaRoomStatus } from '@/core/db/schema/enums';
import type { AuthenticatedPrincipal } from '@/modules/auth/auth.policy';
import { CinemaDomainError } from '@/modules/cinema/cinema.errors';
import { CINEMA_MESSAGES } from '@/modules/cinema/cinema.messages';

export type CinemaAction =
  | 'cinema:lobby:read'
  | 'cinema:room:create'
  | 'cinema:room:view'
  | 'cinema:room:control_playback'
  | 'cinema:room:add_queue'
  | 'cinema:room:manage_queue'
  | 'cinema:room:chat'
  | 'cinema:room:react'
  | 'cinema:room:voice'
  | 'cinema:room:owner_manage';

export interface CinemaPolicyContext {
  readonly roomStatus?: CinemaRoomStatus;
  readonly ownerId?: string;
  readonly activeHostId?: string | null;
  readonly controlMode?: CinemaRoomControlMode;
  readonly isActiveMember?: boolean;
  readonly isKicked?: boolean;
  readonly hasBlockWithOwner?: boolean;
}

export function isActiveCinemaPrincipal(principal: AuthenticatedPrincipal | null): boolean {
  return Boolean(principal && principal.user.status === 'active');
}

export function canControlCinemaPlayback(
  actorUserId: string,
  context: Pick<CinemaPolicyContext, 'ownerId' | 'activeHostId' | 'controlMode' | 'isActiveMember'>,
): boolean {
  if (!context.isActiveMember) {
    return false;
  }
  if (context.controlMode === 'collaborative') {
    return true;
  }
  return actorUserId === context.ownerId || actorUserId === context.activeHostId;
}

export function assertCinemaAuthorized(
  principal: AuthenticatedPrincipal | null,
  action: CinemaAction,
  context?: CinemaPolicyContext,
): asserts principal is AuthenticatedPrincipal {
  if (!principal || principal.user.status !== 'active') {
    throw new CinemaDomainError({
      status: 401,
      code: 'UNAUTHORIZED',
      message: CINEMA_MESSAGES.unauthorized,
    });
  }

  if (action === 'cinema:lobby:read' || action === 'cinema:room:create') {
    return;
  }

  if (!context) {
    throw new CinemaDomainError({
      status: 404,
      code: 'NOT_FOUND',
      message: CINEMA_MESSAGES.notFound,
    });
  }

  if (context.hasBlockWithOwner || context.isKicked) {
    throw new CinemaDomainError({
      status: 404,
      code: 'NOT_FOUND',
      message: CINEMA_MESSAGES.notFound,
    });
  }

  if (context.roomStatus !== 'active') {
    if (action === 'cinema:room:view' && principal.user.id === context.ownerId) {
      return;
    }
    throw new CinemaDomainError({
      status: 409,
      code: 'CINEMA_ROOM_ENDED',
      message: CINEMA_MESSAGES.roomEnded,
    });
  }

  if (action === 'cinema:room:owner_manage') {
    if (principal.user.id !== context.ownerId) {
      throw new CinemaDomainError({
        status: 403,
        code: 'FORBIDDEN',
        message: CINEMA_MESSAGES.ownerOnly,
      });
    }
    return;
  }

  if (!context.isActiveMember) {
    throw new CinemaDomainError({
      status: 404,
      code: 'NOT_FOUND',
      message: CINEMA_MESSAGES.notFound,
    });
  }

  if (action === 'cinema:room:control_playback' || action === 'cinema:room:manage_queue') {
    if (!canControlCinemaPlayback(principal.user.id, context)) {
      throw new CinemaDomainError({
        status: 403,
        code: 'CINEMA_HOST_CONTROL_ONLY',
        message: CINEMA_MESSAGES.hostControlOnly,
      });
    }
  }
}
