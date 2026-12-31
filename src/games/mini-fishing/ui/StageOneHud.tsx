'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, BookOpen, Settings } from 'lucide-react';

import type { BaitId } from '@/games/mini-fishing/config/balance';
import { resolveHudMode } from '@/games/mini-fishing/core/stateMachine';
import { useFishingStore } from '@/games/mini-fishing/store/fishingStore';
import { BaitPicker } from '@/games/mini-fishing/ui/BaitPicker';
import type { MiniFishingCopy } from '@/games/mini-fishing/ui/copyTypes';
import { PullButton } from '@/games/mini-fishing/ui/PullButton';

export interface StageOneHudProps {
  readonly copy: Pick<
    MiniFishingCopy,
    'backToGames' | 'backToGamesAria' | 'cast' | 'pull' | 'bait' | 'baits' | 'diary' | 'settings'
  >;
  readonly backHref: string;
  readonly modalOpen: boolean;
  readonly diaryButtonRef: React.RefObject<HTMLButtonElement | null>;
  readonly settingsButtonRef: React.RefObject<HTMLButtonElement | null>;
  readonly onCast: () => void;
  readonly onPull: () => void;
  readonly onSelectBait: (bait: BaitId) => void;
  readonly onOpenDiary: () => void;
  readonly onOpenSettings: () => void;
}

/**
 * Primary gameplay HUD adhering strictly to R2, R3, R4, PR-10, GP-01, GP-02, GP-30, AV-04, and B10:
 * - IDLE: top-left Back link (`Trò chơi`/`Games`), top-right Diary button, bottom 4-bait picker + `THẢ CÂU`.
 * - CASTING / HOOKED / SHOWING / RETRIEVING: zero UI elements (no result popup `R4`).
 * - WAITING & BITING: ONLY the single `KÉO CẦN` (`REEL IN`) button. Selector collapses both phases
 *   to `'pull'` via `resolveHudMode` so `WAITING <-> BITING` triggers ZERO React re-render (`GP-02`).
 */
export function StageOneHud({
  copy,
  backHref,
  modalOpen,
  diaryButtonRef,
  settingsButtonRef,
  onCast,
  onPull,
  onSelectBait,
  onOpenDiary,
  onOpenSettings,
}: StageOneHudProps) {
  const hudMode = useFishingStore((state) => resolveHudMode(state.phase));

  // B10 & TK-32: Space / Enter triggers primary action on desktop without hijacking link/modal/debug focus.
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (modalOpen || event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (event.code !== 'Space' && event.code !== 'Enter') {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'A' ||
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.closest('[data-mf-debug-overlay="true"]') !== null ||
          target.closest('[data-mf-bait-picker="true"]') !== null ||
          target.closest('[data-mf-diary-trigger="true"]') !== null ||
          target.closest('[data-mf-settings-trigger="true"]') !== null)
      ) {
        return;
      }

      const store = useFishingStore.getState();
      if (store.paused) {
        return;
      }
      const currentPhase = store.phase;
      if (currentPhase === 'IDLE') {
        event.preventDefault();
        onCast();
      } else if (currentPhase === 'WAITING' || currentPhase === 'BITING') {
        event.preventDefault();
        onPull();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, onCast, onPull]);

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between">
      {/* Top row: visible strictly in IDLE (PR-10) */}
      <div className="mf-safe-top mf-safe-x flex items-center justify-between gap-2">
        {hudMode === 'idle' ? (
          <>
            <Link
              href={backHref}
              aria-label={copy.backToGamesAria}
              className="pointer-events-auto inline-flex h-10 items-center gap-2 rounded-full border border-white/25 bg-[#0e2430]/75 px-4 text-sm font-medium text-[#f3f7f4] backdrop-blur-md transition-colors hover:bg-[#0e2430]/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9b26f]"
            >
              <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
              <span>{copy.backToGames}</span>
            </Link>

            <div className="pointer-events-auto flex items-center gap-2">
              <button
                ref={diaryButtonRef}
                type="button"
                data-mf-diary-trigger="true"
                onClick={onOpenDiary}
                className="inline-flex h-10 items-center gap-2 rounded-full border border-white/25 bg-[#0e2430]/75 px-4 text-sm font-medium text-[#f3f7f4] backdrop-blur-md transition-colors hover:bg-[#0e2430]/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9b26f]"
              >
                <BookOpen className="size-4 shrink-0 text-[#d9b26f]" aria-hidden="true" />
                <span>{copy.diary}</span>
              </button>

              <button
                ref={settingsButtonRef}
                type="button"
                aria-label={copy.settings}
                data-mf-settings-trigger="true"
                onClick={onOpenSettings}
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-white/25 bg-[#0e2430]/75 text-[#f3f7f4] backdrop-blur-md transition-colors hover:bg-[#0e2430]/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9b26f]"
              >
                <Settings className="size-4 text-[#d9b26f]" aria-hidden="true" />
              </button>
            </div>
          </>
        ) : (
          <span aria-hidden="true" />
        )}
      </div>

      {/* Bottom action strip: bait picker (IDLE only) + primary button above safe-area (AV-04) */}
      <div className="mf-safe-bottom mf-safe-x flex flex-col items-center justify-end gap-2.5">
        {hudMode === 'idle' ? (
          <>
            <BaitPicker copy={copy} onSelectBait={onSelectBait} />
            <button
              type="button"
              data-mf-action="cast"
              onClick={onCast}
              className="mf-font-button pointer-events-auto inline-flex min-h-[56px] min-w-[200px] items-center justify-center rounded-full border-2 border-[#b98f49]/70 bg-[#d9b26f] px-8 text-lg font-bold tracking-wide text-[#16394a] shadow-[0_8px_24px_rgba(14,36,48,0.34)] transition-colors hover:bg-[#e3be7e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#16394a]"
            >
              {copy.cast}
            </button>
          </>
        ) : null}

        {hudMode === 'pull' ? <PullButton label={copy.pull} onPull={onPull} /> : null}
      </div>
    </div>
  );
}
