'use client';

import * as React from 'react';
import { AlertCircle, ExternalLink, Loader2, RotateCcw, Volume2, X } from 'lucide-react';

import { useOverlayFocus } from '@/components/science-museum/hooks/use-overlay-focus';
import { useT } from '@/lib/i18n/locale-context';
import {
  creditsManifestSchema,
  type CreditEntry,
  type CreditLicense,
  type CreditsManifest,
} from '@/lib/science-museum/assets/credits-schema';

function getLicenseLabelKey(
  license: CreditLicense,
):
  | 'museum.credits.licenses.cc0'
  | 'museum.credits.licenses.ccBy'
  | 'museum.credits.licenses.publicDomain'
  | 'museum.credits.licenses.ownWork'
  | 'museum.credits.licenses.aiGenerated' {
  switch (license) {
    case 'CC0-1.0':
      return 'museum.credits.licenses.cc0';
    case 'CC-BY-4.0':
      return 'museum.credits.licenses.ccBy';
    case 'PUBLIC-DOMAIN':
      return 'museum.credits.licenses.publicDomain';
    case 'OWN-WORK':
      return 'museum.credits.licenses.ownWork';
    case 'AI-GENERATED':
      return 'museum.credits.licenses.aiGenerated';
  }
}

export interface CreditsDialogProps {
  readonly open: boolean;
  readonly restoreFocusToRef?: React.RefObject<HTMLElement | null>;
  readonly fallbackRestoreRef?: React.RefObject<HTMLElement | null>;
  readonly onClose: () => void;
}

const CREDITS_PUBLIC_URL = '/science-museum/credits.json';

let cachedCreditsManifest: CreditsManifest | null = null;

interface CreditSectionGroup {
  readonly key: 'models' | 'textures' | 'posters';
  readonly headingKey:
    | 'museum.credits.modelsSection'
    | 'museum.credits.texturesSection'
    | 'museum.credits.postersSection';
  readonly entries: readonly CreditEntry[];
}

function groupCreditEntries(entries: readonly CreditEntry[]): readonly CreditSectionGroup[] {
  const models: CreditEntry[] = [];
  const textures: CreditEntry[] = [];
  const posters: CreditEntry[] = [];

  for (const entry of entries) {
    const lower = entry.file.toLowerCase();
    if (lower.includes('/models/') || lower.endsWith('.glb')) {
      models.push(entry);
    } else if (lower.includes('/textures/')) {
      textures.push(entry);
    } else {
      posters.push(entry);
    }
  }

  const sections: CreditSectionGroup[] = [];
  if (models.length > 0) {
    sections.push({ key: 'models', headingKey: 'museum.credits.modelsSection', entries: models });
  }
  if (textures.length > 0) {
    sections.push({
      key: 'textures',
      headingKey: 'museum.credits.texturesSection',
      entries: textures,
    });
  }
  if (posters.length > 0) {
    sections.push({
      key: 'posters',
      headingKey: 'museum.credits.postersSection',
      entries: posters,
    });
  }
  return sections;
}

/**
 * Accessible archival attribution & licensing modal (`role="dialog"`, focus trap, `Escape`,
 * focus restoration, safe-area insets) backed by Zod-validated `/science-museum/credits.json`.
 */
export function CreditsDialog({
  open,
  restoreFocusToRef,
  fallbackRestoreRef,
  onClose,
}: CreditsDialogProps) {
  const t = useT();
  const titleId = React.useId();
  const descriptionId = React.useId();
  const modalRef = React.useRef<HTMLElement | null>(null);

  const [manifest, setManifest] = React.useState<CreditsManifest | null>(
    () => cachedCreditsManifest,
  );
  const [hasError, setHasError] = React.useState(false);
  const [reloadNonce, setReloadNonce] = React.useState(0);

  useOverlayFocus({
    containerRef: modalRef,
    open,
    onEscape: onClose,
    restoreFocusToRef,
    fallbackRestoreRef,
  });

  React.useEffect(() => {
    if (!open || cachedCreditsManifest !== null) {
      return undefined;
    }

    let cancelled = false;
    const controller = new AbortController();

    fetch(CREDITS_PUBLIC_URL, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const rawJson: unknown = await response.json();
        const parsed = creditsManifestSchema.safeParse(rawJson);
        if (!parsed.success) {
          throw new Error('Invalid credits manifest');
        }
        return parsed.data;
      })
      .then((validated) => {
        if (!cancelled) {
          cachedCreditsManifest = validated;
          setManifest(validated);
          setHasError(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHasError(true);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [open, reloadNonce]);

  const sections = React.useMemo(
    () => (manifest ? groupCreditEntries(manifest.entries) : []),
    [manifest],
  );

  if (!open) {
    return null;
  }

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="museum-dossier-scrim pointer-events-auto fixed inset-0 z-40"
      />

      <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-5 lg:p-8">
        <section
          ref={modalRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={descriptionId}
          tabIndex={-1}
          className="museum-surface pointer-events-auto flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl shadow-2xl outline-none"
        >
          <span
            aria-hidden="true"
            className="h-[2px] w-full shrink-0 bg-[var(--evo-accent-primary)]"
          />

          <header className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--evo-border-hairline)] px-5 py-4 sm:px-6 sm:py-5">
            <div className="min-w-0 space-y-1.5">
              <h2
                id={titleId}
                className="font-display text-xl font-semibold tracking-tight text-[var(--evo-text-primary)] sm:text-2xl"
              >
                {t('museum.credits.heading')}
              </h2>
              <p
                id={descriptionId}
                className="max-w-[64ch] text-sm leading-relaxed text-[var(--evo-text-muted)]"
              >
                {t('museum.credits.subtitle')}
              </p>
            </div>

            <button
              type="button"
              data-autofocus="true"
              onClick={onClose}
              aria-label={t('museum.common.close')}
              className="museum-control inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </header>

          <div
            data-museum-scrollable="true"
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y px-5 py-5 sm:px-6"
          >
            {manifest === null && !hasError ? (
              <div
                role="status"
                aria-live="polite"
                className="flex flex-col items-center justify-center gap-3 py-12 text-center"
              >
                <Loader2
                  className="size-5 animate-spin text-[var(--evo-accent-text)] motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <p className="text-sm text-[var(--evo-text-muted)]">
                  {t('museum.credits.loading')}
                </p>
              </div>
            ) : manifest === null && hasError ? (
              <div
                role="alert"
                className="flex flex-col items-center justify-center gap-4 py-10 text-center"
              >
                <AlertCircle
                  className="size-6 text-[var(--evo-tag-hazard-text)]"
                  aria-hidden="true"
                />
                <p className="max-w-md text-sm leading-relaxed text-[var(--evo-text-primary)]">
                  {t('museum.credits.loadError')}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setHasError(false);
                    setReloadNonce((n) => n + 1);
                  }}
                  className="museum-cta inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
                >
                  <RotateCcw className="size-4 shrink-0" aria-hidden="true" />
                  <span>{t('museum.credits.retry')}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-8">
                {sections.map((section) => (
                  <section
                    key={section.key}
                    aria-labelledby={`credits-section-${section.key}`}
                    className="space-y-3"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--evo-border-hairline)] pb-2">
                      <h3
                        id={`credits-section-${section.key}`}
                        className="font-display text-base font-semibold tracking-tight text-[var(--evo-text-primary)]"
                      >
                        {t(section.headingKey)}
                      </h3>
                      <span className="font-mono text-xs tabular-nums text-[var(--evo-text-muted)]">
                        {t('museum.credits.entryCount', { count: section.entries.length })}
                      </span>
                    </div>

                    <ul className="divide-y divide-[var(--evo-border-hairline)]">
                      {section.entries.map((entry) => (
                        <li key={entry.file} className="space-y-1.5 py-3.5 first:pt-1 last:pb-0">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <p className="text-sm font-semibold leading-snug text-[var(--evo-text-primary)]">
                              {entry.title}
                            </p>
                            <span className="inline-flex shrink-0 items-center rounded-full border border-[var(--evo-border-hairline)] bg-[var(--evo-bg-base)]/70 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--evo-accent-text)]">
                              {t('museum.credits.license')}: {t(getLicenseLabelKey(entry.license))}
                            </span>
                          </div>

                          <p className="text-xs leading-relaxed text-[var(--evo-text-muted)]">
                            <span className="font-medium text-[var(--evo-text-primary)]">
                              {t('museum.credits.authorLabel')}:
                            </span>{' '}
                            {entry.author}
                          </p>

                          {entry.sourceUrl ? (
                            <div className="pt-0.5">
                              <a
                                href={entry.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg py-1 text-xs font-semibold text-[var(--evo-accent-text)] underline decoration-[var(--evo-accent-primary)]/45 underline-offset-4 transition-colors hover:decoration-[var(--evo-accent-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
                              >
                                <span>{t('museum.credits.sourceLink')}</span>
                                <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                              </a>
                            </div>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}

                <div className="flex items-start gap-2.5 rounded-xl border border-[var(--evo-border-hairline)] bg-[var(--evo-bg-base)]/60 p-4 text-xs leading-relaxed text-[var(--evo-text-muted)]">
                  <Volume2
                    className="mt-0.5 size-4 shrink-0 text-[var(--evo-accent-text)]"
                    aria-hidden="true"
                  />
                  <p>{t('museum.credits.audioNote')}</p>
                </div>
              </div>
            )}
          </div>

          <footer className="shrink-0 border-t border-[var(--evo-border-hairline)] px-5 py-3.5 sm:px-6">
            <button
              type="button"
              onClick={onClose}
              className="museum-control inline-flex min-h-11 w-full items-center justify-center rounded-xl px-4 text-xs font-semibold text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] sm:w-auto sm:px-6"
            >
              {t('museum.common.close')}
            </button>
          </footer>
        </section>
      </div>
    </>
  );
}
