'use client';

import * as React from 'react';

export interface ForegroundCloudLayerProps {
  readonly containerRef?: React.Ref<HTMLDivElement>;
}

/**
 * Plane 3 Foreground Cloud/Snowbank Band:
 * Soft overlapping white/moonlit cloud mounds partially overlapping the lower
 * rims of the train wheels for genuine 2.5D depth, seamlessly dissolving
 * along the bottom strip into Tomato's `--surface-canvas` behind the floating
 * Messages launcher in both Light and Dark modes.
 */
export function ForegroundCloudLayer({ containerRef }: ForegroundCloudLayerProps) {
  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-[-36px] bottom-[-2px] z-30 h-[168px] select-none will-change-transform sm:h-[196px] md:h-[214px]"
    >
      <svg
        viewBox="0 0 1200 200"
        preserveAspectRatio="xMidYMax slice"
        className="h-full w-full overflow-visible"
      >
        <defs>
          <linearGradient id="ct-cloud-back-grad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" className="ct-stop-cloud-back-top" />
            <stop offset="50%" className="ct-stop-cloud-back-mid" />
            <stop offset="90%" className="ct-stop-surface-canvas" />
            <stop offset="100%" className="ct-stop-surface-canvas" />
          </linearGradient>

          <linearGradient id="ct-cloud-front-grad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" className="ct-stop-cloud-front-crest" />
            <stop offset="32%" className="ct-stop-cloud-front-mid" />
            <stop offset="72%" className="ct-stop-surface-canvas" />
            <stop offset="100%" className="ct-stop-surface-canvas" />
          </linearGradient>

          <linearGradient id="ct-cloud-shadow-grad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.16" />
            <stop offset="52%" stopColor="#94a3b8" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Back volumetric cloud mounds */}
        <path
          fill="url(#ct-cloud-back-grad)"
          d="M-60 116
             Q14 54 88 74
             Q148 42 222 72
             Q294 36 370 72
             Q440 46 512 72
             Q584 38 660 72
             Q734 42 808 72
             Q880 36 960 70
             Q1038 42 1114 72
             Q1180 46 1260 80
             L1260 202 L-60 202 Z"
        />

        {/* Front iconic puffy white/moonlit cloud bank overlapping the lower wheel rims */}
        <path
          fill="url(#ct-cloud-front-grad)"
          d="M-60 102
             C-12 52 52 44 92 72
             C124 44 184 44 218 74
             C258 38 334 38 374 74
             C410 46 466 46 498 76
             C540 40 608 40 648 76
             C684 44 750 44 788 74
             C828 38 906 38 946 74
             C982 44 1044 44 1080 76
             C1122 40 1196 42 1260 86
             L1260 202 L-60 202 Z"
        />

        {/* Delicate soft crest sculpting along the upper puff curves */}
        <path
          fill="url(#ct-cloud-shadow-grad)"
          d="M-40 108
             C22 74 68 70 98 90
             C138 66 188 68 220 92
             C266 62 328 62 370 92
             C412 68 460 70 496 94
             C540 64 602 64 644 94
             C686 68 744 68 786 92
             C832 62 900 62 944 92
             C984 68 1038 68 1078 94
             C1122 66 1184 68 1244 100
             L1244 162 L-40 162 Z"
        />

        {/* Solid bottom strip guaranteed to match --surface-canvas pixel-for-pixel */}
        <rect x="-60" y="164" width="1320" height="40" fill="var(--surface-canvas)" />
      </svg>
    </div>
  );
}
