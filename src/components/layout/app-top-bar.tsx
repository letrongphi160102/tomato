'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Search, X } from 'lucide-react';

import { TomatoLogo } from '@/components/brand/tomato-logo';
import { NotificationBell } from '@/components/layout/notification-bell';
import { SeeMoreMenu } from '@/components/layout/see-more-menu';
import { UserSearchBar } from '@/components/layout/user-search-bar';
import { UserAvatar } from '@/components/profile/user-avatar';
import { useT } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';
import type { PublicUserProfile } from '@/modules/auth/session.service';

export interface AppTopBarProps {
  readonly user: PublicUserProfile;
  readonly avatarUrl?: string | null;
  readonly handle?: string;
}

export function AppTopBar({ user, avatarUrl = null, handle }: AppTopBarProps) {
  const pathname = usePathname();
  const t = useT();
  const [mobileSearchOpen, setMobileSearchOpen] = React.useState(false);

  const effectiveHandle = handle ?? user.username;
  const profilePath = `/u/${encodeURIComponent(effectiveHandle)}`;
  const isOwnProfileActive = pathname === profilePath;

  return (
    <header className="pointer-events-none sticky top-0 z-40">
      <div className="flex h-14 w-full items-center justify-between gap-2 px-2.5 sm:gap-3 sm:px-4 md:px-5">
        <div className="pointer-events-auto flex shrink-0 items-center">
          <Link
            href="/"
            aria-label={t('common.brandHomeAria')}
            className="hud-brand-pill inline-flex h-10 shrink-0 items-center rounded-full px-3 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <TomatoLogo size="sm" priority className="h-6 sm:h-6.5" />
          </Link>
        </div>

        <div className="pointer-events-auto hidden flex-1 justify-center px-2 sm:flex lg:px-4">
          <UserSearchBar />
        </div>

        <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            aria-label={
              mobileSearchOpen
                ? t('navigation.topBar.closeSearchAria')
                : t('navigation.topBar.openSearchAria')
            }
            aria-expanded={mobileSearchOpen}
            onClick={() => setMobileSearchOpen((prev) => !prev)}
            className={cn(
              'hud-pill inline-flex size-10 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden',
              mobileSearchOpen ? 'hud-pill-active' : null,
            )}
          >
            {mobileSearchOpen ? (
              <X className="size-4.5" aria-hidden="true" />
            ) : (
              <Search className="size-4.5" aria-hidden="true" />
            )}
          </button>

          <NotificationBell />

          <Link
            href={profilePath}
            aria-label={t('navigation.topBar.profileAria', { name: user.fullName })}
            aria-current={isOwnProfileActive ? 'page' : undefined}
            className={cn(
              'hud-pill inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:pl-1.5 sm:pr-3.5',
              isOwnProfileActive ? 'hud-pill-active' : null,
            )}
          >
            <span
              className={cn(
                'inline-flex shrink-0 rounded-full ring-[1.75px] transition-colors',
                isOwnProfileActive
                  ? 'ring-white/90'
                  : 'ring-white/90 shadow-2xs dark:ring-amber-300/70',
              )}
            >
              <UserAvatar fullName={user.fullName} avatarUrl={avatarUrl} size="sm" />
            </span>
            <span className="hidden max-w-[116px] truncate font-display text-[13px] font-bold tracking-[-0.01em] sm:block lg:max-w-[148px]">
              {user.fullName}
            </span>
          </Link>

          <SeeMoreMenu variant="header" />
        </div>
      </div>

      {mobileSearchOpen ? (
        <div className="pointer-events-auto px-3 pt-1 pb-2.5 animate-in fade-in-0 slide-in-from-top-1 duration-150 sm:hidden">
          <UserSearchBar className="max-w-none" autoFocus />
        </div>
      ) : null}
    </header>
  );
}
