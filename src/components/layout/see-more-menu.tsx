'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BookText, Clapperboard, Gamepad2, Loader2, LogOut, Menu } from 'lucide-react';

import { useCall } from '@/components/calls/call-context';
import { useChatLogoutActions } from '@/components/messages/chat-store-context';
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
import { useT } from '@/lib/i18n/locale-context';
import { disconnectAllRealtimeConnections } from '@/lib/realtime-client';
import { cn } from '@/lib/utils';

export interface SeeMoreMenuProps {
  readonly variant: 'desktop-sidebar' | 'mobile-header';
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  /** Desktop sidebar only: keeps the label visible while the sidebar is locked open. */
  readonly expanded?: boolean;
}

export function SeeMoreMenu({
  variant,
  open: controlledOpen,
  onOpenChange,
  expanded = false,
}: SeeMoreMenuProps) {
  const pathname = usePathname();
  const router = useRouter();
  const t = useT();
  const realtime = useRealtimePresence();
  const chatLogoutActions = useChatLogoutActions();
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

  const isDiaryActive = pathname.startsWith('/diary');
  const isGamesActive = pathname.startsWith('/games');
  const isCinemaActive = pathname.startsWith('/cinema');
  const isSeeMoreRouteActive = isDiaryActive || isGamesActive || isCinemaActive;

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
        {variant === 'desktop-sidebar' ? (
          <button
            type="button"
            disabled={loggingOut}
            aria-label={t('navigation.sidebar.seeMoreAria')}
            aria-expanded={open}
            data-see-more-trigger="desktop"
            className={cn(
              'flex h-11 w-full cursor-pointer items-center rounded-xl transition-[color,background-color,transform] duration-150 outline-none active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
              isSeeMoreRouteActive || open
                ? 'bg-primary/10 font-semibold text-primary'
                : 'font-medium text-foreground/85 hover:bg-accent/80 hover:text-foreground',
            )}
          >
            <span className="relative flex size-12 shrink-0 items-center justify-center">
              {loggingOut ? (
                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                <Menu
                  className="size-5"
                  strokeWidth={isSeeMoreRouteActive || open ? 2.25 : 1.9}
                  aria-hidden="true"
                />
              )}
              {isSeeMoreRouteActive && !expanded ? (
                <span
                  aria-hidden="true"
                  className="absolute right-2.5 top-2.5 size-1.5 rounded-full bg-primary"
                />
              ) : null}
            </span>
            <span
              className={cn(
                'truncate pr-3 text-sm whitespace-nowrap transition-opacity duration-150',
                expanded
                  ? 'opacity-100'
                  : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
              )}
            >
              {loggingOut ? t('navigation.sidebar.loggingOut') : t('navigation.sidebar.seeMore')}
            </span>
          </button>
        ) : (
          <button
            type="button"
            disabled={loggingOut}
            aria-label={t('navigation.sidebar.seeMoreAria')}
            aria-expanded={open}
            data-see-more-trigger="mobile"
            className={cn(
              'relative inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full transition-[color,background-color,transform] duration-150 outline-none active:scale-95 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 md:hidden',
              isSeeMoreRouteActive || open
                ? 'bg-primary/12 text-primary'
                : 'text-foreground/85 hover:bg-accent/80 hover:text-foreground',
            )}
          >
            {loggingOut ? (
              <Loader2 className="size-5 animate-spin" aria-hidden="true" />
            ) : (
              <Menu
                className="size-5"
                strokeWidth={isSeeMoreRouteActive || open ? 2.3 : 2}
                aria-hidden="true"
              />
            )}
            {isSeeMoreRouteActive ? (
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 size-2 rounded-full bg-primary ring-2 ring-background"
              />
            ) : null}
          </button>
        )}
      </DropdownMenuTrigger>

      <DropdownMenuContent
        side={variant === 'desktop-sidebar' ? 'top' : 'bottom'}
        align="start"
        sideOffset={8}
        aria-label={t('navigation.sidebar.seeMoreMenuAria')}
        className="w-56 p-1.5"
      >
        <DropdownMenuItem
          asChild
          className={cn(
            'min-h-11 rounded-xl px-3 py-2.5 text-sm',
            isDiaryActive
              ? 'bg-primary/10 font-semibold text-primary focus:bg-primary/15 focus:text-primary'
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
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-primary" />
            ) : null}
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem
          asChild
          className={cn(
            'min-h-11 rounded-xl px-3 py-2.5 text-sm',
            isCinemaActive
              ? 'bg-primary/10 font-semibold text-primary focus:bg-primary/15 focus:text-primary'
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
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-primary" />
            ) : null}
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem
          asChild
          className={cn(
            'min-h-11 rounded-xl px-3 py-2.5 text-sm',
            isGamesActive
              ? 'bg-primary/10 font-semibold text-primary focus:bg-primary/15 focus:text-primary'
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
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-primary" />
            ) : null}
          </Link>
        </DropdownMenuItem>

        <DropdownMenuSeparator className="my-1.5" />

        <DropdownMenuItem
          disabled={loggingOut}
          onSelect={() => {
            void handleLogout();
          }}
          className="min-h-11 rounded-xl px-3 py-2.5 text-sm font-medium text-destructive focus:bg-destructive/10 focus:text-destructive"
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
