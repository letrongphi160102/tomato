export type ImageFitMode = 'cover' | 'contain';

export interface RenderedImageRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
}

/**
 * Computes the exact rendered image box matching CSS `object-fit: cover` or `object-fit: contain`
 * with `object-position: (anchorX * 100)% (anchorY * 100)%`.
 *
 * Every percentage coordinate in `coords.ts` maps through this rectangle so digits,
 * cutout sprites, sparklers, and fireworks stay locked pixel-for-pixel across all viewports.
 */
export function computeImageRect(
  containerWidth: number,
  containerHeight: number,
  naturalWidth: number,
  naturalHeight: number,
  fitMode: ImageFitMode = 'cover',
  anchorX: number = 0.5,
  anchorY: number = 0.5,
): RenderedImageRect {
  if (
    !Number.isFinite(containerWidth) ||
    !Number.isFinite(containerHeight) ||
    containerWidth <= 0 ||
    containerHeight <= 0 ||
    naturalWidth <= 0 ||
    naturalHeight <= 0
  ) {
    return { left: 0, top: 0, width: 0, height: 0, scale: 1 };
  }

  const scale =
    fitMode === 'contain'
      ? Math.min(containerWidth / naturalWidth, containerHeight / naturalHeight)
      : Math.max(containerWidth / naturalWidth, containerHeight / naturalHeight);
  const width = naturalWidth * scale;
  const height = naturalHeight * scale;
  const left = (containerWidth - width) * anchorX;
  const top = (containerHeight - height) * anchorY;

  return { left, top, width, height, scale };
}

export function computeCoverRect(
  containerWidth: number,
  containerHeight: number,
  naturalWidth: number,
  naturalHeight: number,
  anchorX: number = 0.5,
  anchorY: number = 0.5,
): RenderedImageRect {
  return computeImageRect(
    containerWidth,
    containerHeight,
    naturalWidth,
    naturalHeight,
    'cover',
    anchorX,
    anchorY,
  );
}

export function pctToPoint(
  rect: RenderedImageRect,
  xPct: number,
  yPct: number,
): { readonly x: number; readonly y: number } {
  return {
    x: rect.left + (xPct / 100) * rect.width,
    y: rect.top + (yPct / 100) * rect.height,
  };
}
