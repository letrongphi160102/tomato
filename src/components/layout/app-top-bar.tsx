'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight, Search, X } from 'lucide-react';

import { TomatoLogo } from '@/components/brand/tomato-logo';
import { NotificationBell } from '@/components/layout/notification-bell';
import { SeeMoreMenu } from '@/components/layout/see-more-menu';
import { UserSearchBar } from '@/components/layout/user-search-bar';
import { UserAvatar } from '@/components/profile/user-avatar';
import { Button } from '@/components/ui/button';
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
    <header className="sticky top-0 z-40 border-b border-border/80 bg-background/92 shadow-[0_1px_0_rgba(0,0,0,0.03)] backdrop-blur-md">
      <div className="flex h-14 w-full items-center justify-between gap-2 px-2.5 sm:gap-3 sm:px-5">
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <SeeMoreMenu variant="mobile-header" />

          <Link
            href="/"
            aria-label={t('common.brandHomeAria')}
            className="inline-flex shrink-0 items-center rounded-xl px-1 py-1 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <TomatoLogo size="sm" priority />
          </Link>
        </div>

        <div className="hidden flex-1 justify-center px-3 sm:flex">
          <UserSearchBar />
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={
              mobileSearchOpen
                ? t('navigation.topBar.closeSearchAria')
                : t('navigation.topBar.openSearchAria')
            }
            aria-expanded={mobileSearchOpen}
            onClick={() => setMobileSearchOpen((prev) => !prev)}
            className={cn(
              'size-10 rounded-full sm:hidden',
              mobileSearchOpen ? 'bg-accent text-foreground' : 'text-foreground/85',
            )}
          >
            {mobileSearchOpen ? (
              <X className="size-5" aria-hidden="true" />
            ) : (
              <Search className="size-5" aria-hidden="true" />
            )}
          </Button>

          <NotificationBell />

          <Link
            href={profilePath}
            aria-label={t('navigation.topBar.profileAria', { name: user.fullName })}
            aria-current={isOwnProfileActive ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-10 items-center gap-2 rounded-full border py-1 pl-1 pr-2 transition-[color,background-color,border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-2.5 sm:pl-1.5 sm:pr-2.5',
              isOwnProfileActive
                ? 'border-primary/35 bg-primary/10 shadow-2xs'
                : 'border-border/80 bg-card/90 shadow-2xs hover:border-border hover:bg-accent/70',
            )}
          >
            <UserAvatar fullName={user.fullName} avatarUrl={avatarUrl} size="sm" />
            <div className="hidden min-w-0 text-left sm:block">
              <p className="max-w-[136px] truncate text-xs font-semibold leading-tight text-foreground">
                {user.fullName}
              </p>
              <p className="text-[11px] leading-tight text-muted-foreground">
                {t('navigation.topBar.profileLabel')}
              </p>
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {mobileSearchOpen ? (
        <div className="border-t border-border/70 bg-background/98 px-3.5 py-2.5 shadow-sm animate-in fade-in-0 slide-in-from-top-1 duration-150 sm:hidden">
          <UserSearchBar className="max-w-none" autoFocus />
        </div>
      ) : null}
    </header>
  );
}
