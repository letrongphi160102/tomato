'use client';

import * as React from 'react';
import { ArrowUpRight, Check, GitBranch, X } from 'lucide-react';

import { useOverlayFocus } from '@/components/science-museum/hooks/use-overlay-focus';
import { useT } from '@/lib/i18n/locale-context';
import { HUMAN_MAP_NODES, HUMAN_RELATED_BRANCHES } from '@/lib/science-museum/exhibits/human/map';
import { buildEvolutionTreeLayout } from '@/lib/science-museum/exhibits/human/map-layout';
import type { ExhibitContent, StageDefinition } from '@/lib/science-museum/types';
import { cn } from '@/lib/utils';

export interface EvolutionMapModalProps {
  readonly open: boolean;
  readonly stages: readonly StageDefinition[];
  readonly content: ExhibitContent;
  readonly currentStageIndex: number;
  readonly showCurrentIndicator: boolean;
  readonly visitedStageIds: readonly string[];
  readonly reducedMotion?: boolean;
  readonly restoreFocusToRef?: React.RefObject<HTMLElement | null>;
  readonly onClose: () => void;
  readonly onSelectExhibit: (stageIndex: number) => void;
}

/**
 * Interactive accessible branching Evolution Map dialog (`role="dialog"`, focus trap,
 * `Escape` dismissal, backdrop click, focus restoration, `data-museum-scrollable="true"`).
 *
 * Visually demonstrates that human evolution is a branching bush rather than a linear ladder:
 * - Main trunk + curved side branch for `stage-07-neanderthal` + 5 extinct/sister hominin branches
 *   (`paranthropus`, `heidelbergensis`, `naledi`, `denisovan`, `floresiensis`).
 * - Desktop (`>= 1024px`): 2-column archival modal (scrollable branching SVG tree ~62% left,
 *   pinned inspector detail pane ~38% right).
 * - Mobile / Tablet: vertical scrollable branching tree with inline detail card.
 */
export function EvolutionMapModal(props: EvolutionMapModalProps) {
  if (!props.open) {
    return null;
  }

  return <EvolutionMapDialogContent {...props} />;
}

function EvolutionMapDialogContent({
  open,
  stages,
  content,
  currentStageIndex,
  showCurrentIndicator,
  visitedStageIds,
  reducedMotion = false,
  restoreFocusToRef,
  onClose,
  onSelectExhibit,
}: EvolutionMapModalProps) {
  const t = useT();
  const titleId = React.useId();
  const descriptionId = React.useId();
  const modalRef = React.useRef<HTMLElement | null>(null);
  const mobileDetailRef = React.useRef<HTMLElement | null>(null);

  const [selectedBranchId, setSelectedBranchId] = React.useState<string | null>(null);

  useOverlayFocus({
    containerRef: modalRef,
    open,
    onEscape: onClose,
    restoreFocusToRef,
  });

  const layout = React.useMemo(
    () => buildEvolutionTreeLayout(HUMAN_MAP_NODES, HUMAN_RELATED_BRANCHES),
    [],
  );

  const visitedSet = React.useMemo(() => new Set(visitedStageIds), [visitedStageIds]);
  const stageById = React.useMemo(() => {
    const map = new Map<string, { readonly stage: StageDefinition; readonly index: number }>();
    stages.forEach((stage, index) => {
      map.set(stage.id, { stage, index });
    });
    return map;
  }, [stages]);

  const handleSelectBranch = (branchId: string) => {
    setSelectedBranchId((prev) => (prev === branchId ? null : branchId));
    window.requestAnimationFrame(() => {
      mobileDetailRef.current?.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'nearest',
      });
    });
  };

  const currentStage = stages[currentStageIndex];
  const currentStageId = showCurrentIndicator ? (currentStage?.id ?? null) : null;
  const selectedBranchDef = selectedBranchId
    ? (HUMAN_RELATED_BRANCHES.find((branch) => branch.id === selectedBranchId) ?? null)
    : null;
  const selectedBranchContent = selectedBranchId
    ? (content.map.branches[selectedBranchId] ?? null)
    : null;
  const selectedBranchParentEntry = selectedBranchDef
    ? (stageById.get(selectedBranchDef.branchesFromStageId) ?? null)
    : null;
  const selectedBranchParentContent = selectedBranchParentEntry
    ? content.stages[selectedBranchParentEntry.stage.id]
    : undefined;

  const activeStageOverview = currentStage ? content.stages[currentStage.id] : undefined;

  const branchDetailCard =
    selectedBranchDef && selectedBranchContent ? (
      <article
        aria-label={t('museum.map.branchDetailTitle')}
        className="space-y-4 rounded-2xl border border-[var(--evo-border-hairline)] bg-[var(--evo-bg-base)]/80 p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[var(--evo-tag-intellect-text)]">
              <GitBranch className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{content.map.legendBranch}</span>
            </span>
            <h3 className="font-display text-lg font-semibold leading-snug text-[var(--evo-text-primary)] sm:text-xl">
              {selectedBranchContent.name}
            </h3>
            {selectedBranchContent.scientificName &&
            selectedBranchContent.scientificName !== selectedBranchContent.name ? (
              <p className="text-sm text-[var(--evo-text-muted)]">
                <em className="italic">{selectedBranchContent.scientificName}</em>
              </p>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => setSelectedBranchId(null)}
            aria-label={t('museum.common.close')}
            className="museum-control inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <p className="font-mono text-xs font-medium text-[var(--evo-accent-text)]">
          {selectedBranchContent.periodLabel}
        </p>

        <p className="text-sm leading-[1.75] text-[var(--evo-text-primary)]">
          {selectedBranchContent.summary}
        </p>

        {selectedBranchParentEntry && selectedBranchParentContent ? (
          <div className="border-t border-[var(--evo-border-hairline)] pt-4">
            <p className="font-mono text-[11px] text-[var(--evo-text-muted)]">
              {t('museum.map.branchesFrom', {
                stage: `${selectedBranchParentEntry.stage.indexLabel} · ${selectedBranchParentContent.speciesName}`,
              })}
            </p>
            <button
              type="button"
              onClick={() => onSelectExhibit(selectedBranchParentEntry.index)}
              className="museum-control mt-2.5 inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-xs font-semibold text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
            >
              <span>
                {t('museum.map.jumpToExhibit', {
                  index: selectedBranchParentEntry.stage.indexLabel,
                })}
              </span>
              <ArrowUpRight
                className="size-3.5 shrink-0 text-[var(--evo-accent-primary)]"
                aria-hidden="true"
              />
            </button>
          </div>
        ) : null}
      </article>
    ) : null;

  return (
    <>
      {/* Dimmed CSS-only blur scrim (zero WebGL blur) */}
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
          className="museum-surface pointer-events-auto flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl shadow-2xl outline-none"
        >
          <span
            aria-hidden="true"
            className="h-[2px] w-full shrink-0 bg-[var(--evo-accent-primary)]"
          />

          {/* Modal Header */}
          <header className="shrink-0 border-b border-[var(--evo-border-hairline)] px-4 py-4 sm:px-6 sm:py-5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-2">
                <h2
                  id={titleId}
                  className="font-display text-xl font-semibold tracking-tight text-[var(--evo-text-primary)] sm:text-2xl"
                >
                  {content.map.title}
                </h2>
                <p
                  id={descriptionId}
                  className="max-w-[74ch] text-sm leading-relaxed text-[var(--evo-text-muted)]"
                >
                  {content.map.intro}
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
            </div>

            {/* Accessible shape + color legend */}
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-xs text-[var(--evo-text-muted)]">
              <span className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-3 rounded-full border-2 border-[var(--evo-accent-primary)] bg-[var(--evo-accent-primary)]"
                />
                <span>{content.map.legendExhibit}</span>
              </span>

              <span className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-3 rotate-45 rounded-[2px] border-[1.5px] border-dashed border-[var(--evo-tag-intellect)] bg-[var(--evo-bg-base)]"
                />
                <span>{content.map.legendBranch}</span>
              </span>

              <span className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="inline-flex size-4 items-center justify-center rounded-full border border-[var(--evo-accent-primary)] bg-[var(--evo-accent-primary)]/20"
                >
                  <span className="size-1.5 rounded-full bg-[var(--evo-accent-primary)]" />
                </span>
                <span>{content.map.legendCurrent}</span>
              </span>
            </div>
          </header>

          {/* Main Content: 2-column archival split on Desktop (lg+), stacked on Mobile/Tablet */}
          <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1.58fr)_minmax(290px,1fr)]">
            {/* Scrollable Interactive Phylogenetic SVG Tree */}
            <div
              data-museum-scrollable="true"
              className="min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-3 py-5 sm:px-6 lg:border-r lg:border-[var(--evo-border-hairline)]"
            >
              <div
                role="region"
                aria-label={t('museum.map.treeAria')}
                className="relative mx-auto w-full max-w-[600px]"
                style={{ height: `${layout.viewBoxHeight}px` }}
              >
                {/* Vector phylogenetic trunk, curved Bezier branches, and extinct-branch stubs */}
                <svg
                  viewBox={`0 0 ${layout.viewBoxWidth} ${layout.viewBoxHeight}`}
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-visible"
                >
                  {/* Main evolutionary spine */}
                  <path
                    d={layout.trunkPath}
                    fill="none"
                    stroke="var(--evo-accent-primary)"
                    strokeWidth="2.5"
                    strokeOpacity="0.5"
                    strokeLinecap="round"
                  />

                  {/* Curved solid branch connector for side-branch exhibits (e.g., Neanderthal) */}
                  {layout.exhibitNodes.map((node) =>
                    node.connectorPath ? (
                      <g key={`exhibit-branch-${node.stageId}`}>
                        <path
                          d={node.connectorPath}
                          fill="none"
                          stroke="var(--evo-accent-primary)"
                          strokeWidth="2.25"
                          strokeOpacity="0.72"
                          strokeLinecap="round"
                        />
                        <line
                          x1={node.x}
                          y1={node.y}
                          x2={node.x}
                          y2={node.y + 30}
                          stroke="var(--evo-accent-primary)"
                          strokeWidth="1.5"
                          strokeOpacity="0.32"
                          strokeDasharray="3 4"
                        />
                      </g>
                    ) : null,
                  )}

                  {/* Curved dashed Bezier connectors + gentle fade stubs for the 5 related branches */}
                  {layout.branchNodes.map((branch) => {
                    const isSelected = selectedBranchId === branch.id;
                    return (
                      <g key={`branch-edge-${branch.id}`}>
                        <path
                          d={branch.connectorPath}
                          fill="none"
                          stroke={
                            isSelected ? 'var(--evo-accent-primary)' : 'var(--evo-tag-intellect)'
                          }
                          strokeWidth={isSelected ? '2.4' : '1.75'}
                          strokeOpacity={isSelected ? '0.95' : '0.68'}
                          strokeDasharray="5 4"
                          strokeLinecap="round"
                        />
                        <path
                          d={branch.stubPath}
                          fill="none"
                          stroke="var(--evo-tag-intellect)"
                          strokeWidth="1.5"
                          strokeOpacity="0.32"
                          strokeDasharray="2 4"
                          strokeLinecap="round"
                        />
                      </g>
                    );
                  })}

                  {/* Anchor dots directly on the SVG coordinates */}
                  {layout.exhibitNodes.map((node) => {
                    const isCurrent = currentStageId === node.stageId;
                    return (
                      <g key={`exhibit-dot-${node.stageId}`}>
                        {isCurrent ? (
                          <circle
                            cx={node.x}
                            cy={node.y}
                            r="11"
                            fill="var(--evo-accent-primary)"
                            fillOpacity="0.18"
                            stroke="var(--evo-accent-primary)"
                            strokeWidth="1.5"
                          />
                        ) : null}
                        <circle
                          cx={node.x}
                          cy={node.y}
                          r={isCurrent ? '5.5' : '4.5'}
                          fill="var(--evo-accent-primary)"
                          stroke="var(--evo-bg-base)"
                          strokeWidth="2"
                        />
                      </g>
                    );
                  })}

                  {layout.branchNodes.map((branch) => {
                    const isSelected = selectedBranchId === branch.id;
                    return (
                      <rect
                        key={`branch-dot-${branch.id}`}
                        x={branch.x - 4.5}
                        y={branch.y - 4.5}
                        width="9"
                        height="9"
                        rx="1.5"
                        transform={`rotate(45 ${branch.x} ${branch.y})`}
                        fill={isSelected ? 'var(--evo-accent-primary)' : 'var(--evo-bg-base)'}
                        stroke={
                          isSelected ? 'var(--evo-accent-primary)' : 'var(--evo-tag-intellect)'
                        }
                        strokeWidth="1.8"
                      />
                    );
                  })}
                </svg>

                {/* Semantic interactive buttons for all 11 exhibits */}
                {layout.exhibitNodes.map((node) => {
                  const entry = stageById.get(node.stageId);
                  const stageContent = content.stages[node.stageId];
                  if (!entry || !stageContent) {
                    return null;
                  }

                  const isCurrent = currentStageId === node.stageId;
                  const isVisited = visitedSet.has(node.stageId);
                  const isSideExhibit = node.lane === 'branch';
                  const leftPercent = (node.x / layout.viewBoxWidth) * 100;

                  return (
                    <button
                      key={node.stageId}
                      type="button"
                      onClick={() => onSelectExhibit(entry.index)}
                      aria-current={isCurrent ? 'step' : undefined}
                      aria-label={t('museum.stage.changedAnnouncement', {
                        index: entry.stage.indexLabel,
                        name: stageContent.speciesName,
                      })}
                      style={
                        isSideExhibit
                          ? {
                              top: `${node.y}px`,
                              left: `calc(${leftPercent.toFixed(2)}% + 12px)`,
                              right: '4px',
                            }
                          : {
                              top: `${node.y}px`,
                              left: `calc(${leftPercent.toFixed(2)}% + 12px)`,
                              right: 'calc(46% + 6px)',
                            }
                      }
                      className={cn(
                        'group absolute z-10 -translate-y-1/2 flex min-h-11 items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] sm:px-3',
                        isCurrent
                          ? 'border-[var(--evo-accent-primary)] bg-[color-mix(in_srgb,var(--evo-accent-primary)_14%,var(--evo-bg-base)_86%)] shadow-sm'
                          : 'border-[var(--evo-border-hairline)] bg-[var(--evo-bg-base)] hover:border-[var(--evo-accent-primary)]',
                      )}
                    >
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--evo-accent-text)]">
                        {entry.stage.indexLabel}
                      </span>

                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold leading-tight text-[var(--evo-text-primary)] sm:text-[13px]">
                          {stageContent.speciesName}
                        </span>
                        <span className="mt-0.5 block truncate font-mono text-[10px] text-[var(--evo-text-muted)]">
                          {stageContent.timeAgo}
                        </span>
                      </span>

                      {isVisited ? (
                        <span
                          aria-label={t('museum.map.visitedTag')}
                          className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-[var(--evo-tag-ecology)]/15 text-[var(--evo-tag-ecology)]"
                        >
                          <Check className="size-2.5 stroke-[3]" aria-hidden="true" />
                        </span>
                      ) : null}
                    </button>
                  );
                })}

                {/* Semantic interactive buttons for all 5 related hominin branches */}
                {layout.branchNodes.map((branch) => {
                  const branchContent = content.map.branches[branch.id];
                  if (!branchContent) {
                    return null;
                  }

                  const isSelected = selectedBranchId === branch.id;
                  const leftPercent = (branch.x / layout.viewBoxWidth) * 100;

                  return (
                    <button
                      key={branch.id}
                      type="button"
                      onClick={() => handleSelectBranch(branch.id)}
                      aria-pressed={isSelected}
                      style={{
                        top: `${branch.y}px`,
                        left: `calc(${leftPercent.toFixed(2)}% + 12px)`,
                        right: '4px',
                      }}
                      className={cn(
                        'absolute z-10 -translate-y-1/2 flex min-h-11 items-center gap-2 rounded-xl border border-dashed px-2.5 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] sm:px-3',
                        isSelected
                          ? 'border-[var(--evo-accent-primary)] bg-[color-mix(in_srgb,var(--evo-accent-primary)_14%,var(--evo-bg-base)_86%)]'
                          : 'border-[var(--evo-tag-intellect)]/65 bg-[var(--evo-bg-base)] hover:border-[var(--evo-accent-primary)]',
                      )}
                    >
                      <GitBranch
                        className="size-3.5 shrink-0 text-[var(--evo-tag-intellect)]"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium leading-tight text-[var(--evo-text-primary)]">
                          {branchContent.name}
                        </span>
                        <span className="mt-0.5 block truncate font-mono text-[10px] text-[var(--evo-text-muted)]">
                          {branchContent.periodLabel}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Mobile / Tablet inline related-branch detail card */}
              {branchDetailCard ? (
                <section ref={mobileDetailRef} className="mt-5 lg:hidden">
                  {branchDetailCard}
                </section>
              ) : null}
            </div>

            {/* Desktop Pinned Inspector Column */}
            <aside
              data-museum-scrollable="true"
              className="hidden min-h-0 flex-col justify-between overflow-y-auto overscroll-contain p-6 lg:flex"
            >
              <div className="space-y-4">
                {branchDetailCard ?? (
                  <div className="space-y-4 rounded-2xl border border-[var(--evo-border-hairline)] bg-[var(--evo-bg-base)]/60 p-5">
                    <p className="text-sm leading-relaxed text-[var(--evo-text-muted)]">
                      {t('museum.map.selectHint')}
                    </p>

                    {currentStage && activeStageOverview ? (
                      <div className="space-y-2 border-t border-[var(--evo-border-hairline)] pt-4">
                        <p className="font-mono text-[11px] font-semibold text-[var(--evo-accent-text)]">
                          {showCurrentIndicator
                            ? content.map.legendCurrent
                            : content.map.legendExhibit}{' '}
                          · EVO-{currentStage.indexLabel}
                        </p>
                        <p className="font-display text-base font-semibold text-[var(--evo-text-primary)]">
                          {activeStageOverview.speciesName}
                        </p>
                        <p className="text-xs text-[var(--evo-text-muted)]">
                          <em className="italic">{activeStageOverview.scientificName}</em>
                        </p>
                        <p className="text-xs leading-relaxed text-[var(--evo-text-muted)]">
                          {activeStageOverview.dossier.hookSentence}
                        </p>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>

              <p className="mt-6 border-t border-[var(--evo-border-hairline)] pt-4 text-xs leading-relaxed text-[var(--evo-text-muted)]">
                {content.map.footnote}
              </p>
            </aside>
          </div>

          {/* Mobile / Tablet Footer Footnote */}
          <footer className="shrink-0 border-t border-[var(--evo-border-hairline)] px-4 py-3 text-xs leading-relaxed text-[var(--evo-text-muted)] sm:px-6 lg:hidden">
            {content.map.footnote}
          </footer>
        </section>
      </div>
    </>
  );
}
