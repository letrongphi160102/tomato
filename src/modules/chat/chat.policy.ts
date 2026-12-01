import 'server-only';

import type { ConversationParticipantRow, ConversationRow, UserRow } from '@/core/db/schema';
import type { AuthenticatedPrincipal } from '@/modules/auth/auth.policy';
import { ChatDomainError } from '@/modules/chat/chat.errors';
import { CHAT_MESSAGES } from '@/modules/chat/chat.messages';
import {
  isActiveSocialActor,
  isActiveSocialTarget,
  isBidirectionallyBlocked,
  type SocialRelationshipSnapshot,
} from '@/modules/social/social.policy';

export type ChatPolicyUser = Pick<UserRow, 'id' | 'status' | 'deletedAt' | 'isPrivate'>;

export type ChatAction =
  | 'e2ee:device:register'
  | 'e2ee:keys:read'
  | 'e2ee:backup:read'
  | 'e2ee:backup:write'
  | 'e2ee:backup:reset'
  | 'chat:conversation:list'
  | 'chat:conversation:create_or_get'
  | 'chat:conversation:view'
  | 'chat:conversation:read'
  | 'chat:conversation:accept'
  | 'chat:conversation:decline'
  | 'chat:conversation:delete'
  | 'chat:conversation:preferences:update'
  | 'chat:conversation:pins:list'
  | 'chat:forward:targets:list'
  | 'chat:message:list'
  | 'chat:message:read'
  | 'chat:message:send'
  | 'chat:message:edit'
  | 'chat:message:recall'
  | 'chat:message:delete_for_me'
  | 'chat:message:react'
  | 'chat:message:pin'
  | 'chat:attachment:upload'
  | 'chat:attachment:read';

export interface SymmetricReadReceiptContext {
  readonly actorShowReadReceipts: boolean;
  readonly peerShowReadReceipts: boolean;
  readonly actorInboxState: ConversationParticipantRow['inboxState'];
  readonly peerInboxState: ConversationParticipantRow['inboxState'];
  readonly relationship: SocialRelationshipSnapshot | null | undefined;
}

/**
 * Enforces strict reciprocity for Read Receipts:
 * `peerLastReadSeq` may be returned or `chat.conversation.read` emitted to the peer
 * ONLY when BOTH participants have `show_read_receipts = true`, the conversation is `primary` on both sides,
 * and no bidirectional block exists.
 */
export function canExposeSymmetricReadReceipt(ctx: SymmetricReadReceiptContext): boolean {
  if (!ctx.actorShowReadReceipts || !ctx.peerShowReadReceipts) {
    return false;
  }
  if (ctx.actorInboxState !== 'primary' || ctx.peerInboxState !== 'primary') {
    return false;
  }
  if (!ctx.relationship || isBidirectionallyBlocked(ctx.relationship)) {
    return false;
  }
  return true;
}

export interface ChatPolicyResource {
  readonly targetUser?: ChatPolicyUser | null;
  readonly peerUser?: ChatPolicyUser | null;
  readonly relationship?: SocialRelationshipSnapshot | null;
  readonly conversation?: Pick<ConversationRow, 'id' | 'publicId'> | null;
  readonly actorParticipant?: Pick<
    ConversationParticipantRow,
    'conversationId' | 'userId' | 'inboxState'
  > | null;
}

/**
 * Centralized ReBAC policy layer for Secure 1-on-1 Messaging & Message Requests (M9).
 * Mandatory principle: deny-by-default, fail-closed, returning a uniform 404 when blocked or unauthorized.
 */
export function authorizeChatAction(
  actor: AuthenticatedPrincipal | null | undefined,
  action: ChatAction,
  resource: ChatPolicyResource = {},
): boolean {
  if (!isActiveSocialActor(actor)) {
    return false;
  }

  switch (action) {
    case 'e2ee:device:register':
    case 'e2ee:backup:read':
    case 'e2ee:backup:write':
    case 'e2ee:backup:reset':
    case 'chat:conversation:list':
    case 'chat:forward:targets:list': {
      return true;
    }

    case 'e2ee:keys:read': {
      const target = resource.targetUser;
      if (!isActiveSocialTarget(target)) {
        return false;
      }
      if (target.id === actor.user.id) {
        return true;
      }
      if (!resource.relationship) {
        return false;
      }
      return !isBidirectionallyBlocked(resource.relationship);
    }

    case 'chat:conversation:create_or_get': {
      const target = resource.targetUser;
      if (!isActiveSocialTarget(target) || target.id === actor.user.id) {
        return false;
      }
      if (!resource.relationship) {
        return false;
      }
      return !isBidirectionallyBlocked(resource.relationship);
    }

    case 'chat:conversation:view':
    case 'chat:conversation:read':
    case 'chat:conversation:accept':
    case 'chat:conversation:decline':
    case 'chat:conversation:delete':
    case 'chat:conversation:preferences:update':
    case 'chat:conversation:pins:list':
    case 'chat:message:list':
    case 'chat:message:read':
    case 'chat:message:send':
    case 'chat:message:edit':
    case 'chat:message:recall':
    case 'chat:message:delete_for_me':
    case 'chat:message:react':
    case 'chat:message:pin':
    case 'chat:attachment:upload':
    case 'chat:attachment:read': {
      const conv = resource.conversation;
      const participant = resource.actorParticipant;
      const peer = resource.peerUser;
      const relationship = resource.relationship;

      if (!conv || !participant || !isActiveSocialTarget(peer) || !relationship) {
        return false;
      }
      if (participant.conversationId !== conv.id || participant.userId !== actor.user.id) {
        return false;
      }
      if (isBidirectionallyBlocked(relationship)) {
        return false;
      }
      return true;
    }

    default:
      return false;
  }
}

export function assertChatAuthorized(
  actor: AuthenticatedPrincipal | null | undefined,
  action: ChatAction,
  resource: ChatPolicyResource = {},
): void {
  if (!authorizeChatAction(actor, action, resource)) {
    throw new ChatDomainError({
      status: 404,
      code: 'NOT_FOUND',
      message: CHAT_MESSAGES.notFound,
    });
  }
}
