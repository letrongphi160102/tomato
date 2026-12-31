'use client';

import * as React from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

import { getSpeciesById, SPECIES_LIST } from '@/games/mini-fishing/config/species';
import { computeCameraRigConfig } from '@/games/mini-fishing/core/cameraProjection';
import { ProceduralFishMesh } from '@/games/mini-fishing/scene/procedural/ProceduralFishMesh';
import { useFishingStore } from '@/games/mini-fishing/store/fishingStore';

const SHOW_HERO_DEPTH_M = 0.98;
const DEG_TO_RAD = Math.PI / 180;
const DRIP_COUNT = 10;

const _dripDummy = new THREE.Object3D();

/** Deterministic spawn offsets along the creature's lower fins & tail tip so droplets bead cleanly off the bottom silhouette. */
const DRIP_SEEDS: readonly (readonly [number, number, number, number])[] = Array.from(
  { length: DRIP_COUNT },
  (_, i) => {
    const xOff = ((i % 5) - 2) * 0.042;
    const yStart = -0.68 - (i % 4) * 0.095;
    const zOff = (i % 2 === 0 ? 1 : -1) * (0.015 + (i % 3) * 0.01);
    const phaseOff = (i / DRIP_COUNT) * 0.95;
    return [xOff, yStart, zOff, phaseOff] as const;
  },
);

/**
 * Real 10-species Vietnamese freshwater FishRig (`AV-30`, `R4`, `B12`):
 * - Pre-mounts the active caught species via `ProceduralFishMesh` as soon as `BITING` locks it in
 *   (zero frame hitch on lake breach!).
 * - Scales physical world length strictly to `clamp(L / 60, 0.2, 0.5) * visibleHeightAt(0.98m)` (`AV-30`),
 *   so true 3D perspective keeps the fish distant during `HOOKED` breach and hero close-up in `SHOWING`.
 * - Adds 10 sparkling falling water droplets beading off the wet fins & tail during `SHOWING`.
 */
export function FishRig() {
  const size = useThree((state) => state.size);
  const activeSpeciesId = useFishingStore((state) => state.activeSpeciesId);
  const rootRef = React.useRef<THREE.Group | null>(null);
  const bodyPivotRef = React.useRef<THREE.Group | null>(null);
  const tailPivotRef = React.useRef<THREE.Group | null>(null);
  const dripsRef = React.useRef<THREE.InstancedMesh | null>(null);

  const activeSpecies =
    (activeSpeciesId ? getSpeciesById(activeSpeciesId) : undefined) ?? SPECIES_LIST[0]!;

  const visibleHeroHeightM = React.useMemo(() => {
    const camCfg = computeCameraRigConfig(size.width, size.height);
    return 2 * SHOW_HERO_DEPTH_M * Math.tan((camCfg.fovYDeg * DEG_TO_RAD) / 2);
  }, [size.width, size.height]);

  const dripAssets = React.useMemo(() => {
    const dripGeom = new THREE.SphereGeometry(0.014, 7, 6);
    const dripMat = new THREE.MeshBasicMaterial({
      color: '#EBF9FF',
      transparent: true,
      opacity: 0.85,
    });
    return { dripGeom, dripMat };
  }, []);

  React.useEffect(() => {
    return () => {
      dripAssets.dripGeom.dispose();
      dripAssets.dripMat.dispose();
    };
  }, [dripAssets]);

  // Runs at priority -1 right after LineAndFloat (same priority preserves mount order in R3F)
  useFrame(() => {
    const root = rootRef.current;
    const bodyPivot = bodyPivotRef.current;
    const tailPivot = tailPivotRef.current;
    const drips = dripsRef.current;
    if (!root || !bodyPivot) {
      return;
    }

    const runtime = useFishingStore.getState().runtime;
    const phase = runtime.core.phase;
    const t = runtime.phaseProgress;

    // Stay hidden under opaque lake water during underwater struggle; emerge right before breach
    const visible = (phase === 'HOOKED' && t >= 0.72) || phase === 'SHOWING';
    root.visible = visible;

    if (!visible) {
      root.userData.inWater = false;
      if (drips) {
        drips.visible = false;
      }
      return;
    }

    const e = runtime.core.phaseElapsedS;
    const totalS = runtime.totalElapsedS;
    const lengthCm = runtime.core.activeCatch?.lengthCm ?? 25;

    // AV-30: Screen body height at SHOWING hero depth = clamp(L / 60, 0.2, 0.5) * screenHeight
    const screenFrac = Math.max(0.2, Math.min(0.5, lengthCm / 60));
    const physicalWorldLen = screenFrac * visibleHeroHeightM;

    root.position.set(
      runtime.fishMouthWorld[0],
      runtime.fishMouthWorld[1],
      runtime.fishMouthWorld[2],
    );
    root.scale.setScalar(physicalWorldLen);

    if (phase === 'HOOKED') {
      root.userData.inWater = t < 0.88;
      const u = Math.min(1, (t - 0.72) / 0.28);
      bodyPivot.rotation.set(
        (1 - u) * 0.95,
        0.18 + Math.sin(totalS * 14) * 0.14 * (1 - u * 0.5),
        Math.sin(totalS * 18) * 0.18 * (1 - u * 0.4),
      );
      if (tailPivot) {
        tailPivot.rotation.x = Math.sin(totalS * 28) * 0.42;
      }
      if (drips) {
        drips.visible = false;
      }
    } else {
      // SHOWING (3.0s): Close-up hero inspection with smooth dual-flank showcase sweep & wet dripping droplets
      root.userData.inWater = false;

      const pendulumRoll = Math.exp(-1.2 * e) * Math.sin(e * 4.5) * 0.12;
      const pendulumPitch = Math.exp(-1.3 * e) * Math.cos(e * 3.6) * 0.05;
      const showcaseYaw = 0.24 + Math.sin(e * 1.75) * 0.42;
      bodyPivot.rotation.set(pendulumPitch, showcaseYaw, pendulumRoll);

      const flopBurst = Math.exp(-0.55 * e) * (0.55 + 0.45 * Math.sin(e * 3.4));
      if (tailPivot) {
        tailPivot.rotation.x = Math.sin(totalS * 19) * 0.3 * flopBurst;
      }

      if (drips) {
        const showDrips = e < 2.55;
        drips.visible = showDrips;
        if (showDrips) {
          const globalFade = e > 2.0 ? Math.max(0, 1 - (e - 2.0) / 0.55) : 1;
          for (let i = 0; i < DRIP_COUNT; i += 1) {
            const seed = DRIP_SEEDS[i];
            if (!seed) {
              continue;
            }
            const cycle = (e * 1.05 + seed[3]) % 1.0;
            const dropY = seed[1] - 0.55 * cycle * cycle;
            const sc = globalFade * (1 - cycle * 0.7) * (0.75 + (i % 3) * 0.18);
            _dripDummy.position.set(seed[0], dropY, seed[2]);
            _dripDummy.scale.set(sc * 0.85, sc * 1.55, sc * 0.85);
            _dripDummy.updateMatrix();
            drips.setMatrixAt(i, _dripDummy.matrix);
          }
          drips.instanceMatrix.needsUpdate = true;
        }
      }
    }
  }, -1);

  return (
    <group ref={rootRef} name="layer-2b-fish" visible={false}>
      <group ref={bodyPivotRef}>
        <ProceduralFishMesh
          key={activeSpecies.id}
          species={activeSpecies}
          tailPivotRef={tailPivotRef}
        />
      </group>

      {/* Sparkling water droplets beading off the freshly caught fish during SHOWING */}
      <instancedMesh
        ref={dripsRef}
        args={[dripAssets.dripGeom, dripAssets.dripMat, DRIP_COUNT]}
        visible={false}
        frustumCulled={false}
      />
    </group>
  );
}
