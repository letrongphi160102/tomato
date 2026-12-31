import * as THREE from 'three';

/**
 * Builds a soft 4-band toon gradient map for `MeshToonMaterial`.
 * Uses `LinearFilter` so lighting wraps smoothly like anime watercolor shading
 * rather than harsh hard-edged cel bands or plastic default PBR materials.
 */
export function createSoftToonGradientMap(): THREE.DataTexture {
  const bands = new Uint8Array([92, 152, 214, 255]);
  const texture = new THREE.DataTexture(bands, 4, 1, THREE.RedFormat);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}
