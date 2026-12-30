'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Search, X } from 'lucide-react';

import { TomatoLogo } from '@/components/brand/tomato-logo';
import { ENABLE_NEW_YEAR_2027_SCENE } from '@/components/home/newyear-2027/config';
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
  const isFullBleedHomeScene = ENABLE_NEW_YEAR_2027_SCENE && pathname === '/';

  return (
    <header
      className={cn(
        'pointer-events-none sticky top-0 z-40',
        isFullBleedHomeScene ? null : 'hud-header-veil',
      )}
    >
      <div className="relative flex h-15 w-full items-center justify-between gap-2 px-3 sm:gap-3 sm:px-5 md:px-6">
        <div className="pointer-events-auto flex shrink-0 items-center">
          <Link
            href="/"
            aria-label={t('common.brandHomeAria')}
            className="hud-brand-pill inline-flex h-10 shrink-0 items-center rounded-full px-3.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <TomatoLogo size="sm" priority className="h-6 sm:h-6.5" />
          </Link>
        </div>

        <div className="pointer-events-auto hidden flex-1 justify-center px-2 sm:flex min-[900px]:absolute min-[900px]:left-1/2 min-[900px]:top-1/2 min-[900px]:w-[min(24rem,calc(100vw-38rem))] min-[900px]:-translate-x-1/2 min-[900px]:-translate-y-1/2 min-[900px]:px-0">
          <UserSearchBar className="min-[900px]:max-w-none" />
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
              <X className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Search className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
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
                'inline-flex shrink-0 rounded-full ring-[1.5px] transition-colors',
                isOwnProfileActive ? 'ring-white/85' : 'ring-foreground/12 dark:ring-white/22',
              )}
            >
              <UserAvatar fullName={user.fullName} avatarUrl={avatarUrl} size="sm" />
            </span>
            <span className="hidden max-w-[116px] truncate font-display text-[13px] font-semibold sm:block lg:max-w-[148px]">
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
