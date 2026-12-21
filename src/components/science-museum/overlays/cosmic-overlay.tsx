'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Landmark,
  Map as MapIcon,
  Play,
  RotateCcw,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';

import { MuseumTooltip } from '@/components/science-museum/hud/museum-tooltip';
import type { Locale } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/locale-context';
import type { ExhibitContent, MuseumPhase } from '@/lib/science-museum/types';
import { cn } from '@/lib/utils';

export interface CosmicOverlayProps {
  readonly phase: MuseumPhase;
  readonly content: ExhibitContent;
  readonly introBeatIndex: number;
  readonly audioEnabled: boolean;
  readonly lastStageIndexLabel: string;
  readonly onStart: () => void;
  readonly onSkipIntro: () => void;
  readonly onToggleAudio: () => void;
  readonly onOpenMap: (triggerElement: HTMLElement | null) => void;
  readonly onRestart: () => void;
  readonly onPrevStage: () => void;
}

const LOCALE_OPTIONS: readonly { readonly locale: Locale; readonly shortLabel: string }[] = [
  { locale: 'vi', shortLabel: 'VI' },
  { locale: 'en', shortLabel: 'EN' },
];

const BEAT_INDICES = [0, 1, 2, 3, 4] as const;

/**
 * Archival cosmic UI layer rendered over the persistent `<Canvas>` during
 * `INTRO_IDLE`, `INTRO_FLYTHROUGH`, and `OUTRO`.
 *
 * Scoped with `.museum-cosmic-hud` so text and controls always meet WCAG AA contrast
 * against deep space `#05070A` in both Daylight and Nocturnal museum themes.
 */
export function CosmicOverlay({
  phase,
  content,
  introBeatIndex,
  audioEnabled,
  lastStageIndexLabel,
  onStart,
  onSkipIntro,
  onToggleAudio,
  onOpenMap,
  onRestart,
  onPrevStage,
}: CosmicOverlayProps) {
  const { locale, setLocale, isSwitchingLocale, t } = useI18n();

  if (phase !== 'INTRO_IDLE' && phase !== 'INTRO_FLYTHROUGH' && phase !== 'OUTRO') {
    return null;
  }

  const nextLocale: Locale = locale === 'vi' ? 'en' : 'vi';
  const audioLabel = audioEnabled ? t('museum.nav.soundOff') : t('museum.nav.soundOn');

  if (phase === 'INTRO_IDLE') {
    return (
      <div className="museum-cosmic-hud pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
        {/* Subtle edge vignette keeping deep-space title typography effortlessly legible */}
        <div
          aria-hidden="true"
          className="museum-cosmic-vignette pointer-events-none fixed inset-0 -z-10"
        />

        {/* Minimal top bar: Back to Tomato, Museum Lobby, VI|EN switcher, and subtle Skip */}
        <header className="pointer-events-none w-full pt-[env(safe-area-inset-top)]">
          <div className="flex items-center justify-between gap-2 py-3 pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(0.75rem,env(safe-area-inset-left))] sm:px-6 lg:px-8 lg:py-5">
            <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Full document navigation leaves the /science_museum/** scoped CSP boundary cleanly. */}
              <a
                href="/"
                aria-label={t('museum.nav.backToTomato')}
                className="museum-control inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[#05070A] sm:px-3.5"
              >
                <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{t('museum.nav.backToTomato')}</span>
              </a>

              <Link
                href="/science_museum"
                aria-label={t('museum.nav.backToLobby')}
                className="museum-control inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[#05070A] sm:px-3.5"
              >
                <Landmark className="size-4 shrink-0" aria-hidden="true" />
                <span className="hidden md:inline">{t('museum.nav.backToLobby')}</span>
              </Link>
            </div>

            <div className="pointer-events-auto flex items-center gap-2">
              {/* Compact locale switch on narrow mobile */}
              <div className="museum-surface inline-flex items-center rounded-full p-0.5 sm:hidden">
                <button
                  type="button"
                  disabled={isSwitchingLocale}
                  aria-label={
                    nextLocale === 'vi'
                      ? t('common.languageSwitcher.viLabel')
                      : t('common.languageSwitcher.enLabel')
                  }
                  onClick={() => void setLocale(nextLocale)}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full font-mono text-xs font-semibold tracking-wider text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
                >
                  {locale.toUpperCase()}
                </button>
              </div>

              {/* Segmented VI | EN switcher on sm+ */}
              <div
                role="group"
                aria-label={t('common.languageSwitcher.ariaLabel')}
                className="museum-surface hidden items-center rounded-full p-0.5 sm:inline-flex"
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

              <div className="museum-surface inline-flex items-center gap-1 rounded-full p-1">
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

                <span
                  aria-hidden="true"
                  className="h-5 w-px shrink-0 bg-[var(--evo-border-hairline)]"
                />

                <button
                  type="button"
                  onClick={onSkipIntro}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3.5 text-sm font-medium text-[var(--evo-text-primary)] transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] sm:px-4"
                >
                  <span>{t('museum.intro.skip')}</span>
                  <SkipForward className="size-3.5 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </header>

        {/* Centered archival title composition over deep space and rotating Earth */}
        <main className="pointer-events-none flex flex-1 flex-col items-center justify-center px-5 pb-[max(2rem,env(safe-area-inset-bottom))] text-center">
          <div className="museum-caption-fade-in pointer-events-auto flex max-w-2xl flex-col items-center">
            <h1 className="font-display text-3xl font-semibold tracking-[0.06em] text-balance text-[#F5F2EB] drop-shadow-[0_2px_20px_rgba(5,7,10,0.85)] sm:text-5xl lg:text-[3.5rem] lg:leading-[1.08]">
              {content.intro.title}
            </h1>

            <span aria-hidden="true" className="mt-5 h-px w-16 bg-[var(--evo-accent-primary)]/70" />

            <p className="mt-5 max-w-xl text-base leading-relaxed text-balance text-[#DCE1E7] drop-shadow-[0_1px_14px_rgba(5,7,10,0.9)] sm:text-lg">
              {content.intro.subtitle}
            </p>

            <div className="mt-8 flex w-full max-w-md flex-col items-center justify-center sm:mt-10 sm:w-auto sm:max-w-none">
              <button
                type="button"
                onClick={onStart}
                className="museum-cta inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-full px-7 text-sm font-semibold tracking-wide shadow-[0_8px_32px_rgba(0,0,0,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[#05070A] sm:w-auto sm:text-base"
              >
                <Play className="size-4 shrink-0 fill-current" aria-hidden="true" />
                <span>{t('museum.intro.start')}</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (phase === 'INTRO_FLYTHROUGH') {
    const clampedBeatIndex = Math.max(0, Math.min(content.intro.beats.length - 1, introBeatIndex));
    const activeBeatCaption = content.intro.beats[clampedBeatIndex] ?? content.intro.beats[0];

    return (
      <div className="museum-cosmic-hud pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
        {/* Compact top-right utility pill: instant Sound/Mute toggle (>=44x44px) + Skip */}
        <div className="flex justify-end pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(0.75rem,env(safe-area-inset-left))] sm:px-6 sm:pt-5 lg:px-8">
          <div className="museum-surface pointer-events-auto inline-flex items-center gap-1 rounded-full p-1">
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

            <span
              aria-hidden="true"
              className="h-5 w-px shrink-0 bg-[var(--evo-border-hairline)]"
            />

            <button
              type="button"
              onClick={onSkipIntro}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-medium text-[var(--evo-text-primary)] transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
            >
              <span>{t('museum.intro.skip')}</span>
              <SkipForward className="size-3.5 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Smooth dual-layer crossfading 5-beat narration caption anchored gently in lower third */}
        <div
          role="region"
          aria-label={t('museum.intro.narrationRegionAria')}
          className="flex flex-col items-center px-5 pb-[max(2.5rem,calc(1.75rem+env(safe-area-inset-bottom)))] text-center sm:px-8 sm:pb-12"
        >
          <span className="sr-only" aria-live="polite" aria-atomic="true">
            {activeBeatCaption}
          </span>

          <div
            aria-hidden="true"
            className="grid w-full max-w-2xl grid-cols-1 grid-rows-1 items-center rounded-2xl border border-white/10 bg-[#05070A]/62 px-6 py-4 backdrop-blur-md sm:px-8 sm:py-5"
          >
            {BEAT_INDICES.map((index) => {
              const isActive = index === clampedBeatIndex;
              return (
                <p
                  key={index}
                  className={cn(
                    'col-start-1 row-start-1 font-display text-lg font-medium leading-relaxed text-balance text-[#F5F2EB] transition-all motion-reduce:transition-none sm:text-xl lg:text-2xl',
                    isActive
                      ? 'translate-y-0 opacity-100 delay-200 duration-500 ease-out'
                      : 'pointer-events-none -translate-y-1 select-none opacity-0 delay-0 duration-200 ease-in',
                  )}
                >
                  {content.intro.beats[index]}
                </p>
              );
            })}
          </div>

          {/* Quiet 5-beat cadence indicator */}
          <div aria-hidden="true" className="mt-4 flex items-center gap-2">
            {BEAT_INDICES.map((index) => (
              <span
                key={index}
                className={cn(
                  'h-[2px] rounded-full transition-all duration-500 ease-out motion-reduce:transition-none',
                  index === clampedBeatIndex
                    ? 'w-8 bg-[var(--evo-accent-primary)]'
                    : index < clampedBeatIndex
                      ? 'w-4 bg-[#F5F2EB]/60'
                      : 'w-4 bg-[#F5F2EB]/22',
                )}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  // OUTRO: Closing poetic quote & actions anchored cleanly below the glowing orbital night Earth
  return (
    <div className="museum-cosmic-hud pointer-events-none fixed inset-0 z-20 flex flex-col justify-end">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 -z-10 h-[56dvh] bg-gradient-to-t from-[#05070A] via-[#05070A]/78 to-transparent"
      />

      <section
        aria-label={t('museum.lobby.humanCardTitle')}
        className="museum-caption-fade-in pointer-events-auto mx-auto flex w-full max-w-2xl flex-col items-center px-5 pt-6 pb-[max(1.75rem,calc(1.25rem+env(safe-area-inset-bottom)))] text-center sm:px-8 sm:pb-10"
      >
        <p className="font-display text-xl font-medium leading-relaxed text-balance text-[#F5F2EB] drop-shadow-[0_2px_16px_rgba(5,7,10,0.9)] sm:text-2xl lg:text-[1.7rem] lg:leading-[1.4]">
          “{content.outro.message}”
        </p>

        <div className="mt-7 flex w-full max-w-md flex-col items-center justify-center gap-3 sm:mt-8 sm:w-auto sm:max-w-none sm:flex-row">
          <button
            type="button"
            onClick={(event) => onOpenMap(event.currentTarget)}
            className="museum-cta inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[#05070A] sm:w-auto"
          >
            <MapIcon className="size-4 shrink-0" aria-hidden="true" />
            <span>{t('museum.outro.viewMap')}</span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            className="museum-control inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-medium text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[#05070A] sm:w-auto"
          >
            <RotateCcw className="size-4 shrink-0" aria-hidden="true" />
            <span>{t('museum.outro.restart')}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onPrevStage}
          className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-xs font-medium text-[var(--evo-text-muted)] transition-colors hover:text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
        >
          <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{t('museum.outro.backToExhibit', { index: lastStageIndexLabel })}</span>
        </button>
      </section>
    </div>
  );
}
