'use client';

import * as React from 'react';
import * as Sentry from '@sentry/nextjs';
import { PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame, type RootState } from '@react-three/fiber';
import * as THREE from 'three';

import { PALETTES } from '@/games/mini-fishing/config/palettes';
import { QUALITY_PRESETS, type QualityTier } from '@/games/mini-fishing/config/quality';
import { CameraRig } from '@/games/mini-fishing/scene/CameraRig';
import { FishRig } from '@/games/mini-fishing/scene/FishRig';
import { LakeEnvironment } from '@/games/mini-fishing/scene/LakeEnvironment';
import { LineAndFloat } from '@/games/mini-fishing/scene/LineAndFloat';
import { FishingRodRig } from '@/games/mini-fishing/scene/procedural/FishingRodRig';
import { syncSceneAtmosphereLights } from '@/games/mini-fishing/scene/procedural/sceneHelpers';
import { SkyLayer } from '@/games/mini-fishing/scene/SkyLayer';
import { WaterSurface } from '@/games/mini-fishing/scene/WaterSurface';
import { useFishingStore } from '@/games/mini-fishing/store/fishingStore';

export interface FishingCanvasProps {
  readonly ariaLabel: string;
  readonly active: boolean;
  readonly onReady: () => void;
  readonly onContextLost: () => void;
}

function AtmosphereLightingRig({ qualityTier }: { readonly qualityTier: QualityTier }) {
  const preset = QUALITY_PRESETS[qualityTier];
  const hemiRef = React.useRef<THREE.HemisphereLight | null>(null);
  const keyRef = React.useRef<THREE.DirectionalLight | null>(null);
  const fillRef = React.useRef<THREE.DirectionalLight | null>(null);
  const day = PALETTES.day;

  // Mounted immediately after CameraRig at priority -3 so lights & fog sync right after runtime.atmosphere updates.
  useFrame((state) => {
    const atm = useFishingStore.getState().runtime.atmosphere;
    syncSceneAtmosphereLights(state.scene, hemiRef.current, keyRef.current, fillRef.current, atm);
  }, -3);

  return (
    <>
      <color attach="background" args={[day.skyHorizon]} />
      <fog attach="fog" args={[day.fogColor, day.fogNear, day.fogFar]} />

      {/* Colored anime 4-period lighting rig (1 shadow map on High only) */}
      <hemisphereLight ref={hemiRef} args={[day.hemiSky, day.hemiGround, 1.0]} />
      <directionalLight
        ref={keyRef}
        position={[-16, 26, -34]}
        intensity={day.sunIntensity}
        color={day.sunColor}
        castShadow={preset.shadows}
        shadow-mapSize={[preset.shadowMapSize, preset.shadowMapSize]}
        shadow-camera-near={4}
        shadow-camera-far={90}
        shadow-camera-left={-26}
        shadow-camera-right={26}
        shadow-camera-top={24}
        shadow-camera-bottom={-14}
        shadow-bias={-0.0005}
      />
      {/* Subtle sky/lunar fill from viewer side so vintage reel, line guides & bobber stay readable even at night (AV-10) */}
      <directionalLight
        ref={fillRef}
        position={[6, 8, 10]}
        intensity={day.fillIntensity}
        color={day.fillColor}
      />
    </>
  );
}

export function FishingCanvas({ ariaLabel, active, onReady, onContextLost }: FishingCanvasProps) {
  const qualityTier = useFishingStore((state) => state.qualityTier);
  const preset = QUALITY_PRESETS[qualityTier];

  const onReadyRef = React.useRef(onReady);
  const onContextLostRef = React.useRef(onContextLost);
  const cleanupRef = React.useRef<(() => void) | null>(null);

  React.useEffect(() => {
    onReadyRef.current = onReady;
    onContextLostRef.current = onContextLost;
  }, [onReady, onContextLost]);

  React.useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  const handlePerformanceDecline = React.useCallback(() => {
    useFishingStore.getState().downgradeQualityForPerformance();
  }, []);

  const handleCreated = React.useCallback((state: RootState) => {
    const renderer = state.gl;
    // AV-12: Explicit NeutralToneMapping prevents ACES from desaturating anime sky & water colors.
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const canvasEl = renderer.domElement;
    const handleLost = (event: Event) => {
      event.preventDefault();
      Sentry.captureMessage('Mini Fishing WebGL context lost', {
        level: 'warning',
        tags: {
          game: 'mini-fishing',
          reason: 'webglcontextlost',
        },
      });
      onContextLostRef.current();
    };

    canvasEl.addEventListener('webglcontextlost', handleLost, false);
    cleanupRef.current = () => {
      canvasEl.removeEventListener('webglcontextlost', handleLost, false);
    };

    onReadyRef.current();
  }, []);

  return (
    <div
      className="mf-canvas-layer"
      role="application"
      aria-label={ariaLabel}
      data-quality-tier={qualityTier}
    >
      <Canvas
        frameloop={active ? 'always' : 'never'}
        shadows={preset.shadows}
        dpr={[1, preset.dprMax]}
        camera={{ position: [0, 1.2, 0], fov: 66, near: 0.05, far: 220 }}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
          toneMapping: THREE.NeutralToneMapping,
          toneMappingExposure: 1.0,
        }}
        onCreated={handleCreated}
      >
        {/* TK-21: Automatic quality downgrade if sustained FPS drops below 27 (never during BITING) */}
        <PerformanceMonitor
          ms={350}
          iterations={8}
          bounds={() => [27, 55]}
          onDecline={handlePerformanceDecline}
        />

        <CameraRig />
        <AtmosphereLightingRig qualityTier={qualityTier} />
        <SkyLayer />
        <LakeEnvironment qualityTier={qualityTier} />
        <FishingRodRig />
        <LineAndFloat qualityTier={qualityTier} />
        <FishRig />
        <WaterSurface qualityTier={qualityTier} />
      </Canvas>
    </div>
  );
}
