'use client';

import * as React from 'react';
import { useFrame } from '@react-three/fiber';
import { damp, damp3 } from 'maath/easing';
import * as THREE from 'three';

import {
  computeStagePose,
  DEFAULT_DESKTOP_FOV,
  type CameraMode,
} from '@/lib/science-museum/camera/camera-fit';
import type { DeviceProfile } from '@/lib/science-museum/device/device-profile';
import {
  consumeCosmicCameraSnap,
  INITIAL_COSMIC_IDLE_POSITION,
  INITIAL_COSMIC_IDLE_TARGET,
  type MuseumSceneBridge,
} from '@/lib/science-museum/render/scene-registry';
import { useMuseumStore } from '@/lib/science-museum/state/museum-store';

export interface CameraRigProps {
  readonly profile: Pick<DeviceProfile, 'kind' | 'orientation' | 'reducedMotion'>;
  readonly sceneBridge: MuseumSceneBridge;
}

const DESKTOP_PARALLAX_X = 0.14;
const DESKTOP_PARALLAX_Y = 0.08;
const MOBILE_IDLE_FLOAT_AMPLITUDE = 0.035;
const MOBILE_IDLE_FLOAT_SPEED = 0.8;
const CAMERA_IDLE_SMOOTH_TIME = 0.36;
const CAMERA_HOTSPOT_SMOOTH_TIME = 0.29; // ~0.7s critically damped visual settle
const CAMERA_DOSSIER_SMOOTH_TIME = 0.33; // ~0.8s critically damped visual settle
const MAX_FRAME_DELTA_SECONDS = 0.1;

function resolveCameraMode(phase: string): CameraMode {
  if (phase === 'DOSSIER_INSPECT') {
    return 'inspect';
  }
  if (phase === 'HOTSPOT_INSPECT') {
    return 'hotspot';
  }
  return 'idle';
}

function resolveSmoothTime(mode: CameraMode): number {
  if (mode === 'hotspot') {
    return CAMERA_HOTSPOT_SMOOTH_TIME;
  }
  if (mode === 'inspect') {
    return CAMERA_DOSSIER_SMOOTH_TIME;
  }
  return CAMERA_IDLE_SMOOTH_TIME;
}

/**
 * Smoothly interpolates camera position, lookAt target, and FOV toward `computeStagePose(...)`
 * using `maath/easing` with Desktop pointer parallax (<= +-0.15) and Mobile idle breathing float.
 * Strictly performs ZERO `setState` calls and ZERO object allocations inside `useFrame`.
 */
export function CameraRig({ profile, sceneBridge }: CameraRigProps) {
  const profileRef = React.useRef(profile);
  const pointerRef = React.useRef({ x: 0, y: 0 });
  const currentTargetRef = React.useRef(
    new THREE.Vector3(
      INITIAL_COSMIC_IDLE_TARGET[0],
      INITIAL_COSMIC_IDLE_TARGET[1],
      INITIAL_COSMIC_IDLE_TARGET[2],
    ),
  );
  const desiredPositionRef = React.useRef(
    new THREE.Vector3(
      INITIAL_COSMIC_IDLE_POSITION[0],
      INITIAL_COSMIC_IDLE_POSITION[1],
      INITIAL_COSMIC_IDLE_POSITION[2],
    ),
  );
  const desiredTargetRef = React.useRef(
    new THREE.Vector3(
      INITIAL_COSMIC_IDLE_TARGET[0],
      INITIAL_COSMIC_IDLE_TARGET[1],
      INITIAL_COSMIC_IDLE_TARGET[2],
    ),
  );
  const cosmicParallaxRef = React.useRef({ x: 0, y: 0 });
  const initializedRef = React.useRef(false);
  const wasCosmicRef = React.useRef(false);
  const elapsedTimeRef = React.useRef(0);

  React.useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  React.useEffect(() => {
    if (typeof window === 'undefined' || profile.kind !== 'desktop' || profile.reducedMotion) {
      pointerRef.current.x = 0;
      pointerRef.current.y = 0;
      return undefined;
    }

    const handlePointerMove = (event: PointerEvent) => {
      const width = window.innerWidth || 1;
      const height = window.innerHeight || 1;
      const nx = (event.clientX / width) * 2 - 1;
      const ny = (event.clientY / height) * 2 - 1;
      pointerRef.current.x = Math.max(-1, Math.min(1, nx));
      pointerRef.current.y = Math.max(-1, Math.min(1, ny));
    };

    const handlePointerReset = () => {
      pointerRef.current.x = 0;
      pointerRef.current.y = 0;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('blur', handlePointerReset);
    document.addEventListener('mouseleave', handlePointerReset);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('blur', handlePointerReset);
      document.removeEventListener('mouseleave', handlePointerReset);
    };
  }, [profile.kind, profile.reducedMotion]);

  useFrame((state, delta) => {
    const store = useMuseumStore.getState();
    const liveProfile = profileRef.current;
    const isReducedMotion = store.reducedMotion || liveProfile.reducedMotion;
    const dt = Math.min(delta, MAX_FRAME_DELTA_SECONDS);
    if (!isReducedMotion) {
      elapsedTimeRef.current += dt;
    }

    // Development-only live camera tuner override (dead-code eliminated in production builds).
    if (process.env.NODE_ENV === 'development' && sceneBridge.devTuner.cameraOverride.active) {
      const override = sceneBridge.devTuner.cameraOverride;
      state.camera.position.set(override.position[0], override.position[1], override.position[2]);
      currentTargetRef.current.set(override.target[0], override.target[1], override.target[2]);
      if (
        state.camera instanceof THREE.PerspectiveCamera &&
        Math.abs(state.camera.fov - override.fov) > 1e-4
      ) {
        state.camera.fov = override.fov;
        state.camera.updateProjectionMatrix();
      }
      initializedRef.current = true;
      state.camera.lookAt(currentTargetRef.current);
      return;
    }

    // Cosmic Intro & Orbital Outro camera override channel (zero setState inside useFrame).
    const cosmic = sceneBridge.cosmicCamera;
    if (cosmic.active) {
      let targetOffsetX = 0;
      let targetOffsetY = 0;

      if (!cosmic.direct && !isReducedMotion) {
        if (liveProfile.kind === 'desktop') {
          targetOffsetX = pointerRef.current.x * DESKTOP_PARALLAX_X;
          targetOffsetY = -pointerRef.current.y * DESKTOP_PARALLAX_Y;
        } else if (liveProfile.kind === 'mobile') {
          targetOffsetY =
            Math.sin(elapsedTimeRef.current * MOBILE_IDLE_FLOAT_SPEED) *
            MOBILE_IDLE_FLOAT_AMPLITUDE;
        }
      }

      // Smoothly decay idle pointer parallax to 0 on direct flythrough launch so Start has 0px snap.
      if (isReducedMotion) {
        cosmicParallaxRef.current.x = 0;
        cosmicParallaxRef.current.y = 0;
      } else {
        const parallaxSmoothTime = cosmic.direct ? 0.28 : CAMERA_IDLE_SMOOTH_TIME;
        damp(cosmicParallaxRef.current, 'x', targetOffsetX, parallaxSmoothTime, dt);
        damp(cosmicParallaxRef.current, 'y', targetOffsetY, parallaxSmoothTime, dt);
      }

      desiredPositionRef.current.set(
        cosmic.position[0] + cosmicParallaxRef.current.x,
        cosmic.position[1] + cosmicParallaxRef.current.y,
        cosmic.position[2],
      );
      desiredTargetRef.current.set(cosmic.target[0], cosmic.target[1], cosmic.target[2]);

      const shouldSnap = !initializedRef.current || isReducedMotion || cosmic.direct;
      if (shouldSnap) {
        state.camera.position.copy(desiredPositionRef.current);
        currentTargetRef.current.copy(desiredTargetRef.current);
        if (state.camera instanceof THREE.PerspectiveCamera) {
          if (Math.abs(state.camera.fov - cosmic.fov) > 1e-4) {
            state.camera.fov = cosmic.fov;
            state.camera.updateProjectionMatrix();
          }
        }
        initializedRef.current = true;
      } else {
        damp3(state.camera.position, desiredPositionRef.current, CAMERA_IDLE_SMOOTH_TIME, dt);
        damp3(currentTargetRef.current, desiredTargetRef.current, CAMERA_IDLE_SMOOTH_TIME, dt);
        if (state.camera instanceof THREE.PerspectiveCamera) {
          const prevFov = state.camera.fov;
          damp(state.camera, 'fov', cosmic.fov, CAMERA_IDLE_SMOOTH_TIME, dt);
          if (Math.abs(state.camera.fov - prevFov) > 1e-4) {
            state.camera.updateProjectionMatrix();
          }
        }
      }

      wasCosmicRef.current = true;
      state.camera.lookAt(currentTargetRef.current);
      return;
    }

    const activeStage = store.stages[store.stageIndex] ?? store.stages[0];
    if (!activeStage) {
      return;
    }

    const mode = resolveCameraMode(store.phase);
    const pose = computeStagePose(activeStage, liveProfile, mode, store.activeHotspotId);

    let offsetX = 0;
    let offsetY = 0;

    // Pause pointer parallax and idle breathing float during focused inspection modes.
    if (!isReducedMotion && mode === 'idle') {
      if (liveProfile.kind === 'desktop') {
        offsetX = pointerRef.current.x * DESKTOP_PARALLAX_X;
        offsetY = -pointerRef.current.y * DESKTOP_PARALLAX_Y;
      } else if (liveProfile.kind === 'mobile') {
        offsetY =
          Math.sin(elapsedTimeRef.current * MOBILE_IDLE_FLOAT_SPEED) * MOBILE_IDLE_FLOAT_AMPLITUDE;
      }
    }

    desiredPositionRef.current.set(
      pose.position[0] + offsetX,
      pose.position[1] + offsetY,
      pose.position[2],
    );
    desiredTargetRef.current.set(pose.target[0], pose.target[1], pose.target[2]);

    const targetFov = pose.fov ?? DEFAULT_DESKTOP_FOV;
    const smoothTime = resolveSmoothTime(mode);

    // Snap cleanly when skipping Intro / resuming / jumping from cosmic phases to avoid camera whip.
    let shouldSnapFromCosmic = false;
    if (wasCosmicRef.current) {
      wasCosmicRef.current = false;
      shouldSnapFromCosmic = consumeCosmicCameraSnap(sceneBridge);
    }

    if (!initializedRef.current || isReducedMotion || shouldSnapFromCosmic) {
      state.camera.position.copy(desiredPositionRef.current);
      currentTargetRef.current.copy(desiredTargetRef.current);
      if (state.camera instanceof THREE.PerspectiveCamera) {
        if (Math.abs(state.camera.fov - targetFov) > 1e-4) {
          state.camera.fov = targetFov;
          state.camera.updateProjectionMatrix();
        }
      }
      initializedRef.current = true;
    } else {
      damp3(state.camera.position, desiredPositionRef.current, smoothTime, dt);
      damp3(currentTargetRef.current, desiredTargetRef.current, smoothTime, dt);

      if (state.camera instanceof THREE.PerspectiveCamera) {
        const prevFov = state.camera.fov;
        damp(state.camera, 'fov', targetFov, smoothTime, dt);
        if (Math.abs(state.camera.fov - prevFov) > 1e-4) {
          state.camera.updateProjectionMatrix();
        }
      }
    }

    state.camera.lookAt(currentTargetRef.current);
  });

  return null;
}
