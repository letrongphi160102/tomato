'use client';

import * as React from 'react';
import { useFrame } from '@react-three/fiber';
import gsap from 'gsap';
import * as THREE from 'three';

import {
  createFresnelAtmosphereMaterial,
  syncFresnelAtmosphereUniforms,
} from '@/components/science-museum/scene/fresnel-atmosphere';
import type { DeviceProfile } from '@/lib/science-museum/device/device-profile';
import {
  ATMOSPHERE_RADIUS,
  COSMIC_BUBBLES_FRAGMENT_SHADER,
  COSMIC_BUBBLES_VERTEX_SHADER,
  COSMIC_CLOUD_LAYER_FRAGMENT_SHADER,
  COSMIC_CLOUD_LAYER_VERTEX_SHADER,
  COSMIC_CORONA_FRAGMENT_SHADER,
  COSMIC_CORONA_VERTEX_SHADER,
  COSMIC_DESCENT_BACKDROP_FRAGMENT_SHADER,
  COSMIC_DESCENT_BACKDROP_VERTEX_SHADER,
  COSMIC_DISTANT_GALAXIES,
  COSMIC_EARTH_CLOUDS_FRAGMENT_SHADER,
  COSMIC_EARTH_CLOUDS_VERTEX_SHADER,
  COSMIC_GODRAYS_FRAGMENT_SHADER,
  COSMIC_GODRAYS_VERTEX_SHADER,
  COSMIC_MILKY_WAY_FRAGMENT_SHADER,
  COSMIC_MILKY_WAY_POSITION,
  COSMIC_MILKY_WAY_ROTATION,
  COSMIC_MILKY_WAY_VERTEX_SHADER,
  COSMIC_MOON_BASE_POSITION,
  COSMIC_MOON_RADIUS,
  COSMIC_OCEAN_SURFACE_FRAGMENT_SHADER,
  COSMIC_OCEAN_SURFACE_VERTEX_SHADER,
  COSMIC_OCEAN_SURFACE_Y,
  COSMIC_STARFIELD_FRAGMENT_SHADER,
  COSMIC_STARFIELD_VERTEX_SHADER,
  COSMIC_SUN_CORONA_RADIUS,
  COSMIC_SUN_FRAGMENT_SHADER,
  COSMIC_SUN_POSITION,
  COSMIC_SUN_RADIUS,
  COSMIC_SUN_VERTEX_SHADER,
  COSMIC_UNDERWATER_BUBBLE_COUNT,
  COSMIC_WATER_SPLASH_FRAGMENT_SHADER,
  COSMIC_WATER_SPLASH_VERTEX_SHADER,
  createMilkyWayRibbonGeometry,
  createProceduralEarthOceanRoughnessTexture,
  createProceduralEarthTexture,
  createProceduralPlanetTexture,
  createProceduralSpiralGalaxyTexture,
  deriveEarthOceanRoughnessTexture,
  EARTH_CLOUD_RADIUS,
  EARTH_CLOUD_SEGMENTS,
  EARTH_RADIUS,
  EARTH_SEGMENTS,
  evaluateIntroFlythroughPose,
  evaluateOutroAscentPose,
  INTRO_BEAT_TIMESTAMPS,
  INTRO_FLYTHROUGH_DURATION_SECONDS,
  INTRO_OCEAN_SPLASH_TIME_SECONDS,
  MAX_COSMIC_STAR_BUFFER,
  OUTRO_ASCENT_DURATION_SECONDS,
  resolveCosmicIntroIdlePose,
  resolveCosmicOutroIdlePose,
  resolveCosmicStarCount,
  resolveEarthTextureUrl,
  seedCosmicStarfieldBuffers,
  seedUnderwaterBubbleBuffers,
} from '@/lib/science-museum/render/cosmic-scene-math';
import {
  clearCosmicCameraOverride,
  setCosmicCameraOverride,
  type MuseumSceneBridge,
} from '@/lib/science-museum/render/scene-registry';
import { useMuseumStore } from '@/lib/science-museum/state/museum-store';
import type { MuseumPhase } from '@/lib/science-museum/types';

export interface CosmicBookendProps {
  readonly profile: Pick<DeviceProfile, 'kind' | 'orientation' | 'tier' | 'reducedMotion'>;
  readonly degraded: boolean;
  readonly reducedMotion: boolean;
  readonly sceneBridge: MuseumSceneBridge;
  readonly onOceanPlunge?: () => void;
}

interface CloudLayerConfig {
  readonly depth: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly baseScale: number;
  readonly rotationZ: number;
  readonly peakOpacity: number;
  readonly parallaxSpeed: number;
  readonly seed: number;
}

const CLOUD_LAYERS: readonly CloudLayerConfig[] = [
  {
    depth: 1.15,
    offsetX: -0.48,
    offsetY: 0.24,
    baseScale: 3.6,
    rotationZ: 0.16,
    peakOpacity: 0.78,
    parallaxSpeed: 1.35,
    seed: 1.1,
  },
  {
    depth: 1.75,
    offsetX: 0.56,
    offsetY: -0.18,
    baseScale: 4.5,
    rotationZ: -0.24,
    peakOpacity: 0.72,
    parallaxSpeed: 1.12,
    seed: 2.7,
  },
  {
    depth: 2.38,
    offsetX: -0.18,
    offsetY: -0.26,
    baseScale: 5.5,
    rotationZ: 0.09,
    peakOpacity: 0.68,
    parallaxSpeed: 0.92,
    seed: 4.3,
  },
  {
    depth: 3.05,
    offsetX: 0.34,
    offsetY: 0.24,
    baseScale: 6.5,
    rotationZ: -0.13,
    peakOpacity: 0.6,
    parallaxSpeed: 0.76,
    seed: 6.1,
  },
  {
    depth: 3.75,
    offsetX: 0.0,
    offsetY: 0.04,
    baseScale: 7.6,
    rotationZ: 0.05,
    peakOpacity: 0.54,
    parallaxSpeed: 0.58,
    seed: 8.4,
  },
];

const MAX_FRAME_DELTA_SECONDS = 0.1;
const INTRO_SUN_DIRECTION: readonly [number, number, number] = [-0.62, 0.24, 0.75];
const OUTRO_SUN_DIRECTION: readonly [number, number, number] = [-0.55, 0.22, 0.8];
const OUTRO_SATELLITE_RADIUS = 2.18;
const OUTRO_SATELLITE_INCLINATION = 0.56;
const OUTRO_SATELLITE_INITIAL_ANGLE = 0.72;
const OUTRO_SATELLITE_SPEED = 0.24;

function setShaderUniformNumber(
  material: THREE.Material | THREE.Material[] | null | undefined,
  uniformKey: string,
  value: number,
): void {
  if (!(material instanceof THREE.ShaderMaterial)) {
    return;
  }
  const uniform = material.uniforms[uniformKey] as { value: number } | undefined;
  if (uniform) {
    uniform.value = value;
  }
}

function isCosmicBookendPhase(phase: MuseumPhase): boolean {
  return (
    phase === 'BOOTING' ||
    phase === 'INTRO_IDLE' ||
    phase === 'INTRO_FLYTHROUGH' ||
    phase === 'OUTRO'
  );
}

/**
 * 5-Act (25s) Cinematic Cosmic Intro & Upgraded 3.0s Orbital Night-Earth Outro mounted permanently
 * inside the single persistent `<Canvas>` in `SceneRoot` (`visible={false}` during exhibits 01-11
 * for 0% gallery GPU overhead; <= 9 active draw calls at peak across the entire experience):
 * - Act 1: Deep intergalactic space & distant tilted spiral galaxies (0-snap launch from INTRO_IDLE)
 * - Act 2: Gliding through the 3D volumetric Milky Way dust corridor
 * - Act 3: Sweeping past a colossal blazing Sun horizon (scientifically honest scale — zero toy planets)
 * - Act 4: Curving past a properly scaled Moon (~0.25x) to Living NASA Earth (ocean glint + 3D FBM clouds)
 * - Act 5: Slow 4-layer descent from space -> sunlit clouds -> animated 3D ocean surface -> splash &
 *          underwater volumetric god-rays + rising micro-bubbles arriving directly at Stage 01 (Pikaia).
 */
export function CosmicBookend({
  profile,
  degraded,
  reducedMotion,
  sceneBridge,
  onOceanPlunge,
}: CosmicBookendProps) {
  const phase = useMuseumStore((state) => state.phase);
  const readingMode = useMuseumStore((state) => state.readingMode);

  const isCosmicVisible = isCosmicBookendPhase(phase);
  const isOutro = phase === 'OUTRO';
  const activeStarCount = resolveCosmicStarCount(profile, degraded);

  const deepSpaceGroupRef = React.useRef<THREE.Group | null>(null);
  const distantGalaxiesRef = React.useRef<THREE.InstancedMesh | null>(null);
  const milkyWayMeshRef = React.useRef<THREE.Mesh | null>(null);
  const sunGroupRef = React.useRef<THREE.Group | null>(null);
  const sunCoreRef = React.useRef<THREE.Mesh | null>(null);
  const sunCoronaRef = React.useRef<THREE.Mesh | null>(null);
  const moonMeshRef = React.useRef<THREE.Mesh | null>(null);

  const earthGroupRef = React.useRef<THREE.Group | null>(null);
  const earthCloudsRef = React.useRef<THREE.Mesh | null>(null);
  const atmosphereMeshRef = React.useRef<THREE.Mesh | null>(null);
  const outroSatelliteRef = React.useRef<THREE.Mesh | null>(null);
  const starPointsRef = React.useRef<THREE.Points | null>(null);

  // Act 5 Space -> Ocean Surface -> Underwater God-Rays & Bubbles rig
  const oceanPlungeGroupRef = React.useRef<THREE.Group | null>(null);
  const descentBackdropRef = React.useRef<THREE.Mesh | null>(null);
  const oceanSurfaceRef = React.useRef<THREE.Mesh | null>(null);
  const waterSplashRef = React.useRef<THREE.Mesh | null>(null);
  const underwaterGodraysRef = React.useRef<THREE.Mesh | null>(null);
  const underwaterBubblesRef = React.useRef<THREE.Points | null>(null);

  const cloudMesh0Ref = React.useRef<THREE.Mesh | null>(null);
  const cloudMesh1Ref = React.useRef<THREE.Mesh | null>(null);
  const cloudMesh2Ref = React.useRef<THREE.Mesh | null>(null);
  const cloudMesh3Ref = React.useRef<THREE.Mesh | null>(null);
  const cloudMesh4Ref = React.useRef<THREE.Mesh | null>(null);

  const profileRef = React.useRef(profile);
  const reducedMotionRef = React.useRef(reducedMotion);
  const onOceanPlungeRef = React.useRef(onOceanPlunge);
  React.useEffect(() => {
    profileRef.current = profile;
  }, [profile]);
  React.useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);
  React.useEffect(() => {
    onOceanPlungeRef.current = onOceanPlunge;
  }, [onOceanPlunge]);

  // Mutable animation refs driven by GSAP timelines & useFrame (zero React re-renders)
  const cloudVeilRef = React.useRef(0);
  const cloudCambrianMixRef = React.useRef(0);
  const cloudDirectionRef = React.useRef<'dive' | 'ascend'>('dive');
  const cloudDriftPhaseRef = React.useRef(0);
  const atmosphereFadeRef = React.useRef(1);
  const introProgressRef = React.useRef(0);
  const oceanStageOpacityRef = React.useRef(0);
  const oceanSubmergeMixRef = React.useRef(0);
  const waterSplashStrengthRef = React.useRef(0);
  const godraysOpacityRef = React.useRef(0);
  const cosmicClockRef = React.useRef(0);

  const loadedTexturesRef = React.useRef<{
    day: THREE.Texture | null;
    dayRoughness: THREE.Texture | null;
    night: THREE.Texture | null;
  }>({
    day: null,
    dayRoughness: null,
    night: null,
  });

  // Reusable scratch vectors for `useFrame` (zero per-frame heap allocations)
  const forwardVecRef = React.useRef(new THREE.Vector3());
  const rightVecRef = React.useRef(new THREE.Vector3());
  const upVecRef = React.useRef(new THREE.Vector3());
  const scratchPosRef = React.useRef<[number, number, number]>([0, 0, 0]);
  const scratchTargetRef = React.useRef<[number, number, number]>([0, 0, 0]);

  const gpuResources = React.useMemo(() => {
    // 1. Multi-temperature deep-space & Milky Way starfield (1 draw call)
    const seededStars = seedCosmicStarfieldBuffers(MAX_COSMIC_STAR_BUFFER);
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.BufferAttribute(seededStars.positions, 3));
    starGeometry.setAttribute('aColor', new THREE.BufferAttribute(seededStars.colors, 3));
    starGeometry.setAttribute('aScale', new THREE.BufferAttribute(seededStars.scales, 1));
    starGeometry.setDrawRange(0, MAX_COSMIC_STAR_BUFFER);

    const starMaterial = new THREE.ShaderMaterial({
      vertexShader: COSMIC_STARFIELD_VERTEX_SHADER,
      fragmentShader: COSMIC_STARFIELD_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uPixelRatio: { value: 1 },
        uBaseSize: { value: 3.1 },
        uOpacity: { value: 0.96 },
      },
    });

    // 2. Distant tilted spiral galaxies (7 instances in 1 draw call)
    const galaxyGeometry = new THREE.PlaneGeometry(1, 1);
    const galaxyTexture = createProceduralSpiralGalaxyTexture();
    const galaxyMaterial = new THREE.MeshBasicMaterial({
      map: galaxyTexture,
      color: new THREE.Color('#ffffff'),
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    // 3. 3D Volumetric Milky Way nebula corridor (3 merged ribbons = 1 draw call)
    const milkyWayGeometry = createMilkyWayRibbonGeometry();
    const milkyWayMaterial = new THREE.ShaderMaterial({
      vertexShader: COSMIC_MILKY_WAY_VERTEX_SHADER,
      fragmentShader: COSMIC_MILKY_WAY_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.66 },
      },
    });

    // 4. Colossal Blazing Sun (Act 3 hero — animated HDR photosphere + massive corona & rays)
    const sunGeometry = new THREE.SphereGeometry(COSMIC_SUN_RADIUS, 48, 48);
    const sunMaterial = new THREE.ShaderMaterial({
      vertexShader: COSMIC_SUN_VERTEX_SHADER,
      fragmentShader: COSMIC_SUN_FRAGMENT_SHADER,
      toneMapped: false,
      uniforms: {
        uTime: { value: 0 },
      },
    });

    const sunCoronaGeometry = new THREE.PlaneGeometry(
      COSMIC_SUN_CORONA_RADIUS * 2,
      COSMIC_SUN_CORONA_RADIUS * 2,
    );
    const sunCoronaMaterial = new THREE.ShaderMaterial({
      vertexShader: COSMIC_CORONA_VERTEX_SHADER,
      fragmentShader: COSMIC_CORONA_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.92 },
      },
    });

    // 5. Properly scaled Moon (~0.25x Earth)
    const moonGeometry = new THREE.SphereGeometry(COSMIC_MOON_RADIUS, 36, 36);
    const moonTexture = createProceduralPlanetTexture('moon');
    const moonMaterial = new THREE.MeshStandardMaterial({
      map: moonTexture,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.08,
    });

    // 6. Living Earth (64x64) + 3D spherical FBM cloud shell + Rayleigh Fresnel + Outro satellite
    const earthGeometry = new THREE.SphereGeometry(EARTH_RADIUS, EARTH_SEGMENTS, EARTH_SEGMENTS);
    const earthCloudGeometry = new THREE.SphereGeometry(
      EARTH_CLOUD_RADIUS,
      EARTH_CLOUD_SEGMENTS,
      EARTH_CLOUD_SEGMENTS,
    );
    const atmosphereGeometry = new THREE.SphereGeometry(
      ATMOSPHERE_RADIUS,
      EARTH_CLOUD_SEGMENTS,
      EARTH_CLOUD_SEGMENTS,
    );
    const satelliteGeometry = new THREE.SphereGeometry(0.017, 12, 12);

    const proceduralDayTexture = createProceduralEarthTexture('day');
    const proceduralDayRoughnessTexture = createProceduralEarthOceanRoughnessTexture();
    const proceduralNightTexture = createProceduralEarthTexture('night');

    const earthDayMaterial = new THREE.MeshStandardMaterial({
      map: proceduralDayTexture,
      roughnessMap: proceduralDayRoughnessTexture,
      roughness: 1.0,
      metalness: 0.06,
      envMapIntensity: 0.06,
      emissive: new THREE.Color('#061426'),
      emissiveIntensity: 0.14,
    });

    const earthCloudMaterial = new THREE.ShaderMaterial({
      vertexShader: COSMIC_EARTH_CLOUDS_VERTEX_SHADER,
      fragmentShader: COSMIC_EARTH_CLOUDS_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.88 },
        uSunDirection: {
          value: new THREE.Vector3(
            INTRO_SUN_DIRECTION[0],
            INTRO_SUN_DIRECTION[1],
            INTRO_SUN_DIRECTION[2],
          ).normalize(),
        },
      },
    });

    const earthNightMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#0f1624'),
      map: proceduralNightTexture,
      emissive: new THREE.Color('#ffd38a'),
      emissiveMap: proceduralNightTexture,
      emissiveIntensity: 1.8,
      roughness: 0.88,
      metalness: 0.05,
    });

    const atmosphereMaterial = createFresnelAtmosphereMaterial({
      glowColor: '#63B4FF',
      power: 3.3,
      intensity: 1.15,
      opacity: 1,
      sunDirection: INTRO_SUN_DIRECTION,
      nightFloor: 0.22,
    });

    const satelliteMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.9, 1.72, 1.3),
      toneMapped: false,
    });

    // 7. Act 5 Space -> Ocean Surface -> Underwater God-Rays & Bubbles rig
    const descentBackdropGeometry = new THREE.SphereGeometry(28, 32, 24);
    const descentBackdropMaterial = new THREE.ShaderMaterial({
      vertexShader: COSMIC_DESCENT_BACKDROP_VERTEX_SHADER,
      fragmentShader: COSMIC_DESCENT_BACKDROP_FRAGMENT_SHADER,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uOpacity: { value: 0 },
        uSubmergeMix: { value: 0 },
      },
    });

    const oceanSurfaceGeometry = new THREE.PlaneGeometry(48, 48, 64, 64);
    const oceanSurfaceMaterial = new THREE.ShaderMaterial({
      vertexShader: COSMIC_OCEAN_SURFACE_VERTEX_SHADER,
      fragmentShader: COSMIC_OCEAN_SURFACE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uSubmergeMix: { value: 0 },
      },
    });

    const waterSplashGeometry = new THREE.PlaneGeometry(1, 1);
    const waterSplashMaterial = new THREE.ShaderMaterial({
      vertexShader: COSMIC_WATER_SPLASH_VERTEX_SHADER,
      fragmentShader: COSMIC_WATER_SPLASH_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uTime: { value: 0 },
        uStrength: { value: 0 },
      },
    });

    const godraysGeometry = new THREE.PlaneGeometry(14, 7.5);
    const godraysMaterial = new THREE.ShaderMaterial({
      vertexShader: COSMIC_GODRAYS_VERTEX_SHADER,
      fragmentShader: COSMIC_GODRAYS_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
    });

    const seededBubbles = seedUnderwaterBubbleBuffers(COSMIC_UNDERWATER_BUBBLE_COUNT);
    const bubblesGeometry = new THREE.BufferGeometry();
    bubblesGeometry.setAttribute('position', new THREE.BufferAttribute(seededBubbles.positions, 3));
    bubblesGeometry.setAttribute('aScale', new THREE.BufferAttribute(seededBubbles.scales, 1));
    bubblesGeometry.setAttribute('aPhase', new THREE.BufferAttribute(seededBubbles.phases, 1));
    const bubblesMaterial = new THREE.ShaderMaterial({
      vertexShader: COSMIC_BUBBLES_VERTEX_SHADER,
      fragmentShader: COSMIC_BUBBLES_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 0 },
      },
    });

    // 8. 5 soft-lit volumetric shader cloud planes for Act 5 atmospheric entry & Outro ascent
    const cloudGeometry = new THREE.PlaneGeometry(1, 1);
    const cloudMaterials = CLOUD_LAYERS.map(
      (layer) =>
        new THREE.ShaderMaterial({
          vertexShader: COSMIC_CLOUD_LAYER_VERTEX_SHADER,
          fragmentShader: COSMIC_CLOUD_LAYER_FRAGMENT_SHADER,
          transparent: true,
          depthWrite: false,
          depthTest: false,
          uniforms: {
            uTime: { value: 0 },
            uSeed: { value: layer.seed },
            uOpacity: { value: 0 },
            uCambrianMix: { value: 0 },
            uNightMode: { value: 0 },
          },
        }),
    );

    return {
      starGeometry,
      starMaterial,
      galaxyGeometry,
      galaxyTexture,
      galaxyMaterial,
      milkyWayGeometry,
      milkyWayMaterial,
      sunGeometry,
      sunMaterial,
      sunCoronaGeometry,
      sunCoronaMaterial,
      moonGeometry,
      moonTexture,
      moonMaterial,
      earthGeometry,
      earthCloudGeometry,
      atmosphereGeometry,
      satelliteGeometry,
      proceduralDayTexture,
      proceduralDayRoughnessTexture,
      proceduralNightTexture,
      earthDayMaterial,
      earthCloudMaterial,
      earthNightMaterial,
      atmosphereMaterial,
      satelliteMaterial,
      descentBackdropGeometry,
      descentBackdropMaterial,
      oceanSurfaceGeometry,
      oceanSurfaceMaterial,
      waterSplashGeometry,
      waterSplashMaterial,
      godraysGeometry,
      godraysMaterial,
      bubblesGeometry,
      bubblesMaterial,
      cloudGeometry,
      cloudMaterials,
    };
  }, []);

  // Populate the 7 distant tilted spiral galaxies once into the single InstancedMesh draw call.
  React.useEffect(() => {
    const instanced = distantGalaxiesRef.current;
    if (!instanced) {
      return;
    }
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const euler = new THREE.Euler();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const color = new THREE.Color();

    COSMIC_DISTANT_GALAXIES.forEach((galaxy, index) => {
      position.set(galaxy.position[0], galaxy.position[1], galaxy.position[2]);
      euler.set(galaxy.rotation[0], galaxy.rotation[1], galaxy.rotation[2]);
      quaternion.setFromEuler(euler);
      scale.set(galaxy.scale, galaxy.scale, 1);
      matrix.compose(position, quaternion, scale);
      instanced.setMatrixAt(index, matrix);
      color.set(galaxy.colorHex);
      instanced.setColorAt(index, color);
    });

    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) {
      instanced.instanceColor.needsUpdate = true;
    }
  }, []);

  // Keep starfield draw range within active device/degraded budget.
  React.useEffect(() => {
    gpuResources.starGeometry.setDrawRange(0, activeStarCount);
  }, [activeStarCount, gpuResources]);

  // Asynchronously upgrade procedural fallback Earth textures to local NASA Blue/Black Marble WebP
  // and derive a coastline-accurate ocean roughnessMap once on offscreen canvas (0 external CDNs).
  React.useEffect(() => {
    let cancelled = false;
    const loader = new THREE.TextureLoader();

    const dayUrl = resolveEarthTextureUrl('day', profile.kind);
    const nightUrl = resolveEarthTextureUrl('night', profile.kind);

    loader.load(
      dayUrl,
      (texture) => {
        if (cancelled) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = profile.kind === 'mobile' ? 2 : 4;
        texture.needsUpdate = true;

        const prevDay = loadedTexturesRef.current.day;
        loadedTexturesRef.current.day = texture;
        gpuResources.earthDayMaterial.map = texture;

        const derivedRoughness = deriveEarthOceanRoughnessTexture(
          texture.image as CanvasImageSource | undefined,
        );
        if (derivedRoughness) {
          const prevRough = loadedTexturesRef.current.dayRoughness;
          loadedTexturesRef.current.dayRoughness = derivedRoughness;
          gpuResources.earthDayMaterial.roughnessMap = derivedRoughness;
          if (prevRough && prevRough !== derivedRoughness) {
            prevRough.dispose();
          }
        }

        gpuResources.earthDayMaterial.needsUpdate = true;
        if (prevDay && prevDay !== texture) {
          prevDay.dispose();
        }
      },
      undefined,
      () => {
        // Retain deterministic procedural canvas fallback cleanly on load error/offline test.
      },
    );

    loader.load(
      nightUrl,
      (texture) => {
        if (cancelled) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = profile.kind === 'mobile' ? 2 : 4;
        texture.needsUpdate = true;

        const prevNight = loadedTexturesRef.current.night;
        loadedTexturesRef.current.night = texture;
        gpuResources.earthNightMaterial.map = texture;
        gpuResources.earthNightMaterial.emissiveMap = texture;
        gpuResources.earthNightMaterial.needsUpdate = true;
        if (prevNight && prevNight !== texture) {
          prevNight.dispose();
        }
      },
      undefined,
      () => {
        // Retain deterministic procedural canvas fallback cleanly on load error/offline test.
      },
    );

    return () => {
      cancelled = true;
    };
  }, [gpuResources, profile.kind]);

  // Dispose 100% of GPU geometries, materials, procedural textures, and loaded WebP textures on unmount.
  React.useEffect(() => {
    const loadedRef = loadedTexturesRef;
    return () => {
      clearCosmicCameraOverride(sceneBridge, true);
      gpuResources.starGeometry.dispose();
      gpuResources.starMaterial.dispose();
      gpuResources.galaxyGeometry.dispose();
      gpuResources.galaxyTexture.dispose();
      gpuResources.galaxyMaterial.dispose();
      gpuResources.milkyWayGeometry.dispose();
      gpuResources.milkyWayMaterial.dispose();
      gpuResources.sunGeometry.dispose();
      gpuResources.sunMaterial.dispose();
      gpuResources.sunCoronaGeometry.dispose();
      gpuResources.sunCoronaMaterial.dispose();
      gpuResources.moonGeometry.dispose();
      gpuResources.moonTexture.dispose();
      gpuResources.moonMaterial.dispose();
      gpuResources.earthGeometry.dispose();
      gpuResources.earthCloudGeometry.dispose();
      gpuResources.atmosphereGeometry.dispose();
      gpuResources.satelliteGeometry.dispose();
      gpuResources.proceduralDayTexture.dispose();
      gpuResources.proceduralDayRoughnessTexture.dispose();
      gpuResources.proceduralNightTexture.dispose();
      gpuResources.earthDayMaterial.dispose();
      gpuResources.earthCloudMaterial.dispose();
      gpuResources.earthNightMaterial.dispose();
      gpuResources.atmosphereMaterial.dispose();
      gpuResources.satelliteMaterial.dispose();
      gpuResources.descentBackdropGeometry.dispose();
      gpuResources.descentBackdropMaterial.dispose();
      gpuResources.oceanSurfaceGeometry.dispose();
      gpuResources.oceanSurfaceMaterial.dispose();
      gpuResources.waterSplashGeometry.dispose();
      gpuResources.waterSplashMaterial.dispose();
      gpuResources.godraysGeometry.dispose();
      gpuResources.godraysMaterial.dispose();
      gpuResources.bubblesGeometry.dispose();
      gpuResources.bubblesMaterial.dispose();
      gpuResources.cloudGeometry.dispose();
      for (const material of gpuResources.cloudMaterials) {
        material.dispose();
      }

      loadedRef.current.day?.dispose();
      loadedRef.current.dayRoughness?.dispose();
      loadedRef.current.night?.dispose();
      loadedRef.current.day = null;
      loadedRef.current.dayRoughness = null;
      loadedRef.current.night = null;
    };
  }, [gpuResources, sceneBridge]);

  // Orchestrate camera poses & GSAP timelines across BOOTING, INTRO_IDLE, INTRO_FLYTHROUGH, and OUTRO.
  React.useEffect(() => {
    const resetPlungeRefs = () => {
      cloudVeilRef.current = 0;
      cloudCambrianMixRef.current = 0;
      atmosphereFadeRef.current = 1;
      introProgressRef.current = 0;
      oceanStageOpacityRef.current = 0;
      oceanSubmergeMixRef.current = 0;
      waterSplashStrengthRef.current = 0;
      godraysOpacityRef.current = 0;
    };

    if (readingMode || !isCosmicBookendPhase(phase)) {
      resetPlungeRefs();
      clearCosmicCameraOverride(sceneBridge, false);
      return undefined;
    }

    if (phase === 'BOOTING' || phase === 'INTRO_IDLE') {
      resetPlungeRefs();
      const idlePose = resolveCosmicIntroIdlePose(profileRef.current);
      setCosmicCameraOverride(sceneBridge, idlePose.position, idlePose.target, idlePose.fov, false);

      return () => {
        const nextPhase = useMuseumStore.getState().phase;
        if (!isCosmicBookendPhase(nextPhase)) {
          clearCosmicCameraOverride(sceneBridge, true);
        }
      };
    }

    if (phase === 'INTRO_FLYTHROUGH') {
      let cancelled = false;
      let completedNormally = false;
      cloudDirectionRef.current = 'dive';
      resetPlungeRefs();
      cloudDriftPhaseRef.current = 0;

      const proxy = {
        progress: 0,
        cloudVeil: 0,
        cambrianMix: 0,
        atmosphereFade: 1,
        oceanStageOpacity: 0,
        oceanSubmergeMix: 0,
        waterSplash: 0,
        godraysOpacity: 0,
      };

      const applyFlythroughSample = () => {
        if (cancelled) {
          return;
        }
        const fov = evaluateIntroFlythroughPose(
          proxy.progress,
          profileRef.current,
          scratchPosRef.current,
          scratchTargetRef.current,
        );
        setCosmicCameraOverride(
          sceneBridge,
          scratchPosRef.current,
          scratchTargetRef.current,
          fov,
          true,
        );
        introProgressRef.current = proxy.progress;
        cloudVeilRef.current = proxy.cloudVeil;
        cloudCambrianMixRef.current = proxy.cambrianMix;
        cloudDriftPhaseRef.current = proxy.progress;
        atmosphereFadeRef.current = proxy.atmosphereFade;
        oceanStageOpacityRef.current = proxy.oceanStageOpacity;
        oceanSubmergeMixRef.current = proxy.oceanSubmergeMix;
        waterSplashStrengthRef.current = proxy.waterSplash;
        godraysOpacityRef.current = proxy.godraysOpacity;
      };

      const dispatchBeat = (beatIndex: number) => {
        if (cancelled) {
          return;
        }
        const currentStore = useMuseumStore.getState();
        if (currentStore.phase === 'INTRO_FLYTHROUGH') {
          currentStore.dispatch({ type: 'SET_INTRO_BEAT', beatIndex });
        }
      };

      // Seed frame 0 immediately (identical to INTRO_IDLE -> 0.0 snap on Start)
      applyFlythroughSample();

      const timeline = gsap.timeline({
        onComplete: () => {
          if (cancelled) {
            return;
          }
          const currentStore = useMuseumStore.getState();
          if (currentStore.phase !== 'INTRO_FLYTHROUGH') {
            return;
          }
          completedNormally = true;
          resetPlungeRefs();
          // Camera already settled directly onto Stage 01 Pikaia pose; seamless handoff!
          clearCosmicCameraOverride(sceneBridge, false);
          currentStore.dispatch({ type: 'INTRO_DONE' });
        },
      });

      // Linear wall-clock 25s progress; C1 acceleration/deceleration curve lives in evaluateIntroFlythroughPose
      timeline.to(
        proxy,
        {
          progress: 1,
          duration: INTRO_FLYTHROUGH_DURATION_SECONDS,
          ease: 'none',
          onUpdate: applyFlythroughSample,
        },
        0,
      );

      // Exact 5-Act poetic narration beat timestamps: 0.0s, 4.0s, 8.5s, 13.0s, 17.5s
      timeline.call(() => dispatchBeat(1), [], INTRO_BEAT_TIMESTAMPS[1]);
      timeline.call(() => dispatchBeat(2), [], INTRO_BEAT_TIMESTAMPS[2]);
      timeline.call(() => dispatchBeat(3), [], INTRO_BEAT_TIMESTAMPS[3]);
      timeline.call(() => dispatchBeat(4), [], INTRO_BEAT_TIMESTAMPS[4]);

      // Act 5A/5B (17.8s -> 20.9s): Sunlit silver cumulus clouds swell around camera as Earth fades behind them,
      // then part cleanly (20.1s -> 21.6s) to reveal the glittering animated 3D Ocean Surface below!
      timeline.to(
        proxy,
        {
          cloudVeil: 1,
          duration: 2.0,
          ease: 'power2.inOut',
          onUpdate: applyFlythroughSample,
        },
        17.85,
      );
      timeline.to(
        proxy,
        {
          atmosphereFade: 0.15,
          duration: 1.8,
          ease: 'power2.in',
          onUpdate: applyFlythroughSample,
        },
        18.2,
      );
      timeline.to(
        proxy,
        {
          oceanStageOpacity: 1,
          duration: 1.25,
          ease: 'power2.inOut',
          onUpdate: applyFlythroughSample,
        },
        19.15,
      );
      timeline.to(
        proxy,
        {
          cambrianMix: 0.25,
          duration: 1.4,
          ease: 'sine.inOut',
          onUpdate: applyFlythroughSample,
        },
        19.6,
      );
      // Clouds part smoothly so the sunlit 3D rolling ocean fills the viewport (20.1s -> 21.65s)
      timeline.to(
        proxy,
        {
          cloudVeil: 0,
          duration: 1.55,
          ease: 'power2.out',
          onUpdate: applyFlythroughSample,
        },
        20.1,
      );

      // Act 5C -> 5D (~22.2s): Camera breaks through y = 2.18 ocean surface!
      // Triggers procedural splash + muffled underwater Web Audio foley, water-entry refraction veil,
      // Cambrian sky-to-underwater color shift, volumetric god-rays, and rising micro-bubbles.
      timeline.call(
        () => {
          if (!cancelled) {
            onOceanPlungeRef.current?.();
          }
        },
        [],
        INTRO_OCEAN_SPLASH_TIME_SECONDS - 0.08,
      );
      timeline.to(
        proxy,
        {
          waterSplash: 0.72,
          duration: 0.34,
          ease: 'power2.out',
          onUpdate: applyFlythroughSample,
        },
        INTRO_OCEAN_SPLASH_TIME_SECONDS - 0.12,
      );
      timeline.to(
        proxy,
        {
          waterSplash: 0,
          duration: 0.88,
          ease: 'power2.inOut',
          onUpdate: applyFlythroughSample,
        },
        INTRO_OCEAN_SPLASH_TIME_SECONDS + 0.24,
      );
      timeline.to(
        proxy,
        {
          oceanSubmergeMix: 1,
          duration: 1.05,
          ease: 'power2.inOut',
          onUpdate: applyFlythroughSample,
        },
        INTRO_OCEAN_SPLASH_TIME_SECONDS - 0.2,
      );
      timeline.to(
        proxy,
        {
          godraysOpacity: 0.92,
          duration: 0.95,
          ease: 'power2.out',
          onUpdate: applyFlythroughSample,
        },
        INTRO_OCEAN_SPLASH_TIME_SECONDS + 0.05,
      );
      // Softly dissolve god-rays & surface sheen over the final 0.85s into Stage 01 Pikaia
      timeline.to(
        proxy,
        {
          godraysOpacity: 0,
          duration: 0.85,
          ease: 'power2.in',
          onUpdate: applyFlythroughSample,
        },
        INTRO_FLYTHROUGH_DURATION_SECONDS - 0.85,
      );

      return () => {
        cancelled = true;
        timeline.kill();
        resetPlungeRefs();
        if (!completedNormally) {
          clearCosmicCameraOverride(sceneBridge, true);
        }
      };
    }

    // OUTRO: 3.0s graceful orbital ascent out of Stage 11 over glowing NASA Black Marble Earth
    const settledOutroPose = resolveCosmicOutroIdlePose(profileRef.current);

    if (reducedMotion) {
      resetPlungeRefs();
      setCosmicCameraOverride(
        sceneBridge,
        settledOutroPose.position,
        settledOutroPose.target,
        settledOutroPose.fov,
        false,
      );

      return () => {
        const nextPhase = useMuseumStore.getState().phase;
        if (!isCosmicBookendPhase(nextPhase)) {
          clearCosmicCameraOverride(sceneBridge, true);
        }
      };
    }

    let cancelled = false;
    cloudDirectionRef.current = 'ascend';
    resetPlungeRefs();
    cloudVeilRef.current = 0.85;
    cloudDriftPhaseRef.current = 0;
    atmosphereFadeRef.current = 0.6;

    const proxy = {
      progress: 0,
      cloudVeil: 0.85,
      atmosphereFade: 0.6,
    };

    const applyAscentSample = () => {
      if (cancelled) {
        return;
      }
      const fov = evaluateOutroAscentPose(
        proxy.progress,
        profileRef.current,
        scratchPosRef.current,
        scratchTargetRef.current,
      );
      setCosmicCameraOverride(
        sceneBridge,
        scratchPosRef.current,
        scratchTargetRef.current,
        fov,
        true,
      );
      cloudVeilRef.current = proxy.cloudVeil;
      cloudDriftPhaseRef.current = proxy.progress;
      atmosphereFadeRef.current = proxy.atmosphereFade;
    };

    applyAscentSample();

    const ascentTimeline = gsap.timeline({
      onComplete: () => {
        if (cancelled) {
          return;
        }
        cloudVeilRef.current = 0;
        atmosphereFadeRef.current = 1;
        const settled = resolveCosmicOutroIdlePose(profileRef.current);
        setCosmicCameraOverride(sceneBridge, settled.position, settled.target, settled.fov, false);
      },
    });

    ascentTimeline.to(
      proxy,
      {
        progress: 1,
        duration: OUTRO_ASCENT_DURATION_SECONDS,
        ease: 'power2.out',
        onUpdate: applyAscentSample,
      },
      0,
    );
    ascentTimeline.to(
      proxy,
      {
        cloudVeil: 0,
        duration: 1.85,
        ease: 'power2.out',
        onUpdate: applyAscentSample,
      },
      0.18,
    );
    ascentTimeline.to(
      proxy,
      {
        atmosphereFade: 1,
        duration: 1.5,
        ease: 'power2.out',
        onUpdate: applyAscentSample,
      },
      0.35,
    );

    return () => {
      cancelled = true;
      ascentTimeline.kill();
      resetPlungeRefs();
      const nextPhase = useMuseumStore.getState().phase;
      if (!isCosmicBookendPhase(nextPhase)) {
        clearCosmicCameraOverride(sceneBridge, true);
      }
    };
  }, [phase, readingMode, reducedMotion, sceneBridge]);

  // Keep idle cosmic camera framed accurately if viewport orientation/size changes during INTRO_IDLE or OUTRO.
  React.useEffect(() => {
    if (readingMode) {
      return;
    }
    if (phase === 'BOOTING' || phase === 'INTRO_IDLE') {
      const idlePose = resolveCosmicIntroIdlePose(profile);
      setCosmicCameraOverride(sceneBridge, idlePose.position, idlePose.target, idlePose.fov, false);
    } else if (phase === 'OUTRO' && !sceneBridge.cosmicCamera.direct) {
      const outroPose = resolveCosmicOutroIdlePose(profile);
      setCosmicCameraOverride(
        sceneBridge,
        outroPose.position,
        outroPose.target,
        outroPose.fov,
        false,
      );
    }
  }, [phase, profile, readingMode, sceneBridge]);

  // Per-frame cosmic animation: staged depth reveals, Milky Way drift, colossal Sun corona billboard,
  // 3D FBM Earth cloud shell, Rayleigh Fresnel, Outro satellite, 5-layer clouds, and 4-layer Ocean Plunge
  // (strictly 0 setState and 0 heap allocations per frame).
  useFrame((state, delta) => {
    const store = useMuseumStore.getState();
    if (store.readingMode || !isCosmicBookendPhase(store.phase)) {
      return;
    }

    const dt = Math.min(delta, MAX_FRAME_DELTA_SECONDS);
    const isReduced = store.reducedMotion || reducedMotionRef.current;
    const isOutroPhase = store.phase === 'OUTRO';
    const isFlythrough = store.phase === 'INTRO_FLYTHROUGH';
    const progress = introProgressRef.current;
    const oceanOpacity = oceanStageOpacityRef.current;
    const submergeMix = oceanSubmergeMixRef.current;
    const splashStrength = waterSplashStrengthRef.current;
    const godraysOpacity = godraysOpacityRef.current;

    if (!isReduced) {
      cosmicClockRef.current += dt;
    }
    const elapsed = cosmicClockRef.current;
    const pixelRatio = Math.min(state.gl.getPixelRatio(), 2);

    // Staged cinematic visibility (zero scale contradictions, <= 9 draw calls at peak):
    // - Act 1 & 2 (progress < 0.34): Deep space galaxies + Milky Way nebula ONLY
    // - Act 3 (0.24..0.54): Colossal Blazing Sun fills left horizon (Earth NOT visible yet!)
    // - Act 4 (0.44..0.80): Properly scaled Moon (~0.25x) + Living NASA Earth (Sun behind camera!)
    // - Act 5B..5D (oceanOpacity > 0.01): Earth hides cleanly behind thick sunlit clouds as the
    //   3D Animated Ocean Surface -> Splash Veil -> Underwater God-Rays & Bubbles rig takes over!
    const inOceanStage = isFlythrough && oceanOpacity > 0.01;
    const hideSpaceForOcean = isFlythrough && oceanOpacity > 0.78;
    const showDeepSpace = !isOutroPhase && (!isFlythrough || progress < 0.44);
    const sunRevealT = isFlythrough
      ? Math.max(0, Math.min(1, (progress - 0.24) / 0.12)) *
        Math.max(0, Math.min(1, (0.56 - progress) / 0.1))
      : 0;
    const showSun = !isOutroPhase && sunRevealT > 0.01;
    const showEarth = isOutroPhase || (isFlythrough && progress > 0.44 && !hideSpaceForOcean);
    const showMoon = !isOutroPhase && isFlythrough && progress > 0.44 && progress < 0.72;

    if (starPointsRef.current) {
      const showStars = !hideSpaceForOcean;
      if (starPointsRef.current.visible !== showStars) {
        starPointsRef.current.visible = showStars;
      }
      if (showStars) {
        setShaderUniformNumber(starPointsRef.current.material, 'uPixelRatio', pixelRatio);
      }
    }

    if (deepSpaceGroupRef.current && deepSpaceGroupRef.current.visible !== showDeepSpace) {
      deepSpaceGroupRef.current.visible = showDeepSpace;
    }
    if (showDeepSpace) {
      setShaderUniformNumber(milkyWayMeshRef.current?.material, 'uTime', elapsed);
    }

    if (sunGroupRef.current) {
      if (sunGroupRef.current.visible !== showSun) {
        sunGroupRef.current.visible = showSun;
      }
      if (showSun) {
        const sunScale = 0.72 + 0.28 * sunRevealT;
        sunGroupRef.current.scale.set(sunScale, sunScale, sunScale);
        setShaderUniformNumber(sunCoreRef.current?.material, 'uTime', elapsed);
        setShaderUniformNumber(sunCoronaRef.current?.material, 'uTime', elapsed);
        setShaderUniformNumber(sunCoronaRef.current?.material, 'uOpacity', 0.92 * sunRevealT);
        if (sunCoronaRef.current) {
          sunCoronaRef.current.quaternion.copy(state.camera.quaternion);
        }
      }
    }

    if (moonMeshRef.current) {
      if (moonMeshRef.current.visible !== showMoon) {
        moonMeshRef.current.visible = showMoon;
      }
      if (!isReduced && showMoon) {
        moonMeshRef.current.rotation.y += dt * 0.035;
      }
    }

    if (earthGroupRef.current && earthGroupRef.current.visible !== showEarth) {
      earthGroupRef.current.visible = showEarth;
    }

    if (showEarth) {
      syncFresnelAtmosphereUniforms(atmosphereMeshRef.current?.material, {
        glowColorHex: isOutroPhase ? '#4A92FF' : '#63B4FF',
        intensity: isOutroPhase ? 1.32 : 1.16,
        opacity: atmosphereFadeRef.current,
        sunDirection: isOutroPhase ? OUTRO_SUN_DIRECTION : INTRO_SUN_DIRECTION,
        nightFloor: isOutroPhase ? 0.36 : 0.2,
      });

      if (!isReduced) {
        if (earthGroupRef.current) {
          const spinSpeed = isOutroPhase ? 0.03 : 0.042;
          earthGroupRef.current.rotation.y += dt * spinSpeed;
        }
        if (earthCloudsRef.current && !isOutroPhase) {
          earthCloudsRef.current.rotation.y += dt * 0.016;
          setShaderUniformNumber(earthCloudsRef.current.material, 'uTime', elapsed);
        }
      }
    }

    if (!isReduced) {
      if (starPointsRef.current && starPointsRef.current.visible) {
        starPointsRef.current.rotation.y += dt * 0.0022;
      }
      if (milkyWayMeshRef.current && showDeepSpace) {
        milkyWayMeshRef.current.rotation.z =
          COSMIC_MILKY_WAY_ROTATION[2] + Math.sin(elapsed * 0.08) * 0.015;
      }
    }

    // Outro orbital satellite beacon
    if (outroSatelliteRef.current) {
      outroSatelliteRef.current.visible = isOutroPhase;
      if (isOutroPhase) {
        const orbitAngle = OUTRO_SATELLITE_INITIAL_ANGLE + elapsed * OUTRO_SATELLITE_SPEED;
        const ox = Math.cos(orbitAngle) * OUTRO_SATELLITE_RADIUS;
        const oz = Math.sin(orbitAngle) * OUTRO_SATELLITE_RADIUS;
        const oy =
          Math.sin(orbitAngle) * OUTRO_SATELLITE_RADIUS * Math.sin(OUTRO_SATELLITE_INCLINATION);
        outroSatelliteRef.current.position.set(ox, oy, oz * Math.cos(OUTRO_SATELLITE_INCLINATION));
      }
    }

    const forward = forwardVecRef.current;
    const right = rightVecRef.current;
    const up = upVecRef.current;
    state.camera.getWorldDirection(forward);
    right.set(1, 0, 0).applyQuaternion(state.camera.quaternion);
    up.set(0, 1, 0).applyQuaternion(state.camera.quaternion);

    // Act 5B..5D: Animated 3D Ocean Surface + Sky/Underwater Backdrop + Splash Veil + God-Rays + Bubbles
    if (oceanPlungeGroupRef.current) {
      if (oceanPlungeGroupRef.current.visible !== inOceanStage) {
        oceanPlungeGroupRef.current.visible = inOceanStage;
      }
      if (inOceanStage) {
        if (descentBackdropRef.current) {
          descentBackdropRef.current.position.copy(state.camera.position);
          setShaderUniformNumber(descentBackdropRef.current.material, 'uOpacity', oceanOpacity);
          setShaderUniformNumber(descentBackdropRef.current.material, 'uSubmergeMix', submergeMix);
        }

        if (oceanSurfaceRef.current) {
          const surfaceFade = Math.max(0, 1 - Math.max(0, (progress - 0.96) / 0.04));
          setShaderUniformNumber(oceanSurfaceRef.current.material, 'uTime', elapsed);
          setShaderUniformNumber(
            oceanSurfaceRef.current.material,
            'uOpacity',
            oceanOpacity * surfaceFade,
          );
          setShaderUniformNumber(oceanSurfaceRef.current.material, 'uSubmergeMix', submergeMix);
        }

        if (waterSplashRef.current) {
          const showSplash = splashStrength > 0.004;
          waterSplashRef.current.visible = showSplash;
          if (showSplash) {
            waterSplashRef.current.position
              .copy(state.camera.position)
              .addScaledVector(forward, 0.75);
            waterSplashRef.current.quaternion.copy(state.camera.quaternion);
            waterSplashRef.current.scale.set(2.8, 1.9, 1);
            setShaderUniformNumber(waterSplashRef.current.material, 'uTime', elapsed);
            setShaderUniformNumber(waterSplashRef.current.material, 'uStrength', splashStrength);
          }
        }

        if (underwaterGodraysRef.current) {
          const showGodrays = godraysOpacity > 0.004;
          underwaterGodraysRef.current.visible = showGodrays;
          if (showGodrays) {
            setShaderUniformNumber(underwaterGodraysRef.current.material, 'uTime', elapsed);
            setShaderUniformNumber(
              underwaterGodraysRef.current.material,
              'uOpacity',
              godraysOpacity,
            );
          }
        }

        if (underwaterBubblesRef.current) {
          const showBubbles = godraysOpacity > 0.004;
          underwaterBubblesRef.current.visible = showBubbles;
          if (showBubbles) {
            setShaderUniformNumber(underwaterBubblesRef.current.material, 'uTime', elapsed);
            setShaderUniformNumber(
              underwaterBubblesRef.current.material,
              'uPixelRatio',
              pixelRatio,
            );
            setShaderUniformNumber(
              underwaterBubblesRef.current.material,
              'uOpacity',
              godraysOpacity,
            );
          }
        }
      }
    }

    // Update 5 camera-aligned soft-lit shader cloud planes (hidden = 0 draw calls when veil is 0)
    const veil = cloudVeilRef.current;
    const cloudMeshes: readonly (THREE.Mesh | null)[] = [
      cloudMesh0Ref.current,
      cloudMesh1Ref.current,
      cloudMesh2Ref.current,
      cloudMesh3Ref.current,
      cloudMesh4Ref.current,
    ];

    if (veil <= 0.004) {
      for (const mesh of cloudMeshes) {
        if (mesh && mesh.visible) {
          mesh.visible = false;
        }
      }
      return;
    }

    const isDive = cloudDirectionRef.current === 'dive';
    const drift = cloudDriftPhaseRef.current;
    const cambrianMix = cloudCambrianMixRef.current;
    const nightModeValue = isDive ? 0 : 1;

    for (let i = 0; i < CLOUD_LAYERS.length; i += 1) {
      const layer = CLOUD_LAYERS[i];
      const mesh = cloudMeshes[i];
      if (!layer || !mesh) {
        continue;
      }

      mesh.visible = true;
      const depthShift = isDive
        ? -drift * 0.65 * layer.parallaxSpeed
        : drift * 0.9 * layer.parallaxSpeed;
      const depth = Math.max(0.72, layer.depth + depthShift);
      const verticalSweep = isDive
        ? (1 - veil) * 0.18 * layer.parallaxSpeed
        : -drift * 0.48 * layer.parallaxSpeed;
      const scale =
        layer.baseScale * (isDive ? 0.88 + veil * 0.65 * layer.parallaxSpeed : 1.18 - drift * 0.24);

      mesh.position
        .copy(state.camera.position)
        .addScaledVector(forward, depth)
        .addScaledVector(right, layer.offsetX * (0.72 + veil * 0.45))
        .addScaledVector(up, layer.offsetY + verticalSweep);

      mesh.quaternion.copy(state.camera.quaternion);
      mesh.rotateZ(layer.rotationZ + (isDive ? drift * 0.16 * layer.parallaxSpeed : -drift * 0.12));
      mesh.scale.set(scale, scale, 1);

      setShaderUniformNumber(mesh.material, 'uTime', elapsed * layer.parallaxSpeed);
      setShaderUniformNumber(mesh.material, 'uOpacity', Math.min(1, veil * layer.peakOpacity));
      setShaderUniformNumber(mesh.material, 'uCambrianMix', cambrianMix);
      setShaderUniformNumber(mesh.material, 'uNightMode', nightModeValue);
    }
  });

  return (
    <group name="museum_cosmic_bookend" visible={isCosmicVisible}>
      {/* Dedicated warm solar sunlight active only during cosmic phases */}
      {isCosmicVisible ? (
        <directionalLight
          position={isOutro ? [-6.5, 2.4, 7.5] : [-9.5, 3.8, 11.5]}
          intensity={isOutro ? 0.58 : 2.35}
          color={isOutro ? '#8AB8FF' : '#FFF3DC'}
        />
      ) : null}

      {/* Single-draw-call multi-temperature starfield */}
      <points
        ref={starPointsRef}
        name="cosmic_starfield"
        geometry={gpuResources.starGeometry}
        material={gpuResources.starMaterial}
        frustumCulled={false}
      />

      {/* Act 1 & Act 2: Distant Spiral Galaxies (1 InstancedMesh DC) + 3D Volumetric Milky Way (1 DC) */}
      <group ref={deepSpaceGroupRef} name="cosmic_deep_space_group" visible={!isOutro}>
        <instancedMesh
          ref={distantGalaxiesRef}
          name="cosmic_distant_galaxies"
          args={[
            gpuResources.galaxyGeometry,
            gpuResources.galaxyMaterial,
            COSMIC_DISTANT_GALAXIES.length,
          ]}
          frustumCulled={false}
        />

        <mesh
          ref={milkyWayMeshRef}
          name="cosmic_milky_way"
          position={[
            COSMIC_MILKY_WAY_POSITION[0],
            COSMIC_MILKY_WAY_POSITION[1],
            COSMIC_MILKY_WAY_POSITION[2],
          ]}
          rotation={[
            COSMIC_MILKY_WAY_ROTATION[0],
            COSMIC_MILKY_WAY_ROTATION[1],
            COSMIC_MILKY_WAY_ROTATION[2],
          ]}
          geometry={gpuResources.milkyWayGeometry}
          material={gpuResources.milkyWayMaterial}
          frustumCulled={false}
          renderOrder={0}
        />
      </group>

      {/* Act 3: Colossal Blazing Sun (realistic scale dominance, zero toy-model planets) */}
      <group
        ref={sunGroupRef}
        name="cosmic_colossal_sun_group"
        position={[COSMIC_SUN_POSITION[0], COSMIC_SUN_POSITION[1], COSMIC_SUN_POSITION[2]]}
        visible={false}
      >
        <mesh
          ref={sunCoreRef}
          name="cosmic_sun_core"
          geometry={gpuResources.sunGeometry}
          material={gpuResources.sunMaterial}
        />
        <mesh
          ref={sunCoronaRef}
          name="cosmic_sun_corona"
          geometry={gpuResources.sunCoronaGeometry}
          material={gpuResources.sunCoronaMaterial}
          renderOrder={1}
        />
      </group>

      {/* Act 4 foreground Moon (~0.25x Earth radius) with crisp cratered lunar terminator */}
      <mesh
        ref={moonMeshRef}
        name="cosmic_moon"
        position={[
          COSMIC_MOON_BASE_POSITION[0],
          COSMIC_MOON_BASE_POSITION[1],
          COSMIC_MOON_BASE_POSITION[2],
        ]}
        geometry={gpuResources.moonGeometry}
        material={gpuResources.moonMaterial}
        visible={false}
      />

      {/* Tilted rotating Living Earth + 3D FBM cloud shell + Rayleigh Fresnel atmosphere */}
      <group
        ref={earthGroupRef}
        name="cosmic_earth_group"
        rotation={[0.15, isOutro ? -1.45 : -0.78, -0.23]}
        visible={isOutro}
      >
        <mesh
          name="cosmic_earth_sphere"
          geometry={gpuResources.earthGeometry}
          material={isOutro ? gpuResources.earthNightMaterial : gpuResources.earthDayMaterial}
        />
        <mesh
          ref={earthCloudsRef}
          name="cosmic_earth_clouds"
          geometry={gpuResources.earthCloudGeometry}
          material={gpuResources.earthCloudMaterial}
          visible={!isOutro}
          renderOrder={1}
        />
        <mesh
          ref={atmosphereMeshRef}
          name="cosmic_earth_atmosphere"
          geometry={gpuResources.atmosphereGeometry}
          material={gpuResources.atmosphereMaterial}
          renderOrder={2}
        />
      </group>

      {/* Subtle HDR orbital satellite glint active exclusively during Night-Earth Outro */}
      <mesh
        ref={outroSatelliteRef}
        name="cosmic_outro_satellite"
        geometry={gpuResources.satelliteGeometry}
        material={gpuResources.satelliteMaterial}
        visible={isOutro}
      />

      {/* Act 5B..5D: Animated 3D Sunlit Ocean Surface -> Splash Refraction -> Cambrian Underwater God-Rays & Bubbles */}
      <group ref={oceanPlungeGroupRef} name="cosmic_ocean_plunge_group" visible={false}>
        <mesh
          ref={descentBackdropRef}
          name="cosmic_descent_backdrop"
          geometry={gpuResources.descentBackdropGeometry}
          material={gpuResources.descentBackdropMaterial}
          frustumCulled={false}
          renderOrder={-5}
        />
        <mesh
          ref={oceanSurfaceRef}
          name="cosmic_ocean_surface"
          position={[0, COSMIC_OCEAN_SURFACE_Y, -4]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={gpuResources.oceanSurfaceGeometry}
          material={gpuResources.oceanSurfaceMaterial}
          frustumCulled={false}
          renderOrder={1}
        />
        <mesh
          ref={underwaterGodraysRef}
          name="cosmic_underwater_godrays"
          position={[0.1, 1.35, -1.6]}
          geometry={gpuResources.godraysGeometry}
          material={gpuResources.godraysMaterial}
          visible={false}
          frustumCulled={false}
          renderOrder={2}
        />
        <points
          ref={underwaterBubblesRef}
          name="cosmic_underwater_bubbles"
          geometry={gpuResources.bubblesGeometry}
          material={gpuResources.bubblesMaterial}
          visible={false}
          frustumCulled={false}
          renderOrder={3}
        />
        <mesh
          ref={waterSplashRef}
          name="cosmic_water_surface_veil"
          geometry={gpuResources.waterSplashGeometry}
          material={gpuResources.waterSplashMaterial}
          visible={false}
          frustumCulled={false}
          renderOrder={9}
        />
      </group>

      {/* 5 soft-lit volumetric shader cloud transition planes (0 draw calls outside dive/ascent) */}
      <mesh
        ref={cloudMesh0Ref}
        name="cosmic_cloud_plane_0"
        geometry={gpuResources.cloudGeometry}
        material={gpuResources.cloudMaterials[0]}
        visible={false}
        frustumCulled={false}
        renderOrder={4}
      />
      <mesh
        ref={cloudMesh1Ref}
        name="cosmic_cloud_plane_1"
        geometry={gpuResources.cloudGeometry}
        material={gpuResources.cloudMaterials[1]}
        visible={false}
        frustumCulled={false}
        renderOrder={5}
      />
      <mesh
        ref={cloudMesh2Ref}
        name="cosmic_cloud_plane_2"
        geometry={gpuResources.cloudGeometry}
        material={gpuResources.cloudMaterials[2]}
        visible={false}
        frustumCulled={false}
        renderOrder={6}
      />
      <mesh
        ref={cloudMesh3Ref}
        name="cosmic_cloud_plane_3"
        geometry={gpuResources.cloudGeometry}
        material={gpuResources.cloudMaterials[3]}
        visible={false}
        frustumCulled={false}
        renderOrder={7}
      />
      <mesh
        ref={cloudMesh4Ref}
        name="cosmic_cloud_plane_4"
        geometry={gpuResources.cloudGeometry}
        material={gpuResources.cloudMaterials[4]}
        visible={false}
        frustumCulled={false}
        renderOrder={8}
      />
    </group>
  );
}
