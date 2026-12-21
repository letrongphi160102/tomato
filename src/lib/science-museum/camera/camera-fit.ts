import type { DeviceProfile } from '@/lib/science-museum/device/device-profile';
import type { CameraPose, StageDefinition, Vec3 } from '@/lib/science-museum/types';

export type CameraMode = 'idle' | 'inspect' | 'hotspot';

export const DEFAULT_DESKTOP_FOV = 40;
export const TABLET_Z_PULLBACK_FACTOR = 1.14;
export const MOBILE_PORTRAIT_TARGET_Y_SHIFT = -0.28;
export const MOBILE_PORTRAIT_DISTANCE_FACTOR = 1.35;
export const MOBILE_PORTRAIT_FOV = 50;
export const MOBILE_LANDSCAPE_TARGET_X_SHIFT = 0.42;
export const MOBILE_LANDSCAPE_DISTANCE_FACTOR = 1.08;
export const MOBILE_LANDSCAPE_MIN_FOV = 44;

function normalizePose(pose: CameraPose, fallbackFov: number): CameraPose {
  return {
    position: [pose.position[0], pose.position[1], pose.position[2]],
    target: [pose.target[0], pose.target[1], pose.target[2]],
    fov: pose.fov ?? fallbackFov,
  };
}

function resolveDesktopBasePose(
  stage: StageDefinition,
  mode: CameraMode,
  activeHotspotId?: string | null,
): CameraPose {
  if (mode === 'inspect') {
    return stage.camera.desktopInspect;
  }
  if (mode === 'hotspot' && activeHotspotId) {
    const matched = stage.hotspots.find((hotspot) => hotspot.id === activeHotspotId);
    if (matched) {
      return matched.focusCamera;
    }
  }
  return stage.camera.desktopIdle;
}

function resolveExplicitMobileOverride(
  stage: StageDefinition,
  mode: CameraMode,
  activeHotspotId?: string | null,
): CameraPose | undefined {
  if (mode === 'inspect') {
    return stage.camera.mobileInspect;
  }
  if (mode === 'hotspot' && activeHotspotId) {
    const matched = stage.hotspots.find((hotspot) => hotspot.id === activeHotspotId);
    return matched?.focusCameraMobile;
  }
  return stage.camera.mobileIdle;
}

/**
 * Pure responsive camera pose calculator for Desktop, Tablet, Mobile portrait, and Mobile landscape.
 * - Desktop (`>= 1024px`): uses desktop poses directly.
 * - Tablet (`768–1023px`): pulls camera depth (`z`) back by `1.14x`.
 * - Mobile portrait (`< 768px`): uses explicit mobile pose if defined, otherwise shifts `target[1]`
 *   downward by `-0.28` (raising the exhibit into the upper 58% safe zone), scales camera distance
 *   by `1.35x`, and sets `fov: 50`.
 * - Mobile landscape: shifts `target[0]` right (`+0.42`) so the exhibit frames cleanly in the left 60%.
 */
export function computeStagePose(
  stage: StageDefinition,
  profile: Pick<DeviceProfile, 'kind' | 'orientation'>,
  mode: CameraMode,
  activeHotspotId?: string | null,
): CameraPose {
  const desktopBase = resolveDesktopBasePose(stage, mode, activeHotspotId);
  const baseFov = desktopBase.fov ?? DEFAULT_DESKTOP_FOV;

  if (profile.kind === 'desktop') {
    return normalizePose(desktopBase, DEFAULT_DESKTOP_FOV);
  }

  if (profile.kind === 'tablet') {
    const dz = desktopBase.position[2] - desktopBase.target[2];
    const pulledZ =
      dz !== 0
        ? desktopBase.target[2] + dz * TABLET_Z_PULLBACK_FACTOR
        : desktopBase.position[2] * TABLET_Z_PULLBACK_FACTOR;

    return {
      position: [desktopBase.position[0], desktopBase.position[1], pulledZ],
      target: [desktopBase.target[0], desktopBase.target[1], desktopBase.target[2]],
      fov: baseFov,
    };
  }

  if (profile.orientation === 'landscape') {
    const dx = desktopBase.position[0] - desktopBase.target[0];
    const dy = desktopBase.position[1] - desktopBase.target[1];
    const dz = desktopBase.position[2] - desktopBase.target[2];

    const target: Vec3 = [
      desktopBase.target[0] + MOBILE_LANDSCAPE_TARGET_X_SHIFT,
      desktopBase.target[1],
      desktopBase.target[2],
    ];

    const position: Vec3 = [
      target[0] + dx * MOBILE_LANDSCAPE_DISTANCE_FACTOR,
      target[1] + dy * MOBILE_LANDSCAPE_DISTANCE_FACTOR,
      target[2] + dz * MOBILE_LANDSCAPE_DISTANCE_FACTOR,
    ];

    return {
      position,
      target,
      fov: Math.max(baseFov, MOBILE_LANDSCAPE_MIN_FOV),
    };
  }

  // Mobile portrait
  const explicitMobile = resolveExplicitMobileOverride(stage, mode, activeHotspotId);
  if (explicitMobile) {
    return normalizePose(explicitMobile, MOBILE_PORTRAIT_FOV);
  }

  const dx = desktopBase.position[0] - desktopBase.target[0];
  const dy = desktopBase.position[1] - desktopBase.target[1];
  const dz = desktopBase.position[2] - desktopBase.target[2];

  const target: Vec3 = [
    desktopBase.target[0],
    desktopBase.target[1] + MOBILE_PORTRAIT_TARGET_Y_SHIFT,
    desktopBase.target[2],
  ];

  const position: Vec3 = [
    target[0] + dx * MOBILE_PORTRAIT_DISTANCE_FACTOR,
    target[1] + dy * MOBILE_PORTRAIT_DISTANCE_FACTOR,
    target[2] + dz * MOBILE_PORTRAIT_DISTANCE_FACTOR,
  ];

  return {
    position,
    target,
    fov: MOBILE_PORTRAIT_FOV,
  };
}
