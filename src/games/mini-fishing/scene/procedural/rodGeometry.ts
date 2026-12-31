import * as THREE from 'three';

/**
 * Normalized positions `s ∈ (0, 1]` along the flexible upper blank where metallic line guides sit.
 * Matches `ROD_LINE_ANCHOR_COUNT = 7`: index 0 is reel spool, indices 1..5 are blank guides, index 6 is tip-top (`s = 1.0`).
 */
export const ROD_GUIDE_FRACTIONS: readonly number[] = Object.freeze([
  0.22, 0.4, 0.58, 0.74, 0.88, 1.0,
]);

/**
 * Evaluates a point and unit tangent along the flexible rod blank in Rod Local Space:
 * - `+Y` runs straight from the foregrip end (`y = 0`) toward the rod tip (`y = length`).
 * - `+Z` is the dorsal/top ridge of the rod (where the reel & guides sit).
 * - Bending under load (`bend ∈ [0, 1]`) curves smoothly downward toward `-Z` proportionally to `s^2.3`
 *   so the lower blank stays sturdy while the tip flexes gracefully (`04` Section 6, `B12`).
 */
export function evaluateRodBlankPoint(
  s: number,
  length: number,
  bend: number,
  outPos: THREE.Vector3,
  outTangent?: THREE.Vector3,
): void {
  const clampedS = Math.max(0, Math.min(1, s));
  const clampedBend = Math.max(0, Math.min(1.2, bend));
  const maxDeflect = length * 0.34 * clampedBend;

  // Preserve approximate arc length by gently foreshortening Y as tip deflects in -Z
  const deflectZ = -maxDeflect * Math.pow(clampedS, 2.3);
  const foreshortenY = -maxDeflect * clampedBend * 0.18 * Math.pow(clampedS, 3.2);
  const posY = length * clampedS + foreshortenY;

  outPos.set(0, posY, deflectZ);

  if (outTangent) {
    const dZds = clampedS > 0 ? -maxDeflect * 2.3 * Math.pow(clampedS, 1.3) : 0;
    const dYds = length - maxDeflect * clampedBend * 0.18 * 3.2 * Math.pow(clampedS, 2.2);
    outTangent.set(0, dYds, dZds).normalize();
  }
}

/**
 * Builds a reusable tapered tubular geometry for the flexible rod blank.
 * Vertices are mutated in-place by `updateFlexibleRodBlankGeometry` with ZERO allocations per frame.
 */
export function createFlexibleRodBlankGeometry(
  radialSegments = 10,
  lengthSegments = 22,
): THREE.BufferGeometry {
  const ringStride = radialSegments + 1;
  const vertexCount = (lengthSegments + 1) * ringStride;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices: number[] = [];

  for (let i = 0; i <= lengthSegments; i += 1) {
    const v = i / lengthSegments;
    for (let j = 0; j <= radialSegments; j += 1) {
      const u = j / radialSegments;
      const idx = i * ringStride + j;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  for (let i = 0; i < lengthSegments; i += 1) {
    for (let j = 0; j < radialSegments; j += 1) {
      const a = i * ringStride + j;
      const b = a + 1;
      const c = (i + 1) * ringStride + j;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.userData = { radialSegments, lengthSegments };
  return geom;
}

const _center = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _normalTop = new THREE.Vector3();
const _ringX = new THREE.Vector3(1, 0, 0);

/**
 * Updates the tapered flexible rod blank vertex positions & normals in-place (zero allocations).
 */
export function updateFlexibleRodBlankGeometry(
  geometry: THREE.BufferGeometry,
  baseRadius: number,
  tipRadius: number,
  length: number,
  bend: number,
): void {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
  const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  if (!posAttr || !normAttr) {
    return;
  }

  const radialSegments = (geometry.userData.radialSegments as number | undefined) ?? 10;
  const lengthSegments = (geometry.userData.lengthSegments as number | undefined) ?? 22;
  const ringStride = radialSegments + 1;
  const posArr = posAttr.array as Float32Array;
  const normArr = normAttr.array as Float32Array;

  for (let i = 0; i <= lengthSegments; i += 1) {
    const s = i / lengthSegments;
    evaluateRodBlankPoint(s, length, bend, _center, _tangent);

    // Local perpendicular `+Z` normal (since blank stays in Y-Z plane, X is always (1,0,0)).
    _normalTop.crossVectors(_ringX, _tangent).normalize();

    // Smooth nonlinear taper from stout lower blank to crisp delicate tip
    const radius = baseRadius + (tipRadius - baseRadius) * Math.pow(s, 0.85);

    for (let j = 0; j <= radialSegments; j += 1) {
      const theta = (j / radialSegments) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const nx = cosT;
      const ny = _normalTop.y * sinT;
      const nz = _normalTop.z * sinT;

      const idx = (i * ringStride + j) * 3;
      posArr[idx] = _center.x + nx * radius;
      posArr[idx + 1] = _center.y + ny * radius;
      posArr[idx + 2] = _center.z + nz * radius;

      normArr[idx] = nx;
      normArr[idx + 1] = ny;
      normArr[idx + 2] = nz;
    }
  }

  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
  geometry.computeBoundingSphere();
}

/**
 * Builds a right-handed orthonormal rotation quaternion for Rod Local Space:
 * - `+Y` = `rodAxis` (from reelMount toward rodTipRest)
 * - `+X` = `rodRight` (crank-knob side)
 * - `+Z` = `rodTop` (dorsal ridge where drum reel & line guides sit)
 */
export function buildRodFrameQuaternion(
  rodAxis: THREE.Vector3,
  preferredUp: THREE.Vector3,
): THREE.Quaternion {
  const yAxis = rodAxis.clone().normalize();
  const xAxis = new THREE.Vector3().crossVectors(yAxis, preferredUp).normalize();
  const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
  const rotMat = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  return new THREE.Quaternion().setFromRotationMatrix(rotMat);
}

export interface MergeGeometryPart {
  readonly geometry: THREE.BufferGeometry;
  readonly position?: readonly [number, number, number];
  readonly rotation?: readonly [number, number, number];
}

/**
 * Merges static same-material BufferGeometries into a single draw-call geometry,
 * baking local position/rotation transforms and disposing all intermediate parts cleanly.
 */
export function mergeBakedGeometries(parts: readonly MergeGeometryPart[]): THREE.BufferGeometry {
  const normalized: THREE.BufferGeometry[] = [];
  let totalVertices = 0;

  for (const part of parts) {
    const geom = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    if (part.rotation) {
      const m = new THREE.Matrix4().makeRotationFromEuler(
        new THREE.Euler(part.rotation[0], part.rotation[1], part.rotation[2]),
      );
      geom.applyMatrix4(m);
    }
    if (part.position) {
      geom.translate(part.position[0], part.position[1], part.position[2]);
    }
    if (!geom.getAttribute('normal')) {
      geom.computeVertexNormals();
    }
    const pos = geom.getAttribute('position');
    if (pos) {
      totalVertices += pos.count;
      normalized.push(geom);
    } else {
      geom.dispose();
    }
    part.geometry.dispose();
  }

  const positions = new Float32Array(totalVertices * 3);
  const normals = new Float32Array(totalVertices * 3);
  const uvs = new Float32Array(totalVertices * 2);

  let vOffset = 0;
  for (const g of normalized) {
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const count = pos.count;

    for (let i = 0; i < count; i += 1) {
      const pIdx = (vOffset + i) * 3;
      positions[pIdx] = pos.getX(i);
      positions[pIdx + 1] = pos.getY(i);
      positions[pIdx + 2] = pos.getZ(i);

      if (norm) {
        normals[pIdx] = norm.getX(i);
        normals[pIdx + 1] = norm.getY(i);
        normals[pIdx + 2] = norm.getZ(i);
      } else {
        normals[pIdx + 1] = 1;
      }

      const uvIdx = (vOffset + i) * 2;
      if (uv) {
        uvs[uvIdx] = uv.getX(i);
        uvs[uvIdx + 1] = uv.getY(i);
      }
    }

    vOffset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.computeBoundingSphere();
  return merged;
}
