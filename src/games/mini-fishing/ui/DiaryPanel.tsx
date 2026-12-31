'use client';

import * as React from 'react';
import { BookOpen, X } from 'lucide-react';

import {
  formatDiaryDateHeading,
  formatFishWeight,
  formatLocalDateKey,
} from '@/games/mini-fishing/core/dateKey';
import {
  groupCatchRecordsByDate,
  resolveDiarySpeciesLabel,
  type CatchRecord,
} from '@/games/mini-fishing/data/diaryRepo';
import type { MiniFishingCopy, MiniFishingLocale } from '@/games/mini-fishing/ui/copyTypes';

export interface DiaryPanelProps {
  readonly open: boolean;
  readonly locale: MiniFishingLocale;
  readonly copy: Pick<
    MiniFishingCopy,
    'diary' | 'diaryToday' | 'diaryEmpty' | 'diarySaveError' | 'diaryUnknownSpecies' | 'close'
  >;
  readonly records: readonly CatchRecord[];
  readonly showSaveWarning: boolean;
  readonly onClose: () => void;
}

/**
 * Fishing Diary overlay panel (`PR-20..24`, `DT-01`, `DT-04`, `TK-32`):
 * - Opens strictly in `IDLE` without navigating away.
 * - Groups catches by local `YYYY-MM-DD` (newest date first, newest catch in day first).
 * - Displays clean `Hôm nay (n)` / `Today (n)` group headers and serene species + weight rows.
 * - Closes via Close button, outside backdrop tap, or `Escape` key.
 */
export function DiaryPanel({
  open,
  locale,
  copy,
  records,
  showSaveWarning,
  onClose,
}: DiaryPanelProps) {
  const closeBtnRef = React.useRef<HTMLButtonElement | null>(null);

  React.useEffect(() => {
    if (!open) {
      return;
    }
    closeBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const groups = React.useMemo(() => groupCatchRecordsByDate(records), [records]);
  const todayDateKey = formatLocalDateKey(new Date());

  if (!open) {
    return null;
  }

  return (
    <div
      data-mf-diary-backdrop="true"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#06131a]/55 p-4 backdrop-blur-[2px]"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="mf-diary-title"
        data-mf-diary-panel="true"
        className="flex max-h-[76dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/20 bg-[#0e2430]/90 text-[#f3f7f4] shadow-[0_18px_48px_rgba(4,14,20,0.52)] backdrop-blur-md"
      >
        {/* Header */}
        <header className="flex items-center justify-between border-b border-white/15 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="size-5 text-[#d9b26f]" aria-hidden="true" />
            <h2 id="mf-diary-title" className="text-base font-bold tracking-wide text-[#f3f7f4]">
              {copy.diary}
            </h2>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            data-mf-diary-close="true"
            aria-label={copy.close}
            onClick={onClose}
            className="inline-flex size-9 items-center justify-center rounded-full border border-white/20 bg-white/10 text-[#f3f7f4] transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9b26f]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </header>

        {/* Optional one-time memory-fallback warning if IndexedDB is blocked (`02` Section 9) */}
        {showSaveWarning ? (
          <div
            role="status"
            data-mf-diary-warning="true"
            className="border-b border-[#d9b26f]/30 bg-[#d9b26f]/15 px-5 py-2.5 text-xs leading-relaxed text-[#f7e2b2]"
          >
            {copy.diarySaveError}
          </div>
        ) : null}

        {/* Scrollable catch log */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {groups.length === 0 ? (
            <p
              data-mf-diary-empty="true"
              className="py-10 text-center text-sm leading-relaxed text-[#f3f7f4]/75"
            >
              {copy.diaryEmpty}
            </p>
          ) : (
            <div className="space-y-5">
              {groups.map((group) => {
                const heading = formatDiaryDateHeading(
                  group.dateKey,
                  todayDateKey,
                  locale,
                  copy.diaryToday,
                );
                return (
                  <div key={group.dateKey} data-mf-diary-group={group.dateKey}>
                    <h3 className="mb-2 text-xs font-semibold tracking-wide text-[#d9b26f]">
                      {heading} ({group.items.length})
                    </h3>
                    <ul className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/[0.04]">
                      {group.items.map((item) => (
                        <li
                          key={item.id}
                          data-mf-diary-row={item.speciesId}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                        >
                          <span className="truncate font-medium text-[#f3f7f4]">
                            {resolveDiarySpeciesLabel(
                              item.speciesId,
                              locale,
                              copy.diaryUnknownSpecies,
                            )}
                          </span>
                          <span className="shrink-0 font-semibold tabular-nums text-[#f3f7f4]/85">
                            {formatFishWeight(item.weightG, locale)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
