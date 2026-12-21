'use client';

import * as React from 'react';
import { Check, X } from 'lucide-react';

import { useOverlayFocus } from '@/components/science-museum/hooks/use-overlay-focus';
import { BottomSheet } from '@/components/science-museum/overlays/bottom-sheet';
import { useT } from '@/lib/i18n/locale-context';
import type { DeviceProfile } from '@/lib/science-museum/device/device-profile';
import type { HotspotCategory, StageContent, StageDefinition } from '@/lib/science-museum/types';

export interface HotspotCardProps {
  readonly stage: StageDefinition;
  readonly stageContent: StageContent;
  readonly activeHotspotId: string | null;
  readonly open: boolean;
  readonly profile: Pick<DeviceProfile, 'kind' | 'orientation' | 'reducedMotion'>;
  readonly discoveredHotspotIds: readonly string[];
  readonly restoreFocusToRef?: React.RefObject<HTMLElement | null>;
  readonly fallbackRestoreRef?: React.RefObject<HTMLElement | null>;
  readonly onClose: () => void;
  readonly onPrevHotspot: () => void;
  readonly onNextHotspot: () => void;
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

/**
 * Hotspot inspection knowledge card.
 * - Desktop & Tablet: right-side floating glass panel (`340px`) keeping the 3D scene crisp and
 *   clickable beside it, with Tab focus trapping, Escape dismissal, and ArrowLeft/Right cycling.
 * - Mobile: `45dvh` swipeable `BottomSheet` leaving the upper half clear to admire the focused 3D object.
 */
export function HotspotCard({
  stage,
  stageContent,
  activeHotspotId,
  open,
  profile,
  discoveredHotspotIds,
  restoreFocusToRef,
  fallbackRestoreRef,
  onClose,
  onPrevHotspot,
  onNextHotspot,
}: HotspotCardProps) {
  const t = useT();
  const titleId = React.useId();
  const desktopCardRef = React.useRef<HTMLElement | null>(null);

  const isMobile = profile.kind === 'mobile';
  const activeIndex = activeHotspotId
    ? stage.hotspots.findIndex((item) => item.id === activeHotspotId)
    : -1;
  const activeHotspot = activeIndex >= 0 ? stage.hotspots[activeIndex] : undefined;
  const hotspotContent = activeHotspot ? stageContent.hotspots[activeHotspot.id] : undefined;
  const canCycle = stage.hotspots.length > 1;
  const isRenderable = open && Boolean(activeHotspot && hotspotContent);

  useOverlayFocus({
    containerRef: desktopCardRef,
    open: isRenderable && !isMobile,
    onEscape: onClose,
    onArrowLeft: canCycle ? onPrevHotspot : undefined,
    onArrowRight: canCycle ? onNextHotspot : undefined,
    restoreFocusToRef,
    fallbackRestoreRef,
  });

  if (!isRenderable || !activeHotspot || !hotspotContent) {
    return null;
  }

  const accentVar = getCategoryAccentVar(activeHotspot.category);
  const textAccentVar = getCategoryTextVar(activeHotspot.category);
  const isDiscovered = discoveredHotspotIds.includes(activeHotspot.id);
  const indexCounter = `${String(activeIndex + 1).padStart(2, '0')} / ${String(stage.hotspots.length).padStart(2, '0')}`;

  const headerContent = (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
        <span
          aria-hidden="true"
          style={{ backgroundColor: accentVar }}
          className="size-2 shrink-0 rounded-full"
        />
        <span style={{ color: textAccentVar }} className="font-semibold tracking-wider uppercase">
          {hotspotContent.roleLabel}
        </span>
        <span aria-hidden="true" className="h-3 w-px shrink-0 bg-[var(--evo-border-hairline)]" />
        <span className="tabular-nums text-[var(--evo-text-muted)]">{indexCounter}</span>
      </div>

      <h2
        id={titleId}
        className="font-display text-lg font-semibold leading-snug tracking-tight text-[var(--evo-text-primary)]"
      >
        {hotspotContent.title}
      </h2>
    </div>
  );

  const bodyContent = (
    <div className="space-y-3.5">
      <p className="text-sm leading-[1.72] text-[var(--evo-text-primary)]">
        {hotspotContent.description}
      </p>

      {isDiscovered ? (
        <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--evo-border-hairline)] bg-[var(--evo-bg-base)]/60 px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--evo-tag-ecology-text)]">
          <Check className="size-3 shrink-0" aria-hidden="true" />
          <span>{t('museum.reading.discoveredTag')}</span>
        </div>
      ) : null}
    </div>
  );

  const isMobileLandscape = isMobile && profile.orientation === 'landscape';

  const footerContent = isMobileLandscape ? (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onPrevHotspot}
        disabled={!canCycle}
        className="museum-control inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl px-3.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
      >
        {t('museum.stage.prevHotspot')}
      </button>

      <button
        type="button"
        onClick={onClose}
        className="museum-control inline-flex min-h-11 flex-1 items-center justify-center rounded-xl px-3 text-xs font-semibold text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
      >
        {t('museum.stage.backToOverview')}
      </button>

      <button
        type="button"
        onClick={onNextHotspot}
        disabled={!canCycle}
        className="museum-control inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl px-3.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
      >
        {t('museum.stage.nextHotspot')}
      </button>
    </div>
  ) : (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onPrevHotspot}
          disabled={!canCycle}
          className="museum-control inline-flex min-h-11 items-center justify-center rounded-xl px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
        >
          {t('museum.stage.prevHotspot')}
        </button>

        <button
          type="button"
          onClick={onNextHotspot}
          disabled={!canCycle}
          className="museum-control inline-flex min-h-11 items-center justify-center rounded-xl px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
        >
          {t('museum.stage.nextHotspot')}
        </button>
      </div>

      <button
        type="button"
        onClick={onClose}
        className="museum-control inline-flex min-h-11 w-full items-center justify-center rounded-xl px-4 text-xs font-semibold text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
      >
        {t('museum.stage.backToOverview')}
      </button>
    </div>
  );

  if (isMobile) {
    return (
      <BottomSheet
        open={isRenderable}
        heightClass={profile.orientation === 'landscape' ? 'h-[76dvh]' : 'h-[45dvh]'}
        ariaLabelledBy={titleId}
        showBackdropBlur={false}
        reducedMotion={profile.reducedMotion}
        onClose={onClose}
        onArrowLeft={canCycle ? onPrevHotspot : undefined}
        onArrowRight={canCycle ? onNextHotspot : undefined}
        restoreFocusToRef={restoreFocusToRef}
        fallbackRestoreRef={fallbackRestoreRef}
        header={headerContent}
        footer={footerContent}
      >
        {bodyContent}
      </BottomSheet>
    );
  }

  return (
    <aside
      ref={desktopCardRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      tabIndex={-1}
      className="museum-surface pointer-events-auto fixed top-1/2 right-5 z-30 flex max-h-[calc(100dvh-7.5rem)] w-[340px] -translate-y-1/2 flex-col overflow-hidden rounded-2xl shadow-lg outline-none lg:right-7"
    >
      {/* Top category accent hairline */}
      <span
        aria-hidden="true"
        style={{ backgroundColor: accentVar }}
        className="h-[2px] w-full shrink-0"
      />

      {/* Card header */}
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--evo-border-hairline)] px-5 py-4">
        <div className="min-w-0 flex-1">{headerContent}</div>
        <button
          type="button"
          data-autofocus="true"
          onClick={onClose}
          aria-label={t('museum.common.close')}
          className="museum-control inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      {/* Scroll-isolated description body */}
      <div
        data-museum-scrollable="true"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4"
      >
        {bodyContent}
      </div>

      {/* Prev / Next / Back to overview footer */}
      <div className="shrink-0 border-t border-[var(--evo-border-hairline)] px-5 py-3.5">
        {footerContent}
      </div>
    </aside>
  );
}
