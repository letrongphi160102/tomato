import type {
  GroupableMessageItem,
  MessageBubbleClusterPosition,
} from '@/components/messages/message-grouping';
import type { MessageCallEventMetaRecord } from '@/core/db/schema/messages';
import { sanitizeReplyTextExcerpt } from '@/lib/e2ee/cipher';
import type { DecryptedMessageReplyPayload } from '@/lib/e2ee/types';
import { formatCallDurationClock, formatLocalizedCallEventLabel } from '@/lib/i18n/formatters';
import { viMessages } from '@/lib/i18n/messages/vi';
import { interpolateTemplate } from '@/lib/i18n/translate';
import type { I18nMessages } from '@/lib/i18n/types';
import type { ChatMessageDto, ConversationSummaryDto } from '@/modules/chat';

export const MESSAGE_EDIT_WINDOW_MS = 5 * 60 * 1000;
export const MESSAGE_RECALL_WINDOW_MS = 5 * 60 * 1000;
export const MAX_MESSAGE_EDIT_COUNT = 5;
export const MAX_PINNED_MESSAGES = 5;
export const MAX_PINNED_CONVERSATIONS = 3;
export const MAX_FORWARD_RECIPIENTS = 5;
export const MAX_JUMP_LOAD_PAGES = 4;
export const RECALLED_MESSAGE_PLACEHOLDER = viMessages.messages.previews.recalled;
export const IMAGE_MESSAGE_PREVIEW_LABEL = viMessages.messages.previews.imageSent;
export const VOICE_MESSAGE_PREVIEW_LABEL = viMessages.messages.previews.voice;
export const PIN_SYNC_REQUIRED_PREVIEW = viMessages.messages.previews.pinRequired;
export const PINNED_MESSAGE_NEEDS_PIN_LABEL = viMessages.messages.previews.pinnedNeedsPin;
export const UNAVAILABLE_OLD_MESSAGE_PREVIEW = viMessages.messages.previews.unavailableOld;

export function formatCallEventDurationVi(totalSeconds: number): string {
  return formatCallDurationClock(totalSeconds);
}

export function formatCallEventLabel(
  meta: MessageCallEventMetaRecord | null | undefined,
  messages: I18nMessages = viMessages,
): string {
  return formatLocalizedCallEventLabel(meta, messages);
}

/**
 * Check whether a message is eligible to show the "Edit" action in the UI.
 * Note: The server remains the sole authoritative enforcer using PostgreSQL/server time.
 */
export function canEditMessage(item: GroupableMessageItem, nowMs: number = Date.now()): boolean {
  if (
    !item.dto.isOwnMessage ||
    item.sending ||
    Boolean(item.sendError) ||
    item.decryptionFailed ||
    item.dto.seq <= 0 ||
    item.dto.messageType !== 'text' ||
    item.dto.recalledAt !== null ||
    item.dto.editCount >= MAX_MESSAGE_EDIT_COUNT
  ) {
    return false;
  }

  const createdAtMs = Date.parse(item.dto.createdAt);
  if (Number.isNaN(createdAtMs)) {
    return false;
  }
  return nowMs - createdAtMs <= MESSAGE_EDIT_WINDOW_MS;
}

/**
 * Check whether a message is eligible to show the "Recall" action in the UI.
 */
export function canRecallMessage(item: GroupableMessageItem, nowMs: number = Date.now()): boolean {
  if (
    !item.dto.isOwnMessage ||
    item.sending ||
    Boolean(item.sendError) ||
    item.dto.seq <= 0 ||
    item.dto.recalledAt !== null ||
    item.dto.messageType === 'call_event'
  ) {
    return false;
  }

  const createdAtMs = Date.parse(item.dto.createdAt);
  if (Number.isNaN(createdAtMs)) {
    return false;
  }
  return nowMs - createdAtMs <= MESSAGE_RECALL_WINDOW_MS;
}

/**
 * Any successfully sent message (own, peer's, or even recalled) is eligible for "Delete for you".
 */
export function canDeleteMessageForMe(item: GroupableMessageItem): boolean {
  return !item.sending && !item.sendError && item.dto.seq > 0;
}

export function isConversationPrimaryBothSides(
  conversation?: ConversationSummaryDto | null,
): boolean {
  if (!conversation) {
    return true;
  }
  return conversation.myState.inboxState === 'primary' && !conversation.isAwaitingPeerAcceptance;
}

export function canReactToMessage(
  item: GroupableMessageItem,
  conversation?: ConversationSummaryDto | null,
): boolean {
  if (
    item.sending ||
    Boolean(item.sendError) ||
    item.dto.seq <= 0 ||
    item.dto.recalledAt !== null ||
    item.dto.messageType === 'call_event'
  ) {
    return false;
  }
  return isConversationPrimaryBothSides(conversation);
}

export function canReplyToMessage(item: GroupableMessageItem): boolean {
  return (
    !item.sending &&
    !item.sendError &&
    item.dto.seq > 0 &&
    item.dto.recalledAt === null &&
    item.dto.messageType !== 'call_event' &&
    !item.decryptionFailed
  );
}

export function canForwardMessage(item: GroupableMessageItem): boolean {
  return (
    !item.sending &&
    !item.sendError &&
    item.dto.seq > 0 &&
    item.dto.recalledAt === null &&
    item.dto.messageType !== 'call_event' &&
    !item.decryptionFailed
  );
}

export function canCopyMessage(item: GroupableMessageItem): boolean {
  return (
    !item.sending &&
    !item.sendError &&
    item.dto.recalledAt === null &&
    item.dto.messageType === 'text' &&
    !item.decryptionFailed &&
    item.plaintext.trim().length > 0
  );
}

export function canPinMessage(
  item: GroupableMessageItem,
  conversation?: ConversationSummaryDto | null,
): boolean {
  if (
    item.sending ||
    Boolean(item.sendError) ||
    item.dto.seq <= 0 ||
    item.dto.recalledAt !== null ||
    item.dto.messageType === 'call_event'
  ) {
    return false;
  }
  return isConversationPrimaryBothSides(conversation);
}

export function buildReplyPayloadFromMessage(
  item: GroupableMessageItem,
  messages: I18nMessages = viMessages,
): DecryptedMessageReplyPayload {
  const messageType =
    item.dto.messageType === 'image'
      ? 'image'
      : item.dto.messageType === 'voice'
        ? 'voice'
        : 'text';
  const rawExcerpt =
    messageType === 'image'
      ? messages.messages.previews.imageShort
      : messageType === 'voice'
        ? messages.messages.previews.voice
        : item.plaintext;
  return {
    messagePublicId: item.dto.public_id,
    senderPublicId: item.dto.senderPublicId,
    messageType,
    textExcerpt: sanitizeReplyTextExcerpt(rawExcerpt),
  };
}

export function getPinnedMessagePreviewText(
  item: GroupableMessageItem,
  options?: { readonly needsPinSync?: boolean; readonly messages?: I18nMessages },
): string {
  const messages = options?.messages ?? viMessages;
  const { previews } = messages.messages;
  if (item.dto.recalledAt !== null) {
    return previews.recalled;
  }
  if (item.decryptionFailed) {
    return options?.needsPinSync ? previews.pinnedNeedsPin : previews.unavailableOld;
  }
  if (item.dto.messageType === 'image') {
    return previews.imageShort;
  }
  if (item.dto.messageType === 'voice') {
    return previews.voice;
  }
  return item.plaintext.trim() || previews.genericMessage;
}

export function getMessageBubbleRadiusClasses(
  isMine: boolean,
  position: MessageBubbleClusterPosition,
): string {
  if (isMine) {
    switch (position) {
      case 'single':
        return 'rounded-2xl';
      case 'first':
        return 'rounded-2xl rounded-br-md';
      case 'middle':
        return 'rounded-2xl rounded-tr-md rounded-br-md';
      case 'last':
        return 'rounded-2xl rounded-tr-md';
    }
  }

  switch (position) {
    case 'single':
      return 'rounded-2xl';
    case 'first':
      return 'rounded-2xl rounded-bl-md';
    case 'middle':
      return 'rounded-2xl rounded-tl-md rounded-bl-md';
    case 'last':
      return 'rounded-2xl rounded-tl-md';
  }
}

export function getConversationPreviewText(
  lastMessage: ChatMessageDto | null,
  decryptedPlaintext?: string,
  decryptionFailed?: boolean,
  options?: { readonly needsPinSync?: boolean; readonly messages?: I18nMessages },
): string {
  const messages = options?.messages ?? viMessages;
  const { previews } = messages.messages;
  if (!lastMessage) {
    return previews.startConversation;
  }
  if (lastMessage.recalledAt !== null) {
    return previews.recalled;
  }
  if (lastMessage.messageType === 'call_event') {
    return formatCallEventLabel(lastMessage.callEventMeta, messages);
  }
  if (decryptionFailed) {
    return options?.needsPinSync ? previews.pinRequired : previews.unavailableOld;
  }
  if (lastMessage.messageType === 'image') {
    return lastMessage.isOwnMessage
      ? interpolateTemplate(previews.youPrefix, { content: previews.imageSent })
      : previews.imageSent;
  }
  if (lastMessage.messageType === 'voice') {
    return lastMessage.isOwnMessage
      ? interpolateTemplate(previews.youPrefix, { content: previews.voice })
      : previews.voice;
  }
  const text = decryptedPlaintext ?? '';
  return lastMessage.isOwnMessage
    ? interpolateTemplate(previews.youPrefix, { content: text })
    : text;
}
