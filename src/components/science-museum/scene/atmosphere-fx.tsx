'use client';

import * as React from 'react';
import { useFrame } from '@react-three/fiber';
import { damp, dampC } from 'maath/easing';
import * as THREE from 'three';

import type { DeviceProfile } from '@/lib/science-museum/device/device-profile';
import {
  ATMOSPHERE_FRAGMENT_SHADER,
  ATMOSPHERE_PARTICLE_PRESETS,
  ATMOSPHERE_VERTEX_SHADER,
  MAX_ATMOSPHERE_PARTICLES,
  resolveAtmosphereParticleCount,
  seedAtmosphereBuffers,
  stepAtmosphereParticles,
} from '@/lib/science-museum/render/atmosphere-particles';
import type { MuseumSceneBridge } from '@/lib/science-museum/render/scene-registry';
import { useMuseumStore } from '@/lib/science-museum/state/museum-store';
import type { MuseumPhase, ParticleType } from '@/lib/science-museum/types';

export interface AtmosphereFXProps {
  readonly particleType: ParticleType;
  readonly stageId?: string;
  readonly isDark: boolean;
  readonly profile: Pick<DeviceProfile, 'kind' | 'tier' | 'reducedMotion'>;
  readonly degraded: boolean;
  readonly reducedMotion: boolean;
  readonly sceneBridge: MuseumSceneBridge;
}

const MAX_FRAME_DELTA_SECONDS = 0.1;
const STYLE_DAMP_SMOOTH_TIME = 0.35;

function isCosmicPhase(phase: MuseumPhase): boolean {
  return (
    phase === 'BOOTING' ||
    phase === 'INTRO_IDLE' ||
    phase === 'INTRO_FLYTHROUGH' ||
    phase === 'OUTRO'
  );
}

/**
 * Single-draw-call `BufferGeometry` + `THREE.Points` atmospheric particle field
 * supporting all 7 archival era `ParticleType` behaviors within strict Desktop/Tablet/Mobile
 * and `PerformanceMonitor` degradation budgets.
 *
 * Freezes cleanly (zero per-frame position mutation) under `prefers-reduced-motion: reduce`,
 * performs zero `setState` calls inside `useFrame`, and disposes GPU buffers on unmount.
 */
export function AtmosphereFX({
  particleType,
  stageId,
  isDark,
  profile,
  degraded,
  reducedMotion,
  sceneBridge,
}: AtmosphereFXProps) {
  const pointsRef = React.useRef<THREE.Points | null>(null);
  const targetColorRef = React.useRef(new THREE.Color());
  const initializedRef = React.useRef(false);
  const elapsedTimeRef = React.useRef(0);

  const activeCount = resolveAtmosphereParticleCount(
    {
      kind: profile.kind,
      tier: profile.tier,
      reducedMotion: reducedMotion || profile.reducedMotion,
    },
    degraded,
  );

  const stateRef = React.useRef({
    particleType,
    stageId,
    isDark,
    activeCount,
    reducedMotion: reducedMotion || profile.reducedMotion,
  });

  React.useEffect(() => {
    stateRef.current = {
      particleType,
      stageId,
      isDark,
      activeCount,
      reducedMotion: reducedMotion || profile.reducedMotion,
    };
  }, [activeCount, isDark, particleType, profile.reducedMotion, reducedMotion, stageId]);

  const { geometry, material } = React.useMemo(() => {
    const seeded = seedAtmosphereBuffers(MAX_ATMOSPHERE_PARTICLES);
    const nextGeometry = new THREE.BufferGeometry();
    nextGeometry.setAttribute('position', new THREE.BufferAttribute(seeded.positions, 3));
    nextGeometry.setAttribute('aSeed', new THREE.BufferAttribute(seeded.seeds, 1));
    nextGeometry.setAttribute('aScale', new THREE.BufferAttribute(seeded.scales, 1));
    nextGeometry.setDrawRange(0, MAX_ATMOSPHERE_PARTICLES);

    const initialPreset = ATMOSPHERE_PARTICLE_PRESETS.bubbles;
    const nextMaterial = new THREE.ShaderMaterial({
      vertexShader: ATMOSPHERE_VERTEX_SHADER,
      fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      uniforms: {
        uColor: { value: new THREE.Color(initialPreset.colorLight) },
        uOpacity: { value: initialPreset.opacityLight },
        uSize: { value: initialPreset.size },
        uPixelRatio: { value: 1 },
        uShapeMode: { value: initialPreset.shapeMode },
        uTime: { value: 0 },
        uSmolderRatio: { value: 0 },
        uFogColor: { value: new THREE.Color('#EAE5DC') },
        uFogDensity: { value: 0.06 },
      },
    });

    return {
      geometry: nextGeometry,
      material: nextMaterial,
    };
  }, []);

  React.useEffect(() => {
    geometry.setDrawRange(0, activeCount);
  }, [activeCount, geometry]);

  React.useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((state, delta) => {
    const points = pointsRef.current;
    if (!points) {
      return;
    }

    const store = useMuseumStore.getState();
    const shouldHide = store.readingMode || isCosmicPhase(store.phase);
    if (shouldHide) {
      if (points.visible) {
        points.visible = false;
      }
      return;
    }

    if (!points.visible) {
      points.visible = true;
    }

    const shaderMaterial = points.material;
    if (!(shaderMaterial instanceof THREE.ShaderMaterial)) {
      return;
    }

    const live = stateRef.current;
    const isReduced = store.reducedMotion || live.reducedMotion;
    const preset = ATMOSPHERE_PARTICLE_PRESETS[live.particleType];
    const targetHex = live.isDark ? preset.colorDark : preset.colorLight;
    const wakeScale = isReduced ? 1 : 0.25 + 0.75 * sceneBridge.biomeRevealWeight;
    const targetOpacity = (live.isDark ? preset.opacityDark : preset.opacityLight) * wakeScale;
    const dt = Math.min(delta, MAX_FRAME_DELTA_SECONDS);

    const uniforms = shaderMaterial.uniforms;
    const colorUniform = uniforms.uColor?.value as THREE.Color | undefined;
    const opacityUniform = uniforms.uOpacity as { value: number } | undefined;
    const sizeUniform = uniforms.uSize as { value: number } | undefined;
    const pixelRatioUniform = uniforms.uPixelRatio as { value: number } | undefined;
    const shapeModeUniform = uniforms.uShapeMode as { value: number } | undefined;
    const timeUniform = uniforms.uTime as { value: number } | undefined;
    const smolderRatioUniform = uniforms.uSmolderRatio as { value: number } | undefined;
    const fogColorUniform = uniforms.uFogColor?.value as THREE.Color | undefined;
    const fogDensityUniform = uniforms.uFogDensity as { value: number } | undefined;
    const targetSmolderRatio = live.stageId === 'stage-03-purgatorius' ? 0.32 : 0;

    if (pixelRatioUniform) {
      pixelRatioUniform.value = Math.min(state.gl.getPixelRatio(), 2);
    }

    if (shapeModeUniform) {
      shapeModeUniform.value = preset.shapeMode;
    }

    if (state.scene.fog instanceof THREE.FogExp2) {
      fogColorUniform?.copy(state.scene.fog.color);
      if (fogDensityUniform) {
        fogDensityUniform.value = state.scene.fog.density;
      }
    }

    targetColorRef.current.set(targetHex);

    if (!initializedRef.current || isReduced) {
      colorUniform?.copy(targetColorRef.current);
      if (opacityUniform) {
        opacityUniform.value = targetOpacity;
      }
      if (sizeUniform) {
        sizeUniform.value = preset.size;
      }
      if (smolderRatioUniform) {
        smolderRatioUniform.value = targetSmolderRatio;
      }
      initializedRef.current = true;
    } else {
      if (colorUniform) {
        dampC(colorUniform, targetColorRef.current, STYLE_DAMP_SMOOTH_TIME, dt);
      }
      if (opacityUniform) {
        damp(opacityUniform, 'value', targetOpacity, STYLE_DAMP_SMOOTH_TIME, dt);
      }
      if (sizeUniform) {
        damp(sizeUniform, 'value', preset.size, STYLE_DAMP_SMOOTH_TIME, dt);
      }
      if (smolderRatioUniform) {
        damp(smolderRatioUniform, 'value', targetSmolderRatio, STYLE_DAMP_SMOOTH_TIME, dt);
      }
    }

    // Reduced motion keeps static low-density archival particles with zero per-frame position mutation.
    if (isReduced) {
      return;
    }

    elapsedTimeRef.current += dt;

    if (timeUniform) {
      timeUniform.value = elapsedTimeRef.current;
    }

    const positionAttr = points.geometry.getAttribute('position');
    const seedAttr = points.geometry.getAttribute('aSeed');
    if (
      positionAttr instanceof THREE.BufferAttribute &&
      seedAttr instanceof THREE.BufferAttribute
    ) {
      stepAtmosphereParticles(
        positionAttr.array as Float32Array,
        seedAttr.array as Float32Array,
        live.activeCount,
        live.particleType,
        dt,
        elapsedTimeRef.current,
      );
      positionAttr.needsUpdate = true;
    }
  });

  return (
    <points
      ref={pointsRef}
      name="museum_atmosphere_fx"
      geometry={geometry}
      material={material}
      frustumCulled={false}
    />
  );
}
