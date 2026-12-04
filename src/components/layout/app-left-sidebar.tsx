'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BookText, Gamepad2, Home, Loader2, LogOut, MessageCircle, Settings } from 'lucide-react';

import { useCall } from '@/components/calls/call-context';
import { useChatLogoutActions, useChatUnreadCount } from '@/components/messages/chat-store-context';
import { useRealtimePresence } from '@/components/realtime/realtime-presence-context';
import { authFetch, clearAccessTokenFreshness } from '@/lib/auth-client';
import { cleanupDiaryClientOnLogout } from '@/lib/diary/diary-draft-store';
import { useI18n } from '@/lib/i18n/locale-context';
import { disconnectAllRealtimeConnections } from '@/lib/realtime-client';
import { cn } from '@/lib/utils';

export function AppLeftSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { t, tCount } = useI18n();
  const realtime = useRealtimePresence();
  const unreadConversationsCount = useChatUnreadCount();
  const chatLogoutActions = useChatLogoutActions();
  const call = useCall();

  const [loggingOut, setLoggingOut] = React.useState(false);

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
  const isGamesActive = pathname.startsWith('/games');
  const isDiaryActive = pathname.startsWith('/diary');
  const isSettingsActive = pathname.startsWith('/settings');

  async function handleLogout() {
    if (loggingOut) {
      return;
    }
    setLoggingOut(true);
    clearAccessTokenFreshness();
    call?.cleanupOnLogout();
    chatLogoutActions?.clearAllChatCache();
    void cleanupDiaryClientOnLogout();
    realtime?.disconnectAll();
    disconnectAllRealtimeConnections();
    try {
      await authFetch('/api/v1/auth/logout', { method: 'POST' }, { retryOnUnauthorized: false });
    } finally {
      setLoggingOut(false);
      router.replace('/login');
      router.refresh();
    }
  }

  return (
    <>
      {/* Desktop Hover-Expand Sidebar (Zero Layout Shift: reserves a 72px rail, overlays smoothly to 232px on hover at z-30) */}
      <aside
        aria-label={t('navigation.sidebar.mainAria')}
        onMouseLeave={(event) => {
          if (
            typeof document !== 'undefined' &&
            document.activeElement instanceof HTMLElement &&
            event.currentTarget.contains(document.activeElement)
          ) {
            document.activeElement.blur();
          }
        }}
        className="group fixed left-0 top-14 z-30 hidden h-[calc(100vh-3.5rem)] w-[72px] flex-col justify-between overflow-hidden border-r bg-background/95 px-3 py-4 backdrop-blur transition-[width,box-shadow] duration-200 ease-out hover:w-[232px] hover:shadow-xl md:flex"
      >
        <nav aria-label={t('navigation.sidebar.menuAria')} className="flex flex-col gap-1.5">
          <Link
            href="/"
            aria-current={isHomeActive ? 'page' : undefined}
            onClick={(event) => event.currentTarget.blur()}
            className={cn(
              'flex h-11 items-center rounded-xl transition-colors',
              isHomeActive
                ? 'bg-primary/10 font-semibold text-primary'
                : 'font-medium text-foreground/85 hover:bg-muted hover:text-foreground',
            )}
          >
            <span className="flex size-12 shrink-0 items-center justify-center">
              <Home className="size-5" aria-hidden="true" />
            </span>
            <span className="truncate pr-3 text-sm whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover:opacity-100">
              {t('navigation.sidebar.home')}
            </span>
          </Link>

          <Link
            href="/messages"
            aria-current={isMessagesActive ? 'page' : undefined}
            onClick={(event) => event.currentTarget.blur()}
            aria-label={messagesAriaLabel}
            className={cn(
              'flex h-11 items-center rounded-xl transition-colors',
              isMessagesActive
                ? 'bg-primary/10 font-semibold text-primary'
                : 'font-medium text-foreground/85 hover:bg-muted hover:text-foreground',
            )}
          >
            <span className="relative flex size-12 shrink-0 items-center justify-center">
              <MessageCircle className="size-5" aria-hidden="true" />
              {unreadMessagesCount > 0 ? (
                <span
                  aria-hidden="true"
                  className="absolute right-1.5 top-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-destructive-foreground shadow-xs ring-2 ring-background"
                >
                  {unreadMessagesBadgeText}
                </span>
              ) : null}
            </span>
            <span className="truncate pr-3 text-sm whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover:opacity-100">
              {t('navigation.sidebar.messages')}
            </span>
          </Link>

          <Link
            href="/games"
            aria-current={isGamesActive ? 'page' : undefined}
            onClick={(event) => event.currentTarget.blur()}
            className={cn(
              'flex h-11 items-center rounded-xl transition-colors',
              isGamesActive
                ? 'bg-primary/10 font-semibold text-primary'
                : 'font-medium text-foreground/85 hover:bg-muted hover:text-foreground',
            )}
          >
            <span className="flex size-12 shrink-0 items-center justify-center">
              <Gamepad2 className="size-5" aria-hidden="true" />
            </span>
            <span className="truncate pr-3 text-sm whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover:opacity-100">
              {t('navigation.sidebar.games')}
            </span>
          </Link>

          <Link
            href="/diary"
            aria-current={isDiaryActive ? 'page' : undefined}
            onClick={(event) => event.currentTarget.blur()}
            className={cn(
              'flex h-11 items-center rounded-xl transition-colors',
              isDiaryActive
                ? 'bg-primary/10 font-semibold text-primary'
                : 'font-medium text-foreground/85 hover:bg-muted hover:text-foreground',
            )}
          >
            <span className="flex size-12 shrink-0 items-center justify-center">
              <BookText className="size-5" aria-hidden="true" />
            </span>
            <span className="truncate pr-3 text-sm whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover:opacity-100">
              {t('navigation.sidebar.diary')}
            </span>
          </Link>

          <Link
            href="/settings/privacy"
            aria-current={isSettingsActive ? 'page' : undefined}
            onClick={(event) => event.currentTarget.blur()}
            className={cn(
              'flex h-11 items-center rounded-xl transition-colors',
              isSettingsActive
                ? 'bg-primary/10 font-semibold text-primary'
                : 'font-medium text-foreground/85 hover:bg-muted hover:text-foreground',
            )}
          >
            <span className="flex size-12 shrink-0 items-center justify-center">
              <Settings className="size-5" aria-hidden="true" />
            </span>
            <span className="truncate pr-3 text-sm whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover:opacity-100">
              {t('navigation.sidebar.settings')}
            </span>
          </Link>
        </nav>

        <div className="border-t pt-3">
          <button
            type="button"
            disabled={loggingOut}
            onClick={(event) => {
              event.currentTarget.blur();
              void handleLogout();
            }}
            aria-label={t('navigation.sidebar.logout')}
            className="flex h-11 w-full items-center rounded-xl font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
          >
            <span className="flex size-12 shrink-0 items-center justify-center">
              {loggingOut ? (
                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                <LogOut className="size-5" aria-hidden="true" />
              )}
            </span>
            <span className="truncate pr-3 text-sm whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover:opacity-100">
              {loggingOut ? t('navigation.sidebar.loggingOut') : t('navigation.sidebar.logout')}
            </span>
          </button>
        </div>
      </aside>

      {/* Mobile Bottom Navigation Bar (touch-friendly on viewports < md) */}
      <nav
        aria-label={t('navigation.sidebar.mobileAria')}
        className="fixed inset-x-0 bottom-0 z-30 flex h-14 items-center justify-around border-t bg-background/95 px-1 backdrop-blur md:hidden"
      >
        <Link
          href="/"
          aria-current={isHomeActive ? 'page' : undefined}
          className={cn(
            'flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[10px] font-medium leading-tight transition-colors',
            isHomeActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <Home className="size-5 shrink-0" aria-hidden="true" />
          <span className="max-w-full truncate">{t('navigation.sidebar.home')}</span>
        </Link>

        <Link
          href="/messages"
          aria-current={isMessagesActive ? 'page' : undefined}
          aria-label={messagesAriaLabel}
          className={cn(
            'relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[10px] font-medium leading-tight transition-colors',
            isMessagesActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <span className="relative inline-flex">
            <MessageCircle className="size-5 shrink-0" aria-hidden="true" />
            {unreadMessagesCount > 0 ? (
              <span
                aria-hidden="true"
                className="absolute -right-2.5 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold leading-none text-destructive-foreground ring-2 ring-background"
              >
                {unreadMessagesBadgeText}
              </span>
            ) : null}
          </span>
          <span className="max-w-full truncate">{t('navigation.sidebar.messages')}</span>
        </Link>

        <Link
          href="/games"
          aria-current={isGamesActive ? 'page' : undefined}
          className={cn(
            'flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[10px] font-medium leading-tight transition-colors',
            isGamesActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <Gamepad2 className="size-5 shrink-0" aria-hidden="true" />
          <span className="max-w-full truncate">{t('navigation.sidebar.games')}</span>
        </Link>

        <Link
          href="/diary"
          aria-current={isDiaryActive ? 'page' : undefined}
          className={cn(
            'flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[10px] font-medium leading-tight transition-colors',
            isDiaryActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <BookText className="size-5 shrink-0" aria-hidden="true" />
          <span className="max-w-full truncate">{t('navigation.sidebar.diary')}</span>
        </Link>

        <Link
          href="/settings/privacy"
          aria-current={isSettingsActive ? 'page' : undefined}
          className={cn(
            'flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[10px] font-medium leading-tight transition-colors',
            isSettingsActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <Settings className="size-5 shrink-0" aria-hidden="true" />
          <span className="max-w-full truncate">{t('navigation.sidebar.settings')}</span>
        </Link>

        <button
          type="button"
          disabled={loggingOut}
          onClick={() => void handleLogout()}
          className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[10px] font-medium leading-tight text-destructive transition-colors hover:opacity-80 disabled:opacity-50"
        >
          {loggingOut ? (
            <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <LogOut className="size-5 shrink-0" aria-hidden="true" />
          )}
          <span className="max-w-full truncate">{t('navigation.sidebar.logout')}</span>
        </button>
      </nav>
    </>
  );
}
