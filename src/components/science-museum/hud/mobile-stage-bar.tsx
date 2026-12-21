'use client';

import type * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { MobileDiscoveryChips } from '@/components/science-museum/overlays/mobile-discovery-chips';
import { useT } from '@/lib/i18n/locale-context';
import type { DeviceOrientation } from '@/lib/science-museum/device/device-profile';
import type { StageContent, StageDefinition } from '@/lib/science-museum/types';
import { cn } from '@/lib/utils';

export interface MobileStageBarProps {
  readonly stage: StageDefinition;
  readonly stageContent: StageContent;
  readonly stageIndex: number;
  readonly totalStages: number;
  readonly orientation: DeviceOrientation;
  readonly discoveredHotspotIds: readonly string[];
  readonly dossierTriggerRef?: React.RefObject<HTMLButtonElement | null>;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly onOpenDossier: (triggerElement: HTMLElement | null) => void;
  readonly onOpenHotspot: (hotspotId: string, triggerElement: HTMLElement | null) => void;
}

/**
 * Mobile exhibit stage bar, discovery chips, and step controls (`>= 44x44px` touch targets).
 * - Portrait: anchored inside the lower 42% safe zone (`env(safe-area-inset-bottom)`),
 *   keeping the upper 58% clear for the 3D diorama and upper-zone hotspot pins.
 * - Landscape: docked in a narrow right column so the 3D diorama frames cleanly in the left 60%.
 */
export function MobileStageBar({
  stage,
  stageContent,
  stageIndex,
  totalStages,
  orientation,
  discoveredHotspotIds,
  dossierTriggerRef,
  onPrev,
  onNext,
  onOpenDossier,
  onOpenHotspot,
}: MobileStageBarProps) {
  const t = useT();
  const isFirst = stageIndex <= 0;
  const totalLabel = String(totalStages).padStart(2, '0');
  const progressPercent = totalStages > 0 ? ((stageIndex + 1) / totalStages) * 100 : 0;

  if (orientation === 'landscape') {
    return (
      <aside
        aria-label={stageContent.speciesName}
        className="pointer-events-none fixed top-[calc(3.75rem+env(safe-area-inset-top))] right-0 bottom-0 z-20 flex w-[40%] max-w-[288px] flex-col justify-center pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-2"
      >
        <div
          data-museum-scrollable="true"
          className="pointer-events-auto museum-surface max-h-full overflow-y-auto overscroll-contain touch-pan-y rounded-2xl p-3"
        >
          <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
            <span className="font-semibold tracking-wider text-[var(--evo-accent-text)]">
              EVO-{stage.indexLabel}
            </span>
            <span className="truncate text-[var(--evo-text-muted)]">{stageContent.timeAgo}</span>
          </div>

          <h1 className="mt-1 line-clamp-1 font-display text-sm font-semibold leading-snug tracking-tight text-[var(--evo-text-primary)]">
            {stageContent.speciesName}
          </h1>
          <p className="line-clamp-1 text-[11px] text-[var(--evo-text-muted)]">
            <em className="italic">{stageContent.scientificName}</em>
          </p>

          <MobileDiscoveryChips
            stage={stage}
            stageContent={stageContent}
            discoveredHotspotIds={discoveredHotspotIds}
            compact={true}
            dossierTriggerRef={dossierTriggerRef}
            onOpenDossier={onOpenDossier}
            onOpenHotspot={onOpenHotspot}
          />

          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--evo-border-hairline)] pt-2">
            <button
              type="button"
              onClick={onPrev}
              disabled={isFirst}
              aria-label={t('museum.stage.prevStage')}
              className={cn(
                'museum-control inline-flex min-h-11 min-w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]',
                isFirst && 'cursor-not-allowed opacity-40',
              )}
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>

            <span className="font-mono text-xs font-semibold tabular-nums text-[var(--evo-text-primary)]">
              {t('museum.stage.progress', {
                current: stage.indexLabel,
                total: totalLabel,
              })}
            </span>

            <button
              type="button"
              onClick={onNext}
              aria-label={t('museum.stage.nextStage')}
              className="museum-control inline-flex min-h-11 min-w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
            >
              <ChevronRight className="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside
      aria-label={stageContent.speciesName}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-3.5 pb-[max(0.85rem,env(safe-area-inset-bottom))]"
    >
      <div className="pointer-events-auto museum-surface mx-auto max-w-md rounded-2xl px-3.5 py-3">
        <div className="flex items-center gap-2 font-mono text-[11px]">
          <span className="shrink-0 font-semibold tracking-wider text-[var(--evo-accent-text)]">
            EVO-{stage.indexLabel}
          </span>
          <span aria-hidden="true" className="h-3 w-px shrink-0 bg-[var(--evo-border-hairline)]" />
          <span className="truncate text-[var(--evo-text-muted)]">{stageContent.timeAgo}</span>
        </div>

        <h1 className="mt-1 line-clamp-1 font-display text-base font-semibold leading-snug tracking-tight text-[var(--evo-text-primary)]">
          {stageContent.speciesName}
        </h1>
        <p className="line-clamp-1 text-xs text-[var(--evo-text-muted)]">
          <em className="italic">{stageContent.scientificName}</em>
        </p>

        {/* Horizontal discovery chips + "Explore the record" CTA */}
        <MobileDiscoveryChips
          stage={stage}
          stageContent={stageContent}
          discoveredHotspotIds={discoveredHotspotIds}
          dossierTriggerRef={dossierTriggerRef}
          onOpenDossier={onOpenDossier}
          onOpenHotspot={onOpenHotspot}
        />

        {/* Hairline progress rail */}
        <div
          aria-hidden="true"
          className="mt-2.5 h-[2px] w-full overflow-hidden rounded-full bg-[var(--evo-border-hairline)]"
        >
          <div
            className="h-full bg-[var(--evo-accent-primary)] transition-all duration-300 motion-reduce:transition-none"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        {/* Navigation controls row (>= 44x44px touch targets) */}
        <div className="mt-2 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onPrev}
            disabled={isFirst}
            aria-label={t('museum.stage.prevStage')}
            className={cn(
              'museum-control inline-flex min-h-11 min-w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]',
              isFirst && 'cursor-not-allowed opacity-40',
            )}
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>

          <span className="font-mono text-xs font-semibold tabular-nums text-[var(--evo-text-primary)]">
            {t('museum.stage.progress', {
              current: stage.indexLabel,
              total: totalLabel,
            })}
          </span>

          <button
            type="button"
            onClick={onNext}
            aria-label={t('museum.stage.nextStage')}
            className="museum-control inline-flex min-h-11 min-w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
          >
            <ChevronRight className="size-5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </aside>
  );
}
