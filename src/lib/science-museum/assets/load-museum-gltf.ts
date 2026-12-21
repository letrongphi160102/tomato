import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

import type { StageDefinition } from '@/lib/science-museum/types';

export interface MeshoptCapableGltfLoader {
  setMeshoptDecoder(decoder: typeof MeshoptDecoder): unknown;
}

/**
 * Registers Three.js's self-hosted inline-WASM `MeshoptDecoder` on the GLTFLoader instance.
 * Zero external CDN requests; Draco remains disabled.
 */
export function extendMuseumGltfLoader(loader: MeshoptCapableGltfLoader): void {
  loader.setMeshoptDecoder(MeshoptDecoder);
}

const loadedScenesByPath = new Map<string, THREE.Object3D>();

const TEXTURE_SLOT_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'displacementMap',
  'lightMap',
  'envMap',
] as const;

function collectMaterialTextures(material: THREE.Material, textures: Set<THREE.Texture>): void {
  const record = material as unknown as Record<string, unknown>;
  for (const key of TEXTURE_SLOT_KEYS) {
    const candidate = record[key];
    if (candidate instanceof THREE.Texture) {
      textures.add(candidate);
    }
  }
}

/**
 * Safely disposes every unique BufferGeometry, Material, and Texture attached to a Three.js hierarchy.
 */
export function disposeObject3DResources(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((node) => {
    if (node instanceof THREE.Mesh || node instanceof THREE.Line || node instanceof THREE.Points) {
      if (node.geometry instanceof THREE.BufferGeometry) {
        geometries.add(node.geometry);
      }

      const rawMaterial = node.material;
      if (Array.isArray(rawMaterial)) {
        for (const item of rawMaterial) {
          if (item instanceof THREE.Material) {
            materials.add(item);
            collectMaterialTextures(item, textures);
          }
        }
      } else if (rawMaterial instanceof THREE.Material) {
        materials.add(rawMaterial);
        collectMaterialTextures(rawMaterial, textures);
      }
    }
  });

  for (const texture of textures) {
    texture.dispose();
  }
  for (const material of materials) {
    material.dispose();
  }
  for (const geometry of geometries) {
    geometry.dispose();
  }
}

/**
 * Computes the retained `n-1 / n / n+1` stage model path window around `currentIndex`.
 */
export function getRetainedStageModelPaths(
  currentIndex: number,
  stages: readonly StageDefinition[],
): ReadonlySet<string> {
  const retained = new Set<string>();
  for (const offset of [-1, 0, 1] as const) {
    const candidate = stages[currentIndex + offset];
    if (candidate && candidate.modelPath !== null) {
      retained.add(candidate.modelPath);
    }
  }
  return retained;
}

/**
 * Sole permitted wrapper around `@react-three/drei`'s `useGLTF` in the repository.
 * Disables external Draco CDN (`false`) and drei's default Meshopt loader (`false`),
 * attaching Three.js's self-hosted `MeshoptDecoder` while preserving `gltf.animations`.
 */
export function useMuseumGltf(path: string) {
  const gltf = useGLTF(path, false, false, extendMuseumGltfLoader);
  loadedScenesByPath.set(path, gltf.scene);
  return gltf;
}

/**
 * Preloads an adjacent stage model using the self-hosted `MeshoptDecoder` (zero external CDNs).
 */
export function preloadStageModel(path: string | null): void {
  if (!path) {
    return;
  }
  useGLTF.preload(path, false, false, extendMuseumGltfLoader);
}

/**
 * Evicts and disposes all cached stage models outside `[currentIndex - 1, currentIndex, currentIndex + 1]`,
 * preserving any path in `protectedPaths` (such as an actively dissolving outgoing Dual-Slot diorama).
 */
export function evictDistantStageModels(
  currentIndex: number,
  stages: readonly StageDefinition[],
  protectedPaths?: ReadonlySet<string>,
): void {
  const retainedPaths = getRetainedStageModelPaths(currentIndex, stages);
  const isProtected = (path: string): boolean =>
    retainedPaths.has(path) || protectedPaths?.has(path) === true;

  const pathsToEvict = new Set<string>();

  for (const stage of stages) {
    if (stage.modelPath !== null && !isProtected(stage.modelPath)) {
      pathsToEvict.add(stage.modelPath);
    }
  }

  for (const loadedPath of loadedScenesByPath.keys()) {
    if (!isProtected(loadedPath)) {
      pathsToEvict.add(loadedPath);
    }
  }

  for (const path of pathsToEvict) {
    const trackedScene = loadedScenesByPath.get(path);
    if (trackedScene) {
      disposeObject3DResources(trackedScene);
      loadedScenesByPath.delete(path);
    }
    useGLTF.clear(path);
  }
}

/**
 * Clears a single cached stage model entry (used when retrying a failed GLB fetch).
 */
export function clearStageModelCache(path: string | null): void {
  if (!path) {
    return;
  }
  const trackedScene = loadedScenesByPath.get(path);
  if (trackedScene) {
    disposeObject3DResources(trackedScene);
    loadedScenesByPath.delete(path);
  }
  useGLTF.clear(path);
}

/**
 * Disposes and clears every loaded stage model from GPU memory and loader cache (used on exhibit unmount).
 */
export function clearAllStageModels(stages: readonly StageDefinition[] = []): void {
  const pathsToClear = new Set<string>(loadedScenesByPath.keys());
  for (const stage of stages) {
    if (stage.modelPath !== null) {
      pathsToClear.add(stage.modelPath);
    }
  }

  for (const path of pathsToClear) {
    const trackedScene = loadedScenesByPath.get(path);
    if (trackedScene) {
      disposeObject3DResources(trackedScene);
      loadedScenesByPath.delete(path);
    }
    useGLTF.clear(path);
  }
}
