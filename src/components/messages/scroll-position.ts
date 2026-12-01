export interface ConversationScrollTracker<TElement = unknown> {
  lastScrolledConvId: string | null;
  lastScrolledContainer: TElement | null;
  lastBottomItemKey: string | null;
  isNearBottom: boolean;
}

export function createConversationScrollTracker<
  TElement = unknown,
>(): ConversationScrollTracker<TElement> {
  return {
    lastScrolledConvId: null,
    lastScrolledContainer: null,
    lastBottomItemKey: null,
    isNearBottom: true,
  };
}

export function resetConversationScrollTracker<TElement = unknown>(
  tracker: ConversationScrollTracker<TElement>,
): void {
  tracker.lastScrolledConvId = null;
  tracker.lastScrolledContainer = null;
  tracker.lastBottomItemKey = null;
  tracker.isNearBottom = true;
}

export type ScrollSyncDecision = 'none' | 'scroll_to_bottom';

/**
 * Decides whether to auto-scroll to the latest message at the bottom of the chat pane:
 * - Opening a thread, switching threads, OR navigating back (`<-`) / closing and reopening
 *   the same thread (tracker reset or a freshly mounted `container` DOM node) -> always returns `'scroll_to_bottom'`.
 * - New message appended at the bottom -> scrolls to bottom if sent by the current user or the user is already near the bottom.
 */
export function evaluateConversationAutoScroll<TElement>(
  tracker: ConversationScrollTracker<TElement>,
  params: {
    readonly convId: string | null;
    readonly container: TElement | null;
    readonly isViewportOpen: boolean;
    readonly hasInitialized: boolean;
    readonly latestMessageClientId: string | null;
    readonly isLatestOwnMessage: boolean;
  },
): ScrollSyncDecision {
  if (!params.isViewportOpen || !params.convId || !params.container) {
    resetConversationScrollTracker(tracker);
    return 'none';
  }

  const latestKey = params.latestMessageClientId
    ? `${params.convId}:${params.latestMessageClientId}`
    : `${params.convId}:empty`;

  const isFreshOpenOrRemount =
    tracker.lastScrolledConvId !== params.convId ||
    tracker.lastScrolledContainer !== params.container;

  if (isFreshOpenOrRemount) {
    if (!params.hasInitialized) {
      return 'none';
    }
    tracker.lastScrolledConvId = params.convId;
    tracker.lastScrolledContainer = params.container;
    tracker.lastBottomItemKey = latestKey;
    tracker.isNearBottom = true;
    return 'scroll_to_bottom';
  }

  if (tracker.lastBottomItemKey !== latestKey) {
    tracker.lastBottomItemKey = latestKey;
    if (params.isLatestOwnMessage || tracker.isNearBottom) {
      tracker.isNearBottom = true;
      return 'scroll_to_bottom';
    }
  }

  return 'none';
}

export function hasCompletedInitialConversationScroll<TElement>(
  tracker: ConversationScrollTracker<TElement>,
  convId: string | null,
  container: TElement | null,
): boolean {
  return (
    convId !== null &&
    container !== null &&
    tracker.lastScrolledConvId === convId &&
    tracker.lastScrolledContainer === container
  );
}
