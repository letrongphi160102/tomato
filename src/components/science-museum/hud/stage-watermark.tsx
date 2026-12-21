'use client';

import { cn } from '@/lib/utils';

export interface StageWatermarkProps {
  readonly text: string;
  readonly isMobilePortrait?: boolean;
}

/**
 * Oversized editorial epoch watermark composited subtly over the 3D Sky Dome (`z-[2]`).
 * Responsively clamped so long epoch labels such as `ANTHROPOCENE` never clip horizontally.
 */
export function StageWatermark({ text, isMobilePortrait = false }: StageWatermarkProps) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[2] flex select-none items-center justify-center overflow-hidden px-6 mix-blend-screen"
    >
      <span
        className={cn(
          'max-w-full overflow-hidden whitespace-nowrap text-center font-display text-[clamp(3rem,8.4vw,9.25rem)] font-bold leading-none tracking-[0.12em] text-[#f4f1ea] opacity-[0.06] transition-transform duration-300 motion-reduce:transition-none',
          isMobilePortrait && '-translate-y-[14vh]',
        )}
      >
        {text}
      </span>
    </div>
  );
}
