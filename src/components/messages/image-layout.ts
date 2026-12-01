/**
 * Compute display dimensions for an image inside a message bubble (pure, easily testable).
 * - Compact mode (mini chat widget): max 188px width so it always fits within a message row
 *   alongside the avatar, image, and 3-button action cluster (Reaction / Reply / More).
 * - Full mode (`/messages`): max 290px width.
 * Returned dimensions are target bounds; the UI also applies `max-width: 100%` + `aspect-ratio`
 * so images shrink gracefully without distortion or cropping when horizontal space is tight.
 */

export const COMPACT_IMAGE_MAX_WIDTH_PX = 188;
export const FULL_IMAGE_MAX_WIDTH_PX = 290;
export const COMPACT_IMAGE_MAX_HEIGHT_PX = 260;
export const FULL_IMAGE_MAX_HEIGHT_PX = 340;

const MIN_ASPECT_RATIO = 0.55;
const MAX_ASPECT_RATIO = 2.1;

export interface ImageDisplaySize {
  readonly widthPx: number;
  readonly heightPx: number;
}

export function computeImageDisplaySize(
  width: number | null | undefined,
  height: number | null | undefined,
  isCompact: boolean,
): ImageDisplaySize {
  const rawWidth = typeof width === 'number' && Number.isFinite(width) && width > 0 ? width : 4;
  const rawHeight =
    typeof height === 'number' && Number.isFinite(height) && height > 0 ? height : 3;

  const ratio = Math.max(MIN_ASPECT_RATIO, Math.min(MAX_ASPECT_RATIO, rawWidth / rawHeight));
  const maxWidthPx = isCompact ? COMPACT_IMAGE_MAX_WIDTH_PX : FULL_IMAGE_MAX_WIDTH_PX;
  const maxHeightPx = isCompact ? COMPACT_IMAGE_MAX_HEIGHT_PX : FULL_IMAGE_MAX_HEIGHT_PX;

  const heightPx = Math.min(maxHeightPx, Math.round(maxWidthPx / ratio));
  const widthPx = Math.min(maxWidthPx, Math.round(heightPx * ratio));

  return { widthPx, heightPx };
}
