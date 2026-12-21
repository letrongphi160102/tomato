'use client';

import * as React from 'react';
import { useFrame } from '@react-three/fiber';
import { dampC } from 'maath/easing';
import * as THREE from 'three';

import {
  createSkyDomeMaterial,
  SKY_DOME_HEIGHT_SEGMENTS,
  SKY_DOME_RADIUS,
  SKY_DOME_WIDTH_SEGMENTS,
} from '@/lib/science-museum/render/sky-dome-shader';
import { useMuseumStore } from '@/lib/science-museum/state/museum-store';
import type { MuseumPhase } from '@/lib/science-museum/types';

export interface BiomeSkyDomeProps {
  readonly reducedMotion: boolean;
}

const SKY_SMOOTH_TIME = 0.38;
const MAX_FRAME_DELTA_SECONDS = 0.1;

function isCosmicPhase(phase: MuseumPhase): boolean {
  return (
    phase === 'BOOTING' ||
    phase === 'INTRO_IDLE' ||
    phase === 'INTRO_FLYTHROUGH' ||
    phase === 'OUTRO'
  );
}

/**
 * Inverted 3D procedural gradient sky dome rendering a smooth 3-tier vertical atmosphere
 * (`zenith` -> `horizon` -> `nadir`) with a subtle horizon scattering halo and 8-bit dither.
 *
 * Automatically hides during cosmic phases (`BOOTING`, `INTRO_IDLE`, `INTRO_FLYTHROUGH`, `OUTRO`)
 * so the deep-space starfield sits on pure `#04060A`. Smoothly interpolates colors across era
 * transitions via `maath/easing.dampC` with ZERO `setState` and ZERO per-frame allocations.
 */
export function BiomeSkyDome({ reducedMotion }: BiomeSkyDomeProps) {
  const meshRef = React.useRef<THREE.Mesh | null>(null);
  const reducedMotionRef = React.useRef(reducedMotion);
  const cachedStageIdRef = React.useRef<string>('');
  const initializedRef = React.useRef(false);

  const targetZenithRef = React.useRef(new THREE.Color('#041624'));
  const targetHorizonRef = React.useRef(new THREE.Color('#0D3B4C'));
  const targetNadirRef = React.useRef(new THREE.Color('#04131C'));
  const targetGlowRef = React.useRef(new THREE.Color('#2BA3B0'));

  React.useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  const { geometry, material } = React.useMemo(() => {
    const initialState = useMuseumStore.getState();
    const initialStage = initialState.stages[initialState.stageIndex] ?? initialState.stages[0];
    const initialTheme = initialStage?.cinematicTheme ?? {
      skyZenith: '#041624',
      skyHorizon: '#0D3B4C',
      skyNadir: '#04131C',
      horizonGlow: '#2BA3B0',
    };

    const sphereGeometry = new THREE.SphereGeometry(
      SKY_DOME_RADIUS,
      SKY_DOME_WIDTH_SEGMENTS,
      SKY_DOME_HEIGHT_SEGMENTS,
    );
    const shaderMaterial = createSkyDomeMaterial(initialTheme);

    return {
      geometry: sphereGeometry,
      material: shaderMaterial,
    };
  }, []);

  React.useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((state, delta) => {
    const mesh = meshRef.current;
    if (!mesh) {
      return;
    }

    const store = useMuseumStore.getState();
    const shouldHide = store.readingMode || isCosmicPhase(store.phase);

    if (shouldHide) {
      if (mesh.visible) {
        mesh.visible = false;
      }
      return;
    }

    if (!mesh.visible) {
      mesh.visible = true;
    }

    // Keep the sky dome anchored around the active camera so the horizon stays at optical infinity.
    mesh.position.copy(state.camera.position);

    const activeStage = store.stages[store.stageIndex] ?? store.stages[0];
    if (!activeStage) {
      return;
    }

    if (cachedStageIdRef.current !== activeStage.id) {
      const theme = activeStage.cinematicTheme;
      targetZenithRef.current.set(theme.skyZenith);
      targetHorizonRef.current.set(theme.skyHorizon);
      targetNadirRef.current.set(theme.skyNadir);
      targetGlowRef.current.set(theme.horizonGlow);
      cachedStageIdRef.current = activeStage.id;
    }

    const uniforms = material.uniforms;
    const zenithColor = uniforms.uZenithColor?.value as THREE.Color | undefined;
    const horizonColor = uniforms.uHorizonColor?.value as THREE.Color | undefined;
    const nadirColor = uniforms.uNadirColor?.value as THREE.Color | undefined;
    const glowColor = uniforms.uHorizonGlow?.value as THREE.Color | undefined;

    if (!zenithColor || !horizonColor || !nadirColor || !glowColor) {
      return;
    }

    const isReduced = store.reducedMotion || reducedMotionRef.current;
    const dt = Math.min(delta, MAX_FRAME_DELTA_SECONDS);

    if (!initializedRef.current || isReduced) {
      zenithColor.copy(targetZenithRef.current);
      horizonColor.copy(targetHorizonRef.current);
      nadirColor.copy(targetNadirRef.current);
      glowColor.copy(targetGlowRef.current);
      initializedRef.current = true;
      return;
    }

    dampC(zenithColor, targetZenithRef.current, SKY_SMOOTH_TIME, dt);
    dampC(horizonColor, targetHorizonRef.current, SKY_SMOOTH_TIME, dt);
    dampC(nadirColor, targetNadirRef.current, SKY_SMOOTH_TIME, dt);
    dampC(glowColor, targetGlowRef.current, SKY_SMOOTH_TIME, dt);
  });

  return (
    <mesh
      ref={meshRef}
      name="museum_biome_sky_dome"
      geometry={geometry}
      material={material}
      visible={false}
      frustumCulled={false}
      renderOrder={-10}
    />
  );
}
