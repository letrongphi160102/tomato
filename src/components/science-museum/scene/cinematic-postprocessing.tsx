'use client';

import * as React from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { damp } from 'maath/easing';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

import type { DeviceProfile } from '@/lib/science-museum/device/device-profile';
import {
  resolveCinematicBloomTarget,
  shouldEnableCinematicBloom,
} from '@/lib/science-museum/render/cinematic-bloom';
import { useMuseumStore } from '@/lib/science-museum/state/museum-store';

export type PosterFrameRenderer = (width: number, height: number) => void;

export interface CinematicPostprocessingProps {
  readonly profile: Pick<DeviceProfile, 'kind' | 'tier' | 'reducedMotion'>;
  readonly degraded: boolean;
  readonly reducedMotion: boolean;
  readonly readingMode: boolean;
  readonly devBloomOverride?: boolean | null;
  readonly onRegisterPosterRenderer?: (renderer: PosterFrameRenderer | null) => void;
}

const BLOOM_SMOOTH_TIME = 0.35;
const MAX_FRAME_DELTA_SECONDS = 0.1;

interface ActiveCinematicComposerProps {
  readonly onRegisterPosterRenderer?: (renderer: PosterFrameRenderer | null) => void;
}

interface ComposerPipeline {
  readonly composer: EffectComposer;
  readonly renderTarget: THREE.WebGLRenderTarget;
  readonly renderPass: RenderPass;
  readonly bloomPass: UnrealBloomPass;
  readonly outputPass: OutputPass;
}

function createComposerPipeline(
  gl: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number,
): ComposerPipeline {
  const safeWidth = Math.max(1, Math.floor(width));
  const safeHeight = Math.max(1, Math.floor(height));

  const supportsHalfFloatTarget =
    gl.capabilities.isWebGL2 &&
    (gl.extensions.has('EXT_color_buffer_float') ||
      gl.extensions.has('EXT_color_buffer_half_float'));

  const msaaSamples = gl.capabilities.isWebGL2
    ? Math.min(4, Math.max(0, gl.capabilities.maxSamples))
    : 0;

  const renderTarget = new THREE.WebGLRenderTarget(safeWidth, safeHeight, {
    type: supportsHalfFloatTarget ? THREE.HalfFloatType : THREE.UnsignedByteType,
    samples: msaaSamples,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  renderTarget.texture.name = 'MuseumCinematicHDRTarget';

  const initialState = useMuseumStore.getState();
  const initialStage = initialState.stages[initialState.stageIndex] ?? initialState.stages[0];
  const initialBloom = resolveCinematicBloomTarget(initialState.phase, initialStage);

  const composer = new EffectComposer(gl, renderTarget);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(safeWidth, safeHeight),
    initialBloom.strength,
    initialBloom.radius,
    initialBloom.threshold,
  );
  const outputPass = new OutputPass();

  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  composer.setPixelRatio(Math.min(gl.getPixelRatio(), 2));
  composer.setSize(safeWidth, safeHeight);

  return {
    composer,
    renderTarget,
    renderPass,
    bloomPass,
    outputPass,
  };
}

function ActiveCinematicComposer({ onRegisterPosterRenderer }: ActiveCinematicComposerProps) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const viewportDpr = useThree((state) => state.viewport.dpr);
  const getThree = useThree((state) => state.get);

  const pipelineRef = React.useRef<ComposerPipeline | null>(null);
  const initializedRef = React.useRef(false);

  // Build composer once per WebGL context/scene/camera and dispose cleanly on unmount or bypass.
  React.useEffect(() => {
    const initialSize = getThree().size;
    const pipeline = createComposerPipeline(
      gl,
      scene,
      camera,
      initialSize.width,
      initialSize.height,
    );
    pipelineRef.current = pipeline;
    initializedRef.current = false;

    const renderPosterFrame: PosterFrameRenderer = (captureWidth, captureHeight) => {
      const prevPixelRatio = gl.getPixelRatio();
      const liveSize = getThree().size;
      try {
        pipeline.renderPass.scene = scene;
        pipeline.renderPass.camera = camera;
        pipeline.composer.setPixelRatio(1);
        pipeline.composer.setSize(captureWidth, captureHeight);
        pipeline.composer.render(0);
      } finally {
        pipeline.composer.setPixelRatio(Math.min(prevPixelRatio, 2));
        pipeline.composer.setSize(Math.max(1, liveSize.width), Math.max(1, liveSize.height));
      }
    };

    onRegisterPosterRenderer?.(renderPosterFrame);

    return () => {
      onRegisterPosterRenderer?.(null);
      pipelineRef.current = null;
      pipeline.renderPass.dispose();
      pipeline.bloomPass.dispose();
      pipeline.outputPass.dispose();
      pipeline.composer.dispose();
      pipeline.renderTarget.dispose();
    };
  }, [camera, getThree, gl, onRegisterPosterRenderer, scene]);

  // Keep composer buffers aligned cleanly with viewport size and adaptive DPR changes.
  React.useEffect(() => {
    const pipeline = pipelineRef.current;
    if (!pipeline) {
      return;
    }
    const safeWidth = Math.max(1, Math.floor(size.width));
    const safeHeight = Math.max(1, Math.floor(size.height));
    pipeline.composer.setPixelRatio(Math.min(gl.getPixelRatio(), 2));
    pipeline.composer.setSize(safeWidth, safeHeight);
  }, [gl, size.height, size.width, viewportDpr]);

  // Priority 1 takes over rendering cleanly ONLY while ActiveCinematicComposer is mounted.
  // When bypassed, this component unmounts so R3F resumes native direct rendering with 0 overhead.
  useFrame((state, delta) => {
    const pipeline = pipelineRef.current;
    if (!pipeline) {
      state.gl.render(state.scene, state.camera);
      return;
    }

    pipeline.renderPass.scene = state.scene;
    pipeline.renderPass.camera = state.camera;

    const store = useMuseumStore.getState();
    const activeStage = store.stages[store.stageIndex] ?? store.stages[0];
    const target = resolveCinematicBloomTarget(store.phase, activeStage);
    const dt = Math.min(delta, MAX_FRAME_DELTA_SECONDS);

    if (!initializedRef.current || store.reducedMotion) {
      pipeline.bloomPass.strength = target.strength;
      pipeline.bloomPass.threshold = target.threshold;
      pipeline.bloomPass.radius = target.radius;
      initializedRef.current = true;
    } else {
      damp(pipeline.bloomPass, 'strength', target.strength, BLOOM_SMOOTH_TIME, dt);
      damp(pipeline.bloomPass, 'threshold', target.threshold, BLOOM_SMOOTH_TIME, dt);
      damp(pipeline.bloomPass, 'radius', target.radius, BLOOM_SMOOTH_TIME, dt);
    }

    pipeline.composer.render(dt);
  }, 1);

  return null;
}

/**
 * Built-in Three.js Selective HDR Bloom post-processing pipeline (`EffectComposer` ->
 * `RenderPass` -> `UnrealBloomPass` -> `OutputPass`) using zero external npm packages.
 *
 * Automatically bypasses and disposes all GPU render targets on `readingMode`, `degraded`,
 * `reducedMotion`, low-tier GPUs, or mobile devices.
 */
export function CinematicPostprocessing({
  profile,
  degraded,
  reducedMotion,
  readingMode,
  devBloomOverride = null,
  onRegisterPosterRenderer,
}: CinematicPostprocessingProps) {
  const enabled = shouldEnableCinematicBloom(
    profile,
    degraded,
    reducedMotion,
    readingMode,
    devBloomOverride,
  );

  if (!enabled) {
    return null;
  }

  return <ActiveCinematicComposer onRegisterPosterRenderer={onRegisterPosterRenderer} />;
}
