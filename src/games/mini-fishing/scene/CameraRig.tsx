'use client';

import * as React from 'react';
import { useFrame, useThree } from '@react-three/fiber';

import { CAMERA_LAYOUT } from '@/games/mini-fishing/core/cameraProjection';
import { syncPerspectiveCameraRig } from '@/games/mini-fishing/scene/procedural/sceneHelpers';
import { useFishingStore } from '@/games/mini-fishing/store/fishingStore';

const DEG_TO_RAD = Math.PI / 180;

/**
 * Fixed first-person seated camera (`R1`, `AV-01`..`AV-05`):
 * - Eye level at 1.2 m above water plane (`y = 0`), pitched down ~8.5 deg.
 * - Vertical FOV adapts smoothly from 66 deg (portrait phone) to 52 deg (desktop).
 * - Optional micro-shake <= 0.3 deg synced to rod motion; disabled on `prefers-reduced-motion`.
 * - Runs at useFrame priority -2 so the state machine clock advances before hand/rod/line/float read it.
 */
export function CameraRig() {
  const getThree = useThree((state) => state.get);
  const size = useThree((state) => state.size);
  const reducedMotionRef = React.useRef(false);

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      reducedMotionRef.current = mq.matches;
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  React.useLayoutEffect(() => {
    syncPerspectiveCameraRig(getThree().camera, size.width, size.height);
  }, [getThree, size.width, size.height]);

  useFrame((state, delta) => {
    const store = useFishingStore.getState();
    store.tick(delta);

    const runtime = store.runtime;

    // Lightweight passive perf counters for dev/preview DebugOverlay (0 allocations, 0 React renders)
    const metrics = runtime.debugMetrics;
    metrics.frameCount += 1;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : 0;
    if (metrics.lastSampleMs === 0) {
      metrics.lastSampleMs = nowMs;
    } else if (nowMs - metrics.lastSampleMs >= 250) {
      const elapsedMs = nowMs - metrics.lastSampleMs;
      metrics.fps = Math.round((metrics.frameCount * 1000) / Math.max(1, elapsedMs));
      metrics.drawCalls = state.gl.info.render.calls;
      metrics.triangles = state.gl.info.render.triangles;
      metrics.frameCount = 0;
      metrics.lastSampleMs = nowMs;
    }

    const basePitchRad = -CAMERA_LAYOUT.pitchDownDeg * DEG_TO_RAD;
    const maxShakeRad = CAMERA_LAYOUT.maxMicroShakeDeg * DEG_TO_RAD;

    const pitchOffset = reducedMotionRef.current
      ? 0
      : Math.max(-maxShakeRad, Math.min(maxShakeRad, runtime.cameraShakePitchRad));
    const rollOffset = reducedMotionRef.current
      ? 0
      : Math.max(-maxShakeRad, Math.min(maxShakeRad, runtime.cameraShakeRollRad));

    state.camera.position.set(0, CAMERA_LAYOUT.eyeHeightM, 0);
    state.camera.rotation.set(basePitchRad + pitchOffset, 0, rollOffset);
    state.camera.updateMatrixWorld();
  }, -3);

  return null;
}
