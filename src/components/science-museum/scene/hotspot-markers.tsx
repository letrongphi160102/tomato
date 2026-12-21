'use client';

import * as React from 'react';
import { Check } from 'lucide-react';

import { useT } from '@/lib/i18n/locale-context';
import type { MuseumSceneBridge } from '@/lib/science-museum/render/scene-registry';
import type {
  HotspotCategory,
  MuseumPhase,
  StageContent,
  StageDefinition,
} from '@/lib/science-museum/types';
import { cn } from '@/lib/utils';

export interface HotspotMarkersProps {
  readonly sceneBridge: MuseumSceneBridge;
  readonly stage: StageDefinition;
  readonly stageContent: StageContent;
  readonly phase: MuseumPhase;
  readonly activeHotspotId: string | null;
  readonly discoveredHotspotIds: readonly string[];
  readonly onSelectHotspot: (hotspotId: string, triggerElement: HTMLElement | null) => void;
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
 * Pure DOM semantic accessible `<button>` overlay synchronized imperatively by
 * `HotspotProjectionBridge` (kept 100% free of Three.js / R3F imports so non-WebGL
 * clients never download 3D chunks).
 * Guarantees >= 44x44px touch hit boxes, category accent styling, discovered check indicators,
 * full-width Desktop hover/focus callouts with `hoverTeaser`, and Tab/Enter keyboard accessibility.
 */
export function HotspotMarkers({
  sceneBridge,
  stage,
  stageContent,
  phase,
  activeHotspotId,
  discoveredHotspotIds,
  onSelectHotspot,
}: HotspotMarkersProps) {
  const t = useT();
  const discoveredSet = React.useMemo(() => new Set(discoveredHotspotIds), [discoveredHotspotIds]);
  const isInspectingHotspot = phase === 'HOTSPOT_INSPECT';

  React.useEffect(() => {
    const markerElements = sceneBridge.markerElements;
    const validIds = new Set(stage.hotspots.map((hotspot) => hotspot.id));
    for (const existingId of Array.from(markerElements.keys())) {
      if (!validIds.has(existingId)) {
        markerElements.delete(existingId);
      }
    }
  }, [sceneBridge, stage]);

  if (phase !== 'SLIDE_BROWSING' && phase !== 'HOTSPOT_INSPECT') {
    return null;
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {stage.hotspots.map((hotspot) => {
        const hotspotContent = stageContent.hotspots[hotspot.id];
        if (!hotspotContent) {
          return null;
        }

        const accentVar = getCategoryAccentVar(hotspot.category);
        const textAccentVar = getCategoryTextVar(hotspot.category);
        const isDiscovered = discoveredSet.has(hotspot.id);
        const isActive = isInspectingHotspot && activeHotspotId === hotspot.id;
        const isDimmedSibling = isInspectingHotspot && !isActive;

        return (
          <button
            key={`${stage.id}:${hotspot.id}`}
            ref={(el) => {
              if (el) {
                sceneBridge.markerElements.set(hotspot.id, el);
              } else {
                sceneBridge.markerElements.delete(hotspot.id);
              }
            }}
            type="button"
            data-hotspot-id={hotspot.id}
            data-align="right"
            aria-label={t('museum.aria.hotspotMarker', { title: hotspotContent.title })}
            aria-pressed={isActive}
            onClick={(event) => onSelectHotspot(hotspot.id, event.currentTarget)}
            style={{
              visibility: 'hidden',
              pointerEvents: 'none',
            }}
            className={cn(
              'group fixed top-0 left-0 -mt-[22px] -ml-[22px] flex size-11 cursor-pointer items-center justify-center rounded-full will-change-transform transition-opacity duration-200 hover:z-20 focus-visible:z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--evo-bg-base)] motion-reduce:transition-none',
              isDimmedSibling && 'opacity-40 hover:opacity-100 focus-visible:opacity-100',
            )}
          >
            {/* Active beacon ring */}
            {isActive ? (
              <span
                aria-hidden="true"
                style={{ borderColor: accentVar }}
                className="museum-pin-beacon pointer-events-none absolute size-8 rounded-full border"
              />
            ) : null}

            {/* Outer archival hairline ring */}
            <span
              aria-hidden="true"
              style={{
                borderColor: accentVar,
                backgroundColor: 'var(--evo-bg-surface)',
              }}
              className={cn(
                'relative flex items-center justify-center rounded-full border backdrop-blur-md transition-transform duration-150 group-hover:scale-110 group-focus-visible:scale-110 motion-reduce:transition-none',
                isActive ? 'size-7 border-[1.5px]' : 'size-6',
              )}
            >
              {isDiscovered ? (
                <span
                  style={{ backgroundColor: accentVar }}
                  className="flex size-3.5 items-center justify-center rounded-full text-[var(--evo-cta-fg)]"
                >
                  <Check className="size-2.5 stroke-[3]" aria-hidden="true" />
                </span>
              ) : (
                <span style={{ backgroundColor: accentVar }} className="size-2 rounded-full" />
              )}
            </span>

            {/* Desktop & Tablet hairline leader line + full-width obsidian glass callout with hoverTeaser */}
            {!isActive ? (
              <span
                aria-hidden="true"
                className={cn(
                  'pointer-events-none absolute top-1/2 hidden -translate-y-1/2 items-center opacity-0 transition-all duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none md:flex',
                  'left-[calc(100%-6px)] flex-row translate-x-1 group-hover:translate-x-0 group-focus-visible:translate-x-0',
                  'group-data-[align=left]:right-[calc(100%-6px)] group-data-[align=left]:left-auto group-data-[align=left]:flex-row-reverse group-data-[align=left]:-translate-x-1 group-data-[align=left]:group-hover:translate-x-0 group-data-[align=left]:group-focus-visible:translate-x-0',
                )}
              >
                <span
                  style={{ backgroundColor: accentVar }}
                  className="h-px w-5 shrink-0 opacity-85"
                />
                <span className="museum-surface museum-cinematic-hud flex w-max min-w-[190px] max-w-[288px] flex-col rounded-xl px-3 py-2.5 text-left whitespace-normal shadow-xl">
                  <span className="flex items-center gap-1.5">
                    <span
                      style={{ backgroundColor: accentVar }}
                      className="size-1.5 shrink-0 rounded-full"
                    />
                    <span
                      style={{ color: textAccentVar }}
                      className="font-mono text-[10px] font-semibold tracking-wider uppercase"
                    >
                      {hotspotContent.roleLabel}
                    </span>
                  </span>
                  <span className="mt-1 text-sm font-semibold leading-snug text-[var(--evo-text-primary)]">
                    {hotspotContent.title}
                  </span>
                  <span className="mt-1 line-clamp-3 text-xs leading-relaxed text-[var(--evo-text-muted)]">
                    {hotspotContent.hoverTeaser}
                  </span>
                </span>
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
