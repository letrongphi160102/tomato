'use client';

import type * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, Landmark, Map as MapIcon, Volume2, VolumeX } from 'lucide-react';

import { MuseumTooltip } from '@/components/science-museum/hud/museum-tooltip';
import type { Locale } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';

export interface TopNavBarProps {
  readonly chapterName: string;
  readonly audioEnabled: boolean;
  readonly mapOpen: boolean;
  readonly canOpenMap: boolean;
  readonly isCosmicSurface?: boolean;
  readonly mapTriggerRef?: React.RefObject<HTMLButtonElement | null>;
  readonly onToggleAudio: () => void;
  readonly onToggleMap: (triggerElement: HTMLElement | null) => void;
}

const LOCALE_OPTIONS: readonly { readonly locale: Locale; readonly shortLabel: string }[] = [
  { locale: 'vi', shortLabel: 'VI' },
  { locale: 'en', shortLabel: 'EN' },
];

/**
 * Minimalist floating museum top bar respecting notch safe areas (`env(safe-area-inset-top)`).
 * Left: Back to Tomato, Museum Lobby, and single-line active chapter label.
 * Right: Compact obsidian-glass pill containing ONLY `VI | EN`, Audio, and Evolution Map.
 */
export function TopNavBar({
  chapterName,
  audioEnabled,
  mapOpen,
  canOpenMap,
  isCosmicSurface = false,
  mapTriggerRef,
  onToggleAudio,
  onToggleMap,
}: TopNavBarProps) {
  const { locale, setLocale, isSwitchingLocale, t } = useI18n();

  const nextLocale: Locale = locale === 'vi' ? 'en' : 'vi';
  const audioLabel = audioEnabled ? t('museum.nav.soundOff') : t('museum.nav.soundOn');
  const mapLabel = t('museum.nav.map');

  return (
    <header
      className={cn(
        'museum-cinematic-hud pointer-events-none fixed inset-x-0 top-0 z-30 pt-[env(safe-area-inset-top)]',
        isCosmicSurface && 'museum-cosmic-hud',
      )}
    >
      <div className="flex items-center justify-between gap-2 py-3 pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(0.75rem,env(safe-area-inset-left))] sm:px-6 lg:px-7 lg:py-4">
        {/* Left navigation cluster */}
        <div className="pointer-events-auto flex min-w-0 items-center gap-1.5 sm:gap-2">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Full document navigation leaves the /science_museum/** scoped CSP boundary cleanly. */}
          <a
            href="/"
            aria-label={t('museum.nav.backToTomato')}
            className="museum-control inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--evo-bg-base)] sm:px-3.5"
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">{t('museum.nav.backToTomato')}</span>
          </a>

          <Link
            href="/science_museum"
            aria-label={t('museum.nav.backToLobby')}
            className="museum-control inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--evo-bg-base)] sm:px-3.5"
          >
            <Landmark className="size-4 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">{t('museum.nav.backToLobby')}</span>
          </Link>

          {chapterName ? (
            <div className="hidden min-w-0 items-center gap-2.5 pl-1.5 lg:flex">
              <span
                aria-hidden="true"
                className="h-4 w-px shrink-0 bg-[var(--evo-border-hairline)]"
              />
              <span className="museum-editorial-shadow truncate font-mono text-xs font-medium text-[var(--evo-text-muted)]">
                {chapterName}
              </span>
            </div>
          ) : null}
        </div>

        {/* Right cluster: single minimalist obsidian-glass utility pill */}
        <div className="pointer-events-auto flex shrink-0 items-center">
          <div className="museum-surface inline-flex shrink-0 items-center gap-0.5 rounded-full p-1">
            {/* Compact single-button locale switch on narrow mobile (< sm) */}
            <button
              type="button"
              disabled={isSwitchingLocale}
              aria-label={
                nextLocale === 'vi'
                  ? t('common.languageSwitcher.viLabel')
                  : t('common.languageSwitcher.enLabel')
              }
              onClick={() => void setLocale(nextLocale)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full font-mono text-xs font-semibold tracking-wider text-[var(--evo-text-primary)] transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] sm:hidden"
            >
              {locale.toUpperCase()}
            </button>

            {/* Segmented VI | EN switcher on sm+ */}
            <div
              role="group"
              aria-label={t('common.languageSwitcher.ariaLabel')}
              className="hidden items-center sm:inline-flex"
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
                      'inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-2.5 font-mono text-xs font-semibold tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]',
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

            <span
              aria-hidden="true"
              className="mx-0.5 h-5 w-px shrink-0 bg-[var(--evo-border-hairline)]"
            />

            {/* Procedural soundscape toggle with accessible hover/focus tooltip */}
            <MuseumTooltip label={audioLabel}>
              <button
                type="button"
                onClick={onToggleAudio}
                aria-pressed={audioEnabled}
                aria-label={audioLabel}
                className={cn(
                  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-full transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]',
                  audioEnabled
                    ? 'text-[var(--evo-accent-primary)]'
                    : 'text-[var(--evo-text-muted)]',
                )}
              >
                {audioEnabled ? (
                  <Volume2 className="size-4" aria-hidden="true" />
                ) : (
                  <VolumeX className="size-4" aria-hidden="true" />
                )}
              </button>
            </MuseumTooltip>

            {/* Interactive Evolution Map trigger with accessible hover/focus tooltip */}
            <MuseumTooltip label={mapLabel}>
              <button
                ref={mapTriggerRef}
                type="button"
                disabled={!canOpenMap}
                aria-pressed={mapOpen}
                aria-label={mapLabel}
                onClick={(event) => onToggleMap(event.currentTarget)}
                className={cn(
                  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]',
                  canOpenMap
                    ? mapOpen
                      ? 'bg-[var(--evo-cta-bg)] text-[var(--evo-cta-fg)]'
                      : 'text-[var(--evo-text-primary)] hover:bg-white/10'
                    : 'cursor-not-allowed text-[var(--evo-text-muted)] opacity-45',
                )}
              >
                <MapIcon
                  className={cn(
                    'size-4',
                    !mapOpen && canOpenMap && 'text-[var(--evo-accent-primary)]',
                  )}
                  aria-hidden="true"
                />
              </button>
            </MuseumTooltip>
          </div>
        </div>
      </div>
    </header>
  );
}
