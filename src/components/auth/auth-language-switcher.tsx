'use client';

import * as React from 'react';

import type { Locale } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';

export interface AuthLanguageSwitcherProps {
  readonly className?: string;
}

const SWITCHER_OPTIONS: readonly { readonly locale: Locale; readonly shortLabel: string }[] = [
  { locale: 'vi', shortLabel: 'VI' },
  { locale: 'en', shortLabel: 'EN' },
];

export function AuthLanguageSwitcher({ className }: AuthLanguageSwitcherProps) {
  const { locale, setLocale, t } = useI18n();

  return (
    <div
      role="group"
      aria-label={t('common.languageSwitcher.ariaLabel')}
      className={cn('hud-dock inline-flex items-center rounded-full p-1 text-xs', className)}
    >
      {SWITCHER_OPTIONS.map((option) => {
        const isActive = locale === option.locale;
        return (
          <button
            key={option.locale}
            type="button"
            aria-pressed={isActive}
            aria-label={
              option.locale === 'vi'
                ? t('common.languageSwitcher.viLabel')
                : t('common.languageSwitcher.enLabel')
            }
            onClick={() => void setLocale(option.locale)}
            className={cn(
              'min-h-8 min-w-[40px] rounded-full px-3 py-1 font-mono text-xs font-bold leading-tight tracking-wider transition-[color,background-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              isActive ? 'hud-dock-item-active' : 'hud-dock-item-inactive',
            )}
          >
            {option.shortLabel}
          </button>
        );
      })}
    </div>
  );
}
