'use client';

import * as React from 'react';

export interface PullButtonProps {
  readonly label: string;
  readonly onPull: () => void;
}

/**
 * GP-01 & GP-02 & R2 & R3:
 * The sole control rendered while the float is in the water (`WAITING` and `BITING`).
 * Memoized and driven solely by stable props so transitioning `WAITING <-> BITING`
 * never mutates DOM node, class, text, style, animation, or focus.
 */
export const PullButton = React.memo(function PullButton({ label, onPull }: PullButtonProps) {
  return (
    <button
      type="button"
      data-mf-action="pull"
      onClick={onPull}
      className="mf-font-button pointer-events-auto inline-flex min-h-[56px] min-w-[200px] items-center justify-center rounded-full border-2 border-[#b98f49]/70 bg-[#d9b26f] px-8 text-lg font-bold tracking-wide text-[#16394a] shadow-[0_8px_24px_rgba(14,36,48,0.34)] transition-colors hover:bg-[#e3be7e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#16394a]"
    >
      {label}
    </button>
  );
});
