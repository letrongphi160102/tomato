'use client';

import * as React from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';

import type { DeviceProfile } from '@/lib/science-museum/device/device-profile';
import {
  buildBiomeEnvironment,
  sampleBiomeSurfaceAnchors,
  type BiomeBuildResult,
} from '@/lib/science-museum/render/biome-shaders';
import {
  subscribeStageSceneNodes,
  type MuseumSceneBridge,
} from '@/lib/science-museum/render/scene-registry';
import { useMuseumStore } from '@/lib/science-museum/state/museum-store';
import type { MuseumPhase } from '@/lib/science-museum/types';

export interface BiomeEnvironmentProps {
  readonly stageId: string;
  readonly profile: Pick<DeviceProfile, 'kind' | 'tier' | 'reducedMotion'>;
  readonly degraded: boolean;
  readonly reducedMotion: boolean;
  readonly sceneBridge: MuseumSceneBridge;
}

const BIOME_FADEOUT_SECONDS = 0.35;
const BIOME_FADEOUT_MS = 350;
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
 * Living per-era GLSL & `InstancedMesh` biome environment layer (`2–3` draw calls/stage,
 * strictly `<= 6`, `0` external textures, `0` extra `<pointLight>`s).
 *
 * - Conforms foliage, caustics, water, flames, steam, and rim halos once per stage load onto the
 *   actual `habitat_ground` surface and live `hotspot_*` world anchors via `sceneBridge`.
 * - Executes a smooth single-slot `0.35s` fade-out before disposing the previous era and waking
 *   the incoming era in sync with `sceneBridge.biomeRevealWeight` during Strata-Weave Act 3.
 * - Performs ZERO `setState` and ZERO heap allocations inside `useFrame`, freezes cleanly under
 *   `prefers-reduced-motion`, and disposes 100% of GPU buffers on stage change or unmount.
 */
export function BiomeEnvironment({
  stageId,
  profile,
  degraded,
  reducedMotion,
  sceneBridge,
}: BiomeEnvironmentProps) {
  const containerRef = React.useRef<THREE.Group | null>(null);
  const activeBuildRef = React.useRef<BiomeBuildResult | null>(null);
  const anchoredNodesVersionRef = React.useRef<number>(-1);
  const fadeModeRef = React.useRef<'live' | 'fading-out'>('live');
  const fadeWeightRef = React.useRef<number>(1);
  const elapsedRef = React.useRef<number>(0);

  const effectiveReducedMotion = reducedMotion || profile.reducedMotion;
  const reducedMotionRef = React.useRef(effectiveReducedMotion);
  React.useEffect(() => {
    reducedMotionRef.current = effectiveReducedMotion;
  }, [effectiveReducedMotion]);

  const mountStageBiome = React.useCallback(
    (targetStageId: string) => {
      const container = containerRef.current;
      if (!container) {
        return;
      }

      if (activeBuildRef.current) {
        container.remove(activeBuildRef.current.group);
        activeBuildRef.current.dispose();
        activeBuildRef.current = null;
      }

      const nodesMatchStage = sceneBridge.nodes.registeredStageId === targetStageId;
      const rootForSampling = nodesMatchStage ? sceneBridge.nodes.registeredRoot : null;
      const hotspotsForSampling = nodesMatchStage ? sceneBridge.nodes.hotspotsById : null;

      const anchors = sampleBiomeSurfaceAnchors(
        rootForSampling,
        hotspotsForSampling,
        targetStageId,
      );
      const nextBuild = buildBiomeEnvironment(targetStageId, anchors, {
        profile: {
          kind: profile.kind,
          tier: profile.tier,
          reducedMotion: effectiveReducedMotion,
        },
        degraded,
        reducedMotion: effectiveReducedMotion,
      });

      const store = useMuseumStore.getState();
      const initialReveal =
        effectiveReducedMotion || store.phase !== 'SLIDE_MATERIALIZING'
          ? 1
          : sceneBridge.biomeRevealWeight;

      nextBuild.update(elapsedRef.current, initialReveal);
      container.add(nextBuild.group);
      activeBuildRef.current = nextBuild;
      anchoredNodesVersionRef.current = nodesMatchStage ? sceneBridge.nodes.version : -1;
      fadeModeRef.current = 'live';
      fadeWeightRef.current = initialReveal;
    },
    [degraded, effectiveReducedMotion, profile.kind, profile.tier, sceneBridge],
  );

  // Reconcile stage switches with smooth 0.35s single-slot fade-out handoff before disposing & swapping.
  React.useEffect(() => {
    const existing = activeBuildRef.current;
    const store = useMuseumStore.getState();
    const shouldFadeOut =
      existing !== null &&
      existing.stageId !== stageId &&
      !effectiveReducedMotion &&
      !isCosmicPhase(store.phase) &&
      !store.readingMode;

    if (!shouldFadeOut) {
      mountStageBiome(stageId);
      return undefined;
    }

    fadeModeRef.current = 'fading-out';
    const timerId = window.setTimeout(() => {
      mountStageBiome(stageId);
    }, BIOME_FADEOUT_MS);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [effectiveReducedMotion, mountStageBiome, stageId]);

  // Re-anchor once when the active stage's GLB finishes decoding (covers cold distant jumps).
  React.useEffect(() => {
    return subscribeStageSceneNodes(sceneBridge, () => {
      if (fadeModeRef.current === 'fading-out') {
        return;
      }
      if (sceneBridge.nodes.registeredStageId !== stageId) {
        return;
      }
      const existing = activeBuildRef.current;
      if (
        existing &&
        existing.stageId === stageId &&
        anchoredNodesVersionRef.current === sceneBridge.nodes.version
      ) {
        return;
      }
      mountStageBiome(stageId);
    });
  }, [mountStageBiome, sceneBridge, stageId]);

  // Dispose 100% of GPU geometries & ShaderMaterials on unmount.
  React.useEffect(() => {
    const container = containerRef.current;
    return () => {
      if (activeBuildRef.current) {
        container?.remove(activeBuildRef.current.group);
        activeBuildRef.current.dispose();
        activeBuildRef.current = null;
      }
    };
  }, []);

  useFrame((_, delta) => {
    const container = containerRef.current;
    const activeBuild = activeBuildRef.current;
    if (!container || !activeBuild) {
      return;
    }

    const store = useMuseumStore.getState();
    const shouldHide = store.readingMode || isCosmicPhase(store.phase);

    if (shouldHide) {
      if (container.visible) {
        container.visible = false;
      }
      return;
    }

    if (!container.visible) {
      container.visible = true;
    }

    const isReduced = store.reducedMotion || reducedMotionRef.current;
    const dt = Math.min(delta, MAX_FRAME_DELTA_SECONDS);

    if (!isReduced) {
      elapsedRef.current += dt;
    }

    if (fadeModeRef.current === 'fading-out') {
      fadeWeightRef.current = isReduced
        ? 0
        : Math.max(0, fadeWeightRef.current - dt / BIOME_FADEOUT_SECONDS);
      activeBuild.update(elapsedRef.current, fadeWeightRef.current);
      return;
    }

    const targetReveal = isReduced
      ? 1
      : store.phase === 'SLIDE_MATERIALIZING'
        ? sceneBridge.biomeRevealWeight
        : 1;
    fadeWeightRef.current = targetReveal;
    activeBuild.update(elapsedRef.current, targetReveal);
  });

  return <group ref={containerRef} name="museum_biome_environment" visible={false} />;
}
