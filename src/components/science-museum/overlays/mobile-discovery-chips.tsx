'use client';

import * as React from 'react';
import { BookOpenText, Check } from 'lucide-react';

import { useT } from '@/lib/i18n/locale-context';
import type { HotspotCategory, StageContent, StageDefinition } from '@/lib/science-museum/types';
import { cn } from '@/lib/utils';

export interface MobileDiscoveryChipsProps {
  readonly stage: StageDefinition;
  readonly stageContent: StageContent;
  readonly discoveredHotspotIds: readonly string[];
  readonly compact?: boolean;
  readonly dossierTriggerRef?: React.RefObject<HTMLButtonElement | null>;
  readonly onOpenDossier: (triggerElement: HTMLElement | null) => void;
  readonly onOpenHotspot: (hotspotId: string, triggerElement: HTMLElement | null) => void;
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

/**
 * Mobile horizontal scrollable chip strip (`[Main Specimen]` + stage hotspots) paired with an
 * explicit *"Explore the record"* CTA button (`min-h-11`).
 * Marked `data-museum-scrollable="true"` + `touch-pan-x` so horizontal swiping never triggers
 * vertical stage navigation.
 */
export function MobileDiscoveryChips({
  stage,
  stageContent,
  discoveredHotspotIds,
  compact = false,
  dossierTriggerRef,
  onOpenDossier,
  onOpenHotspot,
}: MobileDiscoveryChipsProps) {
  const t = useT();
  const discoveredSet = React.useMemo(() => new Set(discoveredHotspotIds), [discoveredHotspotIds]);

  return (
    <div className={cn('space-y-2', compact ? 'mt-2' : 'mt-2.5')}>
      <div
        role="region"
        aria-label={t('museum.aria.discoveryChips')}
        data-museum-scrollable="true"
        className="museum-chip-scroll flex items-center gap-1.5 overflow-x-auto touch-pan-x pb-0.5"
      >
        {/* Main specimen dossier chip */}
        <button
          type="button"
          onClick={(event) => onOpenDossier(event.currentTarget)}
          className="museum-control inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
        >
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-[var(--evo-accent-primary)]"
          />
          <span>{t('museum.stage.mainSpecimen')}</span>
        </button>

        {/* Stage hotspot chips */}
        {stage.hotspots.map((hotspot) => {
          const hotspotContent = stageContent.hotspots[hotspot.id];
          if (!hotspotContent) {
            return null;
          }
          const accentVar = getCategoryAccentVar(hotspot.category);
          const isDiscovered = discoveredSet.has(hotspot.id);

          return (
            <button
              key={hotspot.id}
              type="button"
              onClick={(event) => onOpenHotspot(hotspot.id, event.currentTarget)}
              className="museum-control inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-xs font-medium text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
            >
              <span
                aria-hidden="true"
                style={{ backgroundColor: accentVar }}
                className="size-2 shrink-0 rounded-full"
              />
              <span>{hotspotContent.title}</span>
              {isDiscovered ? (
                <Check
                  className="size-3.5 shrink-0 text-[var(--evo-tag-ecology)]"
                  aria-hidden="true"
                />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Explicit "Explore the record" CTA */}
      <button
        ref={dossierTriggerRef}
        type="button"
        onClick={(event) => onOpenDossier(event.currentTarget)}
        className="museum-cta inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-4 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--evo-bg-base)]"
      >
        <BookOpenText className="size-4 shrink-0" aria-hidden="true" />
        <span>{t('museum.stage.exploreDossier')}</span>
      </button>
    </div>
  );
}
