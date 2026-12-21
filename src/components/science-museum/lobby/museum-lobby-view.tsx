'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, ArrowUpRight, Info, Landmark, Moon, Sun } from 'lucide-react';

import {
  MuseumTooltip,
  MuseumTooltipProvider,
} from '@/components/science-museum/hud/museum-tooltip';
import { useDisplayPreferences } from '@/components/settings/display-preferences-context';
import type { Locale } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';

const POSTER_WIDTH = 1600;
const POSTER_HEIGHT = 900;

const LOCALE_OPTIONS: readonly { readonly locale: Locale; readonly shortLabel: string }[] = [
  { locale: 'vi', shortLabel: 'VI' },
  { locale: 'en', shortLabel: 'EN' },
];

const DynamicCreditsDialog = dynamic(
  () =>
    import('@/components/science-museum/overlays/credits-dialog').then((mod) => mod.CreditsDialog),
  { ssr: false },
);

export function MuseumLobbyView() {
  const { resolvedTheme, setThemeMode } = useDisplayPreferences();
  const { locale, setLocale, isSwitchingLocale, t } = useI18n();
  const [creditsOpen, setCreditsOpen] = React.useState(false);
  const creditsTriggerRef = React.useRef<HTMLButtonElement | null>(null);

  const isDark = resolvedTheme === 'dark';
  const themeActionLabel = isDark ? t('museum.nav.themeToLight') : t('museum.nav.themeToDark');
  const themeTargetShortLabel = isDark ? t('museum.nav.themeLight') : t('museum.nav.themeDark');

  const handleToggleTheme = () => {
    setThemeMode(isDark ? 'light' : 'dark');
  };

  return (
    <MuseumTooltipProvider>
      <div className="museum-wall-backdrop flex min-h-dvh flex-col">
        <header className="sticky top-0 z-20 border-b border-[var(--evo-border-hairline)] bg-[var(--evo-bg-surface)] pt-[env(safe-area-inset-top)] backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-8">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Full document navigation leaves the /science_museum/** scoped CSP boundary cleanly. */}
            <a
              href="/"
              className="museum-control inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--evo-bg-base)]"
            >
              <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
              <span>{t('museum.nav.backToTomato')}</span>
            </a>

            <div className="flex items-center gap-2 sm:gap-2.5">
              <div
                role="group"
                aria-label={t('common.languageSwitcher.ariaLabel')}
                className="museum-surface inline-flex items-center rounded-full p-0.5"
              >
                {LOCALE_OPTIONS.map((option) => {
                  const isSelected = locale === option.locale;
                  return (
                    <button
                      key={option.locale}
                      type="button"
                      disabled={isSwitchingLocale}
                      aria-pressed={isSelected}
                      aria-label={
                        option.locale === 'vi'
                          ? t('common.languageSwitcher.viLabel')
                          : t('common.languageSwitcher.enLabel')
                      }
                      onClick={() => void setLocale(option.locale)}
                      className={cn(
                        'inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-3 font-mono text-xs font-semibold tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]',
                        isSelected
                          ? 'bg-[var(--evo-cta-bg)] text-[var(--evo-cta-fg)]'
                          : 'text-[var(--evo-text-muted)] hover:text-[var(--evo-text-primary)]',
                      )}
                    >
                      {option.shortLabel}
                    </button>
                  );
                })}
              </div>

              <MuseumTooltip label={themeActionLabel} variant="archival">
                <button
                  type="button"
                  onClick={handleToggleTheme}
                  aria-label={themeActionLabel}
                  className="museum-control inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--evo-bg-base)]"
                >
                  {isDark ? (
                    <Sun
                      className="size-4 shrink-0 text-[var(--evo-accent-primary)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Moon
                      className="size-4 shrink-0 text-[var(--evo-accent-primary)]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="hidden sm:inline">{themeTargetShortLabel}</span>
                </button>
              </MuseumTooltip>
            </div>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-8 sm:pt-5">
          <section className="border-b border-[var(--evo-border-hairline)] pb-3.5">
            <h1 className="max-w-3xl font-display text-2xl font-semibold tracking-tight text-[var(--evo-text-primary)] sm:text-3xl lg:text-[2.125rem] lg:leading-[1.16]">
              {t('museum.lobby.title')}
            </h1>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--evo-text-muted)] sm:text-base">
              {t('museum.lobby.subtitle')}
            </p>
          </section>

          <section
            aria-label={t('museum.lobby.title')}
            className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12"
          >
            <article className="museum-surface flex flex-col overflow-hidden rounded-2xl lg:col-span-8">
              <div className="museum-hero-twilight relative flex aspect-[16/9] w-full items-center justify-center overflow-hidden border-b border-[var(--evo-border-hairline)] sm:aspect-auto sm:h-[240px] lg:h-[258px]">
                <Image
                  src="/science-museum/human/posters/stage-06-erectus.webp"
                  alt={t('museum.lobby.humanCardPosterAlt')}
                  width={POSTER_WIDTH}
                  height={POSTER_HEIGHT}
                  priority
                  unoptimized
                  className="museum-hero-edge-feather h-full w-auto max-w-full object-contain"
                />
              </div>

              <div className="flex flex-1 flex-col justify-between gap-3.5 px-5 py-4 sm:flex-row sm:items-end sm:justify-between sm:gap-6 sm:px-6 sm:py-4">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-baseline gap-2.5">
                    <span
                      aria-hidden="true"
                      className="font-mono text-xs font-semibold text-[var(--evo-accent-text)]"
                    >
                      01
                    </span>
                    <h2 className="font-display text-xl font-semibold tracking-tight text-[var(--evo-text-primary)] sm:text-2xl">
                      {t('museum.lobby.humanCardTitle')}
                    </h2>
                  </div>

                  <p className="max-w-xl text-sm leading-relaxed text-[var(--evo-text-muted)]">
                    {t('museum.lobby.humanCardDescription')}
                  </p>
                </div>

                <Link
                  href="/science_museum/human"
                  className="museum-cta inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--evo-bg-base)]"
                >
                  <span>{t('museum.lobby.enter')}</span>
                  <ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </article>

            <aside
              aria-label={t('museum.lobby.comingSoon')}
              className="flex flex-col overflow-hidden rounded-2xl border border-dashed border-[var(--evo-border-hairline)] bg-[var(--evo-bg-surface)] lg:col-span-4"
            >
              {/* Minimal architectural orbital & natural-history hairline visual matching hero poster height */}
              <div
                aria-hidden="true"
                className="relative flex h-[176px] w-full items-center justify-center overflow-hidden border-b border-dashed border-[var(--evo-border-hairline)] bg-[var(--evo-bg-base)]/45 sm:h-[200px] lg:h-[258px]"
              >
                <svg
                  viewBox="0 0 320 220"
                  fill="none"
                  className="h-full w-full max-w-[320px] opacity-85"
                >
                  <line
                    x1="28"
                    y1="110"
                    x2="292"
                    y2="110"
                    stroke="var(--evo-border-hairline)"
                    strokeWidth="1"
                    strokeDasharray="3 5"
                  />
                  <line
                    x1="160"
                    y1="20"
                    x2="160"
                    y2="200"
                    stroke="var(--evo-border-hairline)"
                    strokeWidth="1"
                    strokeDasharray="3 5"
                  />
                  <ellipse
                    cx="160"
                    cy="110"
                    rx="112"
                    ry="54"
                    transform="rotate(-14 160 110)"
                    stroke="var(--evo-border-hairline)"
                    strokeWidth="1"
                  />
                  <ellipse
                    cx="160"
                    cy="110"
                    rx="78"
                    ry="34"
                    transform="rotate(18 160 110)"
                    stroke="var(--evo-accent-primary)"
                    strokeOpacity="0.4"
                    strokeWidth="1"
                    strokeDasharray="4 4"
                  />
                  <circle
                    cx="160"
                    cy="110"
                    r="28"
                    stroke="var(--evo-border-hairline)"
                    strokeWidth="1"
                  />
                  <circle cx="242" cy="76" r="3.5" fill="var(--evo-accent-primary)" opacity="0.7" />
                  <circle cx="94" cy="138" r="2.5" fill="var(--evo-text-muted)" opacity="0.6" />
                  <circle cx="196" cy="144" r="2" fill="var(--evo-text-muted)" opacity="0.45" />
                </svg>

                <div className="absolute inline-flex size-11 items-center justify-center rounded-full border border-[var(--evo-border-hairline)] bg-[var(--evo-bg-surface)] text-[var(--evo-accent-text)] shadow-xs backdrop-blur-sm">
                  <Landmark className="size-4" aria-hidden="true" />
                </div>
              </div>

              <div className="flex flex-1 flex-col justify-between gap-3 p-5 sm:px-6 sm:py-5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 font-mono text-xs">
                    <span className="font-medium text-[var(--evo-accent-text)]">
                      {t('museum.lobby.comingSoon')}
                    </span>
                    <span aria-hidden="true" className="text-[var(--evo-text-muted)]">
                      02
                    </span>
                  </div>
                  <h2 className="font-display text-lg font-semibold tracking-tight text-[var(--evo-text-primary)]">
                    {t('museum.lobby.comingSoonTitle')}
                  </h2>
                  <p className="text-sm leading-relaxed text-[var(--evo-text-muted)]">
                    {t('museum.lobby.comingSoonDescription')}
                  </p>
                </div>
              </div>
            </aside>
          </section>

          <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--evo-border-hairline)] pt-4">
            <p className="text-xs leading-relaxed text-[var(--evo-text-muted)]">
              {t('museum.credits.subtitle')}
            </p>
            <button
              ref={creditsTriggerRef}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={creditsOpen}
              onClick={() => setCreditsOpen(true)}
              className="museum-control inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-xs font-semibold text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--evo-bg-base)]"
            >
              <Info className="size-4 shrink-0 text-[var(--evo-accent-text)]" aria-hidden="true" />
              <span>{t('museum.nav.credits')}</span>
            </button>
          </footer>
        </main>

        {creditsOpen ? (
          <DynamicCreditsDialog
            open={creditsOpen}
            restoreFocusToRef={creditsTriggerRef}
            onClose={() => setCreditsOpen(false)}
          />
        ) : null}
      </div>
    </MuseumTooltipProvider>
  );
}
