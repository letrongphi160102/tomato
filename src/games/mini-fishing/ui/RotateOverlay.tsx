'use client';

import * as React from 'react';
import { Smartphone } from 'lucide-react';

export interface RotateOverlayProps {
  readonly message: string;
}

/**
 * Portrait-first landscape phone blocker (`B13`, `01-san-pham.md`):
 * Mounted strictly when `(orientation: landscape) and (pointer: coarse) and (max-height: 500px)` matches,
 * pausing simulation & audio until the player rotates vertically.
 */
export function RotateOverlay({ message }: RotateOverlayProps) {
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={message}
      data-mf-rotate-overlay="true"
      className="pointer-events-auto absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#0e2430]/94 px-6 text-center text-[#f3f7f4] backdrop-blur-md"
    >
      <div className="flex size-16 items-center justify-center rounded-2xl border border-[#d9b26f]/40 bg-[#d9b26f]/15 text-[#d9b26f]">
        <Smartphone className="size-8" aria-hidden="true" />
      </div>
      <p className="mf-font-button max-w-xs text-lg font-bold tracking-wide text-[#f3f7f4]">
        {message}
      </p>
    </div>
  );
}
