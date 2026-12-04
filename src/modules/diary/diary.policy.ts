import 'server-only';

import type { DiaryEntryRow, DiaryImageRow } from '@/core/db/schema';
import type { AuthenticatedPrincipal } from '@/modules/auth/auth.policy';
import { DiaryDomainError } from '@/modules/diary/diary.errors';
import { DIARY_MESSAGES } from '@/modules/diary/diary.messages';
import { isActiveSocialActor } from '@/modules/social/social.policy';

export type DiaryAction =
  | 'diary:read'
  | 'diary:write'
  | 'diary:entry:access'
  | 'diary:image:access'
  | 'diary:timezone:update';

export interface DiaryPolicyResource {
  readonly entry?: Pick<DiaryEntryRow, 'id' | 'userId'> | null;
  readonly image?: Pick<DiaryImageRow, 'id' | 'userId'> | null;
}

export function authorizeDiaryAction(
  actor: AuthenticatedPrincipal | null | undefined,
  action: DiaryAction,
  resource: DiaryPolicyResource = {},
): boolean {
  if (!isActiveSocialActor(actor)) {
    return false;
  }

  switch (action) {
    case 'diary:read':
    case 'diary:write':
    case 'diary:timezone:update':
      return true;

    case 'diary:entry:access': {
      const entry = resource.entry;
      return Boolean(entry && entry.userId === actor.user.id);
    }

    case 'diary:image:access': {
      const image = resource.image;
      return Boolean(image && image.userId === actor.user.id);
    }

    default:
      return false;
  }
}

export function assertDiaryAuthorized(
  actor: AuthenticatedPrincipal | null | undefined,
  action: DiaryAction,
  resource: DiaryPolicyResource = {},
): void {
  if (!authorizeDiaryAction(actor, action, resource)) {
    throw new DiaryDomainError({
      status: 404,
      code: 'NOT_FOUND',
      message: DIARY_MESSAGES.notFound,
    });
  }
}
