import type * as THREE from 'three';

export const INITIAL_COSMIC_IDLE_POSITION = [0.0, 5.2, 48.0] as const;
export const INITIAL_COSMIC_IDLE_TARGET = [-0.4, 1.2, 14.0] as const;
export const INITIAL_COSMIC_IDLE_FOV = 50;

export const SPECIMEN_MAIN_NODE_NAME = 'specimen_main';
export const HOTSPOT_NODE_PREFIX = 'hotspot_';

export interface NamedSceneNode {
  readonly name: string;
  readonly parent: NamedSceneNode | null;
}

export type InteractiveNodeTarget =
  { readonly kind: 'specimen' } | { readonly kind: 'hotspot'; readonly hotspotId: string };

export interface StageSceneNodes {
  specimenMain: THREE.Object3D | null;
  readonly hotspotsById: Map<string, THREE.Object3D>;
  registeredRoot: THREE.Object3D | null;
  registeredStageId: string | null;
  version: number;
  readonly listeners: Set<() => void>;
}

export interface CosmicCameraChannel {
  active: boolean;
  direct: boolean;
  snapNextStage: boolean;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface DevPosterCaptureOptions {
  readonly width: number;
  readonly height: number;
  readonly backgroundHex: string;
}

export interface DevTunerCameraOverride {
  active: boolean;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface DevTunerChannel {
  readonly cameraOverride: DevTunerCameraOverride;
  capturePoster: ((options: DevPosterCaptureOptions) => Promise<Blob>) | null;
}

export interface MuseumSceneBridge {
  readonly nodes: StageSceneNodes;
  readonly markerElements: Map<string, HTMLButtonElement>;
  readonly cosmicCamera: CosmicCameraChannel;
  readonly devTuner: DevTunerChannel;
  hoveredSpecimen: boolean;
  hoveredHotspotId: string | null;
  /**
   * Mutable Act 3 awakening scalar (`0 -> 1`) updated inside `StageDiorama`'s frame loop.
   * Consumed by live lighting, atmosphere particles, contact shadows, and `V4-MS-04`
   * `BiomeEnvironment` + `DioramaAnimator` with zero React re-renders.
   */
  biomeRevealWeight: number;
}

export function createMuseumSceneBridge(): MuseumSceneBridge {
  return {
    nodes: {
      specimenMain: null,
      hotspotsById: new Map<string, THREE.Object3D>(),
      registeredRoot: null,
      registeredStageId: null,
      version: 0,
      listeners: new Set<() => void>(),
    },
    markerElements: new Map<string, HTMLButtonElement>(),
    cosmicCamera: {
      active: false,
      direct: false,
      snapNextStage: false,
      position: [
        INITIAL_COSMIC_IDLE_POSITION[0],
        INITIAL_COSMIC_IDLE_POSITION[1],
        INITIAL_COSMIC_IDLE_POSITION[2],
      ],
      target: [
        INITIAL_COSMIC_IDLE_TARGET[0],
        INITIAL_COSMIC_IDLE_TARGET[1],
        INITIAL_COSMIC_IDLE_TARGET[2],
      ],
      fov: INITIAL_COSMIC_IDLE_FOV,
    },
    devTuner: {
      cameraOverride: {
        active: false,
        position: [0, 1.2, 3.6],
        target: [0, 0.5, 0],
        fov: 40,
      },
      capturePoster: null,
    },
    hoveredSpecimen: false,
    hoveredHotspotId: null,
    biomeRevealWeight: 1,
  };
}

/**
 * Updates the mutable Act 3 biome awakening scalar (`0..1`) without triggering React re-renders.
 */
export function setBiomeRevealWeight(bridge: MuseumSceneBridge, weight: number): void {
  if (!Number.isFinite(weight)) {
    return;
  }
  bridge.biomeRevealWeight = Math.max(0, Math.min(1, weight));
}

/**
 * Applies a live development-only camera pose override without triggering React re-renders.
 */
export function setDevTunerCameraOverride(
  bridge: MuseumSceneBridge,
  position: readonly [number, number, number],
  target: readonly [number, number, number],
  fov: number,
): void {
  const override = bridge.devTuner.cameraOverride;
  override.active = true;
  override.position[0] = position[0];
  override.position[1] = position[1];
  override.position[2] = position[2];
  override.target[0] = target[0];
  override.target[1] = target[1];
  override.target[2] = target[2];
  override.fov = fov;
}

/**
 * Releases the development-only camera override back to normal `CameraRig` poses.
 */
export function clearDevTunerCameraOverride(bridge: MuseumSceneBridge): void {
  bridge.devTuner.cameraOverride.active = false;
}

/**
 * Registers the development-only poster capture handler on the mutable scene bridge.
 */
export function setDevPosterCaptureHandler(
  bridge: MuseumSceneBridge,
  handler: (options: DevPosterCaptureOptions) => Promise<Blob>,
): void {
  bridge.devTuner.capturePoster = handler;
}

/**
 * Clears the registered poster capture handler only if it matches the active callback.
 */
export function clearDevPosterCaptureHandler(
  bridge: MuseumSceneBridge,
  handler: (options: DevPosterCaptureOptions) => Promise<Blob>,
): void {
  if (bridge.devTuner.capturePoster === handler) {
    bridge.devTuner.capturePoster = null;
  }
}

/**
 * Updates the mutable cosmic camera override channel without triggering React re-renders.
 */
export function setCosmicCameraOverride(
  bridge: MuseumSceneBridge,
  position: readonly [number, number, number],
  target: readonly [number, number, number],
  fov: number,
  direct: boolean,
): void {
  bridge.cosmicCamera.active = true;
  bridge.cosmicCamera.direct = direct;
  bridge.cosmicCamera.position[0] = position[0];
  bridge.cosmicCamera.position[1] = position[1];
  bridge.cosmicCamera.position[2] = position[2];
  bridge.cosmicCamera.target[0] = target[0];
  bridge.cosmicCamera.target[1] = target[1];
  bridge.cosmicCamera.target[2] = target[2];
  bridge.cosmicCamera.fov = fov;
}

/**
 * Releases the cosmic camera override back to stage poses. Pass `snapNextStage = true`
 * on Skip / Resume / Jump transitions so `CameraRig` snaps cleanly with zero camera whip.
 */
export function clearCosmicCameraOverride(bridge: MuseumSceneBridge, snapNextStage: boolean): void {
  bridge.cosmicCamera.active = false;
  bridge.cosmicCamera.direct = false;
  bridge.cosmicCamera.snapNextStage = snapNextStage;
}

/**
 * Reads and clears the one-shot cosmic->stage snap flag on the mutable scene bridge.
 */
export function consumeCosmicCameraSnap(bridge: MuseumSceneBridge): boolean {
  const shouldSnap = bridge.cosmicCamera.snapNextStage;
  bridge.cosmicCamera.snapNextStage = false;
  return shouldSnap;
}

/**
 * Walks upward from a raycast-hit `Object3D` to identify whether it belongs to `specimen_main`
 * or a declared `hotspot_<id>` node (handling nested Blender GLB mesh hierarchies and placeholders).
 */
export function resolveInteractiveNodeTarget(
  object: NamedSceneNode | null,
  validHotspotIds: ReadonlySet<string>,
): InteractiveNodeTarget | null {
  let cursor: NamedSceneNode | null = object;

  while (cursor !== null) {
    if (cursor.name === SPECIMEN_MAIN_NODE_NAME) {
      return { kind: 'specimen' };
    }
    if (cursor.name.startsWith(HOTSPOT_NODE_PREFIX)) {
      const hotspotId = cursor.name.slice(HOTSPOT_NODE_PREFIX.length);
      if (validHotspotIds.has(hotspotId)) {
        return { kind: 'hotspot', hotspotId };
      }
    }
    cursor = cursor.parent;
  }

  return null;
}

/**
 * Updates hover flags on the mutable scene bridge without triggering React re-renders.
 */
export function setSceneBridgeHover(
  bridge: MuseumSceneBridge,
  hoveredSpecimen: boolean,
  hoveredHotspotId: string | null,
): void {
  bridge.hoveredSpecimen = hoveredSpecimen;
  bridge.hoveredHotspotId = hoveredHotspotId;
}

/**
 * Imperatively updates cursor styling on the WebGL canvas element.
 */
export function setCanvasCursor(canvas: HTMLCanvasElement | null, cursor: string): void {
  if (canvas && canvas.style.cursor !== cursor) {
    canvas.style.cursor = cursor;
  }
}

/**
 * Imperatively positions a projected hotspot button via GPU-accelerated `translate3d`
 * (zero React `setState` per frame).
 */
export function applyHotspotMarkerPosition(
  element: HTMLButtonElement,
  x: number,
  y: number,
  align: 'left' | 'right',
): void {
  element.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  element.style.visibility = 'visible';
  element.style.pointerEvents = 'auto';
  element.dataset.align = align;
}

/**
 * Imperatively hides a projected hotspot button when behind the camera or inactive.
 */
export function hideHotspotMarker(element: HTMLButtonElement): void {
  element.style.visibility = 'hidden';
  element.style.pointerEvents = 'none';
}

/**
 * Subscribes to stage scene registration updates (fires only when a diorama mounts/unmounts,
 * never inside `useFrame`). Returns an unsubscribe function.
 */
export function subscribeStageSceneNodes(
  bridge: MuseumSceneBridge,
  listener: () => void,
): () => void {
  bridge.nodes.listeners.add(listener);
  return () => {
    bridge.nodes.listeners.delete(listener);
  };
}

/**
 * Populates the mutable scene registry with `specimen_main` and valid `hotspot_<id>` nodes
 * found under `root`, incrementing `nodes.version` so frame-loop consumers recompute bounds once.
 */
export function registerStageSceneRoot(
  bridge: MuseumSceneBridge,
  root: THREE.Object3D,
  validHotspotIds: ReadonlySet<string>,
  stageId: string | null = null,
): void {
  root.updateWorldMatrix(true, true);

  bridge.nodes.specimenMain = null;
  bridge.nodes.hotspotsById.clear();
  bridge.nodes.registeredRoot = root;
  bridge.nodes.registeredStageId = stageId;

  root.traverse((node) => {
    if (node.name === SPECIMEN_MAIN_NODE_NAME) {
      bridge.nodes.specimenMain = node;
      return;
    }
    if (node.name.startsWith(HOTSPOT_NODE_PREFIX)) {
      const hotspotId = node.name.slice(HOTSPOT_NODE_PREFIX.length);
      if (validHotspotIds.has(hotspotId)) {
        bridge.nodes.hotspotsById.set(hotspotId, node);
      }
    }
  });

  bridge.nodes.version += 1;
  for (const listener of bridge.nodes.listeners) {
    listener();
  }
}

/**
 * Safely clears registered scene nodes only when `root` is still the active registered hierarchy,
 * preventing Suspense fallbacks from wiping a freshly mounted GLB scene during cleanup.
 */
export function unregisterStageSceneRoot(bridge: MuseumSceneBridge, root: THREE.Object3D): void {
  if (bridge.nodes.registeredRoot !== root) {
    return;
  }

  bridge.nodes.specimenMain = null;
  bridge.nodes.hotspotsById.clear();
  bridge.nodes.registeredRoot = null;
  bridge.nodes.registeredStageId = null;
  bridge.nodes.version += 1;
  for (const listener of bridge.nodes.listeners) {
    listener();
  }
}
