'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import { formatLoadingPercent, type MiniFishingCopy } from '@/games/mini-fishing/ui/copyTypes';

export interface LoadingScreenProps {
  readonly copy: Pick<
    MiniFishingCopy,
    'title' | 'backToGames' | 'backToGamesAria' | 'loading' | 'loadingProgress'
  >;
  readonly progress: number;
  readonly backHref?: string;
}

export function LoadingScreen({ copy, progress, backHref = '/games' }: LoadingScreenProps) {
  const clampedProgress = Math.max(0, Math.min(100, Math.round(progress)));

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={copy.loading}
      className="absolute inset-0 z-30 flex flex-col justify-between bg-gradient-to-b from-[#1a4961] via-[#16394a] to-[#0f2936] text-[#f3f7f4]"
    >
      <div className="mf-safe-top mf-safe-x flex items-center justify-between">
        <Link
          href={backHref}
          aria-label={copy.backToGamesAria}
          className="inline-flex h-10 items-center gap-2 rounded-full border border-white/20 bg-[#0e2430]/75 px-4 text-sm font-medium text-[#f3f7f4] backdrop-blur-md transition-colors hover:bg-[#0e2430]/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9b26f]"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
          <span>{copy.backToGames}</span>
        </Link>
      </div>

      <div className="mx-auto flex w-full max-w-xs flex-col items-center px-6 text-center">
        <h1 className="mf-font-button text-3xl font-bold tracking-tight text-[#f7f2e4]">
          {copy.title}
        </h1>
        <p className="mt-2 text-sm text-[#cfe2e6]">{copy.loading}</p>

        <div
          className="mt-6 h-2.5 w-full overflow-hidden rounded-full bg-white/15"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={clampedProgress}
        >
          <div
            className="h-full rounded-full bg-[#d9b26f] transition-[width] duration-200 ease-out"
            style={{ width: `${clampedProgress}%` }}
          />
        </div>
        <span className="mt-2 text-xs font-medium tabular-nums text-[#b8d4dc]">
          {formatLoadingPercent(copy.loadingProgress, clampedProgress)}
        </span>
      </div>

      <div className="mf-safe-bottom h-10" aria-hidden="true" />
    </div>
  );
}
