import * as THREE from 'three';

export const DEFAULT_PBR_ENV_MAP_INTENSITY = 0.78;

const HABITAT_GROUND_NODE_NAME = 'habitat_ground';
const NEAR_WHITE_LINEAR_THRESHOLD = 0.85;
const MIN_ENV_MAP_INTENSITY = 0.1;
const MAX_ENV_MAP_INTENSITY = 2.0;

export interface PreparePbrDioramaOptions {
  readonly envMapIntensity?: number;
  readonly groundFallbackTint?: string;
}

/**
 * Returns `true` when `color` is near-pure white (`>= #F0F0F0` in sRGB / `>= 0.85` linear RGB),
 * used strictly to detect untextured placeholder ground discs so they can receive a natural era
 * earth fallback tint without ever touching textured PBR terrains.
 */
export function isNearWhiteColor(color: THREE.Color): boolean {
  return (
    color.r >= NEAR_WHITE_LINEAR_THRESHOLD &&
    color.g >= NEAR_WHITE_LINEAR_THRESHOLD &&
    color.b >= NEAR_WHITE_LINEAR_THRESHOLD
  );
}

function isHabitatGroundNode(node: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  let cursor: THREE.Object3D | null = node;
  while (cursor !== null) {
    if (cursor.name === HABITAT_GROUND_NODE_NAME) {
      return true;
    }
    if (cursor === stopAt) {
      break;
    }
    cursor = cursor.parent;
  }
  return false;
}

function clampEnvMapIntensity(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_PBR_ENV_MAP_INTENSITY;
  }
  return Math.max(MIN_ENV_MAP_INTENSITY, Math.min(MAX_ENV_MAP_INTENSITY, value));
}

function normalizeSrgbColorTexture(texture: THREE.Texture | null | undefined): void {
  if (!texture) {
    return;
  }
  if (texture.colorSpace === THREE.NoColorSpace) {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
  }
}

/**
 * Non-destructive PBR diorama material & shadow normalizer.
 *
 * - NEVER strips `map`, `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap`, `emissiveMap`,
 *   or `vertexColors`, and NEVER overrides `specimen_main` or `hotspot_*` colors.
 * - Enables `castShadow = true` and `receiveShadow = true` on all diorama meshes (with
 *   `habitat_ground` set to `castShadow = false, receiveShadow = true` to avoid edge acne).
 * - Elevates `envMapIntensity` on `MeshStandardMaterial` / `MeshPhysicalMaterial` for realistic
 *   offline PMREM reflections and ensures color textures (`map`, `emissiveMap`) use `SRGBColorSpace`.
 * - For untextured near-white `habitat_ground` meshes (`!map && !vertexColors`), clones the ground
 *   material exclusively for `habitat_ground` and applies `groundFallbackTint`, leaving shared
 *   props materials and textured PBR terrains 100% untouched.
 *
 * Returns an idempotent cleanup function that restores original shadow flags, material references,
 * and `envMapIntensity`, disposing ONLY cloned ground fallback materials (never shared textures).
 */
export function preparePbrDioramaMaterials(
  root: THREE.Object3D,
  options?: PreparePbrDioramaOptions,
): () => void {
  const envMapIntensity = clampEnvMapIntensity(options?.envMapIntensity);
  const groundFallbackTint = options?.groundFallbackTint;

  const originalMeshes: Array<{
    readonly mesh: THREE.Mesh;
    readonly material: THREE.Material | THREE.Material[];
    readonly castShadow: boolean;
    readonly receiveShadow: boolean;
  }> = [];

  const originalEnvIntensity = new Map<THREE.MeshStandardMaterial, number>();
  const groundFallbackClones = new Map<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();

  const prepareMaterialEntry = (material: THREE.Material, isGround: boolean): THREE.Material => {
    if (!(material instanceof THREE.MeshStandardMaterial)) {
      return material;
    }

    normalizeSrgbColorTexture(material.map);
    normalizeSrgbColorTexture(material.emissiveMap);

    if (
      isGround &&
      groundFallbackTint &&
      material.map === null &&
      !material.vertexColors &&
      isNearWhiteColor(material.color)
    ) {
      let cloned = groundFallbackClones.get(material);
      if (!cloned) {
        cloned = material.clone();
        cloned.color.set(groundFallbackTint);
        cloned.envMapIntensity = envMapIntensity;
        cloned.name = material.name ? `pbr_ground_tint_${material.name}` : 'pbr_ground_tint';
        cloned.needsUpdate = true;
        groundFallbackClones.set(material, cloned);
      }
      return cloned;
    }

    if (!originalEnvIntensity.has(material)) {
      originalEnvIntensity.set(material, material.envMapIntensity);
    }
    material.envMapIntensity = envMapIntensity;
    return material;
  };

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) {
      return;
    }

    const isGround = isHabitatGroundNode(node, root);
    const currentMaterial = node.material;

    originalMeshes.push({
      mesh: node,
      material: currentMaterial,
      castShadow: node.castShadow,
      receiveShadow: node.receiveShadow,
    });

    node.castShadow = !isGround;
    node.receiveShadow = true;

    if (Array.isArray(currentMaterial)) {
      let changed = false;
      const nextMaterials = currentMaterial.map((entry) => {
        const prepared = prepareMaterialEntry(entry, isGround);
        if (prepared !== entry) {
          changed = true;
        }
        return prepared;
      });
      if (changed) {
        node.material = nextMaterials;
      }
    } else {
      const prepared = prepareMaterialEntry(currentMaterial, isGround);
      if (prepared !== currentMaterial) {
        node.material = prepared;
      }
    }
  });

  let disposed = false;

  return () => {
    if (disposed) {
      return;
    }
    disposed = true;

    for (const entry of originalMeshes) {
      entry.mesh.material = entry.material;
      entry.mesh.castShadow = entry.castShadow;
      entry.mesh.receiveShadow = entry.receiveShadow;
    }

    for (const [material, prevIntensity] of originalEnvIntensity.entries()) {
      material.envMapIntensity = prevIntensity;
    }
    originalEnvIntensity.clear();

    for (const clonedMaterial of groundFallbackClones.values()) {
      clonedMaterial.dispose();
    }
    groundFallbackClones.clear();
  };
}
