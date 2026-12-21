import type { DeviceProfile } from '@/lib/science-museum/device/device-profile';
import type { MuseumPhase } from '@/lib/science-museum/types';

export interface ViewportPadding {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

export interface ProjectedViewportPoint {
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
}

export interface ProjectedHotspotPoint extends ProjectedViewportPoint {
  readonly id: string;
}

/**
 * Converts a Three.js projected Normalized Device Coordinate `(ndcX, ndcY, ndcZ)` into
 * safe viewport pixel coordinates clamped within `padding`.
 * Points behind the camera or outside the clip volume (`ndcZ > 1 || ndcZ < -1`) return `visible: false`.
 */
export function ndcToClampedViewport(
  ndcX: number,
  ndcY: number,
  ndcZ: number,
  viewportWidth: number,
  viewportHeight: number,
  padding: ViewportPadding,
): ProjectedViewportPoint {
  if (
    !Number.isFinite(ndcX) ||
    !Number.isFinite(ndcY) ||
    !Number.isFinite(ndcZ) ||
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(viewportHeight) ||
    viewportWidth <= 0 ||
    viewportHeight <= 0 ||
    ndcZ > 1 ||
    ndcZ < -1
  ) {
    return { x: 0, y: 0, visible: false };
  }

  const rawX = (ndcX + 1) * 0.5 * viewportWidth;
  const rawY = (1 - ndcY) * 0.5 * viewportHeight;

  const padLeft = Math.max(0, Number.isFinite(padding.left) ? padding.left : 0);
  const padRight = Math.max(0, Number.isFinite(padding.right) ? padding.right : 0);
  const padTop = Math.max(0, Number.isFinite(padding.top) ? padding.top : 0);
  const padBottom = Math.max(0, Number.isFinite(padding.bottom) ? padding.bottom : 0);

  const clampedX =
    padLeft + padRight >= viewportWidth
      ? viewportWidth * 0.5
      : Math.min(viewportWidth - padRight, Math.max(padLeft, rawX));

  const clampedY =
    padTop + padBottom >= viewportHeight
      ? viewportHeight * 0.5
      : Math.min(viewportHeight - padBottom, Math.max(padTop, rawY));

  return {
    x: clampedX,
    y: clampedY,
    visible: true,
  };
}

/**
 * Computes responsive safe viewport insets so projected hotspot markers never collide with
 * TopNavBar, TimelineRuler, HotspotCard, MobileStageBar, or Mobile BottomSheet.
 */
export function computeHotspotViewportPadding(
  profile: Pick<DeviceProfile, 'kind' | 'orientation'>,
  viewportWidth: number,
  viewportHeight: number,
  phase: MuseumPhase,
): ViewportPadding {
  const isHotspotInspect = phase === 'HOTSPOT_INSPECT';

  if (profile.kind === 'mobile') {
    if (profile.orientation === 'landscape') {
      const rightReserve = isHotspotInspect
        ? Math.min(320, Math.round(viewportWidth * 0.44))
        : Math.min(296, Math.round(viewportWidth * 0.42));
      return {
        top: 68,
        bottom: 28,
        left: 28,
        right: rightReserve,
      };
    }

    // Mobile portrait: reserve top nav and bottom 42% (or 45dvh sheet during inspection)
    const bottomRatio = isHotspotInspect ? 0.48 : 0.45;
    return {
      top: 76,
      bottom: Math.max(220, Math.round(viewportHeight * bottomRatio)),
      left: 28,
      right: 28,
    };
  }

  if (profile.kind === 'tablet') {
    return {
      top: 84,
      bottom: 36,
      left: 32,
      right: isHotspotInspect ? 376 : 84,
    };
  }

  // Desktop (>= 1024px)
  return {
    top: 88,
    bottom: 36,
    left: 36,
    right: isHotspotInspect ? 384 : 96,
  };
}
