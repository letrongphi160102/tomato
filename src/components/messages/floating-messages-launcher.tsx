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
    <div className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 md:right-5 md:bottom-5">
      <div
        role="status"
        aria-label={t('messages.launcher.loadingAria')}
        className="hud-popover flex h-[520px] max-h-[calc(100dvh-6rem)] w-[calc(100vw-2rem)] items-center justify-center rounded-2xl border border-border/90 bg-popover/95 backdrop-blur-xl sm:w-[368px]"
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
    <div className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 md:right-5 md:bottom-5">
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
        className="hud-pill relative flex size-12 cursor-pointer items-center justify-center rounded-full font-display text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-11 md:w-auto md:gap-2.5 md:px-4 md:py-2.5"
      >
        <span className="relative inline-flex items-center justify-center">
          <MessageCircle className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <span className="hidden md:inline">{t('messages.launcher.label')}</span>
        {unreadMessagesCount > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 font-mono text-[11px] font-bold leading-none tabular-nums text-destructive-foreground shadow-xs ring-2 ring-[var(--hud-badge-ring)] md:static md:ring-0"
          >
            {unreadMessagesBadgeText}
          </span>
        ) : null}
      </button>
    </div>
  );
}
