'use client';

import type { BaitId } from '@/games/mini-fishing/config/balance';
import { BAIT_IDS } from '@/games/mini-fishing/config/baits';
import { useFishingStore } from '@/games/mini-fishing/store/fishingStore';
import { BaitIcon } from '@/games/mini-fishing/ui/BaitIcons';
import type { MiniFishingCopy } from '@/games/mini-fishing/ui/copyTypes';

export interface BaitPickerProps {
  readonly copy: Pick<MiniFishingCopy, 'bait' | 'baits'>;
  readonly onSelectBait: (bait: BaitId) => void;
}

/**
 * Compact 4-bait selector rendered strictly in `IDLE` (`PR-10`, `GP-30`, `GP-31`).
 * Subscribes to `selectedBait` locally so `StageOneHud` and `PullButton` never re-render on bait changes.
 */
export function BaitPicker({ copy, onSelectBait }: BaitPickerProps) {
  const selectedBait = useFishingStore((state) => state.selectedBait);

  return (
    <div
      role="radiogroup"
      aria-label={copy.bait}
      data-mf-bait-picker="true"
      className="pointer-events-auto flex max-w-full flex-nowrap items-center justify-center gap-1 rounded-2xl border border-white/20 bg-[#0e2430]/78 p-1 shadow-[0_6px_20px_rgba(14,36,48,0.3)] backdrop-blur-md sm:gap-1.5 sm:p-1.5"
    >
      {BAIT_IDS.map((baitId) => {
        const active = selectedBait === baitId;
        const label = copy.baits[baitId];
        return (
          <button
            key={baitId}
            type="button"
            role="radio"
            aria-checked={active}
            data-mf-bait={baitId}
            onClick={() => onSelectBait(baitId)}
            className={`inline-flex min-h-[42px] items-center gap-1 whitespace-nowrap rounded-xl px-1.5 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:gap-1.5 sm:px-3 sm:text-sm ${
              active
                ? 'bg-[#d9b26f] text-[#16394a] shadow-sm'
                : 'text-[#f3f7f4]/90 hover:bg-white/12'
            }`}
          >
            <BaitIcon bait={baitId} className="size-6 shrink-0" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
