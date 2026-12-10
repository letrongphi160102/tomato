'use client';

import * as React from 'react';
import { Check, Globe, Monitor, Moon, Sun } from 'lucide-react';

import { useDisplayPreferences } from '@/components/settings/display-preferences-context';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { I18nKey, Locale } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/locale-context';
import type { UiThemeMode } from '@/lib/ui-preferences';
import { cn } from '@/lib/utils';

interface ThemeOptionCardSpec {
  readonly mode: UiThemeMode;
  readonly labelKey: I18nKey;
  readonly descriptionKey: I18nKey;
  readonly icon: React.ComponentType<{ readonly className?: string }>;
}

const THEME_OPTIONS: readonly ThemeOptionCardSpec[] = [
  {
    mode: 'light',
    labelKey: 'settings.display.themeLightLabel',
    descriptionKey: 'settings.display.themeLightDescription',
    icon: Sun,
  },
  {
    mode: 'dark',
    labelKey: 'settings.display.themeDarkLabel',
    descriptionKey: 'settings.display.themeDarkDescription',
    icon: Moon,
  },
  {
    mode: 'system',
    labelKey: 'settings.display.themeSystemLabel',
    descriptionKey: 'settings.display.themeSystemDescription',
    icon: Monitor,
  },
] as const;

interface LanguageOptionCardSpec {
  readonly locale: Locale;
  readonly codeBadge: 'VI' | 'EN';
  readonly nativeLabel: string;
  readonly sampleGreeting: string;
  readonly descriptionKey: I18nKey;
}

const LANGUAGE_OPTIONS: readonly LanguageOptionCardSpec[] = [
  {
    locale: 'vi',
    codeBadge: 'VI',
    nativeLabel: 'Tiếng Việt',
    sampleGreeting: 'Xin chào!',
    descriptionKey: 'settings.display.languageViDescription',
  },
  {
    locale: 'en',
    codeBadge: 'EN',
    nativeLabel: 'English',
    sampleGreeting: 'Hello!',
    descriptionKey: 'settings.display.languageEnDescription',
  },
] as const;

function ThemeMiniPreview({ mode }: { readonly mode: UiThemeMode }) {
  if (mode === 'system') {
    return (
      <div
        aria-hidden="true"
        className="grid h-20 w-full grid-cols-2 overflow-hidden rounded-lg border border-border/80 shadow-2xs"
      >
        <div className="flex flex-col justify-between bg-[#ffffff] p-2">
          <div className="h-2 w-8 rounded-full bg-[#e5e7eb]" />
          <div className="space-y-1">
            <div className="h-2.5 w-11 rounded-md bg-[#f3f4f6]" />
            <div className="ml-auto h-2.5 w-9 rounded-md bg-[#ef5b5b]" />
          </div>
        </div>
        <div className="flex flex-col justify-between border-l border-white/10 bg-[#181a20] p-2">
          <div className="h-2 w-8 rounded-full bg-[#2b2f3a]" />
          <div className="space-y-1">
            <div className="h-2.5 w-11 rounded-md bg-[#262a34]" />
            <div className="ml-auto h-2.5 w-9 rounded-md bg-[#f27171]" />
          </div>
        </div>
      </div>
    );
  }

  const isDark = mode === 'dark';
  return (
    <div
      aria-hidden="true"
      className={cn(
        'flex h-20 w-full flex-col justify-between overflow-hidden rounded-lg border p-2.5 shadow-2xs',
        isDark ? 'border-white/15 bg-[#181a20]' : 'border-black/10 bg-[#ffffff]',
      )}
    >
      <div className="flex items-center justify-between">
        <div className={cn('h-2 w-12 rounded-full', isDark ? 'bg-[#2e3340]' : 'bg-[#e5e7eb]')} />
        <div className={cn('size-3 rounded-full', isDark ? 'bg-[#f27171]' : 'bg-[#ef5b5b]')} />
      </div>
      <div className="space-y-1.5">
        <div className={cn('h-2.5 w-3/5 rounded-md', isDark ? 'bg-[#262a34]' : 'bg-[#f3f4f6]')} />
        <div
          className={cn('ml-auto h-2.5 w-2/5 rounded-md', isDark ? 'bg-[#f27171]' : 'bg-[#ef5b5b]')}
        />
      </div>
    </div>
  );
}

function LanguageMiniPreview({
  codeBadge,
  sampleGreeting,
  isSelected,
}: {
  readonly codeBadge: 'VI' | 'EN';
  readonly sampleGreeting: string;
  readonly isSelected: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      className="flex h-16 w-full items-center justify-between overflow-hidden rounded-lg border border-border/80 bg-muted/35 px-3.5 shadow-2xs"
    >
      <div className="flex items-center gap-2.5">
        <span
          className={cn(
            'inline-flex h-8 min-w-10 items-center justify-center rounded-lg border px-2 font-mono text-xs font-bold tracking-wider transition-colors',
            isSelected
              ? 'border-primary/40 bg-primary text-primary-foreground'
              : 'border-border bg-background text-foreground',
          )}
        >
          {codeBadge}
        </span>
        <span className="text-sm font-medium leading-relaxed text-foreground">
          {sampleGreeting}
        </span>
      </div>

      <div className="flex flex-col items-end gap-1.5">
        <div className="h-2 w-10 rounded-full bg-muted-foreground/20" />
        <div
          className={cn(
            'h-2 w-6 rounded-full transition-colors',
            isSelected ? 'bg-primary/70' : 'bg-muted-foreground/30',
          )}
        />
      </div>
    </div>
  );
}

export function DisplaySettingsPanel() {
  const { preferences, resolvedTheme, setThemeMode } = useDisplayPreferences();
  const { locale, setLocale, t } = useI18n();

  const handleThemeKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      event.key !== 'ArrowRight' &&
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp'
    ) {
      return;
    }
    event.preventDefault();
    const currentIndex = THEME_OPTIONS.findIndex((opt) => opt.mode === preferences.theme);
    const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const nextIndex = (currentIndex + delta + THEME_OPTIONS.length) % THEME_OPTIONS.length;
    const nextOption = THEME_OPTIONS[nextIndex];
    if (nextOption) {
      setThemeMode(nextOption.mode);
    }
  };

  const handleLanguageKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      event.key !== 'ArrowRight' &&
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp'
    ) {
      return;
    }
    event.preventDefault();
    const currentIndex = LANGUAGE_OPTIONS.findIndex((opt) => opt.locale === locale);
    const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const nextIndex = (currentIndex + delta + LANGUAGE_OPTIONS.length) % LANGUAGE_OPTIONS.length;
    const nextOption = LANGUAGE_OPTIONS[nextIndex];
    if (nextOption) {
      void setLocale(nextOption.locale);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <Card className="gap-0 overflow-hidden rounded-2xl border-border/75 py-0 sm:rounded-3xl">
        <CardHeader className="border-b border-border/50 px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
            >
              <Sun className="size-4.5" />
            </span>
            <div className="min-w-0 space-y-1">
              <CardTitle className="text-base sm:text-lg">
                {t('settings.display.themeTitle')}
              </CardTitle>
              <CardDescription className="text-xs leading-relaxed sm:text-sm">
                {t('settings.display.themeDescription')}
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4 px-4 py-4 sm:px-6 sm:py-5">
          <div
            role="radiogroup"
            aria-label={t('settings.display.themeRadioGroupAria')}
            onKeyDown={handleThemeKeyDown}
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-3"
          >
            {THEME_OPTIONS.map((option) => {
              const isSelected = preferences.theme === option.mode;
              const Icon = option.icon;
              return (
                <button
                  key={option.mode}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setThemeMode(option.mode)}
                  className={cn(
                    'group relative flex flex-col rounded-2xl border p-3.5 text-left transition-[color,background-color,border-color,box-shadow,transform] duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected
                      ? 'border-primary bg-primary/[0.06] shadow-[inset_0_1px_0_var(--surface-bevel),0_2.5px_0_color-mix(in_oklch,var(--primary)_45%,transparent),0_8px_18px_-8px_var(--btn-primary-glow)] ring-1 ring-primary/30'
                      : 'hud-btn-outline',
                  )}
                >
                  <ThemeMiniPreview mode={option.mode} />

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold leading-relaxed text-foreground">
                      <Icon
                        className={cn(
                          'size-4 shrink-0',
                          isSelected ? 'text-primary' : 'text-muted-foreground',
                        )}
                      />
                      <span>{t(option.labelKey)}</span>
                    </span>

                    <span
                      aria-hidden="true"
                      className={cn(
                        'inline-flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                        isSelected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-muted-foreground/35 bg-background',
                      )}
                    >
                      {isSelected ? <Check className="size-3" /> : null}
                    </span>
                  </div>

                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {t(option.descriptionKey)}
                  </p>
                </button>
              );
            })}
          </div>

          {preferences.theme === 'system' ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t('settings.display.systemFollowingPrefix')}{' '}
              <strong className="font-semibold text-foreground">
                {resolvedTheme === 'dark'
                  ? t('settings.display.themeDarkLabel')
                  : t('settings.display.themeLightLabel')}
              </strong>{' '}
              {t('settings.display.systemFollowingSuffix')}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card className="gap-0 overflow-hidden rounded-2xl border-border/75 py-0 sm:rounded-3xl">
        <CardHeader className="border-b border-border/50 px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
            >
              <Globe className="size-4.5" />
            </span>
            <div className="min-w-0 space-y-1">
              <CardTitle className="text-base sm:text-lg">
                {t('settings.display.languageTitle')}
              </CardTitle>
              <CardDescription className="text-xs leading-relaxed sm:text-sm">
                {t('settings.display.languageDescription')}
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="px-4 py-4 sm:px-6 sm:py-5">
          <div
            role="radiogroup"
            aria-label={t('settings.display.languageRadioGroupAria')}
            onKeyDown={handleLanguageKeyDown}
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2"
          >
            {LANGUAGE_OPTIONS.map((option) => {
              const isSelected = locale === option.locale;
              return (
                <button
                  key={option.locale}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => void setLocale(option.locale)}
                  className={cn(
                    'group relative flex flex-col rounded-2xl border p-3.5 text-left transition-[color,background-color,border-color,box-shadow,transform] duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected
                      ? 'border-primary bg-primary/[0.06] shadow-[inset_0_1px_0_var(--surface-bevel),0_2.5px_0_color-mix(in_oklch,var(--primary)_45%,transparent),0_8px_18px_-8px_var(--btn-primary-glow)] ring-1 ring-primary/30'
                      : 'hud-btn-outline',
                  )}
                >
                  <LanguageMiniPreview
                    codeBadge={option.codeBadge}
                    sampleGreeting={option.sampleGreeting}
                    isSelected={isSelected}
                  />

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold leading-relaxed text-foreground">
                      {option.nativeLabel}
                    </span>

                    <span
                      aria-hidden="true"
                      className={cn(
                        'inline-flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                        isSelected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-muted-foreground/35 bg-background',
                      )}
                    >
                      {isSelected ? <Check className="size-3" /> : null}
                    </span>
                  </div>

                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {t(option.descriptionKey)}
                  </p>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
