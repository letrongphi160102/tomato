'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, MessageCircle, Settings } from 'lucide-react';

import { SeeMoreMenu } from '@/components/layout/see-more-menu';
import { useChatUnreadCount } from '@/components/messages/chat-store-context';
import { useI18n } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';

export function AppLeftSidebar() {
  const pathname = usePathname();
  const { t, tCount } = useI18n();
  const unreadConversationsCount = useChatUnreadCount();

  const [seeMoreOpen, setSeeMoreOpen] = React.useState(false);

  const unreadMessagesCount = Math.max(0, unreadConversationsCount);
  const unreadMessagesBadgeText = unreadMessagesCount > 99 ? '99+' : String(unreadMessagesCount);
  const messagesAriaLabel =
    unreadMessagesCount > 0
      ? tCount(
          'navigation.sidebar.messagesUnreadOne',
          'navigation.sidebar.messagesUnreadOther',
          unreadMessagesCount,
        )
      : t('navigation.sidebar.messages');

  const isHomeActive = pathname === '/';
  const isMessagesActive = pathname.startsWith('/messages');
  const isSettingsActive = pathname.startsWith('/settings');

  const desktopLabelClass = cn(
    'truncate pr-3 text-sm whitespace-nowrap transition-opacity duration-150',
    seeMoreOpen
      ? 'opacity-100'
      : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
  );

  return (
    <>
      {/* Desktop Hover-Expand Sidebar (Zero Layout Shift: reserves a 72px rail, overlays smoothly to 232px on hover/focus or while "See more" is open) */}
      <aside
        aria-label={t('navigation.sidebar.mainAria')}
        onMouseLeave={(event) => {
          if (seeMoreOpen) {
            return;
          }
          if (
            typeof document !== 'undefined' &&
            document.activeElement instanceof HTMLElement &&
            event.currentTarget.contains(document.activeElement)
          ) {
            document.activeElement.blur();
          }
        }}
        className={cn(
          'group fixed left-0 top-14 z-30 hidden h-[calc(100dvh-3.5rem)] flex-col justify-between overflow-hidden border-r border-border/80 bg-background/95 px-3 py-4 backdrop-blur-md transition-[width,box-shadow] duration-200 ease-out hover:w-[232px] hover:shadow-xl focus-within:w-[232px] focus-within:shadow-xl md:flex',
          seeMoreOpen ? 'w-[232px] shadow-xl' : 'w-[72px]',
        )}
      >
        <nav aria-label={t('navigation.sidebar.menuAria')} className="flex flex-col gap-1.5">
          <Link
            href="/"
            aria-current={isHomeActive ? 'page' : undefined}
            onClick={(event) => event.currentTarget.blur()}
            className={cn(
              'relative flex h-11 items-center rounded-xl transition-[color,background-color,transform] duration-150 outline-none active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring',
              isHomeActive
                ? 'bg-primary/10 font-semibold text-primary'
                : 'font-medium text-foreground/85 hover:bg-accent/80 hover:text-foreground',
            )}
          >
            <span className="flex size-12 shrink-0 items-center justify-center">
              <Home className="size-5" strokeWidth={isHomeActive ? 2.25 : 1.9} aria-hidden="true" />
            </span>
            <span className={desktopLabelClass}>{t('navigation.sidebar.home')}</span>
          </Link>

          <Link
            href="/messages"
            aria-current={isMessagesActive ? 'page' : undefined}
            onClick={(event) => event.currentTarget.blur()}
            aria-label={messagesAriaLabel}
            className={cn(
              'relative flex h-11 items-center rounded-xl transition-[color,background-color,transform] duration-150 outline-none active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring',
              isMessagesActive
                ? 'bg-primary/10 font-semibold text-primary'
                : 'font-medium text-foreground/85 hover:bg-accent/80 hover:text-foreground',
            )}
          >
            <span className="relative flex size-12 shrink-0 items-center justify-center">
              <MessageCircle
                className="size-5"
                strokeWidth={isMessagesActive ? 2.25 : 1.9}
                aria-hidden="true"
              />
              {unreadMessagesCount > 0 ? (
                <span
                  aria-hidden="true"
                  className="absolute right-1.5 top-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none tabular-nums text-destructive-foreground shadow-xs ring-2 ring-background"
                >
                  {unreadMessagesBadgeText}
                </span>
              ) : null}
            </span>
            <span className={desktopLabelClass}>{t('navigation.sidebar.messages')}</span>
          </Link>

          <Link
            href="/settings/privacy"
            aria-current={isSettingsActive ? 'page' : undefined}
            onClick={(event) => event.currentTarget.blur()}
            className={cn(
              'relative flex h-11 items-center rounded-xl transition-[color,background-color,transform] duration-150 outline-none active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring',
              isSettingsActive
                ? 'bg-primary/10 font-semibold text-primary'
                : 'font-medium text-foreground/85 hover:bg-accent/80 hover:text-foreground',
            )}
          >
            <span className="flex size-12 shrink-0 items-center justify-center">
              <Settings
                className="size-5"
                strokeWidth={isSettingsActive ? 2.25 : 1.9}
                aria-hidden="true"
              />
            </span>
            <span className={desktopLabelClass}>{t('navigation.sidebar.settings')}</span>
          </Link>
        </nav>

        <div className="border-t border-border/75 pt-3">
          <SeeMoreMenu
            variant="desktop-sidebar"
            open={seeMoreOpen}
            onOpenChange={setSeeMoreOpen}
            expanded={seeMoreOpen}
          />
        </div>
      </aside>

      {/* Mobile Bottom Navigation Bar (icon-only primary tabs with safe-area padding on viewports < md) */}
      <nav
        aria-label={t('navigation.sidebar.mobileAria')}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border/80 bg-background/92 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_-10px_rgba(0,0,0,0.1)] backdrop-blur-md md:hidden"
      >
        <div className="mx-auto flex h-14 max-w-md items-center justify-around gap-2 px-4">
          <Link
            href="/"
            aria-label={t('navigation.sidebar.home')}
            aria-current={isHomeActive ? 'page' : undefined}
            className={cn(
              'relative flex h-11 max-w-[104px] flex-1 items-center justify-center rounded-2xl transition-[color,background-color,transform] duration-150 outline-none active:scale-95 focus-visible:ring-2 focus-visible:ring-ring',
              isHomeActive
                ? 'bg-primary/12 text-primary'
                : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground',
            )}
          >
            <Home
              className="size-6 shrink-0"
              strokeWidth={isHomeActive ? 2.3 : 1.9}
              aria-hidden="true"
            />
            {isHomeActive ? (
              <span
                aria-hidden="true"
                className="absolute bottom-1 h-1 w-4 rounded-full bg-primary"
              />
            ) : null}
          </Link>

          <Link
            href="/messages"
            aria-label={messagesAriaLabel}
            aria-current={isMessagesActive ? 'page' : undefined}
            className={cn(
              'relative flex h-11 max-w-[104px] flex-1 items-center justify-center rounded-2xl transition-[color,background-color,transform] duration-150 outline-none active:scale-95 focus-visible:ring-2 focus-visible:ring-ring',
              isMessagesActive
                ? 'bg-primary/12 text-primary'
                : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground',
            )}
          >
            <span className="relative inline-flex items-center justify-center">
              <MessageCircle
                className="size-6 shrink-0"
                strokeWidth={isMessagesActive ? 2.3 : 1.9}
                aria-hidden="true"
              />
              {unreadMessagesCount > 0 ? (
                <span
                  aria-hidden="true"
                  className="absolute -right-2.5 -top-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none tabular-nums text-destructive-foreground shadow-xs ring-2 ring-background"
                >
                  {unreadMessagesBadgeText}
                </span>
              ) : null}
            </span>
            {isMessagesActive ? (
              <span
                aria-hidden="true"
                className="absolute bottom-1 h-1 w-4 rounded-full bg-primary"
              />
            ) : null}
          </Link>

          <Link
            href="/settings/privacy"
            aria-label={t('navigation.sidebar.settings')}
            aria-current={isSettingsActive ? 'page' : undefined}
            className={cn(
              'relative flex h-11 max-w-[104px] flex-1 items-center justify-center rounded-2xl transition-[color,background-color,transform] duration-150 outline-none active:scale-95 focus-visible:ring-2 focus-visible:ring-ring',
              isSettingsActive
                ? 'bg-primary/12 text-primary'
                : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground',
            )}
          >
            <Settings
              className="size-6 shrink-0"
              strokeWidth={isSettingsActive ? 2.3 : 1.9}
              aria-hidden="true"
            />
            {isSettingsActive ? (
              <span
                aria-hidden="true"
                className="absolute bottom-1 h-1 w-4 rounded-full bg-primary"
              />
            ) : null}
          </Link>
        </div>
      </nav>
    </>
  );
}
