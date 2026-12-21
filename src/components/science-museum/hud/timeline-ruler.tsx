'use client';

import * as React from 'react';

import { useT } from '@/lib/i18n/locale-context';
import type { ChapterId, ExhibitContent, StageDefinition } from '@/lib/science-museum/types';
import { cn } from '@/lib/utils';

export interface TimelineRulerProps {
  readonly stages: readonly StageDefinition[];
  readonly content: ExhibitContent;
  readonly activeStageIndex: number;
  readonly isOutro: boolean;
  readonly visitedStageIds: readonly string[];
  readonly onSelectStage: (stageIndex: number) => void;
}

interface TimelineChapterGroup {
  readonly chapterId: ChapterId;
  readonly items: readonly {
    readonly stage: StageDefinition;
    readonly index: number;
  }[];
}

function groupStagesForRuler(stages: readonly StageDefinition[]): readonly TimelineChapterGroup[] {
  const groups: {
    chapterId: ChapterId;
    items: { stage: StageDefinition; index: number }[];
  }[] = [];

  stages.forEach((stage, index) => {
    const last = groups[groups.length - 1];
    if (last && last.chapterId === stage.chapterId) {
      last.items.push({ stage, index });
    } else {
      groups.push({
        chapterId: stage.chapterId,
        items: [{ stage, index }],
      });
    }
  });

  return groups;
}

/**
 * Right-edge vertical timeline ruler for Desktop and Tablet viewports.
 * Grouped into 3 geological chapters, highlighting the active exhibit, marking visited exhibits,
 * revealing species hover/focus tooltips, and dispatching `GO_TO(index)` cleanly.
 */
export function TimelineRuler({
  stages,
  content,
  activeStageIndex,
  isOutro,
  visitedStageIds,
  onSelectStage,
}: TimelineRulerProps) {
  const t = useT();
  const visitedSet = React.useMemo(() => new Set(visitedStageIds), [visitedStageIds]);
  const chapterGroups = React.useMemo(() => groupStagesForRuler(stages), [stages]);

  return (
    <nav
      aria-label={t('museum.aria.timeline')}
      className="pointer-events-auto fixed top-1/2 right-4 z-20 flex -translate-y-1/2 flex-col items-end lg:right-7"
    >
      <div className="flex flex-col items-end gap-3">
        {chapterGroups.map((group, groupIndex) => (
          <div
            key={group.chapterId}
            className={cn(
              'flex flex-col items-end gap-0.5',
              groupIndex > 0 && 'border-t border-[var(--evo-border-hairline)] pt-3',
            )}
          >
            {group.items.map(({ stage, index }) => {
              const stageContent = content.stages[stage.id];
              const speciesName = stageContent?.speciesName ?? stage.id;
              const isActive = !isOutro && index === activeStageIndex;
              const isVisited = visitedSet.has(stage.id);

              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => onSelectStage(index)}
                  aria-current={isActive ? 'step' : undefined}
                  aria-label={t('museum.stage.changedAnnouncement', {
                    index: stage.indexLabel,
                    name: speciesName,
                  })}
                  className="group relative flex min-h-8 items-center justify-end gap-2 rounded-md py-1 pr-1 pl-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
                >
                  {/* Hover & keyboard focus tooltip */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-full mr-2.5 flex translate-x-1 items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--evo-border-hairline)] bg-[var(--evo-bg-surface)] px-2.5 py-1 opacity-0 backdrop-blur-md transition-all duration-150 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100 motion-reduce:transition-none"
                  >
                    <span className="font-mono text-[10px] font-semibold text-[var(--evo-accent-text)]">
                      EVO-{stage.indexLabel}
                    </span>
                    <span className="text-xs font-medium text-[var(--evo-text-primary)]">
                      {speciesName}
                    </span>
                  </span>

                  {/* Active exhibit index label */}
                  {isActive ? (
                    <span
                      aria-hidden="true"
                      className="font-mono text-[11px] font-semibold tabular-nums text-[var(--evo-accent-text)]"
                    >
                      {stage.indexLabel}
                    </span>
                  ) : null}

                  {/* Visited dot indicator */}
                  <span
                    aria-hidden="true"
                    className={cn(
                      'size-1.5 shrink-0 rounded-full transition-opacity duration-150',
                      isVisited ? 'bg-[var(--evo-tag-ecology)] opacity-90' : 'opacity-0',
                    )}
                  />

                  {/* Calibration tick bar */}
                  <span
                    aria-hidden="true"
                    className={cn(
                      'block h-[2px] rounded-full transition-all duration-150 motion-reduce:transition-none',
                      isActive
                        ? 'w-7 bg-[var(--evo-accent-primary)]'
                        : 'w-3.5 bg-[var(--evo-text-muted)]/55 group-hover:w-5 group-hover:bg-[var(--evo-text-primary)] group-focus-visible:w-5 group-focus-visible:bg-[var(--evo-text-primary)]',
                    )}
                  />
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}
