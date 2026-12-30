import type { ImageFitMode } from './layout-math';

export type SceneVariant = 'desktop' | 'mobile';

export interface PctPoint {
  readonly x: number;
  readonly y: number;
}

export interface CountdownSlotCoord {
  readonly key: 'days' | 'hours' | 'mins' | 'secs';
  readonly cxPct: number;
  readonly cyPct: number;
  readonly wPct: number;
  readonly hPct: number;
}

export type SpriteMotionKind = 'mascot-hop' | 'shiba-bob' | 'cat-tilt' | 'lantern-sway';

export interface VerifiedSpriteCoord {
  readonly id: string;
  readonly src: string;
  readonly xPct: number;
  readonly yPct: number;
  readonly wPct: number;
  readonly hPct: number;
  readonly origin: string;
  readonly motion: SpriteMotionKind;
  readonly durationSec: number;
  readonly delaySec: number;
  /** Local percentage positions inside the sprite box for live glowing sparkler pulses that move in lockstep with the sprite. */
  readonly attachedSparklers?: readonly PctPoint[];
}

export interface MarqueeRectCoord {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly countX: number;
  readonly countY: number;
}

export interface SceneLayoutCoords {
  readonly variant: SceneVariant;
  readonly fitMode: ImageFitMode;
  readonly naturalWidth: number;
  readonly naturalHeight: number;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly fullWebpSrc: string;
  readonly baseWebpSrc: string;
  readonly fallbackPngSrc: string;
  readonly digitFontWidthRatio: number;
  readonly slots: readonly [
    CountdownSlotCoord,
    CountdownSlotCoord,
    CountdownSlotCoord,
    CountdownSlotCoord,
  ];
  readonly sprites: readonly VerifiedSpriteCoord[];
  /** Handheld sparkler tips on stationary characters (moving mascot sparklers are fused inside their sprites). */
  readonly sparklers: readonly PctPoint[];
  readonly marqueeSign: MarqueeRectCoord;
  readonly year2027Lights: readonly PctPoint[];
  readonly lanternGlows: readonly (PctPoint & { readonly rPct: number })[];
  readonly starStrings: readonly PctPoint[];
  readonly wishingLights: readonly PctPoint[];
  readonly wishingRibbons: readonly PctPoint[];
  readonly skyStars: readonly PctPoint[];
  readonly emberZone: {
    readonly xMin: number;
    readonly xMax: number;
    readonly yStart: number;
    readonly yEnd: number;
  };
  readonly fireworkSky: {
    readonly yMin: number;
    readonly yMax: number;
    readonly xZones: readonly (readonly [number, number])[];
    readonly launchY: number;
  };
}

/**
 * Pixel-verified coordinates for the 21:9 widescreen desktop backdrop (`3528x1512`)
 * in `public/images/newyear-2027/bg-desktop-{base,full}.webp`, composited around the
 * 100%-intact `2688x1512` original artwork centered at `[420 .. 3108]`.
 * Uses `cover` fit so desktop Chrome (16:9 ~2.02:1) through ultrawide (21:9 ~2.33:1)
 * fills 100% edge-to-edge with zero black bars and zero vertical zoom/crop.
 */
export const DESKTOP_COORDS: SceneLayoutCoords = {
  variant: 'desktop',
  fitMode: 'cover',
  naturalWidth: 3528,
  naturalHeight: 1512,
  anchorX: 0.5,
  anchorY: 0.5,
  fullWebpSrc: '/images/newyear-2027/bg-desktop-full.webp',
  baseWebpSrc: '/images/newyear-2027/bg-desktop-base.webp',
  fallbackPngSrc: '/images/newyear-2027/bg-desktop-full.jpg',
  digitFontWidthRatio: 0.024,
  slots: [
    { key: 'days', cxPct: 41.61, cyPct: 35.053, wPct: 4.139, hPct: 5.556 },
    { key: 'hours', cxPct: 47.179, cyPct: 35.053, wPct: 4.167, hPct: 5.556 },
    { key: 'mins', cxPct: 52.75, cyPct: 35.053, wPct: 4.195, hPct: 5.556 },
    { key: 'secs', cxPct: 58.305, cyPct: 35.053, wPct: 4.139, hPct: 5.556 },
  ],
  sprites: [
    {
      id: 'tomato-red',
      src: '/images/newyear-2027/sprites/desktop/tomato-red.webp',
      xPct: 44.1326,
      yPct: 78.4392,
      wPct: 6.6043,
      hPct: 12.1032,
      origin: '51% 94%',
      motion: 'mascot-hop',
      durationSec: 2.6,
      delaySec: 0,
      attachedSparklers: [
        { x: 18.8, y: 21.8 },
        { x: 85.8, y: 16.5 },
      ],
    },
    {
      id: 'shiba',
      src: '/images/newyear-2027/sprites/desktop/shiba.webp',
      xPct: 50.085,
      yPct: 69.246,
      wPct: 5.0737,
      hPct: 10.8466,
      origin: '61% 94%',
      motion: 'shiba-bob',
      durationSec: 2.15,
      delaySec: -0.7,
      attachedSparklers: [{ x: 20.1, y: 21.3 }],
    },
    {
      id: 'cat',
      src: '/images/newyear-2027/sprites/desktop/cat.webp',
      xPct: 50.7937,
      yPct: 83.1349,
      wPct: 3.203,
      hPct: 7.8042,
      origin: '55% 94%',
      motion: 'cat-tilt',
      durationSec: 3.1,
      delaySec: -1.4,
    },
  ],
  sparklers: [
    { x: 23.18, y: 81.3 }, // Yellow tomato sparkler (stationary baked character)
    { x: 61.39, y: 75.5 }, // Stage left girl sparkler
    { x: 65.05, y: 75.6 }, // Stage right girl sparkler
  ],
  marqueeSign: { x0: 37.92, y0: 19.75, x1: 62.04, y1: 42.65, countX: 22, countY: 10 },
  year2027Lights: [
    { x: 44.06, y: 54.0 },
    { x: 45.43, y: 58.5 },
    { x: 48.02, y: 53.6 },
    { x: 48.17, y: 61.5 },
    { x: 51.52, y: 54.0 },
    { x: 51.9, y: 60.8 },
    { x: 55.41, y: 53.8 },
    { x: 54.72, y: 61.0 },
  ],
  lanternGlows: [
    { x: 13.89, y: 36.2, rPct: 2.59 },
    { x: 17.77, y: 35.8, rPct: 2.67 },
    { x: 21.73, y: 34.8, rPct: 2.67 },
    { x: 31.56, y: 28.5, rPct: 2.74 },
    { x: 35.45, y: 27.6, rPct: 2.74 },
    { x: 29.2, y: 45.8, rPct: 2.36 },
    { x: 24.4, y: 52.0, rPct: 2.44 },
    { x: 17.7, y: 57.6, rPct: 2.36 },
    { x: 64.48, y: 27.6, rPct: 2.74 },
    { x: 68.36, y: 28.5, rPct: 2.74 },
    { x: 70.72, y: 46.2, rPct: 2.36 },
    { x: 75.52, y: 52.2, rPct: 2.44 },
    { x: 78.11, y: 34.8, rPct: 2.67 },
    { x: 82.08, y: 35.8, rPct: 2.67 },
    { x: 86.04, y: 36.2, rPct: 2.59 },
    { x: 82.15, y: 57.5, rPct: 2.36 },
  ],
  starStrings: [
    { x: 9.53, y: 31.79 }, // Extended left wire star
    { x: 15.87, y: 31.4 },
    { x: 19.75, y: 31.6 },
    { x: 24.48, y: 31.1 },
    { x: 26.61, y: 29.7 },
    { x: 28.82, y: 28.0 },
    { x: 33.54, y: 23.8 },
    { x: 36.29, y: 20.8 },
    { x: 63.64, y: 20.8 },
    { x: 66.38, y: 23.8 },
    { x: 71.1, y: 28.0 },
    { x: 73.31, y: 29.7 },
    { x: 75.45, y: 31.1 },
    { x: 80.17, y: 31.6 },
    { x: 84.06, y: 31.4 },
    { x: 90.44, y: 31.8 }, // Extended right wire star
  ],
  wishingLights: [
    { x: 73.92, y: 58.2 },
    { x: 76.29, y: 56.2 },
    { x: 78.34, y: 57.5 },
    { x: 79.56, y: 61.5 },
    { x: 75.22, y: 61.8 },
    { x: 77.5, y: 64.0 },
  ],
  wishingRibbons: [
    { x: 73.39, y: 63.3 },
    { x: 74.99, y: 66.2 },
    { x: 76.74, y: 66.6 },
    { x: 79.26, y: 66.8 },
    { x: 80.78, y: 67.5 },
  ],
  skyStars: [
    { x: 4.42, y: 17.99 },
    { x: 9.52, y: 12.83 },
    { x: 16.63, y: 12.2 },
    { x: 21.35, y: 8.6 },
    { x: 24.78, y: 11.8 },
    { x: 29.05, y: 6.4 },
    { x: 33.24, y: 12.5 },
    { x: 38.11, y: 9.8 },
    { x: 46.34, y: 13.0 },
    { x: 53.35, y: 5.8 },
    { x: 60.06, y: 14.2 },
    { x: 66.0, y: 8.2 },
    { x: 71.79, y: 11.4 },
    { x: 77.05, y: 7.4 },
    { x: 82.3, y: 19.3 },
    { x: 14.88, y: 21.8 },
    { x: 84.9, y: 11.5 },
    { x: 89.77, y: 15.61 },
    { x: 92.72, y: 12.96 },
    { x: 94.98, y: 19.05 },
  ],
  emberZone: { xMin: 5, xMax: 95, yStart: 88, yEnd: 24 },
  fireworkSky: {
    yMin: 6,
    yMax: 27,
    xZones: [
      [6, 35],
      [65, 94],
      [37, 63],
    ],
    launchY: 56,
  },
};

/**
 * Pixel-verified coordinates for `public/images/newyear-bg-mobile.png` (1512x2688, 9:16).
 */
export const MOBILE_COORDS: SceneLayoutCoords = {
  variant: 'mobile',
  fitMode: 'cover',
  naturalWidth: 1512,
  naturalHeight: 2688,
  anchorX: 0.5,
  anchorY: 0.48,
  fullWebpSrc: '/images/newyear-2027/bg-mobile-full.webp',
  baseWebpSrc: '/images/newyear-2027/bg-mobile-base.webp',
  fallbackPngSrc: '/images/newyear-bg-mobile.png',
  digitFontWidthRatio: 0.056,
  slots: [
    { key: 'days', cxPct: 28.604, cyPct: 31.38, wPct: 10.648, hPct: 2.939 },
    { key: 'hours', cxPct: 42.824, cyPct: 31.38, wPct: 10.648, hPct: 2.939 },
    { key: 'mins', cxPct: 57.11, cyPct: 31.38, wPct: 10.648, hPct: 2.939 },
    { key: 'secs', cxPct: 71.329, cyPct: 31.38, wPct: 10.648, hPct: 2.939 },
  ],
  sprites: [
    {
      id: 'shiba',
      src: '/images/newyear-2027/sprites/mobile/shiba.webp',
      xPct: 49.4048,
      yPct: 63.9509,
      wPct: 8.9947,
      hPct: 6.5104,
      origin: '54% 94%',
      motion: 'shiba-bob',
      durationSec: 2.2,
      delaySec: -0.6,
    },
    {
      id: 'cat',
      src: '/images/newyear-2027/sprites/mobile/cat.webp',
      xPct: 45.7672,
      yPct: 87.2768,
      wPct: 8.5317,
      hPct: 5.1339,
      origin: '55% 94%',
      motion: 'cat-tilt',
      durationSec: 3.0,
      delaySec: -1.3,
    },
    {
      id: 'lantern-sky-l1',
      src: '/images/newyear-2027/sprites/mobile/lantern-sky-l1.webp',
      xPct: 0.9921,
      yPct: 14.2113,
      wPct: 7.0106,
      hPct: 6.7708,
      origin: '50% 4%',
      motion: 'lantern-sway',
      durationSec: 3.8,
      delaySec: 0,
    },
    {
      id: 'lantern-sky-l2',
      src: '/images/newyear-2027/sprites/mobile/lantern-sky-l2.webp',
      xPct: 9.6561,
      yPct: 12.7976,
      wPct: 6.8783,
      hPct: 6.8824,
      origin: '50% 4%',
      motion: 'lantern-sway',
      durationSec: 4.1,
      delaySec: -1.2,
    },
    {
      id: 'lantern-sky-l3',
      src: '/images/newyear-2027/sprites/mobile/lantern-sky-l3.webp',
      xPct: 18.1217,
      yPct: 11.3095,
      wPct: 6.9444,
      hPct: 6.5104,
      origin: '50% 4%',
      motion: 'lantern-sway',
      durationSec: 3.6,
      delaySec: -2.1,
    },
    {
      id: 'lantern-sky-r1',
      src: '/images/newyear-2027/sprites/mobile/lantern-sky-r1.webp',
      xPct: 75.1323,
      yPct: 11.3095,
      wPct: 6.9444,
      hPct: 6.5104,
      origin: '50% 4%',
      motion: 'lantern-sway',
      durationSec: 3.9,
      delaySec: -0.5,
    },
    {
      id: 'lantern-sky-r2',
      src: '/images/newyear-2027/sprites/mobile/lantern-sky-r2.webp',
      xPct: 83.5979,
      yPct: 12.7976,
      wPct: 6.9444,
      hPct: 6.8824,
      origin: '50% 4%',
      motion: 'lantern-sway',
      durationSec: 4.3,
      delaySec: -1.9,
    },
    {
      id: 'lantern-sky-r3',
      src: '/images/newyear-2027/sprites/mobile/lantern-sky-r3.webp',
      xPct: 92.1958,
      yPct: 14.2113,
      wPct: 6.8783,
      hPct: 6.7708,
      origin: '50% 4%',
      motion: 'lantern-sway',
      durationSec: 3.7,
      delaySec: -2.8,
    },
  ],
  sparklers: [
    { x: 30.8, y: 86.2 }, // Red tomato left sparkler (stationary on mobile)
    { x: 43.3, y: 85.9 }, // Red tomato right sparkler
    { x: 4.6, y: 67.2 }, // Yellow tomato sparkler
    { x: 67.7, y: 77.7 }, // Stage left girl sparkler
    { x: 77.6, y: 77.7 }, // Stage right girl sparkler
  ],
  marqueeSign: { x0: 19.1, y0: 22.1, x1: 80.9, y1: 36.2, countX: 22, countY: 10 },
  year2027Lights: [
    { x: 35.5, y: 45.4 },
    { x: 37.8, y: 49.0 },
    { x: 45.2, y: 45.2 },
    { x: 45.5, y: 50.1 },
    { x: 54.4, y: 45.4 },
    { x: 55.2, y: 50.0 },
    { x: 64.0, y: 45.4 },
    { x: 62.6, y: 50.2 },
  ],
  lanternGlows: [
    { x: 4.5, y: 16.5, rPct: 5.5 },
    { x: 13.0, y: 15.2, rPct: 5.5 },
    { x: 21.5, y: 13.6, rPct: 5.5 },
    { x: 78.5, y: 13.6, rPct: 5.5 },
    { x: 87.0, y: 15.2, rPct: 5.5 },
    { x: 95.5, y: 16.5, rPct: 5.5 },
    { x: 10.6, y: 45.8, rPct: 5.0 },
    { x: 18.4, y: 43.4, rPct: 4.8 },
    { x: 24.8, y: 41.2, rPct: 4.6 },
    { x: 76.6, y: 41.0, rPct: 4.6 },
    { x: 89.4, y: 45.8, rPct: 5.0 },
  ],
  starStrings: [
    { x: 29.0, y: 9.2 },
    { x: 33.4, y: 7.4 },
    { x: 37.0, y: 5.0 },
    { x: 62.8, y: 5.0 },
    { x: 66.6, y: 7.4 },
    { x: 71.0, y: 9.2 },
    { x: 6.2, y: 28.8 },
    { x: 11.2, y: 28.2 },
    { x: 15.2, y: 27.3 },
    { x: 84.8, y: 27.3 },
    { x: 89.4, y: 28.2 },
    { x: 93.8, y: 28.8 },
  ],
  wishingLights: [
    { x: 74.5, y: 56.2 },
    { x: 79.5, y: 55.2 },
    { x: 86.2, y: 56.0 },
    { x: 90.0, y: 58.2 },
    { x: 82.0, y: 59.5 },
    { x: 88.2, y: 60.5 },
  ],
  wishingRibbons: [
    { x: 74.0, y: 60.0 },
    { x: 77.4, y: 58.4 },
    { x: 82.6, y: 58.6 },
    { x: 88.8, y: 62.5 },
    { x: 91.6, y: 62.5 },
  ],
  skyStars: [
    { x: 14.0, y: 8.6 },
    { x: 23.0, y: 6.4 },
    { x: 37.8, y: 12.1 },
    { x: 47.6, y: 7.8 },
    { x: 56.5, y: 10.6 },
    { x: 65.0, y: 17.2 },
    { x: 87.2, y: 8.2 },
    { x: 43.0, y: 16.5 },
    { x: 53.2, y: 15.2 },
    { x: 72.5, y: 15.5 },
  ],
  emberZone: { xMin: 8, xMax: 92, yStart: 88, yEnd: 34 },
  fireworkSky: {
    yMin: 7,
    yMax: 21,
    xZones: [
      [14, 86],
      [20, 80],
    ],
    launchY: 42,
  },
};

export function getSceneCoords(variant: SceneVariant): SceneLayoutCoords {
  return variant === 'mobile' ? MOBILE_COORDS : DESKTOP_COORDS;
}
