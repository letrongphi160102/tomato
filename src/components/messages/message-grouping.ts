import type { DecryptedMessageMediaPayload, DecryptedMessageReplyPayload } from '@/lib/e2ee/types';
import { DEFAULT_LOCALE, type Locale } from '@/lib/i18n/config';
import {
  formatLocalizedConversationShortTime,
  formatLocalizedExactMessageTooltipTime,
  formatLocalizedMessageMenuTimestamp,
  formatLocalizedMessageTimeDivider,
} from '@/lib/i18n/formatters';
import { viMessages } from '@/lib/i18n/messages/vi';
import type { I18nMessages } from '@/lib/i18n/types';
import type { ChatMessageDto, ConversationSummaryDto } from '@/modules/chat';

/** Consecutive messages from the same sender less than 3 minutes apart are grouped into a single cluster. */
export const MESSAGE_CLUSTER_WINDOW_MS = 3 * 60 * 1000;

/** Insert a centered time divider when two messages are 15 minutes or more apart. */
export const MESSAGE_TIME_DIVIDER_GAP_MS = 15 * 60 * 1000;

export type MessageBubbleClusterPosition = 'single' | 'first' | 'middle' | 'last';

export interface GroupableMessageItem {
  readonly dto: ChatMessageDto;
  readonly plaintext: string;
  readonly media?: DecryptedMessageMediaPayload;
  readonly replyTo?: DecryptedMessageReplyPayload;
  readonly forwarded?: boolean;
  readonly localPreviewUrl?: string;
  readonly decryptionFailed: boolean;
  readonly sending?: boolean;
  readonly sendError?: string | null;
}

export interface ClusteredMessageEntry<TItem extends GroupableMessageItem = GroupableMessageItem> {
  readonly item: TItem;
  readonly clusterPosition: MessageBubbleClusterPosition;
  readonly showPeerAvatar: boolean;
  readonly timeDividerLabel: string | null;
  readonly isLastReadByPeer: boolean;
  readonly isLatestOwnSentUnread: boolean;
}

function isSameLocalCalendarDay(dateA: Date, dateB: Date): boolean {
  return (
    dateA.getFullYear() === dateB.getFullYear() &&
    dateA.getMonth() === dateB.getMonth() &&
    dateA.getDate() === dateB.getDate()
  );
}

/**
 * Determines whether to insert a time divider before the current message:
 * - Always insert before the first rendered message.
 * - Insert when crossing into a new calendar day.
 * - Insert when two messages are at least 15 minutes apart.
 */
export function shouldInsertTimeDivider(
  previousCreatedAtIso: string | null,
  currentCreatedAtIso: string,
): boolean {
  if (!previousCreatedAtIso) {
    return true;
  }
  const prevMs = Date.parse(previousCreatedAtIso);
  const currMs = Date.parse(currentCreatedAtIso);
  if (Number.isNaN(prevMs) || Number.isNaN(currMs)) {
    return false;
  }
  const prevDate = new Date(prevMs);
  const currDate = new Date(currMs);
  if (!isSameLocalCalendarDay(prevDate, currDate)) {
    return true;
  }
  return currMs - prevMs >= MESSAGE_TIME_DIVIDER_GAP_MS;
}

/**
 * Formats the centered chat time divider label (Messenger / Instagram style, localized):
 * - Today: `"HH:mm"` (e.g. `"23:45"`)
 * - Yesterday: localized "Yesterday" prefix + `"HH:mm"`
 * - Same year: day + short month + `"HH:mm"`
 * - Different year: day + short month + year + `"HH:mm"`
 */
export function formatMessageTimeDividerVi(
  isoTimestamp: string,
  now: Date = new Date(),
  locale: Locale = DEFAULT_LOCALE,
  messages: I18nMessages = viMessages,
): string {
  return formatLocalizedMessageTimeDivider(isoTimestamp, locale, messages, now);
}

/**
 * Formats the detailed timestamp shown in the Radix Tooltip on message bubble hover/focus.
 */
export function formatExactMessageTooltipTimeVi(
  isoTimestamp: string,
  locale: Locale = DEFAULT_LOCALE,
  messages: I18nMessages = viMessages,
): string {
  return formatLocalizedExactMessageTooltipTime(isoTimestamp, locale, messages);
}

/**
 * Formats a compact relative/short timestamp for the left conversation list in `/messages`.
 */
export function formatConversationShortTimeVi(
  isoTimestamp: string | null,
  nowMs: number = Date.now(),
  locale: Locale = DEFAULT_LOCALE,
  messages: I18nMessages = viMessages,
): string {
  return formatLocalizedConversationShortTime(isoTimestamp, locale, messages, nowMs);
}

/**
 * Checks whether a conversation has unread messages from the peer.
 * Evaluates against `GREATEST(lastReadSeq, clearedBeforeSeq)` so clearing a conversation
 * with unread messages clears its unread state without artificially advancing `lastReadSeq`.
 */
export function isConversationUnread(conv: ConversationSummaryDto): boolean {
  const effectiveReadFloor = Math.max(conv.myState.lastReadSeq, conv.myState.clearedBeforeSeq ?? 0);
  if (conv.lastSeq <= effectiveReadFloor) {
    return false;
  }
  if (!conv.lastMessage) {
    return false;
  }
  if (conv.lastMessage.isOwnMessage) {
    return false;
  }
  if (conv.lastMessage.seq <= effectiveReadFloor) {
    return false;
  }
  return true;
}

/**
 * Formats the timestamp header at the top of the message action menu (`...`), e.g. time + short weekday.
 */
export function formatMessageMenuTimestampVi(
  isoTimestamp: string,
  messages: I18nMessages = viMessages,
): string {
  return formatLocalizedMessageMenuTimestamp(isoTimestamp, messages);
}

/**
 * Checks whether a conversation counts toward the global unread badge (excludes muted conversations).
 */
export function isConversationUnreadForBadge(conv: ConversationSummaryDto): boolean {
  if (conv.myState.isMuted) {
    return false;
  }
  return isConversationUnread(conv);
}

/**
 * Sorts conversations in the Primary inbox:
 * - Pinned conversations always float to the top, ordered by `pinnedAt` descending.
 * - Unpinned conversations are ordered by most recent activity (`lastMessageAt ?? createdAt`) descending.
 */
export function sortPrimaryConversationsWithPins(
  items: readonly ConversationSummaryDto[],
): ConversationSummaryDto[] {
  return [...items].sort((a, b) => {
    const aPinned = Boolean(a.myState.isPinned && a.myState.pinnedAt);
    const bPinned = Boolean(b.myState.isPinned && b.myState.pinnedAt);
    if (aPinned !== bPinned) {
      return aPinned ? -1 : 1;
    }
    if (aPinned && bPinned) {
      const aPinMs = Date.parse(a.myState.pinnedAt ?? '') || 0;
      const bPinMs = Date.parse(b.myState.pinnedAt ?? '') || 0;
      if (aPinMs !== bPinMs) {
        return bPinMs - aPinMs;
      }
    }
    const aTime = Date.parse(a.lastMessageAt ?? a.createdAt) || 0;
    const bTime = Date.parse(b.lastMessageAt ?? b.createdAt) || 0;
    return bTime - aTime;
  });
}

function canClusterTogether(
  prev: GroupableMessageItem,
  curr: GroupableMessageItem,
  hasDividerBetween: boolean,
): boolean {
  if (hasDividerBetween) {
    return false;
  }
  if (prev.dto.messageType === 'call_event' || curr.dto.messageType === 'call_event') {
    return false;
  }
  if (curr.replyTo || curr.dto.replyToMeta) {
    return false;
  }
  if (prev.dto.senderPublicId !== curr.dto.senderPublicId) {
    return false;
  }
  const prevMs = Date.parse(prev.dto.createdAt);
  const currMs = Date.parse(curr.dto.createdAt);
  if (Number.isNaN(prevMs) || Number.isNaN(currMs)) {
    return false;
  }
  return Math.abs(currMs - prevMs) < MESSAGE_CLUSTER_WINDOW_MS;
}

/**
 * Computes the Messenger / Instagram-style message display items:
 * - Inserts `timeDividerLabel` at the start of the thread, across calendar days, or after >= 15-minute gaps.
 * - Clusters consecutive messages from the same sender within 3 minutes (`single` | `first` | `middle` | `last`).
 * - Renders the peer's mini avatar only on the last message of each cluster (`single` or `last`).
 * - Identifies the single latest outgoing message seen by the peer (`seq <= peerLastReadSeq`) for the "Seen" indicator.
 */
export function buildClusteredMessageEntries<TItem extends GroupableMessageItem>(
  items: readonly TItem[],
  peerLastReadSeq: number | null,
  now: Date = new Date(),
  locale: Locale = DEFAULT_LOCALE,
  messages: I18nMessages = viMessages,
): ClusteredMessageEntry<TItem>[] {
  if (items.length === 0) {
    return [];
  }

  const dividers: (string | null)[] = items.map((item, idx) => {
    const prevIso = idx > 0 ? (items[idx - 1]?.dto.createdAt ?? null) : null;
    if (shouldInsertTimeDivider(prevIso, item.dto.createdAt)) {
      return formatMessageTimeDividerVi(item.dto.createdAt, now, locale, messages);
    }
    return null;
  });

  // Attach a "Seen" or "Sent" delivery indicator only to the latest message in the thread
  // when sent by the current user (delivered, not unsent, and with no subsequent peer reply).
  let lastReadOwnClientMsgId: string | null = null;
  let latestOwnSentUnreadClientMsgId: string | null = null;

  const latestConversationItem = items[items.length - 1];
  if (
    latestConversationItem &&
    latestConversationItem.dto.isOwnMessage &&
    latestConversationItem.dto.messageType !== 'call_event' &&
    !latestConversationItem.sending &&
    !latestConversationItem.sendError &&
    latestConversationItem.dto.recalledAt === null &&
    latestConversationItem.dto.seq > 0
  ) {
    if (
      typeof peerLastReadSeq === 'number' &&
      peerLastReadSeq > 0 &&
      latestConversationItem.dto.seq <= peerLastReadSeq
    ) {
      lastReadOwnClientMsgId = latestConversationItem.dto.clientMsgId;
    } else {
      latestOwnSentUnreadClientMsgId = latestConversationItem.dto.clientMsgId;
    }
  }

  return items.map((item, idx) => {
    const prev = idx > 0 ? items[idx - 1] : undefined;
    const next = idx < items.length - 1 ? items[idx + 1] : undefined;

    const groupedWithPrev =
      prev !== undefined && canClusterTogether(prev, item, dividers[idx] !== null);
    const groupedWithNext =
      next !== undefined && canClusterTogether(item, next, dividers[idx + 1] !== null);

    let clusterPosition: MessageBubbleClusterPosition;
    if (!groupedWithPrev && !groupedWithNext) {
      clusterPosition = 'single';
    } else if (!groupedWithPrev && groupedWithNext) {
      clusterPosition = 'first';
    } else if (groupedWithPrev && groupedWithNext) {
      clusterPosition = 'middle';
    } else {
      clusterPosition = 'last';
    }

    const isEndOfCluster = clusterPosition === 'single' || clusterPosition === 'last';
    const showPeerAvatar =
      !item.dto.isOwnMessage && item.dto.messageType !== 'call_event' && isEndOfCluster;

    return {
      item,
      clusterPosition,
      showPeerAvatar,
      timeDividerLabel: dividers[idx] ?? null,
      isLastReadByPeer:
        lastReadOwnClientMsgId !== null && item.dto.clientMsgId === lastReadOwnClientMsgId,
      isLatestOwnSentUnread:
        latestOwnSentUnreadClientMsgId !== null &&
        item.dto.clientMsgId === latestOwnSentUnreadClientMsgId,
    };
  });
}
