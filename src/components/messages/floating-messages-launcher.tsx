'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { Loader2, MessageCircle } from 'lucide-react';

import {
  shouldRenderFloatingMessagesWidget,
  useChatUnreadCount,
} from '@/components/messages/chat-store-context';
import { useI18n, useT } from '@/lib/i18n/locale-context';

function FloatingWidgetLoadingFallback() {
  const t = useT();
  return (
    <div className="fixed right-4 bottom-16 z-30 md:bottom-5">
      <div
        role="status"
        aria-label={t('messages.launcher.loadingAria')}
        className="flex h-[520px] max-h-[calc(100vh-5.5rem)] w-[calc(100vw-2rem)] items-center justify-center rounded-2xl border bg-background shadow-2xl sm:w-[368px]"
      >
        <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
      </div>
    </div>
  );
}

const LazyFloatingMessagesWidget = dynamic(
  () =>
    import('@/components/messages/floating-messages-widget').then((m) => m.FloatingMessagesWidget),
  {
    ssr: false,
    loading: () => <FloatingWidgetLoadingFallback />,
  },
);

/**
 * Ultra-lightweight launcher gate for `FloatingMessagesWidget`:
 * - Immediately returns `null` on `/messages` and `/settings/*` (zero heavy hooks, zero widget JS bundle loaded).
 * - When collapsed on `/` or `/u/[handle]`, subscribes only to `useChatUnreadCount()` and lazy-loads
 *   the `FloatingMessagesWidget` bundle only when the user actually clicks to open it.
 */
export function FloatingMessagesLauncher() {
  const { t, tCount } = useI18n();
  const pathname = usePathname();
  const unreadConversationsCount = useChatUnreadCount();
  const [isOpen, setIsOpen] = React.useState(false);

  if (!shouldRenderFloatingMessagesWidget(pathname)) {
    return null;
  }

  if (isOpen) {
    return <LazyFloatingMessagesWidget defaultOpen onCloseWidget={() => setIsOpen(false)} />;
  }

  const unreadMessagesCount = Math.max(0, unreadConversationsCount);
  const unreadMessagesBadgeText = unreadMessagesCount > 99 ? '99+' : String(unreadMessagesCount);

  return (
    <div className="fixed right-4 bottom-16 z-30 md:bottom-5">
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label={
          unreadMessagesCount > 0
            ? tCount(
                'messages.launcher.openUnreadOneAria',
                'messages.launcher.openUnreadOtherAria',
                unreadMessagesCount,
              )
            : t('messages.launcher.openAria')
        }
        className="flex items-center gap-2.5 rounded-full border bg-background px-4 py-2.5 text-sm font-semibold text-foreground shadow-lg transition-all hover:bg-muted/60 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="relative inline-flex items-center justify-center">
          <MessageCircle className="size-5 text-foreground" aria-hidden="true" />
        </span>
        <span>{t('messages.launcher.label')}</span>
        {unreadMessagesCount > 0 ? (
          <span
            aria-hidden="true"
            className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-bold leading-none text-destructive-foreground shadow-xs"
          >
            {unreadMessagesBadgeText}
          </span>
        ) : null}
      </button>
    </div>
  );
}
