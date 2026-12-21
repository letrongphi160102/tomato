'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BookText,
  Clapperboard,
  Gamepad2,
  Landmark,
  Loader2,
  LogOut,
  Menu,
  MessageCircle,
  Settings,
} from 'lucide-react';

import { useCall } from '@/components/calls/call-context';
import { useChatLogoutActions, useChatUnreadCount } from '@/components/messages/chat-store-context';
import { useRealtimePresence } from '@/components/realtime/realtime-presence-context';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { authFetch, clearAccessTokenFreshness } from '@/lib/auth-client';
import { teardownActiveCinemaVoiceSession } from '@/lib/cinema/voice-session-registry';
import { cleanupDiaryClientOnLogout } from '@/lib/diary/diary-draft-store';
import { useI18n } from '@/lib/i18n/locale-context';
import { disconnectAllRealtimeConnections } from '@/lib/realtime-client';
import { cn } from '@/lib/utils';

export interface SeeMoreMenuProps {
  readonly variant?: 'header';
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
}

export function SeeMoreMenu({
  variant = 'header',
  open: controlledOpen,
  onOpenChange,
}: SeeMoreMenuProps) {
  void variant;
  const pathname = usePathname();
  const router = useRouter();
  const { t, tCount } = useI18n();
  const realtime = useRealtimePresence();
  const chatLogoutActions = useChatLogoutActions();
  const unreadConversationsCount = useChatUnreadCount();
  const call = useCall();

  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const [loggingOut, setLoggingOut] = React.useState(false);

  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;

  const setOpen = React.useCallback(
    (nextOpen: boolean) => {
      if (!isControlled) {
        setUncontrolledOpen(nextOpen);
      }
      onOpenChange?.(nextOpen);
    },
    [isControlled, onOpenChange],
  );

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

  const isMessagesActive = pathname.startsWith('/messages');
  const isCinemaActive = pathname.startsWith('/cinema');
  const isGamesActive = pathname.startsWith('/games');
  const isDiaryActive = pathname.startsWith('/diary');
  const isScienceMuseumActive = pathname.startsWith('/science_museum');
  const isSettingsActive = pathname.startsWith('/settings');
  const isMenuRouteActive =
    isMessagesActive ||
    isCinemaActive ||
    isGamesActive ||
    isDiaryActive ||
    isScienceMuseumActive ||
    isSettingsActive;

  async function handleLogout() {
    if (loggingOut) {
      return;
    }
    setOpen(false);
    setLoggingOut(true);
    clearAccessTokenFreshness();
    teardownActiveCinemaVoiceSession();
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
    <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={loggingOut}
          aria-label={t('navigation.sidebar.seeMoreAria')}
          aria-expanded={open}
          data-see-more-trigger="header"
          className={cn(
            'hud-pill relative inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:w-auto sm:px-4',
            isMenuRouteActive || open ? 'hud-pill-active' : null,
          )}
        >
          {loggingOut ? (
            <Loader2 className="size-4.5 animate-spin" aria-hidden="true" />
          ) : (
            <Menu className="size-4.5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
          )}
          <span className="hidden font-mono text-[13px] font-bold tracking-[0.08em] sm:inline">
            {loggingOut ? t('navigation.sidebar.loggingOut') : t('navigation.topBar.menuLabel')}
          </span>
          {unreadMessagesCount > 0 ? (
            <span
              aria-hidden="true"
              className={cn(
                'absolute -right-0.5 -top-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold leading-none tabular-nums shadow-xs ring-2',
                isMenuRouteActive || open
                  ? 'bg-background text-primary ring-primary'
                  : 'bg-destructive text-destructive-foreground ring-[var(--hud-badge-ring)]',
              )}
            >
              {unreadMessagesBadgeText}
            </span>
          ) : isMenuRouteActive ? (
            <span
              aria-hidden="true"
              className="absolute right-1.5 top-1.5 size-2 rounded-full bg-white ring-2 ring-primary sm:static sm:size-1.5 sm:ring-0"
            />
          ) : null}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        side="bottom"
        align="end"
        sideOffset={10}
        aria-label={t('navigation.sidebar.seeMoreMenuAria')}
        className="w-60 p-1.5"
      >
        <DropdownMenuItem
          asChild
          className={cn(
            'min-h-11 rounded-xl px-3 py-2.5 font-display text-sm',
            isMessagesActive
              ? 'bg-primary/12 font-semibold text-primary focus:bg-primary/18 focus:text-primary'
              : 'font-medium text-foreground',
          )}
        >
          <Link
            href="/messages"
            aria-label={messagesAriaLabel}
            aria-current={isMessagesActive ? 'page' : undefined}
            onClick={() => setOpen(false)}
          >
            <MessageCircle
              className={cn(
                'size-4.5 shrink-0',
                isMessagesActive ? 'text-primary' : 'text-muted-foreground',
              )}
              aria-hidden="true"
            />
            <span className="flex-1 truncate">{t('navigation.sidebar.messages')}</span>
            {unreadMessagesCount > 0 ? (
              <span
                aria-hidden="true"
                className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-destructive px-1.5 font-mono text-[10px] font-bold leading-none tabular-nums text-destructive-foreground"
              >
                {unreadMessagesBadgeText}
              </span>
            ) : isMessagesActive ? (
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-primary" />
            ) : null}
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem
          asChild
          className={cn(
            'min-h-11 rounded-xl px-3 py-2.5 font-display text-sm',
            isCinemaActive
              ? 'bg-primary/12 font-semibold text-primary focus:bg-primary/18 focus:text-primary'
              : 'font-medium text-foreground',
          )}
        >
          <Link
            href="/cinema"
            aria-current={isCinemaActive ? 'page' : undefined}
            onClick={() => setOpen(false)}
          >
            <Clapperboard
              className={cn(
                'size-4.5 shrink-0',
                isCinemaActive ? 'text-primary' : 'text-muted-foreground',
              )}
              aria-hidden="true"
            />
            <span className="flex-1 truncate">{t('navigation.sidebar.cinema')}</span>
            {isCinemaActive ? (
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-primary" />
            ) : null}
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem
          asChild
          className={cn(
            'min-h-11 rounded-xl px-3 py-2.5 font-display text-sm',
            isGamesActive
              ? 'bg-primary/12 font-semibold text-primary focus:bg-primary/18 focus:text-primary'
              : 'font-medium text-foreground',
          )}
        >
          <Link
            href="/games"
            aria-current={isGamesActive ? 'page' : undefined}
            onClick={() => setOpen(false)}
          >
            <Gamepad2
              className={cn(
                'size-4.5 shrink-0',
                isGamesActive ? 'text-primary' : 'text-muted-foreground',
              )}
              aria-hidden="true"
            />
            <span className="flex-1 truncate">{t('navigation.sidebar.games')}</span>
            {isGamesActive ? (
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-primary" />
            ) : null}
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem
          asChild
          className={cn(
            'min-h-11 rounded-xl px-3 py-2.5 font-display text-sm',
            isDiaryActive
              ? 'bg-primary/12 font-semibold text-primary focus:bg-primary/18 focus:text-primary'
              : 'font-medium text-foreground',
          )}
        >
          <Link
            href="/diary"
            aria-current={isDiaryActive ? 'page' : undefined}
            onClick={() => setOpen(false)}
          >
            <BookText
              className={cn(
                'size-4.5 shrink-0',
                isDiaryActive ? 'text-primary' : 'text-muted-foreground',
              )}
              aria-hidden="true"
            />
            <span className="flex-1 truncate">{t('navigation.sidebar.diary')}</span>
            {isDiaryActive ? (
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-primary" />
            ) : null}
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem
          asChild
          className={cn(
            'min-h-11 rounded-xl px-3 py-2.5 font-display text-sm',
            isScienceMuseumActive
              ? 'bg-primary/12 font-semibold text-primary focus:bg-primary/18 focus:text-primary'
              : 'font-medium text-foreground',
          )}
        >
          {/* Full document navigation crosses the scoped CSP boundary so /science_museum/** receives 'wasm-unsafe-eval' and connect-src blob:. */}
          <a
            href="/science_museum"
            aria-current={isScienceMuseumActive ? 'page' : undefined}
            onClick={() => setOpen(false)}
          >
            <Landmark
              className={cn(
                'size-4.5 shrink-0',
                isScienceMuseumActive ? 'text-primary' : 'text-muted-foreground',
              )}
              aria-hidden="true"
            />
            <span className="flex-1 truncate">{t('navigation.sidebar.scienceMuseum')}</span>
            {isScienceMuseumActive ? (
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-primary" />
            ) : null}
          </a>
        </DropdownMenuItem>

        <DropdownMenuItem
          asChild
          className={cn(
            'min-h-11 rounded-xl px-3 py-2.5 font-display text-sm',
            isSettingsActive
              ? 'bg-primary/12 font-semibold text-primary focus:bg-primary/18 focus:text-primary'
              : 'font-medium text-foreground',
          )}
        >
          <Link
            href="/settings/privacy"
            aria-current={isSettingsActive ? 'page' : undefined}
            onClick={() => setOpen(false)}
          >
            <Settings
              className={cn(
                'size-4.5 shrink-0',
                isSettingsActive ? 'text-primary' : 'text-muted-foreground',
              )}
              aria-hidden="true"
            />
            <span className="flex-1 truncate">{t('navigation.sidebar.settings')}</span>
            {isSettingsActive ? (
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-primary" />
            ) : null}
          </Link>
        </DropdownMenuItem>

        <DropdownMenuSeparator className="my-1.5" />

        <DropdownMenuItem
          disabled={loggingOut}
          onSelect={() => {
            void handleLogout();
          }}
          className="min-h-11 rounded-xl px-3 py-2.5 font-display text-sm font-semibold text-destructive focus:bg-destructive/12 focus:text-destructive"
        >
          {loggingOut ? (
            <Loader2 className="size-4.5 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <LogOut className="size-4.5 shrink-0" aria-hidden="true" />
          )}
          <span className="flex-1 truncate">
            {loggingOut ? t('navigation.sidebar.loggingOut') : t('navigation.sidebar.logout')}
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
