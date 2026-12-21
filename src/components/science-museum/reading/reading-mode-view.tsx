'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  Info,
  Landmark,
  List,
  Map as MapIcon,
  Moon,
  RotateCcw,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';

import {
  MuseumTooltip,
  MuseumTooltipProvider,
} from '@/components/science-museum/hud/museum-tooltip';
import { useDisplayPreferences } from '@/components/settings/display-preferences-context';
import type { Locale } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/locale-context';
import type {
  ChapterId,
  ExhibitContent,
  HotspotCategory,
  ReadingModeReason,
  StageDefinition,
} from '@/lib/science-museum/types';
import { cn } from '@/lib/utils';

const POSTER_WIDTH = 1600;
const POSTER_HEIGHT = 900;

const LOCALE_OPTIONS: readonly { readonly locale: Locale; readonly shortLabel: string }[] = [
  { locale: 'vi', shortLabel: 'VI' },
  { locale: 'en', shortLabel: 'EN' },
];

interface ChapterGroup {
  readonly chapterId: ChapterId;
  readonly chapterName: string;
  readonly stages: readonly StageDefinition[];
}

export interface ReadingModeViewProps {
  readonly stages: readonly StageDefinition[];
  readonly content: ExhibitContent;
  readonly visitedStageIds: readonly string[];
  readonly discoveredHotspotIds: readonly string[];
  readonly readingModeReason: ReadingModeReason;
  readonly audioEnabled?: boolean;
  readonly mapOpen?: boolean;
  readonly creditsOpen?: boolean;
  readonly onToggleAudio?: () => void;
  readonly onOpenMap?: (triggerElement: HTMLElement | null) => void;
  readonly onOpenCredits?: (triggerElement: HTMLElement | null) => void;
  readonly onDiscoverHotspot: (stageId: string, hotspotId: string) => void;
  readonly onVisitStage?: (stageId: string) => void;
  readonly onRetry3d?: () => void;
}

function getCategoryAccentVar(category: HotspotCategory): string {
  switch (category) {
    case 'ecology':
      return 'var(--evo-tag-ecology)';
    case 'hazard':
      return 'var(--evo-tag-hazard)';
    case 'intellect':
      return 'var(--evo-tag-intellect)';
  }
}

function getCategoryTextVar(category: HotspotCategory): string {
  switch (category) {
    case 'ecology':
      return 'var(--evo-tag-ecology-text)';
    case 'hazard':
      return 'var(--evo-tag-hazard-text)';
    case 'intellect':
      return 'var(--evo-tag-intellect-text)';
  }
}

function groupStagesByChapter(
  stages: readonly StageDefinition[],
  content: ExhibitContent,
): readonly ChapterGroup[] {
  const groups: {
    chapterId: ChapterId;
    chapterName: string;
    stages: StageDefinition[];
  }[] = [];

  for (const stage of stages) {
    const stageContent = content.stages[stage.id];
    const lastGroup = groups[groups.length - 1];
    if (lastGroup && lastGroup.chapterId === stage.chapterId) {
      lastGroup.stages.push(stage);
    } else {
      groups.push({
        chapterId: stage.chapterId,
        chapterName: stageContent?.chapterName ?? stage.chapterId,
        stages: [stage],
      });
    }
  }

  return groups;
}

export function ReadingModeView({
  stages,
  content,
  visitedStageIds,
  discoveredHotspotIds,
  readingModeReason,
  audioEnabled = false,
  mapOpen = false,
  creditsOpen = false,
  onToggleAudio,
  onOpenMap,
  onOpenCredits,
  onDiscoverHotspot,
  onVisitStage,
  onRetry3d,
}: ReadingModeViewProps) {
  const { resolvedTheme, setThemeMode } = useDisplayPreferences();
  const { locale, setLocale, isSwitchingLocale, t } = useI18n();
  const [mobileTocOpen, setMobileTocOpen] = React.useState(false);

  const isDark = resolvedTheme === 'dark';
  const themeActionLabel = isDark ? t('museum.nav.themeToLight') : t('museum.nav.themeToDark');
  const themeTargetShortLabel = isDark ? t('museum.nav.themeLight') : t('museum.nav.themeDark');
  const audioLabel = audioEnabled ? t('museum.nav.soundOff') : t('museum.nav.soundOn');

  const visitedSet = React.useMemo(() => new Set(visitedStageIds), [visitedStageIds]);
  const discoveredSet = React.useMemo(() => new Set(discoveredHotspotIds), [discoveredHotspotIds]);

  const chapterGroups = React.useMemo(
    () => groupStagesByChapter(stages, content),
    [stages, content],
  );

  const handleToggleTheme = () => {
    setThemeMode(isDark ? 'light' : 'dark');
  };

  const handleTocLinkClick = (stageId: string) => {
    setMobileTocOpen(false);
    onVisitStage?.(stageId);
  };

  const showNoticeBanner =
    readingModeReason === 'unsupported' || readingModeReason === 'context-lost';

  return (
    <MuseumTooltipProvider>
      <div className="museum-wall-backdrop min-h-dvh">
        <header className="sticky top-0 z-30 border-b border-[var(--evo-border-hairline)] bg-[var(--evo-bg-surface)] pt-[env(safe-area-inset-top)] backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 px-4 py-3 sm:px-8">
            <div className="flex flex-wrap items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Full document navigation leaves the /science_museum/** scoped CSP boundary cleanly. */}
              <a
                href="/"
                className="museum-control inline-flex min-h-11 items-center gap-2 rounded-full px-3.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--evo-bg-base)] sm:px-4"
              >
                <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{t('museum.nav.backToTomato')}</span>
                <span className="sm:hidden">Tomato</span>
              </a>

              <Link
                href="/science_museum"
                className="museum-control inline-flex min-h-11 items-center gap-2 rounded-full px-3.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--evo-bg-base)] sm:px-4"
              >
                <Landmark className="size-4 shrink-0" aria-hidden="true" />
                <span>{t('museum.nav.backToLobby')}</span>
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onOpenMap ? (
                <button
                  type="button"
                  aria-pressed={mapOpen}
                  aria-label={t('museum.nav.map')}
                  onClick={(event) => onOpenMap(event.currentTarget)}
                  className="museum-control inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--evo-bg-base)]"
                >
                  <MapIcon
                    className="size-4 shrink-0 text-[var(--evo-accent-primary)]"
                    aria-hidden="true"
                  />
                  <span className="hidden md:inline">{t('museum.nav.map')}</span>
                </button>
              ) : null}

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
                  <span className="hidden md:inline">{themeTargetShortLabel}</span>
                </button>
              </MuseumTooltip>

              {onToggleAudio ? (
                <MuseumTooltip label={audioLabel} variant="archival">
                  <button
                    type="button"
                    onClick={onToggleAudio}
                    aria-pressed={audioEnabled}
                    aria-label={audioLabel}
                    className={cn(
                      'museum-control inline-flex min-h-11 min-w-11 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--evo-bg-base)]',
                      audioEnabled
                        ? 'text-[var(--evo-accent-primary)]'
                        : 'text-[var(--evo-text-muted)]',
                    )}
                  >
                    {audioEnabled ? (
                      <Volume2 className="size-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <VolumeX className="size-4 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                </MuseumTooltip>
              ) : null}
            </div>
          </div>
        </header>

        {showNoticeBanner ? (
          <div
            role="status"
            aria-live="polite"
            className="border-b border-[var(--evo-border-hairline)] bg-[var(--evo-bg-surface)]"
          >
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-[var(--evo-text-primary)] sm:px-8">
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  className="mt-0.5 size-4 shrink-0 text-[var(--evo-tag-hazard)]"
                  aria-hidden="true"
                />
                <p className="leading-relaxed">
                  {readingModeReason === 'context-lost'
                    ? t('museum.fallback.contextLost')
                    : t('museum.fallback.unsupported')}
                </p>
              </div>

              {readingModeReason === 'context-lost' && onRetry3d ? (
                <button
                  type="button"
                  onClick={onRetry3d}
                  className="museum-control inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
                >
                  <RotateCcw className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{t('museum.fallback.retry3d')}</span>
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="mx-auto max-w-6xl px-4 pt-8 pb-[calc(4rem+env(safe-area-inset-bottom))] sm:px-8 sm:pt-10">
          <div className="border-b border-[var(--evo-border-hairline)] pb-6 sm:pb-8">
            <p className="font-mono text-xs font-medium text-[var(--evo-accent-text)]">
              {t('museum.reading.editionLabel')}
            </p>
            <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[var(--evo-text-primary)] sm:text-4xl lg:text-[2.75rem]">
              {t('museum.lobby.humanCardTitle')}
            </h1>
            <p className="mt-2.5 max-w-[68ch] text-base leading-relaxed text-[var(--evo-text-muted)] sm:text-lg">
              {t('museum.lobby.humanCardDescription')}
            </p>
          </div>

          <div className="mt-8 lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start lg:gap-12">
            <nav
              aria-label={t('museum.reading.tableOfContents')}
              className="mb-10 lg:sticky lg:top-24 lg:mb-0 lg:max-h-[calc(100dvh-7.5rem)] lg:overflow-y-auto lg:pr-2"
            >
              {/* Mobile & tablet collapsible contents */}
              <details
                open={mobileTocOpen}
                onToggle={(event) => {
                  setMobileTocOpen(event.currentTarget.open);
                }}
                className="museum-surface rounded-2xl lg:hidden"
              >
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] [&::-webkit-details-marker]:hidden">
                  <span className="inline-flex items-center gap-2.5">
                    <List
                      className="size-4 shrink-0 text-[var(--evo-accent-primary)]"
                      aria-hidden="true"
                    />
                    <span>{t('museum.reading.tableOfContents')}</span>
                  </span>
                  <ChevronDown
                    className={cn(
                      'size-4 shrink-0 text-[var(--evo-text-muted)] transition-transform duration-150 motion-reduce:transition-none',
                      mobileTocOpen && 'rotate-180',
                    )}
                    aria-hidden="true"
                  />
                </summary>
                <div className="border-t border-[var(--evo-border-hairline)] px-4 py-4">
                  <ol className="space-y-5">
                    {chapterGroups.map((group) => (
                      <li key={group.chapterId}>
                        <p className="mb-2 text-xs font-semibold text-[var(--evo-text-muted)]">
                          {group.chapterName}
                        </p>
                        <ul className="space-y-1 border-l border-[var(--evo-border-hairline)] pl-3">
                          {group.stages.map((stage) => {
                            const stageContent = content.stages[stage.id];
                            const isVisited = visitedSet.has(stage.id);
                            return (
                              <li key={stage.id}>
                                <a
                                  href={`#${stage.id}`}
                                  onClick={() => handleTocLinkClick(stage.id)}
                                  className="flex min-h-11 items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm text-[var(--evo-text-primary)] transition-colors hover:bg-[var(--evo-bg-base)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
                                >
                                  <span className="font-mono text-xs text-[var(--evo-accent-text)]">
                                    {stage.indexLabel}
                                  </span>
                                  <span className="flex-1 leading-snug">
                                    {stageContent?.speciesName ?? stage.id}
                                  </span>
                                  {isVisited ? (
                                    <span
                                      aria-hidden="true"
                                      className="size-1.5 shrink-0 rounded-full bg-[var(--evo-tag-ecology)]"
                                    />
                                  ) : null}
                                </a>
                              </li>
                            );
                          })}
                        </ul>
                      </li>
                    ))}
                  </ol>
                </div>
              </details>

              {/* Desktop sticky monograph contents */}
              <div className="hidden lg:block">
                <p className="font-mono text-xs font-semibold text-[var(--evo-text-muted)]">
                  {t('museum.reading.tableOfContents')}
                </p>
                <ol className="mt-4 space-y-6">
                  {chapterGroups.map((group) => (
                    <li key={group.chapterId}>
                      <p className="mb-2.5 text-xs font-semibold leading-snug text-[var(--evo-text-primary)]">
                        {group.chapterName}
                      </p>
                      <ul className="space-y-0.5 border-l border-[var(--evo-border-hairline)] pl-3">
                        {group.stages.map((stage) => {
                          const stageContent = content.stages[stage.id];
                          const isVisited = visitedSet.has(stage.id);
                          return (
                            <li key={stage.id}>
                              <a
                                href={`#${stage.id}`}
                                onClick={() => handleTocLinkClick(stage.id)}
                                className="group flex items-baseline gap-2.5 rounded-md px-2 py-1.5 text-sm text-[var(--evo-text-muted)] transition-colors hover:bg-[var(--evo-bg-surface)] hover:text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
                              >
                                <span className="font-mono text-[11px] font-medium text-[var(--evo-accent-text)]">
                                  {stage.indexLabel}
                                </span>
                                <span className="flex-1 leading-snug">
                                  {stageContent?.speciesName ?? stage.id}
                                </span>
                                {isVisited ? (
                                  <span
                                    aria-hidden="true"
                                    className="size-1.5 shrink-0 self-center rounded-full bg-[var(--evo-tag-ecology)]"
                                  />
                                ) : null}
                              </a>
                            </li>
                          );
                        })}
                      </ul>
                    </li>
                  ))}
                </ol>
              </div>
            </nav>

            <main className="min-w-0 space-y-16 sm:space-y-20">
              {chapterGroups.map((group, groupIndex) => (
                <section
                  key={group.chapterId}
                  aria-labelledby={`chapter-${group.chapterId}`}
                  className={cn(
                    'space-y-14 sm:space-y-16',
                    groupIndex > 0 && 'border-t border-[var(--evo-border-hairline)] pt-12 sm:pt-14',
                  )}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--evo-border-hairline)] pb-4">
                    <h2
                      id={`chapter-${group.chapterId}`}
                      className="font-display text-xl font-semibold tracking-tight text-[var(--evo-text-primary)] sm:text-2xl"
                    >
                      {group.chapterName}
                    </h2>
                    <span className="font-mono text-xs text-[var(--evo-text-muted)]">
                      {t('museum.reading.chapterCount', { count: group.stages.length })}
                    </span>
                  </div>

                  {group.stages.map((stage) => {
                    const stageContent = content.stages[stage.id];
                    if (!stageContent) {
                      return null;
                    }

                    const specimenCode = `EVO-${stage.indexLabel}`;
                    const isFirstExhibit = stage.indexLabel === '01';
                    const stageDiscoveredCount = stage.hotspots.reduce(
                      (count, hotspot) => count + (discoveredSet.has(hotspot.id) ? 1 : 0),
                      0,
                    );

                    return (
                      <article
                        key={stage.id}
                        id={stage.id}
                        aria-labelledby={`heading-${stage.id}`}
                        className="scroll-mt-24 space-y-6 border-b border-[var(--evo-border-hairline)] pb-14 last:border-b-0 last:pb-0 sm:space-y-7 sm:pb-16"
                      >
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 font-mono text-xs">
                            <span className="inline-flex items-center rounded-md border border-[var(--evo-border-hairline)] bg-[var(--evo-bg-surface)] px-2.5 py-1 font-semibold text-[var(--evo-accent-text)]">
                              {specimenCode}
                            </span>
                            <span className="text-[var(--evo-text-muted)]">
                              {stageContent.eraName}
                            </span>
                            <span
                              aria-hidden="true"
                              className="h-3 w-px bg-[var(--evo-border-hairline)]"
                            />
                            <span className="text-[var(--evo-text-primary)]">
                              {stageContent.timeAgo}
                            </span>
                          </div>

                          <h3
                            id={`heading-${stage.id}`}
                            className="font-display text-2xl font-semibold tracking-tight text-[var(--evo-text-primary)] sm:text-3xl"
                          >
                            {stageContent.speciesName}
                          </h3>

                          <p className="text-base text-[var(--evo-text-muted)] sm:text-lg">
                            <em className="italic">{stageContent.scientificName}</em>
                          </p>
                        </div>

                        <figure className="overflow-hidden rounded-2xl border border-[var(--evo-border-hairline)] bg-[var(--evo-bg-surface)]">
                          {stage.posterPath !== null ? (
                            <div className="relative aspect-16/9 w-full bg-[var(--evo-bg-base)]">
                              <Image
                                src={stage.posterPath}
                                alt={t('museum.reading.posterAlt', {
                                  index: stage.indexLabel,
                                  species: stageContent.speciesName,
                                })}
                                width={POSTER_WIDTH}
                                height={POSTER_HEIGHT}
                                preload={isFirstExhibit}
                                unoptimized
                                className="h-full w-full object-cover"
                              />
                            </div>
                          ) : (
                            <div className="flex aspect-16/9 w-full flex-col items-center justify-center gap-2 bg-[var(--evo-bg-base)] p-8 text-center">
                              <span className="font-mono text-xs font-semibold tracking-widest text-[var(--evo-accent-text)]">
                                {specimenCode}
                              </span>
                              <p className="font-display text-2xl font-semibold tracking-tight text-[var(--evo-text-muted)]">
                                {stageContent.watermarkText}
                              </p>
                              <p className="text-xs text-[var(--evo-text-muted)]">
                                {t('museum.reading.posterUnavailable', { code: specimenCode })}
                              </p>
                            </div>
                          )}
                        </figure>

                        <dl className="grid grid-cols-1 divide-y divide-[var(--evo-border-hairline)] rounded-xl border border-[var(--evo-border-hairline)] bg-[var(--evo-bg-surface)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                          {stageContent.telemetry.map((entry) => (
                            <div key={entry.label} className="space-y-1 px-4 py-3.5">
                              <dt className="font-mono text-[11px] font-medium tracking-wide text-[var(--evo-text-muted)]">
                                {entry.label}
                              </dt>
                              <dd className="text-sm font-medium leading-snug text-[var(--evo-text-primary)]">
                                {entry.value}
                              </dd>
                            </div>
                          ))}
                        </dl>

                        <div className="space-y-6">
                          <div className="space-y-1.5">
                            <p className="font-mono text-xs font-medium text-[var(--evo-text-muted)]">
                              {t('museum.dossier.hook')}
                            </p>
                            <blockquote className="max-w-[66ch] border-l-2 border-[var(--evo-accent-primary)] pl-4 font-display text-lg font-medium leading-relaxed text-[var(--evo-text-primary)] sm:text-xl">
                              “{stageContent.dossier.hookSentence}”
                            </blockquote>
                          </div>

                          <div className="space-y-2">
                            <h4 className="font-mono text-xs font-medium text-[var(--evo-text-muted)]">
                              {t('museum.dossier.story')}
                            </h4>
                            <p className="max-w-[68ch] text-base leading-[1.75] text-[var(--evo-text-primary)]">
                              {stageContent.dossier.evolutionStory}
                            </p>
                          </div>

                          <div className="max-w-[68ch] rounded-xl border border-[var(--evo-border-hairline)] bg-[var(--evo-bg-surface)] p-4 sm:p-5">
                            <h4 className="font-mono text-xs font-medium text-[var(--evo-accent-text)]">
                              {t('museum.dossier.legacy')}
                            </h4>
                            <p className="mt-2 text-sm leading-[1.7] text-[var(--evo-text-primary)] sm:text-base">
                              {stageContent.dossier.legacyInYou}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-3 pt-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <h4 className="font-display text-base font-semibold text-[var(--evo-text-primary)]">
                              {t('museum.reading.hotspotsHeading')}
                            </h4>
                            <span className="font-mono text-xs text-[var(--evo-text-muted)]">
                              {stageDiscoveredCount}/{stage.hotspots.length}
                            </span>
                          </div>

                          <div className="space-y-2.5">
                            {stage.hotspots.map((hotspot) => {
                              const hotspotContent = stageContent.hotspots[hotspot.id];
                              if (!hotspotContent) {
                                return null;
                              }
                              const accentVar = getCategoryAccentVar(hotspot.category);
                              const textAccentVar = getCategoryTextVar(hotspot.category);
                              const isDiscovered = discoveredSet.has(hotspot.id);

                              return (
                                <details
                                  key={hotspot.id}
                                  onToggle={(event) => {
                                    if (event.currentTarget.open) {
                                      onDiscoverHotspot(stage.id, hotspot.id);
                                    }
                                  }}
                                  style={{ borderLeftColor: accentVar }}
                                  className="group rounded-xl border border-l-[3px] border-[var(--evo-border-hairline)] bg-[var(--evo-bg-surface)] transition-colors open:border-[var(--evo-border-hairline)]"
                                >
                                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] [&::-webkit-details-marker]:hidden">
                                    <div className="min-w-0 space-y-0.5">
                                      <span
                                        style={{ color: textAccentVar }}
                                        className="block font-mono text-[11px] font-semibold tracking-wide uppercase"
                                      >
                                        {hotspotContent.roleLabel}
                                      </span>
                                      <span className="block text-sm font-semibold leading-snug text-[var(--evo-text-primary)] sm:text-base">
                                        {hotspotContent.title}
                                      </span>
                                    </div>

                                    <div className="flex shrink-0 items-center gap-2">
                                      {isDiscovered ? (
                                        <span
                                          aria-label={t('museum.reading.discoveredTag')}
                                          className="inline-flex items-center gap-1 rounded-full border border-[var(--evo-border-hairline)] bg-[var(--evo-bg-base)] px-2 py-0.5 font-mono text-[11px] text-[var(--evo-tag-ecology-text)]"
                                        >
                                          <Check className="size-3 shrink-0" aria-hidden="true" />
                                          <span className="hidden sm:inline">
                                            {t('museum.reading.discoveredTag')}
                                          </span>
                                        </span>
                                      ) : null}
                                      <ChevronDown
                                        className="size-4 shrink-0 text-[var(--evo-text-muted)] transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
                                        aria-hidden="true"
                                      />
                                    </div>
                                  </summary>

                                  <div className="border-t border-[var(--evo-border-hairline)] px-4 py-3.5">
                                    <p className="max-w-[66ch] text-sm leading-[1.75] text-[var(--evo-text-primary)] sm:text-base">
                                      {hotspotContent.description}
                                    </p>
                                  </div>
                                </details>
                              );
                            })}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </section>
              ))}

              {onOpenMap || onOpenCredits ? (
                <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--evo-border-hairline)] pt-8">
                  <p className="text-xs leading-relaxed text-[var(--evo-text-muted)]">
                    {t('museum.credits.subtitle')}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {onOpenMap ? (
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        aria-expanded={mapOpen}
                        onClick={(event) => onOpenMap(event.currentTarget)}
                        className="museum-control inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-xs font-semibold text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
                      >
                        <MapIcon
                          className="size-4 shrink-0 text-[var(--evo-accent-text)]"
                          aria-hidden="true"
                        />
                        <span>{t('museum.nav.map')}</span>
                      </button>
                    ) : null}

                    {onOpenCredits ? (
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        aria-expanded={creditsOpen}
                        onClick={(event) => onOpenCredits(event.currentTarget)}
                        className="museum-control inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-xs font-semibold text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
                      >
                        <Info
                          className="size-4 shrink-0 text-[var(--evo-accent-text)]"
                          aria-hidden="true"
                        />
                        <span>{t('museum.nav.credits')}</span>
                      </button>
                    ) : null}
                  </div>
                </footer>
              ) : null}
            </main>
          </div>
        </div>
      </div>
    </MuseumTooltipProvider>
  );
}
