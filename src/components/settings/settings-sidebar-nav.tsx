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
      <ul className="hud-card grid grid-cols-3 gap-1.5 rounded-2xl border border-border/90 bg-card/95 p-1.5 backdrop-blur-xs lg:flex lg:flex-col lg:gap-1.5 lg:rounded-3xl lg:p-2">
        {SETTINGS_NAV_ITEMS.map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <li key={item.href} className="min-w-0">
              <Link
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-center font-display text-[11px] leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-xs lg:min-h-[44px] lg:flex-row lg:justify-start lg:gap-3 lg:rounded-2xl lg:px-3.5 lg:py-2.5 lg:text-left lg:text-sm',
                  isActive
                    ? 'hud-btn-primary font-semibold text-primary-foreground'
                    : 'font-medium text-muted-foreground transition-[color,background-color,transform] duration-150 hover:bg-accent/80 hover:text-foreground active:scale-[0.98]',
                )}
              >
                <Icon
                  className={cn(
                    'size-4 shrink-0 transition-colors',
                    isActive ? 'text-primary-foreground' : 'text-muted-foreground',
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
