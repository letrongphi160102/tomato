'use client';

import Link from 'next/link';
import { ArrowLeft, RotateCcw } from 'lucide-react';

import type { MiniFishingCopy } from '@/games/mini-fishing/ui/copyTypes';

export type MiniFishingErrorKind = 'webgl_unavailable' | 'context_lost' | 'load_failed';

export interface ErrorScreenProps {
  readonly kind: MiniFishingErrorKind;
  readonly copy: Pick<
    MiniFishingCopy,
    | 'backToGames'
    | 'backToGamesAria'
    | 'retry'
    | 'graphicsUnavailableTitle'
    | 'graphicsUnavailableDescription'
    | 'contextLostTitle'
    | 'contextLostDescription'
    | 'loadErrorTitle'
    | 'loadErrorDescription'
  >;
  readonly backHref?: string;
  readonly onRetry?: () => void;
}

export function ErrorScreen({ kind, copy, backHref = '/games', onRetry }: ErrorScreenProps) {
  const title =
    kind === 'webgl_unavailable'
      ? copy.graphicsUnavailableTitle
      : kind === 'context_lost'
        ? copy.contextLostTitle
        : copy.loadErrorTitle;

  const description =
    kind === 'webgl_unavailable'
      ? copy.graphicsUnavailableDescription
      : kind === 'context_lost'
        ? copy.contextLostDescription
        : copy.loadErrorDescription;

  const canRetry = kind !== 'webgl_unavailable' && typeof onRetry === 'function';

  return (
    <div
      role="alert"
      className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-gradient-to-b from-[#173d50] to-[#0d222d] p-6 text-center text-[#f3f7f4]"
    >
      <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#0e2430]/90 p-6 shadow-2xl backdrop-blur-md">
        <h1 className="mf-font-button text-xl font-bold text-[#f7f2e4]">{title}</h1>
        <p className="mt-2.5 text-sm leading-relaxed text-[#d4e4e8]">{description}</p>

        <div className="mt-6 flex flex-col items-center gap-3">
          {canRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="mf-font-button inline-flex min-h-[56px] min-w-[200px] items-center justify-center gap-2 rounded-full bg-[#d9b26f] px-6 text-base font-bold text-[#16394a] shadow-md transition-colors hover:bg-[#e3bf7f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <RotateCcw className="size-4 shrink-0" aria-hidden="true" />
              <span>{copy.retry}</span>
            </button>
          ) : null}

          <Link
            href={backHref}
            aria-label={copy.backToGamesAria}
            className="inline-flex h-11 min-w-[160px] items-center justify-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 text-sm font-medium text-[#f3f7f4] transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9b26f]"
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            <span>{copy.backToGames}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
