'use client';

import type * as React from 'react';
import { ArrowUpRight } from 'lucide-react';

import { useT } from '@/lib/i18n/locale-context';
import type { StageContent, StageDefinition } from '@/lib/science-museum/types';
import { cn } from '@/lib/utils';

export interface TelemetryHUDProps {
  readonly stage: StageDefinition;
  readonly stageContent: StageContent;
  readonly hidden?: boolean;
  readonly dossierTriggerRef?: React.RefObject<HTMLButtonElement | null>;
  readonly onOpenDossier: (triggerElement: HTMLElement | null) => void;
}

/**
 * Editorial Frameless Overlay anchored cleanly at bottom-left for Desktop and Tablet viewports.
 * Renders crisp light typography with subtle legibility feathering (no opaque box covering the 3D
 * diorama) and smoothly fades out during `HOTSPOT_INSPECT` or `DOSSIER_INSPECT`.
 */
export function TelemetryHUD({
  stage,
  stageContent,
  hidden = false,
  dossierTriggerRef,
  onOpenDossier,
}: TelemetryHUDProps) {
  const t = useT();
  const specimenCode = `EVO-${stage.indexLabel}`;
  const turningPoint = stageContent.telemetry[stageContent.telemetry.length - 1];

  return (
    <aside
      aria-label={stageContent.speciesName}
      aria-hidden={hidden || undefined}
      className={cn(
        'fixed bottom-6 left-6 z-10 w-[min(310px,calc(100vw-8rem))] max-w-[310px] transition-all duration-200 ease-out motion-reduce:transition-none lg:bottom-7 lg:left-7',
        hidden
          ? 'pointer-events-none translate-y-2 opacity-0'
          : 'pointer-events-auto translate-y-0 opacity-100',
      )}
    >
      {/* Feather-soft radial scrim solely behind text (zero borders or opaque boxes) */}
      <div
        aria-hidden="true"
        className="museum-editorial-feather pointer-events-none absolute -inset-x-10 -top-10 -bottom-7 -z-10"
      />

      {/* 1. Monospace specimen code & time ago */}
      <p className="museum-editorial-shadow flex items-center gap-2 font-mono text-[11px] font-semibold tracking-wider text-[var(--evo-accent-text)]">
        <span className="shrink-0">{specimenCode}</span>
        <span aria-hidden="true" className="opacity-55">
          ·
        </span>
        <span className="truncate font-medium">{stageContent.timeAgo}</span>
      </p>

      {/* 2. Species display title & italicized scientific binomial */}
      <h1 className="museum-editorial-shadow mt-1.5 font-display text-2xl font-semibold leading-[1.18] tracking-tight text-[var(--evo-text-primary)]">
        {stageContent.speciesName}
      </h1>
      <p className="museum-editorial-shadow mt-0.5 text-xs text-[var(--evo-text-muted)]">
        <em className="italic">{stageContent.scientificName}</em>
      </p>

      {/* 3. Single concise turning-point highlight (full telemetry table lives inside Dossier Modal) */}
      {turningPoint ? (
        <p className="museum-editorial-shadow mt-2.5 line-clamp-2 text-[13px] leading-relaxed text-[var(--evo-text-primary)]/90">
          <span className="mr-1.5 font-mono text-[10px] font-semibold tracking-wider text-[var(--evo-text-muted)] uppercase">
            {turningPoint.label}:
          </span>
          <span>{turningPoint.value}</span>
        </p>
      ) : null}

      {/* 4. Compact inline pill CTA */}
      <div className="mt-3.5">
        <button
          ref={dossierTriggerRef}
          type="button"
          tabIndex={hidden ? -1 : undefined}
          onClick={(event) => {
            if (!hidden) {
              onOpenDossier(event.currentTarget);
            }
          }}
          className="museum-control inline-flex h-9 w-auto items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold text-[var(--evo-text-primary)] hover:border-[var(--evo-accent-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--evo-bg-base)]"
        >
          <span>{t('museum.stage.exploreDossier')}</span>
          <ArrowUpRight
            className="size-3.5 shrink-0 text-[var(--evo-accent-primary)]"
            aria-hidden="true"
          />
        </button>
      </div>
    </aside>
  );
}
