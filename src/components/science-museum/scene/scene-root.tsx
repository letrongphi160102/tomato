'use client';

import * as React from 'react';
import { PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { damp, damp3, dampC } from 'maath/easing';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

import { AtmosphereFX } from '@/components/science-museum/scene/atmosphere-fx';
import { BiomeEnvironment } from '@/components/science-museum/scene/biome-environment';
import { BiomeSkyDome } from '@/components/science-museum/scene/biome-sky-dome';
import { CameraRig } from '@/components/science-museum/scene/camera-rig';
import {
  CinematicPostprocessing,
  type PosterFrameRenderer,
} from '@/components/science-museum/scene/cinematic-postprocessing';
import { CosmicBookend } from '@/components/science-museum/scene/cosmic-bookend';
import { HotspotProjectionBridge } from '@/components/science-museum/scene/hotspot-projection-bridge';
import { HoverReticle } from '@/components/science-museum/scene/hover-reticle';
import { StageDiorama } from '@/components/science-museum/scene/stage-diorama';
import { clearAllStageModels } from '@/lib/science-museum/assets/load-museum-gltf';
import type { DeviceProfile } from '@/lib/science-museum/device/device-profile';
import {
  clearDevPosterCaptureHandler,
  INITIAL_COSMIC_IDLE_FOV,
  INITIAL_COSMIC_IDLE_POSITION,
  setDevPosterCaptureHandler,
  type DevPosterCaptureOptions,
  type MuseumSceneBridge,
} from '@/lib/science-museum/render/scene-registry';
import { useMuseumStore } from '@/lib/science-museum/state/museum-store';
import type { MuseumPhase } from '@/lib/science-museum/types';
import { cn } from '@/lib/utils';

export interface SceneRootProps {
  readonly profile: DeviceProfile;
  readonly isDark: boolean;
  readonly readingMode: boolean;
  readonly ariaLabel: string;
  readonly sceneBridge: MuseumSceneBridge;
  readonly backdropSlot?: React.ReactNode;
  readonly devTunerEnabled?: boolean;
  readonly devBloomOverride?: boolean | null;
  readonly modelRetryNonce?: number;
  readonly onOpenDossier: () => void;
  readonly onOpenHotspot: (hotspotId: string) => void;
  readonly onCloseInspect: () => void;
  readonly onOceanPlunge?: () => void;
  readonly onStrataWakeCue?: () => void;
  readonly onColdLoadingChange?: (loading: boolean) => void;
  readonly onModelErrorChange?: (failedStageId: string | null) => void;
  readonly onContextLost: () => void;
  readonly onContextRestored: () => void;
}

const CINEMATIC_COSMIC_BG_HEX = '#04060A';
const LIGHTING_SMOOTH_TIME = 0.36;
const MAX_FRAME_DELTA_SECONDS = 0.1;

const CONTACT_SHADOW_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CONTACT_SHADOW_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;

void main() {
  vec2 centered = (vUv - 0.5) * 2.0;
  float r2 = dot(centered, centered);
  if (r2 >= 1.0) {
    discard;
  }
  float falloff = exp(-r2 * 4.2) * (1.0 - smoothstep(0.68, 1.0, r2));
  gl_FragColor = vec4(uColor, falloff * uOpacity);
}
`;

function isCosmicPhase(phase: MuseumPhase): boolean {
  return (
    phase === 'BOOTING' ||
    phase === 'INTRO_IDLE' ||
    phase === 'INTRO_FLYTHROUGH' ||
    phase === 'OUTRO'
  );
}

/**
 * Generates an offline, zero-CDN PMREM lighting environment from Three.js `RoomEnvironment`
 * once per WebGL context and disposes all GPU resources cleanly on unmount.
 * `scene.environmentIntensity` is smoothly damped per-era inside `CinematicLightingRig`.
 */
function SceneEnvironment() {
  const getThree = useThree((state) => state.get);

  React.useEffect(() => {
    const { gl, scene } = getThree();
    const pmremGenerator = new THREE.PMREMGenerator(gl);
    const roomEnvironment = new RoomEnvironment();
    const envRenderTarget = pmremGenerator.fromScene(roomEnvironment, 0.04);

    scene.environment = envRenderTarget.texture;
    scene.environmentIntensity = 0.28;

    return () => {
      if (scene.environment === envRenderTarget.texture) {
        scene.environment = null;
      }
      envRenderTarget.dispose();
      roomEnvironment.dispose();
      pmremGenerator.dispose();
    };
  }, [getThree]);

  return null;
}

interface DioramaContactShadowProps {
  readonly visible: boolean;
  readonly sceneBridge: MuseumSceneBridge;
}

const BASE_CONTACT_SHADOW_OPACITY = 0.56;

/**
 * Soft radial grounding shadow plane seated right below the diorama base (`y = -0.015`,
 * `depthWrite: false`) so terrain islands feel naturally anchored in atmospheric space.
 * Modulates opacity smoothly with `sceneBridge.biomeRevealWeight` during Strata-Weave Act 3.
 */
function DioramaContactShadow({ visible, sceneBridge }: DioramaContactShadowProps) {
  const meshRef = React.useRef<THREE.Mesh | null>(null);
  const { geometry, material } = React.useMemo(() => {
    const planeGeometry = new THREE.PlaneGeometry(3.9, 3.9);
    const shadowMaterial = new THREE.ShaderMaterial({
      vertexShader: CONTACT_SHADOW_VERTEX_SHADER,
      fragmentShader: CONTACT_SHADOW_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      uniforms: {
        uColor: { value: new THREE.Color('#04060A') },
        uOpacity: { value: BASE_CONTACT_SHADOW_OPACITY },
      },
    });
    return {
      geometry: planeGeometry,
      material: shadowMaterial,
    };
  }, []);

  React.useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh || !(mesh.material instanceof THREE.ShaderMaterial)) {
      return;
    }
    const opacityUniform = mesh.material.uniforms.uOpacity as { value: number } | undefined;
    if (opacityUniform) {
      opacityUniform.value = BASE_CONTACT_SHADOW_OPACITY * sceneBridge.biomeRevealWeight;
    }
  });

  return (
    <mesh
      ref={meshRef}
      name="diorama_contact_shadow"
      position={[0, -0.015, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      geometry={geometry}
      material={material}
      visible={visible}
      renderOrder={-1}
    />
  );
}

interface CinematicLightingRigProps {
  readonly reducedMotion: boolean;
  readonly shadowMapSize: number;
  readonly backdropRef: React.RefObject<HTMLDivElement | null>;
  readonly sceneBridge: MuseumSceneBridge;
}

/**
 * Per-biome cinematic 3-point + hemisphere + persistent accent PointLight lighting rig,
 * synchronized smoothly with `FogExp2`, `scene.background`, and `scene.environmentIntensity`
 * via `maath/easing` (`damp`, `dampC`, `damp3`).
 *
 * Keeps a single `<pointLight>` permanently mounted (damping intensity to `0` when unused)
 * to prevent mid-slide WebGL shader recompilations. Performs ZERO `setState` and ZERO heap
 * allocations inside `useFrame`.
 */
function CinematicLightingRig({
  reducedMotion,
  shadowMapSize,
  backdropRef,
  sceneBridge,
}: CinematicLightingRigProps) {
  const keyLightRef = React.useRef<THREE.DirectionalLight | null>(null);
  const rimLightRef = React.useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = React.useRef<THREE.HemisphereLight | null>(null);
  const accentPointRef = React.useRef<THREE.PointLight | null>(null);

  const reducedMotionRef = React.useRef(reducedMotion);
  const initializedRef = React.useRef(false);
  const cacheKeyRef = React.useRef('');
  const lastBackdropHexRef = React.useRef('');
  const flickerClockRef = React.useRef(0);
  const currentAccentBaseIntensityRef = React.useRef(0);

  // Reusable scratch targets (0 allocations in useFrame)
  const targetBgColorRef = React.useRef(new THREE.Color(CINEMATIC_COSMIC_BG_HEX));
  const currentBgColorRef = React.useRef(new THREE.Color(CINEMATIC_COSMIC_BG_HEX));
  const targetFogColorRef = React.useRef(new THREE.Color(CINEMATIC_COSMIC_BG_HEX));
  const targetKeyColorRef = React.useRef(new THREE.Color('#8BE0E8'));
  const targetKeyPosRef = React.useRef(new THREE.Vector3(2, 8, 3));
  const targetRimColorRef = React.useRef(new THREE.Color('#38E8C6'));
  const targetRimPosRef = React.useRef(new THREE.Vector3(-4.5, 4.5, -4));
  const targetHemiSkyRef = React.useRef(new THREE.Color('#4EC5D4'));
  const targetHemiGroundRef = React.useRef(new THREE.Color('#082430'));
  const targetAccentColorRef = React.useRef(new THREE.Color('#FF7A28'));
  const targetAccentPosRef = React.useRef(new THREE.Vector3(0, 0.7, 0));

  React.useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  // Update shadow map resolution cleanly whenever profile/degraded tier changes.
  React.useEffect(() => {
    const keyLight = keyLightRef.current;
    if (!keyLight) {
      return;
    }
    if (
      keyLight.shadow.mapSize.x !== shadowMapSize ||
      keyLight.shadow.mapSize.y !== shadowMapSize
    ) {
      keyLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
      keyLight.shadow.map?.dispose();
      keyLight.shadow.map = null;
      keyLight.shadow.needsUpdate = true;
    }
  }, [shadowMapSize]);

  useFrame((state, delta) => {
    const store = useMuseumStore.getState();
    const cosmic = isCosmicPhase(store.phase);
    const activeStage = store.stages[store.stageIndex] ?? store.stages[0];
    if (!cosmic && !activeStage) {
      return;
    }

    const nextKey = cosmic ? 'cosmic' : `stage:${activeStage!.id}`;
    if (cacheKeyRef.current !== nextKey) {
      if (cosmic) {
        targetBgColorRef.current.set(CINEMATIC_COSMIC_BG_HEX);
        targetFogColorRef.current.set(CINEMATIC_COSMIC_BG_HEX);
        targetHemiSkyRef.current.set('#7A92B4');
        targetHemiGroundRef.current.set('#050810');
      } else {
        const theme = activeStage!.cinematicTheme;
        targetBgColorRef.current.set(theme.skyNadir);
        targetFogColorRef.current.set(theme.fogColor);
        targetKeyColorRef.current.set(theme.keyLight.color);
        targetKeyPosRef.current.set(
          theme.keyLight.position[0],
          theme.keyLight.position[1],
          theme.keyLight.position[2],
        );
        targetRimColorRef.current.set(theme.rimLight.color);
        targetRimPosRef.current.set(
          theme.rimLight.position[0],
          theme.rimLight.position[1],
          theme.rimLight.position[2],
        );
        targetHemiSkyRef.current.set(theme.hemiSkyColor);
        targetHemiGroundRef.current.set(theme.hemiGroundColor);

        if (theme.accentPointLight) {
          targetAccentColorRef.current.set(theme.accentPointLight.color);
          targetAccentPosRef.current.set(
            theme.accentPointLight.position[0],
            theme.accentPointLight.position[1],
            theme.accentPointLight.position[2],
          );
        }
      }
      cacheKeyRef.current = nextKey;
    }

    const theme = activeStage?.cinematicTheme;
    const targetFogDensity = cosmic ? 0 : (theme?.fogDensity ?? 0.05);
    const targetEnvIntensity = cosmic ? 0.28 : (theme?.envIntensity ?? 0.78);
    const targetKeyIntensity = cosmic ? 0 : (theme?.keyLight.intensity ?? 2.0);
    const targetRimIntensity = cosmic ? 0 : (theme?.rimLight.intensity ?? 1.0);
    const targetHemiIntensity = cosmic ? 0.22 : (theme?.hemiIntensity ?? 0.62);
    const targetAccentIntensity =
      !cosmic && theme?.accentPointLight ? theme.accentPointLight.intensity : 0;
    const targetAccentDistance =
      !cosmic && theme?.accentPointLight ? theme.accentPointLight.distance : 5.5;
    const shouldFlicker = !cosmic && theme?.accentPointLight?.flicker === true;

    const isReduced = store.reducedMotion || reducedMotionRef.current;
    const dt = Math.min(delta, MAX_FRAME_DELTA_SECONDS);

    if (!isReduced) {
      flickerClockRef.current += dt;
    }

    const keyLight = keyLightRef.current;
    const rimLight = rimLightRef.current;
    const hemiLight = hemiLightRef.current;
    const accentPoint = accentPointRef.current;

    if (!initializedRef.current || isReduced) {
      currentBgColorRef.current.copy(targetBgColorRef.current);
      if (state.scene.background instanceof THREE.Color) {
        state.scene.background.copy(currentBgColorRef.current);
      } else {
        state.scene.background = currentBgColorRef.current;
      }

      if (state.scene.fog instanceof THREE.FogExp2) {
        state.scene.fog.color.copy(targetFogColorRef.current);
        state.scene.fog.density = targetFogDensity;
      }

      state.scene.environmentIntensity = targetEnvIntensity;

      if (keyLight) {
        keyLight.color.copy(targetKeyColorRef.current);
        keyLight.intensity = targetKeyIntensity;
        keyLight.position.copy(targetKeyPosRef.current);
      }
      if (rimLight) {
        rimLight.color.copy(targetRimColorRef.current);
        rimLight.intensity = targetRimIntensity;
        rimLight.position.copy(targetRimPosRef.current);
      }
      if (hemiLight) {
        hemiLight.color.copy(targetHemiSkyRef.current);
        hemiLight.groundColor.copy(targetHemiGroundRef.current);
        hemiLight.intensity = targetHemiIntensity;
      }
      currentAccentBaseIntensityRef.current = targetAccentIntensity;
      if (accentPoint) {
        accentPoint.color.copy(targetAccentColorRef.current);
        accentPoint.position.copy(targetAccentPosRef.current);
        accentPoint.distance = targetAccentDistance;
        accentPoint.intensity = targetAccentIntensity;
      }

      initializedRef.current = true;
    } else {
      dampC(currentBgColorRef.current, targetBgColorRef.current, LIGHTING_SMOOTH_TIME, dt);
      if (state.scene.background instanceof THREE.Color) {
        state.scene.background.copy(currentBgColorRef.current);
      } else {
        state.scene.background = currentBgColorRef.current;
      }

      if (state.scene.fog instanceof THREE.FogExp2) {
        dampC(state.scene.fog.color, targetFogColorRef.current, LIGHTING_SMOOTH_TIME, dt);
        damp(state.scene.fog, 'density', targetFogDensity, LIGHTING_SMOOTH_TIME, dt);
      }

      damp(state.scene, 'environmentIntensity', targetEnvIntensity, LIGHTING_SMOOTH_TIME, dt);

      if (keyLight) {
        dampC(keyLight.color, targetKeyColorRef.current, LIGHTING_SMOOTH_TIME, dt);
        damp(keyLight, 'intensity', targetKeyIntensity, LIGHTING_SMOOTH_TIME, dt);
        damp3(keyLight.position, targetKeyPosRef.current, LIGHTING_SMOOTH_TIME, dt);
      }
      if (rimLight) {
        dampC(rimLight.color, targetRimColorRef.current, LIGHTING_SMOOTH_TIME, dt);
        damp(rimLight, 'intensity', targetRimIntensity, LIGHTING_SMOOTH_TIME, dt);
        damp3(rimLight.position, targetRimPosRef.current, LIGHTING_SMOOTH_TIME, dt);
      }
      if (hemiLight) {
        dampC(hemiLight.color, targetHemiSkyRef.current, LIGHTING_SMOOTH_TIME, dt);
        dampC(hemiLight.groundColor, targetHemiGroundRef.current, LIGHTING_SMOOTH_TIME, dt);
        damp(hemiLight, 'intensity', targetHemiIntensity, LIGHTING_SMOOTH_TIME, dt);
      }

      damp(
        currentAccentBaseIntensityRef,
        'current',
        targetAccentIntensity,
        LIGHTING_SMOOTH_TIME,
        dt,
      );

      if (accentPoint) {
        dampC(accentPoint.color, targetAccentColorRef.current, LIGHTING_SMOOTH_TIME, dt);
        damp3(accentPoint.position, targetAccentPosRef.current, LIGHTING_SMOOTH_TIME, dt);
        damp(accentPoint, 'distance', targetAccentDistance, LIGHTING_SMOOTH_TIME, dt);

        const wakeScale = cosmic ? 1 : 0.2 + 0.8 * sceneBridge.biomeRevealWeight;
        const baseIntensity = currentAccentBaseIntensityRef.current * wakeScale;
        if (shouldFlicker && baseIntensity > 0.01) {
          const t = flickerClockRef.current;
          const flickerFactor = 1 + 0.08 * Math.sin(t * 7.3) + 0.05 * Math.sin(t * 13.1 + 1.4);
          accentPoint.intensity = Math.max(0, baseIntensity * flickerFactor);
        } else {
          accentPoint.intensity = baseIntensity;
        }
      }
    }

    const nextHex = `#${currentBgColorRef.current.getHexString()}`;
    if (backdropRef.current && lastBackdropHexRef.current !== nextHex) {
      backdropRef.current.style.backgroundColor = nextHex;
      lastBackdropHexRef.current = nextHex;
    }
  });

  return (
    <>
      <hemisphereLight ref={hemiLightRef} args={['#4EC5D4', '#082430', 0.22]} />
      <directionalLight
        ref={keyLightRef}
        position={[2, 8, 3]}
        intensity={0}
        color="#8BE0E8"
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-camera-left={-2.6}
        shadow-camera-right={2.6}
        shadow-camera-top={2.6}
        shadow-camera-bottom={-2.6}
        shadow-camera-near={0.5}
        shadow-camera-far={22}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-radius={3.5}
      />
      <directionalLight
        ref={rimLightRef}
        position={[-4.5, 4.5, -4]}
        intensity={0}
        color="#38E8C6"
      />
      <pointLight
        ref={accentPointRef}
        position={[0, 0.7, 0]}
        intensity={0}
        distance={5.5}
        decay={2}
        color="#FF7A28"
      />
    </>
  );
}

interface DevPosterCaptureBridgeProps {
  readonly sceneBridge: MuseumSceneBridge;
  readonly getPosterRenderer: () => PosterFrameRenderer | null;
}

/**
 * Development-only R3F bridge that renders a single HUD-free `1600×900` frame on demand
 * without requiring `preserveDrawingBuffer: true` on the main WebGL canvas.
 * Synchronizes cleanly with `CinematicPostprocessing` when Selective HDR Bloom is active.
 */
function DevPosterCaptureBridge({ sceneBridge, getPosterRenderer }: DevPosterCaptureBridgeProps) {
  const getThree = useThree((state) => state.get);

  React.useEffect(() => {
    if (process.env.NODE_ENV !== 'development') {
      return undefined;
    }

    const capturePoster = (options: DevPosterCaptureOptions): Promise<Blob> => {
      const { gl, scene, camera } = getThree();
      const prevSize = new THREE.Vector2();
      gl.getSize(prevSize);
      const prevPixelRatio = gl.getPixelRatio();
      const prevClearColor = new THREE.Color();
      gl.getClearColor(prevClearColor);
      const prevClearAlpha = gl.getClearAlpha();
      const prevAspect = camera instanceof THREE.PerspectiveCamera ? camera.aspect : 1;

      const reticle = scene.getObjectByName('specimen_hover_reticle');
      const prevReticleVisible = reticle?.visible ?? false;
      if (reticle) {
        reticle.visible = false;
      }

      const bgColor = new THREE.Color(options.backgroundHex);
      const renderWithBloom = getPosterRenderer();

      try {
        gl.setPixelRatio(1);
        gl.setSize(options.width, options.height, false);
        if (camera instanceof THREE.PerspectiveCamera) {
          camera.aspect = options.width / options.height;
          camera.updateProjectionMatrix();
        }
        gl.setClearColor(bgColor, 1);

        if (renderWithBloom) {
          renderWithBloom(options.width, options.height);
        } else {
          gl.render(scene, camera);
        }

        const offscreen = document.createElement('canvas');
        offscreen.width = options.width;
        offscreen.height = options.height;
        const ctx = offscreen.getContext('2d');
        if (!ctx) {
          return Promise.reject(new Error('Unable to acquire 2D canvas context for capture.'));
        }
        ctx.drawImage(gl.domElement, 0, 0, options.width, options.height);

        return new Promise<Blob>((resolve, reject) => {
          offscreen.toBlob((blob) => {
            if (blob) {
              resolve(blob);
            } else {
              reject(new Error('Failed to encode captured poster frame as PNG.'));
            }
          }, 'image/png');
        });
      } finally {
        if (reticle) {
          reticle.visible = prevReticleVisible;
        }
        gl.setClearColor(prevClearColor, prevClearAlpha);
        gl.setPixelRatio(prevPixelRatio);
        gl.setSize(prevSize.x, prevSize.y, false);
        if (camera instanceof THREE.PerspectiveCamera) {
          camera.aspect = prevAspect;
          camera.updateProjectionMatrix();
        }
        if (renderWithBloom) {
          renderWithBloom(Math.max(1, prevSize.x), Math.max(1, prevSize.y));
        } else {
          gl.render(scene, camera);
        }
      }
    };

    setDevPosterCaptureHandler(sceneBridge, capturePoster);
    return () => {
      clearDevPosterCaptureHandler(sceneBridge, capturePoster);
    };
  }, [getPosterRenderer, getThree, sceneBridge]);

  return null;
}

/**
 * Single persistent 3D `<Canvas>` stage (`fixed inset-0 z-0`).
 * Drives full-color PBR rendering with AgX tone mapping (matching Blender 5.3 Cycles AgX lookdev),
 * soft PCF shadows, 3D Procedural Gradient Sky Dome, 11 per-biome cinematic lighting rigs, offline
 * RoomEnvironment IBL, contact grounding shadow, and tiered Selective HDR Bloom with zero extra npm packages.
 */
export function SceneRoot({
  profile,
  isDark,
  readingMode,
  ariaLabel,
  sceneBridge,
  backdropSlot,
  devTunerEnabled = false,
  devBloomOverride = null,
  modelRetryNonce = 0,
  onOpenDossier,
  onOpenHotspot,
  onCloseInspect,
  onOceanPlunge,
  onStrataWakeCue,
  onColdLoadingChange,
  onModelErrorChange,
  onContextLost,
  onContextRestored,
}: SceneRootProps) {
  const phase = useMuseumStore((state) => state.phase);
  const stages = useMuseumStore((state) => state.stages);
  const stageIndex = useMuseumStore((state) => state.stageIndex);
  const storeReducedMotion = useMuseumStore((state) => state.reducedMotion);

  const [isTabHidden, setIsTabHidden] = React.useState(false);
  const [degradedDpr, setDegradedDpr] = React.useState(false);
  const [canvasElement, setCanvasElement] = React.useState<HTMLCanvasElement | null>(null);

  const backdropContainerRef = React.useRef<HTMLDivElement | null>(null);
  const posterRendererRef = React.useRef<PosterFrameRenderer | null>(null);
  const registerPosterRenderer = React.useCallback((renderer: PosterFrameRenderer | null) => {
    posterRendererRef.current = renderer;
  }, []);
  const getPosterRenderer = React.useCallback(() => posterRendererRef.current, []);
  const contextCallbacksRef = React.useRef({ onContextLost, onContextRestored });
  React.useEffect(() => {
    contextCallbacksRef.current = { onContextLost, onContextRestored };
  }, [onContextLost, onContextRestored]);

  // Dispose all cached glTF scenes when the WebGL Canvas unmounts (route leave or context-lost remount).
  React.useEffect(() => {
    return () => {
      clearAllStageModels(useMuseumStore.getState().stages);
    };
  }, []);

  // Pause rendering whenever the browser tab is hidden.
  React.useEffect(() => {
    if (typeof document === 'undefined') {
      return undefined;
    }

    const handleVisibilityChange = () => {
      setIsTabHidden(document.visibilityState === 'hidden');
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Attach WebGL context lost/restored listeners directly to the active canvas element.
  React.useEffect(() => {
    if (!canvasElement) {
      return undefined;
    }

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      contextCallbacksRef.current.onContextLost();
    };

    const handleContextRestored = () => {
      contextCallbacksRef.current.onContextRestored();
    };

    canvasElement.addEventListener('webglcontextlost', handleContextLost, false);
    canvasElement.addEventListener('webglcontextrestored', handleContextRestored, false);

    return () => {
      canvasElement.removeEventListener('webglcontextlost', handleContextLost, false);
      canvasElement.removeEventListener('webglcontextrestored', handleContextRestored, false);
    };
  }, [canvasElement]);

  const handlePointerMissed = React.useCallback(() => {
    const currentPhase = useMuseumStore.getState().phase;
    if (currentPhase === 'HOTSPOT_INSPECT' || currentPhase === 'DOSSIER_INSPECT') {
      onCloseInspect();
    }
  }, [onCloseInspect]);

  const activeStage = stages[stageIndex] ?? stages[0];
  const isCosmic = isCosmicPhase(phase);

  const initialAtmosphere = React.useMemo(() => {
    const initialPhase = useMuseumStore.getState().phase;
    if (isCosmicPhase(initialPhase)) {
      return {
        bgHex: CINEMATIC_COSMIC_BG_HEX,
        fogHex: CINEMATIC_COSMIC_BG_HEX,
        fogDensity: 0,
      };
    }
    const firstStage = stages[stageIndex] ?? stages[0];
    if (!firstStage) {
      return {
        bgHex: CINEMATIC_COSMIC_BG_HEX,
        fogHex: CINEMATIC_COSMIC_BG_HEX,
        fogDensity: 0.05,
      };
    }
    return {
      bgHex: firstStage.cinematicTheme.skyNadir,
      fogHex: firstStage.cinematicTheme.fogColor,
      fogDensity: firstStage.cinematicTheme.fogDensity,
    };
    // Initial mount snapshot only — subsequent era/cosmic transitions are smoothly damped in `useFrame`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!activeStage) {
    return null;
  }

  const accentHex = activeStage.cinematicTheme.accentHex;
  const reducedMotion = storeReducedMotion || profile.reducedMotion;
  const isDesktop = profile.kind === 'desktop';
  const maxDpr = profile.kind === 'mobile' ? 1.5 : 2;
  const dpr: number | [number, number] = degradedDpr ? 1 : [1, maxDpr];
  const shadowMapSize = !isDesktop || degradedDpr || profile.tier === 'low' ? 1024 : 2048;
  const isPaused = isTabHidden || readingMode;

  return (
    <div
      ref={backdropContainerRef}
      role="region"
      aria-label={ariaLabel}
      aria-hidden={readingMode || undefined}
      style={{ backgroundColor: initialAtmosphere.bgHex }}
      className={cn('fixed inset-0 z-0', readingMode && 'pointer-events-none invisible')}
    >
      <Canvas
        className="relative z-[1]"
        shadows="percentage"
        dpr={dpr}
        frameloop={isPaused ? 'demand' : 'always'}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          alpha: false,
          toneMapping: THREE.AgXToneMapping,
          toneMappingExposure: 1.0,
        }}
        camera={{
          position: [
            INITIAL_COSMIC_IDLE_POSITION[0],
            INITIAL_COSMIC_IDLE_POSITION[1],
            INITIAL_COSMIC_IDLE_POSITION[2],
          ],
          fov: INITIAL_COSMIC_IDLE_FOV,
          near: 0.1,
          far: 260,
        }}
        onCreated={({ gl }) => {
          gl.setClearColor(CINEMATIC_COSMIC_BG_HEX, 1);
          setCanvasElement(gl.domElement);
        }}
        onPointerMissed={handlePointerMissed}
      >
        <color attach="background" args={[initialAtmosphere.bgHex]} />
        <fogExp2 attach="fog" args={[initialAtmosphere.fogHex, initialAtmosphere.fogDensity]} />

        <BiomeSkyDome reducedMotion={reducedMotion} />

        <CinematicLightingRig
          reducedMotion={reducedMotion}
          shadowMapSize={shadowMapSize}
          backdropRef={backdropContainerRef}
          sceneBridge={sceneBridge}
        />

        <SceneEnvironment />

        <DioramaContactShadow visible={!isCosmic} sceneBridge={sceneBridge} />

        <PerformanceMonitor
          onDecline={() => setDegradedDpr(true)}
          onIncline={() => setDegradedDpr(false)}
        />

        <CameraRig profile={profile} sceneBridge={sceneBridge} />

        <CosmicBookend
          profile={profile}
          degraded={degradedDpr}
          reducedMotion={reducedMotion}
          sceneBridge={sceneBridge}
          onOceanPlunge={onOceanPlunge}
        />

        <AtmosphereFX
          particleType={activeStage.atmosphere.particleType}
          stageId={activeStage.id}
          isDark={isDark}
          profile={profile}
          degraded={degradedDpr}
          reducedMotion={reducedMotion}
          sceneBridge={sceneBridge}
        />

        <BiomeEnvironment
          stageId={activeStage.id}
          profile={profile}
          degraded={degradedDpr}
          reducedMotion={reducedMotion}
          sceneBridge={sceneBridge}
        />

        <StageDiorama
          stage={activeStage}
          stageIndex={stageIndex}
          stages={stages}
          isDesktop={isDesktop}
          reducedMotion={reducedMotion}
          visible={!isCosmic}
          modelRetryNonce={modelRetryNonce}
          sceneBridge={sceneBridge}
          onOpenDossier={onOpenDossier}
          onOpenHotspot={onOpenHotspot}
          onCloseInspect={onCloseInspect}
          onStrataWakeCue={onStrataWakeCue}
          onColdLoadingChange={onColdLoadingChange}
          onModelErrorChange={onModelErrorChange}
        />

        <CinematicPostprocessing
          profile={profile}
          degraded={degradedDpr}
          reducedMotion={reducedMotion}
          readingMode={readingMode}
          devBloomOverride={process.env.NODE_ENV === 'development' ? devBloomOverride : null}
          onRegisterPosterRenderer={registerPosterRenderer}
        />

        {process.env.NODE_ENV === 'development' && devTunerEnabled ? (
          <DevPosterCaptureBridge sceneBridge={sceneBridge} getPosterRenderer={getPosterRenderer} />
        ) : null}

        <HoverReticle sceneBridge={sceneBridge} isDesktop={isDesktop} accentHex={accentHex} />

        <HotspotProjectionBridge sceneBridge={sceneBridge} profile={profile} />
      </Canvas>

      {/* Subtle watermark overlay seated above opaque `<Canvas>` (`z-[2]`), strictly below HUD (`z-10`) */}
      {backdropSlot ? (
        <div className="pointer-events-none absolute inset-0 z-[2]">{backdropSlot}</div>
      ) : null}
    </div>
  );
}
