'use client';

import * as React from 'react';
import { X } from 'lucide-react';

import { useOverlayFocus } from '@/components/science-museum/hooks/use-overlay-focus';
import { BottomSheet } from '@/components/science-museum/overlays/bottom-sheet';
import { useT } from '@/lib/i18n/locale-context';
import type { DeviceProfile } from '@/lib/science-museum/device/device-profile';
import type { StageContent, StageDefinition } from '@/lib/science-museum/types';

export interface DossierModalProps {
  readonly stage: StageDefinition;
  readonly stageContent: StageContent;
  readonly open: boolean;
  readonly profile: Pick<DeviceProfile, 'kind' | 'orientation' | 'reducedMotion'>;
  readonly restoreFocusToRef?: React.RefObject<HTMLElement | null>;
  readonly fallbackRestoreRef?: React.RefObject<HTMLElement | null>;
  readonly onClose: () => void;
}

/**
 * Deep archival scientific Dossier modal with CSS-only `backdrop-filter: blur(12px)` scrim.
 * - Desktop (`>= 1024px`): right panel `w-[min(520px,42vw)]` with directional blur mask leaving
 *   the close-up specimen clearly framed on the left.
 * - Tablet (`768–1023px`): centered floating dialog (`max-w-[640px] max-h-[80dvh]`) over uniform 12px blur.
 * - Mobile (`< 768px`): `82dvh` swipeable `BottomSheet` over uniform 12px blur.
 */
export function DossierModal({
  stage,
  stageContent,
  open,
  profile,
  restoreFocusToRef,
  fallbackRestoreRef,
  onClose,
}: DossierModalProps) {
  const t = useT();
  const titleId = React.useId();
  const modalRef = React.useRef<HTMLElement | null>(null);

  const isMobile = profile.kind === 'mobile';
  const isDesktop = profile.kind === 'desktop';

  useOverlayFocus({
    containerRef: modalRef,
    open: open && !isMobile,
    onEscape: onClose,
    restoreFocusToRef,
    fallbackRestoreRef,
  });

  if (!open) {
    return null;
  }

  const specimenCode = `EVO-${stage.indexLabel}`;

  const headerContent = (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px]">
        <span className="font-semibold tracking-wider text-[var(--evo-accent-text)]">
          {specimenCode}
        </span>
        <span aria-hidden="true" className="h-3 w-px bg-[var(--evo-border-hairline)]" />
        <span className="text-[var(--evo-text-muted)]">{stageContent.eraName}</span>
        <span aria-hidden="true" className="h-3 w-px bg-[var(--evo-border-hairline)]" />
        <span className="text-[var(--evo-text-primary)]">{stageContent.timeAgo}</span>
      </div>

      <h2
        id={titleId}
        className="font-display text-xl font-semibold leading-snug tracking-tight text-[var(--evo-text-primary)] sm:text-2xl"
      >
        {stageContent.speciesName}
      </h2>

      <p className="text-sm text-[var(--evo-text-muted)]">
        <em className="italic">{stageContent.scientificName}</em>
      </p>
    </div>
  );

  const dossierBody = (
    <div className="space-y-6">
      {/* Structured scientific telemetry pills */}
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {stageContent.telemetry.map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-[var(--evo-border-hairline)] bg-[var(--evo-bg-base)]/55 px-3.5 py-2.5"
          >
            <dt className="font-mono text-[10px] font-medium tracking-wider text-[var(--evo-text-muted)]">
              {item.label}
            </dt>
            <dd className="mt-1 text-xs font-semibold leading-snug text-[var(--evo-text-primary)]">
              {item.value}
            </dd>
          </div>
        ))}
      </dl>

      {/* Hook sentence */}
      <section className="space-y-2">
        <h3 className="font-mono text-[11px] font-medium tracking-wider text-[var(--evo-text-muted)]">
          {t('museum.dossier.hook')}
        </h3>
        <blockquote className="border-l-2 border-[var(--evo-accent-primary)] pl-4 font-display text-base font-medium leading-relaxed text-[var(--evo-text-primary)] sm:text-lg">
          “{stageContent.dossier.hookSentence}”
        </blockquote>
      </section>

      {/* Evolution story */}
      <section className="space-y-2">
        <h3 className="font-mono text-[11px] font-medium tracking-wider text-[var(--evo-text-muted)]">
          {t('museum.dossier.story')}
        </h3>
        <p className="max-w-[60ch] text-sm leading-[1.78] text-[var(--evo-text-primary)] sm:text-[15px]">
          {stageContent.dossier.evolutionStory}
        </p>
      </section>

      {/* Legacy in you */}
      <section className="rounded-xl border border-[var(--evo-border-hairline)] bg-[var(--evo-bg-base)]/55 p-4 sm:p-5">
        <h3 className="font-mono text-[11px] font-semibold tracking-wider text-[var(--evo-accent-text)]">
          {t('museum.dossier.legacy')}
        </h3>
        <p className="mt-2 max-w-[60ch] text-sm leading-[1.72] text-[var(--evo-text-primary)] sm:text-[15px]">
          {stageContent.dossier.legacyInYou}
        </p>
      </section>
    </div>
  );

  if (isMobile) {
    return (
      <BottomSheet
        open={open}
        heightClass="h-[82dvh]"
        ariaLabelledBy={titleId}
        showBackdropBlur={true}
        reducedMotion={profile.reducedMotion}
        onClose={onClose}
        restoreFocusToRef={restoreFocusToRef}
        fallbackRestoreRef={fallbackRestoreRef}
        header={headerContent}
      >
        {dossierBody}
      </BottomSheet>
    );
  }

  if (isDesktop) {
    return (
      <>
        {/* Desktop directional CSS backdrop-filter: blur(12px) scrim (zero WebGL blur) */}
        <div
          aria-hidden="true"
          onClick={onClose}
          className="museum-dossier-scrim-desktop pointer-events-auto fixed inset-0 z-40"
        />

        <section
          ref={modalRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className="museum-surface pointer-events-auto fixed top-0 right-0 bottom-0 z-50 flex w-[min(520px,42vw)] flex-col border-y-0 border-r-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl outline-none"
        >
          <span
            aria-hidden="true"
            className="h-[2px] w-full shrink-0 bg-[var(--evo-accent-primary)]"
          />

          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--evo-border-hairline)] px-6 py-5">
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

          <div
            data-museum-scrollable="true"
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-6"
          >
            {dossierBody}
          </div>

          <div className="shrink-0 border-t border-[var(--evo-border-hairline)] px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              className="museum-control inline-flex min-h-11 w-full items-center justify-center rounded-xl px-4 text-xs font-semibold text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
            >
              {t('museum.stage.backToOverview')}
            </button>
          </div>
        </section>
      </>
    );
  }

  // Tablet (768–1023px): centered floating dialog (`max-w-[640px] max-h-[80dvh]`)
  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="museum-dossier-scrim pointer-events-auto fixed inset-0 z-40"
      />

      <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-6">
        <section
          ref={modalRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className="museum-surface pointer-events-auto flex max-h-[80dvh] w-full max-w-[640px] flex-col overflow-hidden rounded-2xl shadow-2xl outline-none"
        >
          <span
            aria-hidden="true"
            className="h-[2px] w-full shrink-0 bg-[var(--evo-accent-primary)]"
          />

          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--evo-border-hairline)] px-6 py-4">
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

          <div
            data-museum-scrollable="true"
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y px-6 py-5"
          >
            {dossierBody}
          </div>

          <div className="shrink-0 border-t border-[var(--evo-border-hairline)] px-6 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="museum-control inline-flex min-h-11 w-full items-center justify-center rounded-xl px-4 text-xs font-semibold text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
            >
              {t('museum.stage.backToOverview')}
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
