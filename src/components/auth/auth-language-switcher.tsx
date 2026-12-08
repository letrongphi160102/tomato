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
      className={cn(
        'inline-flex items-center rounded-full border border-border/80 bg-card/90 p-0.5 text-xs shadow-xs backdrop-blur-sm',
        className,
      )}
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
              'min-h-8 min-w-[38px] rounded-full px-3 py-1 font-semibold leading-tight transition-[color,background-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              isActive
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {option.shortLabel}
          </button>
        );
      })}
    </div>
  );
}
