'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { KeyRound, Lock, Monitor } from 'lucide-react';

import { useT } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';

const SETTINGS_NAV_ITEMS = [
  {
    href: '/settings/privacy',
    labelKey: 'settings.nav.privacyLabel',
    icon: Lock,
  },
  {
    href: '/settings/security',
    labelKey: 'settings.nav.securityLabel',
    icon: KeyRound,
  },
  {
    href: '/settings/display',
    labelKey: 'settings.nav.displayLabel',
    icon: Monitor,
  },
] as const;

export function SettingsSidebarNav() {
  const pathname = usePathname();
  const t = useT();

  return (
    <nav aria-label={t('settings.nav.ariaLabel')} className="w-full">
      <ul className="grid grid-cols-3 gap-1.5 rounded-2xl border border-border/75 bg-card p-1.5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_6px_20px_-10px_rgba(0,0,0,0.08)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.35)] lg:flex lg:flex-col lg:gap-1 lg:rounded-3xl lg:p-2">
        {SETTINGS_NAV_ITEMS.map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <li key={item.href} className="min-w-0">
              <Link
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-center text-[11px] leading-tight transition-[color,background-color,box-shadow,transform] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-xs lg:min-h-[44px] lg:flex-row lg:justify-start lg:gap-3 lg:rounded-2xl lg:px-3.5 lg:py-2.5 lg:text-left lg:text-sm',
                  isActive
                    ? 'bg-primary/12 font-semibold text-primary shadow-2xs ring-1 ring-primary/20'
                    : 'font-medium text-muted-foreground hover:bg-accent/80 hover:text-foreground',
                )}
              >
                <Icon
                  className={cn(
                    'size-4 shrink-0 transition-colors',
                    isActive ? 'text-primary' : 'text-muted-foreground',
                  )}
                  aria-hidden="true"
                />
                <span className="min-w-0 line-clamp-2 lg:truncate">{t(item.labelKey)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
