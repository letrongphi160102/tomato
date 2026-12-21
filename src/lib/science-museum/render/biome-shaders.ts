import * as THREE from 'three';

import type { DeviceProfile } from '@/lib/science-museum/device/device-profile';
import {
  HOTSPOT_NODE_PREFIX,
  SPECIMEN_MAIN_NODE_NAME,
} from '@/lib/science-museum/render/scene-registry';

export const MAX_BIOME_DRAW_CALLS = 6;
export const BIOME_DEFAULT_GROUND_Y = 0.18;
export const BIOME_DEFAULT_GROUND_RADIUS = 1.32;

const HABITAT_GROUND_NODE_NAME = 'habitat_ground';
const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => {};

export interface BiomeExclusionCircle {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export interface BiomeHotspotAnchor {
  readonly center: readonly [number, number, number];
  readonly minY: number;
  readonly maxY: number;
  readonly radius: number;
}

export interface BiomeSurfaceAnchors {
  readonly groundRadius: number;
  readonly rimY: number;
  readonly sampleY: (x: number, z: number) => number;
  readonly exclusions: readonly BiomeExclusionCircle[];
  readonly hotspots: Readonly<Record<string, BiomeHotspotAnchor>>;
}

export interface BiomeBuildOptions {
  readonly profile: Pick<DeviceProfile, 'kind' | 'tier' | 'reducedMotion'>;
  readonly degraded: boolean;
  readonly reducedMotion: boolean;
}

export interface BiomeBuildResult {
  readonly stageId: string;
  readonly group: THREE.Group;
  readonly drawCallCount: number;
  readonly instanceCount: number;
  readonly materials: readonly THREE.ShaderMaterial[];
  readonly geometries: readonly THREE.BufferGeometry[];
  readonly update: (time: number, revealWeight: number) => void;
  readonly dispose: () => void;
}

const DEFAULT_HOTSPOT_ANCHORS: Readonly<Record<string, BiomeHotspotAnchor>> = {
  meteor: { center: [-0.68, 0.24, -0.14], minY: 0.18, maxY: 0.56, radius: 0.34 },
  campfire: { center: [-0.49, 0.24, 0.69], minY: 0.18, maxY: 0.52, radius: 0.32 },
  cave_art: { center: [-0.24, 0.62, -0.19], minY: 0.2, maxY: 1.15, radius: 0.42 },
  wheat_field: { center: [-0.46, 0.24, 0.52], minY: 0.18, maxY: 0.64, radius: 0.38 },
  steam_engine: { center: [-0.53, 0.36, 0.52], minY: 0.18, maxY: 0.68, radius: 0.36 },
  smokestack: { center: [1.01, 0.72, -0.98], minY: 0.18, maxY: 1.38, radius: 0.26 },
};

/**
 * Deterministic Mulberry32 PRNG keyed per stage so biome instancing stays reproducible.
 */
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStageSeed(stageId: string): number {
  let h = 2166136261;
  for (let i = 0; i < stageId.length; i += 1) {
    h ^= stageId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Adaptive GPU instance count scaler matching `AtmosphereFX` tier budgets:
 * halves instanced foliage/grass/wheat/steam on mobile, low-tier, or degraded GPUs.
 */
export function resolveBiomeInstanceCount(
  baseCount: number,
  profile: Pick<DeviceProfile, 'kind' | 'tier' | 'reducedMotion'>,
  degraded: boolean,
  reducedMotion = false,
): number {
  const safeBase = Math.max(1, Math.floor(baseCount));
  let count = safeBase;

  if (profile.kind === 'mobile' || profile.tier === 'low') {
    count = Math.max(6, Math.round(safeBase * 0.5));
  } else if (profile.kind === 'tablet' || profile.tier === 'medium') {
    count = Math.max(8, Math.round(safeBase * 0.75));
  }

  if (degraded) {
    count = Math.max(6, Math.round(count * 0.5));
  }

  if (reducedMotion || profile.reducedMotion) {
    count = Math.min(count, Math.max(12, Math.round(safeBase * 0.6)));
  }

  return Math.max(1, Math.min(safeBase, count));
}

function isUnderNodeNamed(
  node: THREE.Object3D,
  stopAt: THREE.Object3D,
  targetName: string,
): boolean {
  let cursor: THREE.Object3D | null = node;
  while (cursor !== null) {
    if (cursor.name === targetName) {
      return true;
    }
    if (cursor === stopAt) {
      break;
    }
    cursor = cursor.parent;
  }
  return false;
}

/**
 * One-time surface terrain & hotspot anchor sampler executed when `sceneBridge.nodes.version`
 * changes (outside `useFrame`). Raycasts downward onto `habitat_ground` so grass, wheat, kelp,
 * reeds, caustics, and rim halos conform accurately to sculpted diorama islands while avoiding
 * `specimen_main` & `hotspot_*` footprints.
 */
export function sampleBiomeSurfaceAnchors(
  root: THREE.Object3D | null,
  hotspotsById: ReadonlyMap<string, THREE.Object3D> | null,
  stageId: string,
): BiomeSurfaceAnchors {
  const groundMeshes: THREE.Mesh[] = [];
  const exclusions: BiomeExclusionCircle[] = [];
  const hotspots: Record<string, BiomeHotspotAnchor> = { ...DEFAULT_HOTSPOT_ANCHORS };

  if (root) {
    root.updateWorldMatrix(true, true);

    root.traverse((node) => {
      if (node instanceof THREE.Mesh && isUnderNodeNamed(node, root, HABITAT_GROUND_NODE_NAME)) {
        groundMeshes.push(node);
      }

      if (node.name === SPECIMEN_MAIN_NODE_NAME) {
        const box = new THREE.Box3().setFromObject(node);
        if (!box.isEmpty()) {
          const center = new THREE.Vector3();
          const size = new THREE.Vector3();
          box.getCenter(center);
          box.getSize(size);
          const footprintRadius = Math.max(0.24, Math.min(0.46, Math.max(size.x, size.z) * 0.52));
          exclusions.push({ x: center.x, z: center.z, radius: footprintRadius });
        }
      } else if (node.name.startsWith(HOTSPOT_NODE_PREFIX)) {
        const hotspotId = node.name.slice(HOTSPOT_NODE_PREFIX.length);
        const box = new THREE.Box3().setFromObject(node);
        if (!box.isEmpty()) {
          const center = new THREE.Vector3();
          const size = new THREE.Vector3();
          box.getCenter(center);
          box.getSize(size);
          const radius = Math.max(0.2, Math.min(0.42, Math.max(size.x, size.z) * 0.48));
          hotspots[hotspotId] = {
            center: [center.x, center.y, center.z],
            minY: box.min.y,
            maxY: box.max.y,
            radius,
          };
          exclusions.push({ x: center.x, z: center.z, radius: radius * 1.18 });
        }
      }
    });
  }

  // Merge explicitly registered hotspots from sceneBridge if not already populated.
  if (hotspotsById) {
    for (const [hotspotId, node] of hotspotsById) {
      node.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(node);
      if (!box.isEmpty()) {
        const center = new THREE.Vector3();
        const size = new THREE.Vector3();
        box.getCenter(center);
        box.getSize(size);
        const radius = Math.max(0.2, Math.min(0.42, Math.max(size.x, size.z) * 0.48));
        hotspots[hotspotId] = {
          center: [center.x, center.y, center.z],
          minY: box.min.y,
          maxY: box.max.y,
          radius,
        };
      }
    }
  }

  let groundRadius = BIOME_DEFAULT_GROUND_RADIUS;
  let rimY = BIOME_DEFAULT_GROUND_Y;

  const raycaster = new THREE.Raycaster();
  const rayOrigin = new THREE.Vector3();
  const rayDown = new THREE.Vector3(0, -1, 0);

  const probeHeight = (x: number, z: number, fallback: number): number => {
    if (groundMeshes.length === 0) {
      return fallback;
    }
    rayOrigin.set(x, 3.0, z);
    raycaster.set(rayOrigin, rayDown);
    const hits = raycaster.intersectObjects(groundMeshes, false);
    const first = hits[0];
    if (first && Number.isFinite(first.point.y)) {
      return first.point.y;
    }
    return fallback;
  };

  if (groundMeshes.length > 0) {
    const groundBox = new THREE.Box3();
    for (let i = 0; i < groundMeshes.length; i += 1) {
      groundBox.expandByObject(groundMeshes[i]!);
    }
    if (!groundBox.isEmpty()) {
      const rx = Math.max(Math.abs(groundBox.min.x), Math.abs(groundBox.max.x));
      const rz = Math.max(Math.abs(groundBox.min.z), Math.abs(groundBox.max.z));
      groundRadius = Math.max(1.12, Math.min(1.62, Math.max(rx, rz)));

      let rimSum = 0;
      let rimHits = 0;
      const probeR = groundRadius * 0.88;
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * Math.PI * 2;
        const hitY = probeHeight(Math.cos(a) * probeR, Math.sin(a) * probeR, Number.NaN);
        if (Number.isFinite(hitY)) {
          rimSum += hitY;
          rimHits += 1;
        }
      }
      if (rimHits > 0) {
        rimY = rimSum / rimHits;
      } else {
        rimY = Math.max(0.02, Math.min(0.45, groundBox.max.y));
      }
    }
  }

  // Fallback exclusion around center specimen if no live root was present.
  if (exclusions.length === 0) {
    exclusions.push({ x: 0, z: 0, radius: stageId === 'stage-01-pikaia' ? 0.45 : 0.36 });
  }

  return {
    groundRadius,
    rimY,
    sampleY: (x: number, z: number) => probeHeight(x, z, rimY),
    exclusions,
    hotspots,
  };
}

// ---------------------------------------------------------------------------
// Shared Pure GLSL Building Blocks
// ---------------------------------------------------------------------------

const GLSL_NOISE_2D = /* glsl */ `
float bioHash21( vec2 p ) {
  p = fract( p * vec2( 123.34, 456.21 ) );
  p += dot( p, p + 45.32 );
  return fract( p.x * p.y );
}

float bioNoise2D( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  float a = bioHash21( i );
  float b = bioHash21( i + vec2( 1.0, 0.0 ) );
  float c = bioHash21( i + vec2( 0.0, 1.0 ) );
  float d = bioHash21( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}

float bioFbm( vec2 p ) {
  float value = 0.0;
  float amp = 0.5;
  for ( int i = 0; i < 4; i++ ) {
    value += amp * bioNoise2D( p );
    p = p * 2.03 + vec2( 17.1, 31.7 );
    amp *= 0.5;
  }
  return value;
}
`;

// ---------------------------------------------------------------------------
// Shared Procedural Geometry Builders (Zero External Assets)
// ---------------------------------------------------------------------------

interface FoliageBladeConfig {
  readonly bladeCount: number;
  readonly height: number;
  readonly baseWidth: number;
  readonly segments: number;
  readonly archOut: number;
  readonly grainHead?: boolean;
}

/**
 * Builds a multi-blade organic crossed tuft (`BufferGeometry`) with root-to-tip `uv.y ∈ [0, 1]`
 * for GPU vertex-shader wind bending and ambient occlusion shading.
 */
function createFoliageTuftGeometry(config: FoliageBladeConfig): THREE.BufferGeometry {
  const { bladeCount, height, baseWidth, segments, archOut, grainHead = false } = config;
  const vertsPerBlade = (segments + 1) * 2;
  const trisPerBlade = segments * 2;

  const positions = new Float32Array(bladeCount * vertsPerBlade * 3);
  const uvs = new Float32Array(bladeCount * vertsPerBlade * 2);
  const indices = new Uint16Array(bladeCount * trisPerBlade * 3);

  let vOffset = 0;
  let uOffset = 0;
  let iOffset = 0;

  for (let b = 0; b < bladeCount; b += 1) {
    const yaw = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.42;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const bladeHeight = height * (0.86 + (b % 3) * 0.11);
    const bladeBaseIdx = b * vertsPerBlade;

    for (let s = 0; s <= segments; s += 1) {
      const t = s / segments;
      let halfW = baseWidth * 0.5 * Math.pow(1 - t, 0.85);
      if (grainHead && t >= 0.65 && t < 0.96) {
        // Swollen golden wheat ear near the top of the stalk
        const earT = (t - 0.65) / 0.31;
        halfW = baseWidth * (0.45 + 0.85 * Math.sin(earT * Math.PI));
      } else if (t === 1) {
        halfW = 0.0015;
      }

      const forward = archOut * t * t * bladeHeight;
      const y = t * bladeHeight * (1 - 0.08 * t * t);

      // Left and right vertices oriented along blade yaw
      for (const side of [-1, 1] as const) {
        const localX = side * halfW;
        const localZ = forward;
        const wx = localX * cosY - localZ * sinY;
        const wz = localX * sinY + localZ * cosY;

        positions[vOffset] = wx;
        positions[vOffset + 1] = y;
        positions[vOffset + 2] = wz;
        vOffset += 3;

        uvs[uOffset] = side < 0 ? 0 : 1;
        uvs[uOffset + 1] = t;
        uOffset += 2;
      }
    }

    for (let s = 0; s < segments; s += 1) {
      const r0 = bladeBaseIdx + s * 2;
      const r1 = r0 + 2;
      indices[iOffset] = r0;
      indices[iOffset + 1] = r0 + 1;
      indices[iOffset + 2] = r1 + 1;
      indices[iOffset + 3] = r0;
      indices[iOffset + 4] = r1 + 1;
      indices[iOffset + 5] = r1;
      iOffset += 6;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds a terrain-conformed radial disc (`BufferGeometry`) whose vertices hug `anchors.sampleY`
 * cleanly so seabed caustics & volcanic ember beds never bury inside the diorama platter.
 */
function createConformedDiscGeometry(
  centerX: number,
  centerZ: number,
  radius: number,
  yOffset: number,
  rings: number,
  segments: number,
  anchors: BiomeSurfaceAnchors,
): THREE.BufferGeometry {
  const vertexCount = 1 + rings * segments;
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices: number[] = [];

  positions[0] = centerX;
  positions[1] = anchors.sampleY(centerX, centerZ) + yOffset;
  positions[2] = centerZ;
  uvs[0] = 0.5;
  uvs[1] = 0.5;

  let vCursor = 3;
  let uCursor = 2;

  for (let r = 1; r <= rings; r += 1) {
    const rn = r / rings;
    const rad = radius * rn;
    for (let s = 0; s < segments; s += 1) {
      const ang = (s / segments) * Math.PI * 2;
      const x = centerX + Math.cos(ang) * rad;
      const z = centerZ + Math.sin(ang) * rad;
      const y = anchors.sampleY(x, z) + yOffset;

      positions[vCursor] = x;
      positions[vCursor + 1] = y;
      positions[vCursor + 2] = z;
      vCursor += 3;

      uvs[uCursor] = 0.5 + Math.cos(ang) * 0.5 * rn;
      uvs[uCursor + 1] = 0.5 + Math.sin(ang) * 0.5 * rn;
      uCursor += 2;
    }
  }

  for (let s = 0; s < segments; s += 1) {
    const next = (s + 1) % segments;
    indices.push(0, 1 + next, 1 + s);
  }

  for (let r = 0; r < rings - 1; r += 1) {
    const row0 = 1 + r * segments;
    const row1 = 1 + (r + 1) * segments;
    for (let s = 0; s < segments; s += 1) {
      const next = (s + 1) % segments;
      indices.push(row0 + s, row0 + next, row1 + next);
      indices.push(row0 + s, row1 + next, row1 + s);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds a single merged 3-shaft volumetric underwater sunbeam mesh (1 draw call).
 */
function createSunbeamsGeometry(rimY: number): THREE.BufferGeometry {
  const shafts = [
    { top: [0.85, rimY + 2.55, -0.35], bot: [-0.25, rimY + 0.04, 0.25], rTop: 0.16, rBot: 0.54 },
    { top: [1.35, rimY + 2.45, 0.15], bot: [0.35, rimY + 0.04, 0.55], rTop: 0.13, rBot: 0.44 },
    { top: [0.25, rimY + 2.65, -0.75], bot: [-0.72, rimY + 0.05, -0.15], rTop: 0.14, rBot: 0.48 },
  ] as const;

  const radialSegs = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const upRef = new THREE.Vector3(0, 0, 1);
  const topVec = new THREE.Vector3();
  const botVec = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const sideA = new THREE.Vector3();
  const sideB = new THREE.Vector3();

  for (let shIdx = 0; shIdx < shafts.length; shIdx += 1) {
    const sh = shafts[shIdx]!;
    topVec.set(sh.top[0], sh.top[1], sh.top[2]);
    botVec.set(sh.bot[0], sh.bot[1], sh.bot[2]);
    axis.subVectors(topVec, botVec).normalize();
    sideA.crossVectors(axis, upRef).normalize();
    sideB.crossVectors(axis, sideA).normalize();

    const baseVertex = positions.length / 3;

    for (let row = 0; row <= 1; row += 1) {
      const center = row === 0 ? botVec : topVec;
      const radius = row === 0 ? sh.rBot : sh.rTop;
      const v = row;

      for (let s = 0; s <= radialSegs; s += 1) {
        const u = s / radialSegs;
        const ang = u * Math.PI * 2;
        const c = Math.cos(ang) * radius;
        const sn = Math.sin(ang) * radius;
        positions.push(
          center.x + sideA.x * c + sideB.x * sn,
          center.y + sideA.y * c + sideB.y * sn,
          center.z + sideA.z * c + sideB.z * sn,
        );
        uvs.push(u + shIdx * 0.37, v);
      }
    }

    const stride = radialSegs + 1;
    for (let s = 0; s < radialSegs; s += 1) {
      const b0 = baseVertex + s;
      const b1 = b0 + 1;
      const t0 = baseVertex + stride + s;
      const t1 = t0 + 1;
      indices.push(b0, b1, t1, b0, t1, t0);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds a single merged volumetric multi-tongue campfire/torch flame assembly (1 draw call):
 * 3 crossed curved-silhouette flame cards so fire has lush 3D volume from every camera angle.
 */
function createVolumetricFlameGeometry(width: number, height: number): THREE.BufferGeometry {
  const cardCount = 3;
  const rows = 8;
  const cols = 4;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let c = 0; c < cardCount; c += 1) {
    const yaw = (c / cardCount) * Math.PI;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const baseVertex = positions.length / 3;

    for (let r = 0; r <= rows; r += 1) {
      const v = r / rows;
      // Teardrop flame taper profile
      const profile = Math.sin(Math.pow(v, 0.72) * Math.PI) * (1.0 - 0.18 * v);
      const halfW = width * 0.5 * Math.max(0.06, profile);
      const y = v * height;

      for (let col = 0; col <= cols; col += 1) {
        const u = col / cols;
        const xLocal = (u - 0.5) * 2.0 * halfW;
        const zCurve = Math.sin(v * Math.PI) * 0.03 * (c === 1 ? -1 : 1);
        positions.push(xLocal * cosY - zCurve * sinY, y, xLocal * sinY + zCurve * cosY);
        uvs.push(u, v);
      }
    }

    const stride = cols + 1;
    for (let r = 0; r < rows; r += 1) {
      for (let col = 0; col < cols; col += 1) {
        const a = baseVertex + r * stride + col;
        const b = a + 1;
        const d = a + stride;
        const e = d + 1;
        indices.push(a, b, e, a, e, d);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds a single merged aerodynamic plasma/fire tail assembly for the plunging Stage 03
 * Chicxulub meteorite (1 draw call): 3 crossed curved-ribbon flame curtains + tapered shock
 * cone aligned along local `+Y` (`uv.y = 0` at leading incandescent bow shock, `1` at trailing
 * fiery smoke tip) so the caller can rotate it along any 3D diagonal plunge trajectory.
 */
function createMeteorFireTailGeometry(maxRadius: number, length: number): THREE.BufferGeometry {
  const cardCount = 3;
  const rows = 12;
  const cols = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let c = 0; c < cardCount; c += 1) {
    const yaw = (c / cardCount) * Math.PI;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const baseVertex = positions.length / 3;

    for (let r = 0; r <= rows; r += 1) {
      const v = r / rows;
      // Wide fiery bow-shock collar starting just behind nose (v ~ 0.12), tapering gracefully into blazing wake!
      const shockFlare = Math.sin(Math.pow(v, 0.52) * Math.PI) * (1.0 - 0.14 * v);
      const halfW = maxRadius * Math.max(0.08, shockFlare * 1.12);
      const y = -0.06 + v * length;

      for (let col = 0; col <= cols; col += 1) {
        const u = col / cols;
        const xLocal = (u - 0.5) * 2.0 * halfW;
        const archZ =
          (1.0 - Math.pow(Math.abs(u - 0.5) * 2.0, 2.0)) *
          0.065 *
          (c === 1 ? -1 : 1) *
          (1.0 - v * 0.5);
        positions.push(xLocal * cosY - archZ * sinY, y, xLocal * sinY + archZ * cosY);
        uvs.push(u, v);
      }
    }

    const stride = cols + 1;
    for (let r = 0; r < rows; r += 1) {
      for (let col = 0; col < cols; col += 1) {
        const a = baseVertex + r * stride + col;
        const b = a + 1;
        const d = a + stride;
        const e = d + 1;
        indices.push(a, b, e, a, e, d);
      }
    }
  }

  // Add inner incandescent shock-wave sheath cone wrapping tightly around the leading hemisphere
  const radialSegs = 16;
  const coneRows = 8;
  const coneBase = positions.length / 3;
  for (let r = 0; r <= coneRows; r += 1) {
    const v = r / coneRows;
    const rad = maxRadius * 0.68 * Math.sin(Math.pow(v, 0.58) * Math.PI);
    const y = -0.05 + v * (length * 0.68);
    for (let s = 0; s <= radialSegs; s += 1) {
      const u = s / radialSegs;
      const ang = u * Math.PI * 2;
      positions.push(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      uvs.push(0.5 + Math.cos(ang) * 0.42, v * 0.85);
    }
  }
  const cStride = radialSegs + 1;
  for (let r = 0; r < coneRows; r += 1) {
    for (let s = 0; s < radialSegs; s += 1) {
      const a = coneBase + r * cStride + s;
      const b = a + 1;
      const d = a + cStride;
      const e = d + 1;
      indices.push(a, b, e, a, e, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds a sweeping curved Aurora Borealis sky-curtain ribbon behind the Stage 07 glacier.
 */
function createAuroraRibbonGeometry(): THREE.BufferGeometry {
  const segX = 64;
  const segY = 12;
  const radius = 5.4;
  const arcSpan = Math.PI * 0.72;
  const startAngle = -Math.PI * 0.5 - arcSpan * 0.5;
  const baseY = 1.15;
  const curtainHeight = 2.25;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy += 1) {
    const v = iy / segY;
    for (let ix = 0; ix <= segX; ix += 1) {
      const u = ix / segX;
      const ang = startAngle + u * arcSpan;
      const foldRadius = radius + Math.sin(u * Math.PI * 4.0) * 0.38;
      const x = Math.cos(ang) * foldRadius;
      const z = Math.sin(ang) * foldRadius;
      const y = baseY + v * curtainHeight + Math.sin(u * Math.PI * 2.5) * 0.28;

      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = segX + 1;
  for (let iy = 0; iy < segY; iy += 1) {
    for (let ix = 0; ix < segX; ix += 1) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds a gracefully curved Mesopotamian irrigation canal ribbon conformed to `habitat_ground`.
 */
function createIrrigationCanalGeometry(anchors: BiomeSurfaceAnchors): THREE.BufferGeometry {
  const lengthSegs = 32;
  const widthHalf = 0.145;
  const rLimit = anchors.groundRadius * 0.88;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= lengthSegs; i += 1) {
    const v = i / lengthSegs;
    const z = -rLimit * 0.82 + v * rLimit * 1.64;
    const cx = 0.42 + Math.sin(v * Math.PI * 1.35) * 0.22;
    const dxDz = (Math.cos(v * Math.PI * 1.35) * 0.22 * Math.PI * 1.35) / (rLimit * 1.64);
    const len = Math.hypot(1, dxDz);
    const nx = 1 / len;
    const nz = -dxDz / len;

    const taper = Math.sin(v * Math.PI);
    const hw = widthHalf * (0.45 + 0.55 * Math.pow(taper, 0.4));

    for (const side of [-1, 1] as const) {
      const px = cx + side * hw * nx;
      const pz = z + side * hw * nz;
      const py = anchors.sampleY(px, pz) + 0.015;
      positions.push(px, py, pz);
      uvs.push(side < 0 ? 0 : 1, v);
    }
  }

  for (let i = 0; i < lengthSegs; i += 1) {
    const r0 = i * 2;
    const r1 = r0 + 2;
    indices.push(r0, r0 + 1, r1 + 1, r0, r1 + 1, r1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// ---------------------------------------------------------------------------
// Instanced Foliage / Grass / Wheat / Kelp / Reeds / Ferns Shader Material
// ---------------------------------------------------------------------------

interface WindFoliageMaterialConfig {
  readonly baseColor: string;
  readonly tipColor: string;
  readonly windStrength: number;
  readonly windSpeed: number;
  readonly windFreq: number;
  readonly underwater?: boolean;
  readonly tipBoost?: number;
}

const WIND_FOLIAGE_VERTEX_SHADER = /* glsl */ `
attribute float aSeed;

uniform float uTime;
uniform float uReveal;
uniform float uWindStrength;
uniform float uWindSpeed;
uniform float uWindFreq;
uniform float uUnderwater;

varying vec2 vUv;
varying float vSeed;
varying float vGust;

void main() {
  vUv = uv;
  vSeed = aSeed;

  vec4 worldBase = instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
  float bend = pow( clamp( uv.y, 0.0, 1.0 ), 1.75 );

  float wavePhase = dot( worldBase.xz, vec2( 1.65, 1.15 ) ) * uWindFreq - uTime * uWindSpeed + aSeed * 6.2831;
  float primaryWave = sin( wavePhase );
  float secondaryWave = cos( wavePhase * 1.7 + aSeed * 12.56 ) * 0.35;
  float gust = primaryWave + secondaryWave;
  vGust = 0.5 + 0.5 * primaryWave;

  // Reveal grows stems organically upward during Strata-Weave Act 3
  float growScale = smoothstep( 0.0, 1.0, clamp( uReveal * 1.25 - aSeed * 0.25, 0.0, 1.0 ) );
  vec3 pos = position;
  pos.y *= growScale;
  pos.xz *= ( 0.4 + 0.6 * growScale );

  float swayAmt = uWindStrength * bend * growScale;
  if ( uUnderwater > 0.5 ) {
    // Sinuous marine current wave traveling up kelp blades
    float kelpWave = sin( uTime * uWindSpeed + uv.y * 4.5 + aSeed * 6.2831 );
    pos.x += kelpWave * swayAmt;
    pos.z += cos( uTime * ( uWindSpeed * 0.8 ) + uv.y * 3.8 + aSeed * 5.0 ) * swayAmt * 0.7;
  } else {
    pos.x += gust * swayAmt;
    pos.z += ( primaryWave * 0.55 - secondaryWave * 0.4 ) * swayAmt;
    pos.y -= abs( gust ) * swayAmt * 0.14;
  }

  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4( pos, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
}
`;

const WIND_FOLIAGE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uBaseColor;
uniform vec3 uTipColor;
uniform float uReveal;
uniform float uTipBoost;

varying vec2 vUv;
varying float vSeed;
varying float vGust;

void main() {
  if ( uReveal <= 0.01 ) {
    discard;
  }

  float h = clamp( vUv.y, 0.0, 1.0 );
  float ao = mix( 0.58, 1.0, smoothstep( 0.0, 0.48, h ) );
  float shadeVar = 0.88 + 0.24 * fract( vSeed * 7.31 );
  float sunKiss = smoothstep( 0.45, 1.0, h ) * ( 0.85 + 0.25 * vGust ) * uTipBoost;

  vec3 color = mix( uBaseColor, uTipColor, pow( h, 0.82 ) ) * ao * shadeVar;
  color += uTipColor * ( sunKiss * 0.22 );

  float alpha = smoothstep( 0.0, 0.25, uReveal ) * ( 1.0 - smoothstep( 0.96, 1.0, h ) * 0.25 );
  gl_FragColor = vec4( color, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function createWindFoliageMaterial(config: WindFoliageMaterialConfig): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: WIND_FOLIAGE_VERTEX_SHADER,
    fragmentShader: WIND_FOLIAGE_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: true,
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 1 },
      uBaseColor: { value: new THREE.Color(config.baseColor) },
      uTipColor: { value: new THREE.Color(config.tipColor) },
      uWindStrength: { value: config.windStrength },
      uWindSpeed: { value: config.windSpeed },
      uWindFreq: { value: config.windFreq },
      uUnderwater: { value: config.underwater ? 1 : 0 },
      uTipBoost: { value: config.tipBoost ?? 1.0 },
    },
  });
}

interface ScatterOptions {
  readonly count: number;
  readonly minRadiusRatio: number;
  readonly maxRadiusRatio: number;
  readonly minScale: number;
  readonly maxScale: number;
  readonly seed: number;
  readonly biasPoint?: readonly [number, number];
  readonly biasWeight?: number;
  readonly avoidPoint?: readonly [number, number, number];
  readonly sinkY?: number;
}

function createScatteredInstancedFoliage(
  name: string,
  geometry: THREE.BufferGeometry,
  material: THREE.ShaderMaterial,
  anchors: BiomeSurfaceAnchors,
  options: ScatterOptions,
): THREE.InstancedMesh {
  const rand = createSeededRandom(options.seed);
  const mesh = new THREE.InstancedMesh(geometry, material, options.count);
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.raycast = NOOP_RAYCAST;
  mesh.frustumCulled = false;

  const seeds = new Float32Array(options.count);
  const dummy = new THREE.Object3D();
  const minR = anchors.groundRadius * options.minRadiusRatio;
  const maxR = anchors.groundRadius * options.maxRadiusRatio;
  const sinkY = options.sinkY ?? 0.008;

  const isExcluded = (x: number, z: number): boolean => {
    for (let i = 0; i < anchors.exclusions.length; i += 1) {
      const ex = anchors.exclusions[i]!;
      const dx = x - ex.x;
      const dz = z - ex.z;
      if (dx * dx + dz * dz < ex.radius * ex.radius) {
        return true;
      }
    }
    if (options.avoidPoint) {
      const dx = x - options.avoidPoint[0];
      const dz = z - options.avoidPoint[1];
      const ar = options.avoidPoint[2];
      if (dx * dx + dz * dz < ar * ar) {
        return true;
      }
    }
    return false;
  };

  for (let i = 0; i < options.count; i += 1) {
    let px = 0;
    let pz = 0;
    let placed = false;

    for (let attempt = 0; attempt < 22; attempt += 1) {
      if (options.biasPoint && rand() < (options.biasWeight ?? 0.45)) {
        const ang = rand() * Math.PI * 2;
        const dist = 0.16 + Math.sqrt(rand()) * 0.72;
        px = options.biasPoint[0] + Math.cos(ang) * dist;
        pz = options.biasPoint[1] + Math.sin(ang) * dist;
        const radial = Math.hypot(px, pz);
        if (radial <= maxR && radial >= minR * 0.55 && !isExcluded(px, pz)) {
          placed = true;
          break;
        }
      } else {
        const ang = rand() * Math.PI * 2;
        const r = Math.sqrt(minR * minR + rand() * (maxR * maxR - minR * minR));
        px = Math.cos(ang) * r;
        pz = Math.sin(ang) * r;
        if (!isExcluded(px, pz)) {
          placed = true;
          break;
        }
      }
    }

    if (!placed) {
      const fallbackAng = (i / Math.max(1, options.count)) * Math.PI * 2;
      const fallbackR = maxR * (0.88 + rand() * 0.1);
      px = Math.cos(fallbackAng) * fallbackR;
      pz = Math.sin(fallbackAng) * fallbackR;
    }

    const py = anchors.sampleY(px, pz) - sinkY;
    const scale = options.minScale + rand() * (options.maxScale - options.minScale);

    dummy.position.set(px, py, pz);
    dummy.rotation.set((rand() - 0.5) * 0.12, rand() * Math.PI * 2, (rand() - 0.5) * 0.12);
    dummy.scale.set(scale * (0.88 + rand() * 0.24), scale, scale * (0.88 + rand() * 0.24));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    seeds[i] = rand();
  }

  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

// ---------------------------------------------------------------------------
// Bespoke Stage Effect Shaders (Caustics, Sunbeams, Water, Fire, Aurora, Steam, Optics)
// ---------------------------------------------------------------------------

const CAUSTICS_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;

void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4( position, 1.0 );
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const CAUSTICS_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uReveal;
uniform vec3 uColorA;
uniform vec3 uColorB;

varying vec2 vUv;
varying vec3 vWorldPos;

float causticLayer( vec2 p, float t ) {
  vec2 q = p;
  q.x += sin( p.y * 2.1 + t * 0.9 ) * 0.32;
  q.y += cos( p.x * 1.9 - t * 0.75 ) * 0.32;
  float w1 = abs( sin( q.x * 2.8 + t * 1.15 ) + cos( q.y * 2.5 - t * 0.95 ) );
  float w2 = abs( sin( ( q.x + q.y ) * 2.1 - t * 0.85 ) + cos( ( q.x - q.y ) * 2.3 + t * 1.05 ) );
  float net = pow( clamp( 1.0 - min( w1, w2 ) * 0.58, 0.0, 1.0 ), 3.4 );
  return net;
}

void main() {
  vec2 centered = ( vUv - 0.5 ) * 2.0;
  float radial = length( centered );
  float edgeFade = 1.0 - smoothstep( 0.58, 0.98, radial );
  if ( edgeFade <= 0.005 || uReveal <= 0.01 ) {
    discard;
  }

  vec2 uvScaled = vWorldPos.xz * 2.1;
  float c1 = causticLayer( uvScaled, uTime * 0.75 );
  float c2 = causticLayer( uvScaled * 1.38 + vec2( 2.4, -1.7 ), -uTime * 0.62 );
  float web = clamp( c1 * 0.7 + c2 * 0.55, 0.0, 1.35 );

  vec3 color = mix( uColorA, uColorB, clamp( web, 0.0, 1.0 ) ) * ( 0.45 + web * 0.88 );
  float alpha = clamp( web * 0.44 * edgeFade * uReveal, 0.0, 0.65 );

  gl_FragColor = vec4( color, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const SUNBEAM_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalDir;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec4 mvPos = modelViewMatrix * vec4( position, 1.0 );
  vNormalDir = normalize( normalMatrix * normal );
  vViewDir = normalize( -mvPos.xyz );
  gl_Position = projectionMatrix * mvPos;
}
`;

const SUNBEAM_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uReveal;
uniform vec3 uColor;

varying vec2 vUv;
varying vec3 vNormalDir;
varying vec3 vViewDir;

void main() {
  if ( uReveal <= 0.01 ) {
    discard;
  }
  float facing = pow( abs( dot( normalize( vNormalDir ), normalize( vViewDir ) ) ), 1.65 );
  float vertical = smoothstep( 0.0, 0.28, vUv.y ) * ( 1.0 - smoothstep( 0.72, 1.0, vUv.y ) );
  float shimmer = 0.72 + 0.28 * sin( vUv.x * 18.84 + uTime * 0.85 );
  float alpha = facing * vertical * shimmer * 0.14 * uReveal;

  if ( alpha <= 0.004 ) {
    discard;
  }

  gl_FragColor = vec4( uColor * 1.08, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const WATER_RIPPLE_VERTEX_SHADER = /* glsl */ `
uniform float uTime;
uniform float uWaveAmp;

varying vec2 vUv;
varying vec3 vWorldPos;

void main() {
  vUv = uv;
  vec3 pos = position;
  vec4 worldBase = modelMatrix * vec4( pos, 1.0 );
  float ripple = sin( worldBase.x * 5.2 + uTime * 1.5 ) * cos( worldBase.z * 4.8 - uTime * 1.25 );
  pos.y += ripple * uWaveAmp;
  vec4 wp = modelMatrix * vec4( pos, 1.0 );
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WATER_RIPPLE_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uReveal;
uniform vec3 uDeepColor;
uniform vec3 uHighlightColor;
uniform float uInnerRadius;
uniform float uOuterRadius;
uniform float uRingMode;

varying vec2 vUv;
varying vec3 vWorldPos;

${GLSL_NOISE_2D}

void main() {
  if ( uReveal <= 0.01 ) {
    discard;
  }

  float edgeMask = 1.0;
  float shoreFoam = 0.0;
  if ( uRingMode > 0.5 ) {
    float r = length( vWorldPos.xz );
    float innerFade = smoothstep( uInnerRadius, uInnerRadius + 0.24, r );
    float outerFade = 1.0 - smoothstep( uOuterRadius - 0.34, uOuterRadius, r );
    edgeMask = innerFade * outerFade;
    shoreFoam = ( 1.0 - smoothstep( uInnerRadius + 0.04, uInnerRadius + 0.26, r ) ) * innerFade;
  } else {
    float crossMask = smoothstep( 0.0, 0.22, vUv.x ) * ( 1.0 - smoothstep( 0.78, 1.0, vUv.x ) );
    float endMask = smoothstep( 0.0, 0.14, vUv.y ) * ( 1.0 - smoothstep( 0.86, 1.0, vUv.y ) );
    edgeMask = crossMask * endMask;
  }

  if ( edgeMask <= 0.005 ) {
    discard;
  }

  vec2 flow = uRingMode > 0.5
    ? vWorldPos.xz * 3.4 + vec2( uTime * 0.28, -uTime * 0.22 )
    : vec2( vUv.x * 4.0, vUv.y * 10.0 - uTime * 0.95 );

  float n1 = bioFbm( flow );
  float n2 = bioFbm( flow * 1.65 - vec2( uTime * 0.35, uTime * 0.25 ) );
  float crest = smoothstep( 0.56, 0.86, n1 * 0.6 + n2 * 0.55 );
  float glint = pow( smoothstep( 0.68, 0.94, n1 * n2 * 1.95 ), 2.2 );

  vec3 color = mix( uDeepColor, uHighlightColor, crest * 0.55 + shoreFoam * 0.35 );
  color += uHighlightColor * glint * 0.65;

  float alpha = edgeMask * ( 0.48 + crest * 0.2 + shoreFoam * 0.15 ) * uReveal;
  gl_FragColor = vec4( color, clamp( alpha, 0.0, 0.78 ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const EMBER_BED_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`;

const EMBER_BED_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uReveal;
uniform vec3 uCoreColor;
uniform vec3 uEdgeColor;
uniform float uHdrBoost;
uniform float uFlickerSpeed;

varying vec2 vUv;

${GLSL_NOISE_2D}

void main() {
  vec2 c = ( vUv - 0.5 ) * 2.0;
  float r = length( c );
  float radial = 1.0 - smoothstep( 0.15, 0.98, r );
  if ( radial <= 0.005 || uReveal <= 0.01 ) {
    discard;
  }

  float n = bioFbm( c * 3.6 + vec2( uTime * 0.16, -uTime * 0.14 ) );
  float cracks = smoothstep( 0.36, 0.76, n );
  float pulse = 0.84 + 0.12 * sin( uTime * uFlickerSpeed ) + 0.07 * sin( uTime * ( uFlickerSpeed * 1.79 ) + 1.4 );
  float coreMask = exp( -r * r * 3.8 );

  vec3 color = mix( uEdgeColor, uCoreColor, clamp( coreMask * 0.75 + cracks * 0.5, 0.0, 1.0 ) );
  color *= ( 0.72 + 0.55 * cracks + 0.5 * coreMask ) * pulse * uHdrBoost;

  float alpha = clamp( ( radial * ( 0.45 + 0.55 * cracks ) ) * uReveal, 0.0, 0.92 );
  gl_FragColor = vec4( color, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const VOLUMETRIC_FLAME_VERTEX_SHADER = /* glsl */ `
uniform float uTime;
uniform float uReveal;
uniform float uFlickerSpeed;

varying vec2 vUv;

void main() {
  vUv = uv;
  float h = clamp( uv.y, 0.0, 1.0 );
  float revealScale = smoothstep( 0.0, 1.0, uReveal );

  vec3 pos = position;
  pos *= ( 0.35 + 0.65 * revealScale );

  // Organic lateral flame dance increasing toward flame tip
  float danceX = sin( uTime * uFlickerSpeed + h * 5.2 ) * 0.032 + sin( uTime * ( uFlickerSpeed * 1.73 ) + h * 8.1 ) * 0.014;
  float danceZ = cos( uTime * ( uFlickerSpeed * 0.91 ) + h * 4.8 ) * 0.028;
  pos.x += danceX * h * h;
  pos.z += danceZ * h * h;

  // Vertical breath flicker
  float heightPulse = 1.0 + 0.08 * sin( uTime * 7.3 ) + 0.05 * sin( uTime * 13.1 + 1.4 );
  pos.y *= heightPulse;

  gl_Position = projectionMatrix * modelViewMatrix * vec4( pos, 1.0 );
}
`;

const VOLUMETRIC_FLAME_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uReveal;
uniform vec3 uCoreColor;
uniform vec3 uMidColor;
uniform vec3 uTipColor;
uniform float uHdrBoost;

varying vec2 vUv;

${GLSL_NOISE_2D}

void main() {
  if ( uReveal <= 0.01 ) {
    discard;
  }

  float x = ( vUv.x - 0.5 ) * 2.0;
  float y = clamp( vUv.y, 0.0, 1.0 );

  // Upward-advecting turbulence carving multi-tongue flames
  float n1 = bioFbm( vec2( x * 2.4, y * 3.4 - uTime * 3.2 ) );
  float n2 = bioFbm( vec2( x * 4.2 + 3.1, y * 5.6 - uTime * 4.8 ) );
  float flameNoise = n1 * 0.65 + n2 * 0.35;

  float widthEnvelope = mix( 0.85, 0.16, pow( y, 0.85 ) );
  float shape = 1.0 - smoothstep( widthEnvelope * 0.2, widthEnvelope, abs( x ) + ( flameNoise - 0.45 ) * 0.48 * y );
  float verticalFade = smoothstep( 0.0, 0.14, y ) * ( 1.0 - smoothstep( 0.62, 1.0, y + ( 0.42 - flameNoise ) * 0.45 ) );
  float mask = clamp( shape * verticalFade, 0.0, 1.0 );

  if ( mask <= 0.01 ) {
    discard;
  }

  float core = smoothstep( 0.45, 0.92, mask * ( 1.0 - y * 0.72 ) );
  vec3 tint = mix( uTipColor, uMidColor, smoothstep( 0.15, 0.62, mask ) );
  tint = mix( tint, uCoreColor, core );

  // Core exceeds 1.5 HDR to ignite Selective UnrealBloomPass softly
  float flicker = 0.88 + 0.12 * sin( uTime * 11.4 + y * 3.0 );
  vec3 hdrColor = tint * mix( 0.85, uHdrBoost, core ) * flicker;

  gl_FragColor = vec4( hdrColor, clamp( mask * 0.92 * uReveal, 0.0, 0.95 ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const METEOR_TAIL_VERTEX_SHADER = /* glsl */ `
uniform float uTime;
uniform float uReveal;

varying vec2 vUv;

void main() {
  vUv = uv;
  float h = clamp( uv.y, 0.0, 1.0 );
  float revealScale = smoothstep( 0.0, 1.0, uReveal );

  vec3 pos = position;
  pos.y *= ( 0.25 + 0.75 * revealScale );
  pos.xz *= ( 0.45 + 0.55 * revealScale );

  // High-speed supersonic atmospheric wake flutter increasing downstream along tail
  float flutterX = sin( uTime * 9.5 - h * 8.4 ) * 0.042 + cos( uTime * 15.2 - h * 13.0 ) * 0.018;
  float flutterZ = cos( uTime * 8.2 - h * 7.6 ) * 0.038;
  pos.x += flutterX * h * h;
  pos.z += flutterZ * h * h;

  gl_Position = projectionMatrix * modelViewMatrix * vec4( pos, 1.0 );
}
`;

const METEOR_TAIL_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uReveal;
uniform vec3 uCoreColor;
uniform vec3 uMidColor;
uniform vec3 uTipColor;
uniform float uHdrBoost;

varying vec2 vUv;

${GLSL_NOISE_2D}

void main() {
  if ( uReveal <= 0.01 ) {
    discard;
  }

  float x = ( vUv.x - 0.5 ) * 2.0;
  float y = clamp( vUv.y, 0.0, 1.0 );

  // Rapid backward-streaming multi-octave plasma & fire wake turbulence!
  float n1 = bioFbm( vec2( x * 2.8, y * 4.4 - uTime * 5.8 ) );
  float n2 = bioFbm( vec2( x * 5.4 + 2.7, y * 7.8 - uTime * 8.6 ) );
  float fireTurb = n1 * 0.62 + n2 * 0.38;

  // Spark/ember streaks streaming back along the supersonic plasma wake
  float streak = pow( clamp( bioNoise2D( vec2( x * 9.5, y * 5.2 - uTime * 9.4 ) ), 0.0, 1.0 ), 2.6 );

  float widthEnv = mix( 0.96, 0.20, pow( y, 0.78 ) );
  float radialShape = 1.0 - smoothstep( widthEnv * 0.18, widthEnv, abs( x ) + ( fireTurb - 0.46 ) * 0.52 * ( 0.35 + 0.65 * y ) );
  float alongFade = smoothstep( 0.0, 0.10, y ) * ( 1.0 - smoothstep( 0.48, 1.0, y + ( 0.44 - fireTurb ) * 0.48 ) );
  float mask = clamp( radialShape * alongFade + streak * alongFade * ( 1.0 - abs( x ) ) * 0.28, 0.0, 1.0 );

  if ( mask <= 0.012 ) {
    discard;
  }

  // Intense white-gold bow shock near meteor nose (y < 0.34), blazing orange mid-tail, crimson outer smoke tip
  float bowCore = smoothstep( 0.34, 0.90, mask * ( 1.0 - y * 0.78 ) );
  vec3 tint = mix( uTipColor, uMidColor, smoothstep( 0.14, 0.58, mask * ( 1.0 - y * 0.35 ) ) );
  tint = mix( tint, uCoreColor, bowCore );

  float pulse = 0.90 + 0.10 * sin( uTime * 13.5 - y * 5.0 );
  vec3 hdrColor = tint * mix( 0.95, uHdrBoost, bowCore ) * pulse;

  gl_FragColor = vec4( hdrColor, clamp( mask * 0.94 * uReveal, 0.0, 0.96 ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const AURORA_VERTEX_SHADER = /* glsl */ `
uniform float uTime;

varying vec2 vUv;

void main() {
  vUv = uv;
  vec3 pos = position;
  float wave = sin( uv.x * 9.42 + uTime * 0.48 ) * 0.28 + cos( uv.x * 15.7 - uTime * 0.32 ) * 0.14;
  pos.z += wave * ( 0.4 + 0.6 * uv.y );
  pos.y += sin( uv.x * 6.28 + uTime * 0.36 ) * 0.18 * uv.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( pos, 1.0 );
}
`;

const AURORA_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uReveal;
uniform vec3 uColorLow;
uniform vec3 uColorHigh;

varying vec2 vUv;

${GLSL_NOISE_2D}

void main() {
  if ( uReveal <= 0.01 ) {
    discard;
  }

  // Vertical striated aurora curtain rays dancing along azimuth
  float curtain1 = bioNoise2D( vec2( vUv.x * 14.0 + uTime * 0.16, vUv.y * 1.4 - uTime * 0.08 ) );
  float curtain2 = bioNoise2D( vec2( vUv.x * 26.0 - uTime * 0.24, vUv.y * 2.2 ) );
  float rays = pow( clamp( curtain1 * 0.65 + curtain2 * 0.5, 0.0, 1.0 ), 1.75 );

  float horizFade = smoothstep( 0.0, 0.18, vUv.x ) * ( 1.0 - smoothstep( 0.82, 1.0, vUv.x ) );
  float vertFade = smoothstep( 0.0, 0.16, vUv.y ) * pow( 1.0 - smoothstep( 0.22, 1.0, vUv.y ), 1.25 );
  float intensity = rays * horizFade * vertFade;

  if ( intensity <= 0.008 ) {
    discard;
  }

  vec3 color = mix( uColorLow, uColorHigh, smoothstep( 0.18, 0.82, vUv.y ) );
  // Subtle HDR crest boost (1.42) triggers Selective Bloom along brightest emerald folds
  vec3 hdrColor = color * ( 0.72 + 0.85 * smoothstep( 0.35, 0.85, rays ) );

  gl_FragColor = vec4( hdrColor, clamp( intensity * 0.62 * uReveal, 0.0, 0.72 ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const RIM_HALO_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;

void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4( position, 1.0 );
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const RIM_HALO_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uReveal;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uMode; // 0 = dust haze, 1 = glacial frost sparkle, 2 = digital optical fiber

varying vec2 vUv;
varying vec3 vWorldPos;

${GLSL_NOISE_2D}

void main() {
  if ( uReveal <= 0.01 ) {
    discard;
  }

  float angle = atan( vWorldPos.z, vWorldPos.x );
  float radialCross = smoothstep( 0.0, 0.42, vUv.y ) * ( 1.0 - smoothstep( 0.58, 1.0, vUv.y ) );

  if ( uMode > 1.5 ) {
    // Stage 11: sleek dual counter-traveling cyan & emerald optical fiber pulses
    float pulseA = pow( 0.5 + 0.5 * sin( angle * 3.0 - uTime * 1.9 ), 6.0 );
    float pulseB = pow( 0.5 + 0.5 * sin( angle * 2.0 + uTime * 1.35 + 1.2 ), 5.0 );
    float circuitTicks = 0.65 + 0.35 * smoothstep( 0.4, 0.85, sin( angle * 36.0 ) );
    float coreLine = pow( sin( clamp( vUv.y, 0.0, 1.0 ) * 3.14159265 ), 2.2 );

    vec3 color = mix( uColorA, uColorB, 0.35 + 0.5 * pulseB );
    float hdr = 0.55 + pulseA * 1.05 + pulseB * 0.85;
    float alpha = coreLine * circuitTicks * ( 0.38 + 0.52 * max( pulseA, pulseB ) ) * uReveal;
    gl_FragColor = vec4( color * hdr, clamp( alpha, 0.0, 0.92 ) );
  } else if ( uMode > 0.5 ) {
    // Stage 07: delicate crystalline glacial frost shimmer with fine diamond sparkles
    float frost = bioFbm( vec2( angle * 5.0, uTime * 0.14 ) );
    float sparkle = pow( bioNoise2D( vec2( angle * 38.0, floor( uTime * 2.5 ) * 0.13 + vUv.y * 6.0 ) ), 6.5 );
    vec3 color = mix( uColorA, uColorB, frost * 0.45 + sparkle * 0.75 );
    float alpha = radialCross * ( 0.14 + frost * 0.15 + sparkle * 0.36 ) * uReveal;
    gl_FragColor = vec4( color * ( 0.64 + sparkle * 0.48 ), clamp( alpha, 0.0, 0.46 ) );
  } else {
    // Stage 04 / 05: soft warm sunlit savanna / rift ground-hugging dust shimmer
    float drift = bioFbm( vec2( angle * 3.0 - uTime * 0.18, vUv.y * 2.4 ) );
    vec3 color = mix( uColorA, uColorB, drift );
    float alpha = radialCross * ( 0.14 + drift * 0.18 ) * uReveal;
    gl_FragColor = vec4( color, clamp( alpha, 0.0, 0.38 ) );
  }

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const STEAM_PLUME_VERTEX_SHADER = /* glsl */ `
attribute float aSeed;

uniform float uTime;
uniform float uReveal;
uniform vec3 uAnchorPos;

varying vec2 vUv;
varying float vAge;
varying float vSeed;

void main() {
  vUv = uv;
  vSeed = aSeed;

  // Continuous GPU-driven puff lifecycle (0 -> 1) with zero CPU matrix uploads per frame
  float age = fract( uTime * 0.19 + aSeed );
  vAge = age;

  float driftAngle = aSeed * 6.2831;
  float rise = age * 1.55;
  float windX = age * age * 0.55 + sin( uTime * 0.85 + aSeed * 12.0 ) * 0.08 * age;
  float windZ = -age * age * 0.32 + cos( uTime * 0.72 + aSeed * 9.0 ) * 0.07 * age;
  float jitterR = 0.045 * ( 1.0 + age * 2.2 );

  vec3 center = uAnchorPos + vec3(
    windX + cos( driftAngle ) * jitterR,
    rise,
    windZ + sin( driftAngle ) * jitterR
  );

  float puffScale = mix( 0.16, 0.58, pow( age, 0.68 ) ) * ( 0.82 + 0.36 * fract( aSeed * 5.7 ) );
  puffScale *= smoothstep( 0.0, 0.4, uReveal );

  // Camera-facing spherical billboard using view matrix right & up basis vectors
  vec3 camRight = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] );
  vec3 camUp    = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] );

  float spin = ( aSeed - 0.5 ) * 3.14 + age * ( aSeed > 0.5 ? 1.1 : -1.1 );
  float cs = cos( spin );
  float sn = sin( spin );
  vec2 rotPos = vec2( position.x * cs - position.y * sn, position.x * sn + position.y * cs );

  vec3 worldPos = center + ( camRight * rotPos.x + camUp * rotPos.y ) * puffScale;
  gl_Position = projectionMatrix * viewMatrix * vec4( worldPos, 1.0 );
}
`;

const STEAM_PLUME_FRAGMENT_SHADER = /* glsl */ `
uniform float uReveal;
uniform vec3 uColorWarm;
uniform vec3 uColorCool;

varying vec2 vUv;
varying float vAge;
varying float vSeed;

${GLSL_NOISE_2D}

void main() {
  if ( uReveal <= 0.01 ) {
    discard;
  }

  vec2 c = ( vUv - 0.5 ) * 2.0;
  float r = length( c );
  float cloud = bioFbm( c * 2.1 + vec2( vSeed * 9.3, vAge * 1.8 ) );
  float shape = smoothstep( 0.98, 0.22, r + ( 0.46 - cloud ) * 0.55 );
  float lifeFade = smoothstep( 0.0, 0.16, vAge ) * ( 1.0 - smoothstep( 0.52, 1.0, vAge ) );

  float alpha = shape * lifeFade * 0.34 * uReveal;
  if ( alpha <= 0.005 ) {
    discard;
  }

  vec3 color = mix( uColorWarm, uColorCool, smoothstep( 0.08, 0.72, vAge ) );
  gl_FragColor = vec4( color, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const DATA_STREAK_VERTEX_SHADER = /* glsl */ `
attribute float aSeed;

uniform float uTime;
uniform float uReveal;

varying vec2 vUv;
varying float vLife;
varying float vSeed;

void main() {
  vUv = uv;
  vSeed = aSeed;

  float life = fract( uTime * ( 0.16 + 0.12 * fract( aSeed * 3.7 ) ) + aSeed );
  vLife = life;

  vec3 pos = position;
  pos.y += life * 2.15;

  vec4 mvPos = modelViewMatrix * instanceMatrix * vec4( pos, 1.0 );
  gl_Position = projectionMatrix * mvPos;
}
`;

const DATA_STREAK_FRAGMENT_SHADER = /* glsl */ `
uniform float uReveal;
uniform vec3 uColorA;
uniform vec3 uColorB;

varying vec2 vUv;
varying float vLife;
varying float vSeed;

void main() {
  if ( uReveal <= 0.01 ) {
    discard;
  }

  float tail = smoothstep( 0.0, 0.85, vUv.y ) * ( 1.0 - smoothstep( 0.92, 1.0, vUv.y ) );
  float widthFade = 1.0 - abs( vUv.x - 0.5 ) * 2.0;
  float lifeFade = smoothstep( 0.0, 0.18, vLife ) * ( 1.0 - smoothstep( 0.72, 1.0, vLife ) );
  float alpha = tail * widthFade * lifeFade * 0.62 * uReveal;

  if ( alpha <= 0.005 ) {
    discard;
  }

  float head = smoothstep( 0.72, 0.96, vUv.y );
  vec3 tint = mix( uColorA, uColorB, fract( vSeed * 5.3 ) );
  vec3 hdrColor = tint * ( 0.85 + head * 0.72 );
  gl_FragColor = vec4( hdrColor, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------------------
// Helper to Build Flat Ring Ribbon Around Diorama Perimeter
// ---------------------------------------------------------------------------

function createPerimeterRingGeometry(
  innerRadius: number,
  outerRadius: number,
  y: number,
  segments = 72,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= segments; s += 1) {
    const u = s / segments;
    const ang = u * Math.PI * 2;
    const cs = Math.cos(ang);
    const sn = Math.sin(ang);

    positions.push(cs * innerRadius, y, sn * innerRadius);
    uvs.push(u, 0);

    positions.push(cs * outerRadius, y, sn * outerRadius);
    uvs.push(u, 1);
  }

  for (let s = 0; s < segments; s += 1) {
    const r0 = s * 2;
    const r1 = r0 + 2;
    indices.push(r0, r1, r1 + 1, r0, r1 + 1, r0 + 1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// ---------------------------------------------------------------------------
// Main 11-Era Living Biome Builder (Strictly <= 6 Draw Calls / 0 PointLights)
// ---------------------------------------------------------------------------

/**
 * Constructs a complete, self-contained, GPU-disposable living biome assembly for any of
 * the 11 Human Evolution exhibits (`2–3` draw calls per stage, strictly `<= 6`, `0` external
 * textures, `0` extra `<pointLight>`s).
 */
export function buildBiomeEnvironment(
  stageId: string,
  anchors: BiomeSurfaceAnchors,
  options: BiomeBuildOptions,
): BiomeBuildResult {
  const group = new THREE.Group();
  group.name = `biome_env_${stageId}`;

  const materials: THREE.ShaderMaterial[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  let drawCallCount = 0;
  let instanceCount = 0;

  const trackMesh = (
    mesh: THREE.Mesh,
    geometry: THREE.BufferGeometry,
    mat: THREE.ShaderMaterial,
  ) => {
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.raycast = NOOP_RAYCAST;
    mesh.frustumCulled = false;
    group.add(mesh);
    geometries.push(geometry);
    materials.push(mat);
    drawCallCount += 1;
  };

  const trackInstanced = (
    mesh: THREE.InstancedMesh,
    geometry: THREE.BufferGeometry,
    mat: THREE.ShaderMaterial,
    count: number,
  ) => {
    group.add(mesh);
    geometries.push(geometry);
    materials.push(mat);
    drawCallCount += 1;
    instanceCount += count;
  };

  const seed = hashStageSeed(stageId);

  switch (stageId) {
    case 'stage-01-pikaia': {
      // 1. Terrain-conformed underwater caustics projection disc
      const causticsGeo = createConformedDiscGeometry(
        0,
        0,
        anchors.groundRadius * 0.99,
        0.012,
        14,
        36,
        anchors,
      );
      const causticsMat = new THREE.ShaderMaterial({
        vertexShader: CAUSTICS_VERTEX_SHADER,
        fragmentShader: CAUSTICS_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uColorA: { value: new THREE.Color('#2BD6DE') },
          uColorB: { value: new THREE.Color('#A8F8FF') },
        },
      });
      const causticsMesh = new THREE.Mesh(causticsGeo, causticsMat);
      causticsMesh.name = 'biome_01_ocean_caustics';
      causticsMesh.renderOrder = 1;
      trackMesh(causticsMesh, causticsGeo, causticsMat);

      // 2. Merged 3-shaft volumetric underwater sunbeams
      const beamsGeo = createSunbeamsGeometry(anchors.rimY);
      const beamsMat = new THREE.ShaderMaterial({
        vertexShader: SUNBEAM_VERTEX_SHADER,
        fragmentShader: SUNBEAM_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uColor: { value: new THREE.Color('#7EE8F2') },
        },
      });
      const beamsMesh = new THREE.Mesh(beamsGeo, beamsMat);
      beamsMesh.name = 'biome_01_sunbeams';
      beamsMesh.renderOrder = 2;
      trackMesh(beamsMesh, beamsGeo, beamsMat);

      // 3. Instanced swaying Cambrian kelp fronds around seabed rim
      const kelpCount = resolveBiomeInstanceCount(
        42,
        options.profile,
        options.degraded,
        options.reducedMotion,
      );
      const kelpGeo = createFoliageTuftGeometry({
        bladeCount: 3,
        height: 0.48,
        baseWidth: 0.048,
        segments: 5,
        archOut: 0.16,
      });
      const kelpMat = createWindFoliageMaterial({
        baseColor: '#0E484D',
        tipColor: '#3ED6BE',
        windStrength: 0.085,
        windSpeed: 1.55,
        windFreq: 1.2,
        underwater: true,
        tipBoost: 1.15,
      });
      const kelpMesh = createScatteredInstancedFoliage('biome_01_kelp', kelpGeo, kelpMat, anchors, {
        count: kelpCount,
        minRadiusRatio: 0.64,
        maxRadiusRatio: 0.94,
        minScale: 0.72,
        maxScale: 1.32,
        seed: seed ^ 0x101,
      });
      trackInstanced(kelpMesh, kelpGeo, kelpMat, kelpCount);
      break;
    }

    case 'stage-02-tiktaalik': {
      // 1. Animated GLSL Devonian marsh water ring around shore
      const innerR = anchors.groundRadius * 0.62;
      const outerR = anchors.groundRadius * 1.24;
      const waterGeo = createPerimeterRingGeometry(innerR, outerR, anchors.rimY - 0.016, 64);
      const waterMat = new THREE.ShaderMaterial({
        vertexShader: WATER_RIPPLE_VERTEX_SHADER,
        fragmentShader: WATER_RIPPLE_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uWaveAmp: { value: 0.008 },
          uDeepColor: { value: new THREE.Color('#194D3B') },
          uHighlightColor: { value: new THREE.Color('#8EE6AC') },
          uInnerRadius: { value: innerR },
          uOuterRadius: { value: outerR },
          uRingMode: { value: 1 },
        },
      });
      const waterMesh = new THREE.Mesh(waterGeo, waterMat);
      waterMesh.name = 'biome_02_marsh_water';
      waterMesh.renderOrder = 1;
      trackMesh(waterMesh, waterGeo, waterMat);

      // 2. Instanced swaying Devonian reeds & fern clusters along shore
      const reedCount = resolveBiomeInstanceCount(
        64,
        options.profile,
        options.degraded,
        options.reducedMotion,
      );
      const reedGeo = createFoliageTuftGeometry({
        bladeCount: 3,
        height: 0.36,
        baseWidth: 0.026,
        segments: 4,
        archOut: 0.14,
      });
      const reedMat = createWindFoliageMaterial({
        baseColor: '#244A2B',
        tipColor: '#88C96F',
        windStrength: 0.055,
        windSpeed: 1.75,
        windFreq: 1.6,
        tipBoost: 1.0,
      });
      const reedMesh = createScatteredInstancedFoliage(
        'biome_02_marsh_reeds',
        reedGeo,
        reedMat,
        anchors,
        {
          count: reedCount,
          minRadiusRatio: 0.58,
          maxRadiusRatio: 0.94,
          minScale: 0.72,
          maxScale: 1.35,
          seed: seed ^ 0x202,
        },
      );
      trackInstanced(reedMesh, reedGeo, reedMat, reedCount);
      break;
    }

    case 'stage-03-purgatorius': {
      const meteor = anchors.hotspots.meteor ?? DEFAULT_HOTSPOT_ANCHORS.meteor!;
      const isAerialPlunge = meteor.center[1] > 0.58;

      // 1. Pulsing scorched volcanic crater ember bed directly beneath plunge impact target!
      const craterX = isAerialPlunge ? meteor.center[0] + 0.5 : meteor.center[0];
      const craterZ = isAerialPlunge ? meteor.center[2] + 0.22 : meteor.center[2];
      const emberGeo = createConformedDiscGeometry(craterX, craterZ, 0.56, 0.015, 8, 24, anchors);
      const emberMat = new THREE.ShaderMaterial({
        vertexShader: EMBER_BED_VERTEX_SHADER,
        fragmentShader: EMBER_BED_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uCoreColor: { value: new THREE.Color('#FFAD54') },
          uEdgeColor: { value: new THREE.Color('#D93418') },
          uHdrBoost: { value: 1.65 },
          uFlickerSpeed: { value: 2.8 },
        },
      });
      const emberMesh = new THREE.Mesh(emberGeo, emberMat);
      emberMesh.name = 'biome_03_impact_embers';
      emberMesh.renderOrder = 1;
      trackMesh(emberMesh, emberGeo, emberMat);

      // 2. Blazing diagonal supersonic plasma/fire tail streaming up-left behind plunging Chicxulub meteor!
      const tailGeo = createMeteorFireTailGeometry(0.28, 1.52);
      const tailMat = new THREE.ShaderMaterial({
        vertexShader: METEOR_TAIL_VERTEX_SHADER,
        fragmentShader: METEOR_TAIL_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uCoreColor: { value: new THREE.Color('#FFF6C2') },
          uMidColor: { value: new THREE.Color('#FF6D1A') },
          uTipColor: { value: new THREE.Color('#9E1C0C') },
          uHdrBoost: { value: 2.35 },
        },
      });
      const tailMesh = new THREE.Mesh(tailGeo, tailMat);
      tailMesh.name = 'biome_03_meteor_heat';
      tailMesh.position.set(meteor.center[0], meteor.center[1], meteor.center[2]);
      // Align local +Y fire wake strictly opposite plunge vector (matches Blender `METEOR_TAIL_DIR` 1:1!)
      const tailDir = new THREE.Vector3(-0.5, 0.72, -0.22).normalize();
      tailMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tailDir);
      tailMesh.renderOrder = 3;
      trackMesh(tailMesh, tailGeo, tailMat);

      // 3. Surviving young Paleocene fern tufts swaying away from impact crater
      const fernCount = resolveBiomeInstanceCount(
        48,
        options.profile,
        options.degraded,
        options.reducedMotion,
      );
      const fernGeo = createFoliageTuftGeometry({
        bladeCount: 4,
        height: 0.24,
        baseWidth: 0.044,
        segments: 4,
        archOut: 0.28,
      });
      const fernMat = createWindFoliageMaterial({
        baseColor: '#253D24',
        tipColor: '#72A852',
        windStrength: 0.042,
        windSpeed: 1.9,
        windFreq: 1.8,
        tipBoost: 0.9,
      });
      const fernMesh = createScatteredInstancedFoliage(
        'biome_03_recovery_ferns',
        fernGeo,
        fernMat,
        anchors,
        {
          count: fernCount,
          minRadiusRatio: 0.44,
          maxRadiusRatio: 0.84,
          minScale: 0.72,
          maxScale: 1.28,
          seed: seed ^ 0x303,
          avoidPoint: [craterX, craterZ, 0.56],
        },
      );
      trackInstanced(fernMesh, fernGeo, fernMat, fernCount);
      break;
    }

    case 'stage-04-lucy': {
      // 1. ~192 instanced wind-rippled golden Pliocene savanna grass tufts
      const grassCount = resolveBiomeInstanceCount(
        192,
        options.profile,
        options.degraded,
        options.reducedMotion,
      );
      const grassGeo = createFoliageTuftGeometry({
        bladeCount: 3,
        height: 0.26,
        baseWidth: 0.022,
        segments: 4,
        archOut: 0.16,
      });
      const grassMat = createWindFoliageMaterial({
        baseColor: '#694F24',
        tipColor: '#E5B45C',
        windStrength: 0.072,
        windSpeed: 2.35,
        windFreq: 1.9,
        tipBoost: 1.2,
      });
      const grassMesh = createScatteredInstancedFoliage(
        'biome_04_savanna_grass',
        grassGeo,
        grassMat,
        anchors,
        {
          count: grassCount,
          minRadiusRatio: 0.34,
          maxRadiusRatio: 0.94,
          minScale: 0.65,
          maxScale: 1.38,
          seed: seed ^ 0x404,
        },
      );
      trackInstanced(grassMesh, grassGeo, grassMat, grassCount);

      // 2. Soft sunlit savanna horizon dust shimmer hugging outer rim
      const hazeGeo = createPerimeterRingGeometry(
        anchors.groundRadius * 0.84,
        anchors.groundRadius * 1.18,
        anchors.rimY + 0.025,
        56,
      );
      const hazeMat = new THREE.ShaderMaterial({
        vertexShader: RIM_HALO_VERTEX_SHADER,
        fragmentShader: RIM_HALO_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uColorA: { value: new THREE.Color('#B87B3B') },
          uColorB: { value: new THREE.Color('#FFD28A') },
          uMode: { value: 0 },
        },
      });
      const hazeMesh = new THREE.Mesh(hazeGeo, hazeMat);
      hazeMesh.name = 'biome_04_savanna_haze';
      hazeMesh.renderOrder = 1;
      trackMesh(hazeMesh, hazeGeo, hazeMat);
      break;
    }

    case 'stage-05-habilis': {
      // 1. Sparse dry Oldowan Rift grass tufts swaying along rocky canyon rim
      const tuftCount = resolveBiomeInstanceCount(
        96,
        options.profile,
        options.degraded,
        options.reducedMotion,
      );
      const tuftGeo = createFoliageTuftGeometry({
        bladeCount: 3,
        height: 0.2,
        baseWidth: 0.02,
        segments: 3,
        archOut: 0.2,
      });
      const tuftMat = createWindFoliageMaterial({
        baseColor: '#5E4B2B',
        tipColor: '#C9A462',
        windStrength: 0.052,
        windSpeed: 2.05,
        windFreq: 1.75,
        tipBoost: 1.0,
      });
      const tuftMesh = createScatteredInstancedFoliage(
        'biome_05_rift_tufts',
        tuftGeo,
        tuftMat,
        anchors,
        {
          count: tuftCount,
          minRadiusRatio: 0.44,
          maxRadiusRatio: 0.94,
          minScale: 0.62,
          maxScale: 1.25,
          seed: seed ^ 0x505,
        },
      );
      trackInstanced(tuftMesh, tuftGeo, tuftMat, tuftCount);

      // 2. Warm low canyon dust ring around base
      const dustGeo = createPerimeterRingGeometry(
        anchors.groundRadius * 0.8,
        anchors.groundRadius * 1.15,
        anchors.rimY + 0.02,
        56,
      );
      const dustMat = new THREE.ShaderMaterial({
        vertexShader: RIM_HALO_VERTEX_SHADER,
        fragmentShader: RIM_HALO_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uColorA: { value: new THREE.Color('#9E7948') },
          uColorB: { value: new THREE.Color('#EAD2A2') },
          uMode: { value: 0 },
        },
      });
      const dustMesh = new THREE.Mesh(dustGeo, dustMat);
      dustMesh.name = 'biome_05_rift_dust';
      dustMesh.renderOrder = 1;
      trackMesh(dustMesh, dustGeo, dustMat);
      break;
    }

    case 'stage-06-erectus': {
      const fire = anchors.hotspots.campfire ?? DEFAULT_HOTSPOT_ANCHORS.campfire!;

      // 1. Volumetric multi-tongue GLSL campfire flame (> 1.8 HDR -> Selective Bloom!)
      const flameGeo = createVolumetricFlameGeometry(0.42, 0.58);
      const flameMat = new THREE.ShaderMaterial({
        vertexShader: VOLUMETRIC_FLAME_VERTEX_SHADER,
        fragmentShader: VOLUMETRIC_FLAME_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uFlickerSpeed: { value: 6.4 },
          uCoreColor: { value: new THREE.Color('#FFF3C4') },
          uMidColor: { value: new THREE.Color('#FF8A24') },
          uTipColor: { value: new THREE.Color('#D92C12') },
          uHdrBoost: { value: 1.95 },
        },
      });
      const flameMesh = new THREE.Mesh(flameGeo, flameMat);
      flameMesh.name = 'biome_06_campfire_flame';
      flameMesh.position.set(fire.center[0], fire.minY + 0.04, fire.center[2] + 0.02);
      flameMesh.renderOrder = 3;
      trackMesh(flameMesh, flameGeo, flameMat);

      // 2. Pulsing hearth ember coal bed synced with CinematicLightingRig's accentPointLight
      const coalGeo = createConformedDiscGeometry(
        fire.center[0],
        fire.center[2],
        0.44,
        0.015,
        8,
        24,
        anchors,
      );
      const coalMat = new THREE.ShaderMaterial({
        vertexShader: EMBER_BED_VERTEX_SHADER,
        fragmentShader: EMBER_BED_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uCoreColor: { value: new THREE.Color('#FFB854') },
          uEdgeColor: { value: new THREE.Color('#C83A10') },
          uHdrBoost: { value: 1.45 },
          uFlickerSpeed: { value: 7.3 },
        },
      });
      const coalMesh = new THREE.Mesh(coalGeo, coalMat);
      coalMesh.name = 'biome_06_hearth_coals';
      coalMesh.renderOrder = 2;
      trackMesh(coalMesh, coalGeo, coalMat);
      break;
    }

    case 'stage-07-neanderthal': {
      // 1. Translucent undulating Aurora Borealis ribbon high behind glacier
      const auroraGeo = createAuroraRibbonGeometry();
      const auroraMat = new THREE.ShaderMaterial({
        vertexShader: AURORA_VERTEX_SHADER,
        fragmentShader: AURORA_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uColorLow: { value: new THREE.Color('#42F5C8') },
          uColorHigh: { value: new THREE.Color('#7C5CFF') },
        },
      });
      const auroraMesh = new THREE.Mesh(auroraGeo, auroraMat);
      auroraMesh.name = 'biome_07_aurora_borealis';
      auroraMesh.renderOrder = -2;
      trackMesh(auroraMesh, auroraGeo, auroraMat);

      // 2. Glacial frost crystal shimmer ring hugging the tundra plinth edge
      const frostGeo = createPerimeterRingGeometry(
        anchors.groundRadius * 0.91,
        anchors.groundRadius * 1.09,
        anchors.rimY + 0.015,
        64,
      );
      const frostMat = new THREE.ShaderMaterial({
        vertexShader: RIM_HALO_VERTEX_SHADER,
        fragmentShader: RIM_HALO_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uColorA: { value: new THREE.Color('#7CC8EB') },
          uColorB: { value: new THREE.Color('#D8FAFF') },
          uMode: { value: 1 },
        },
      });
      const frostMesh = new THREE.Mesh(frostGeo, frostMat);
      frostMesh.name = 'biome_07_frost_shimmer';
      frostMesh.renderOrder = 1;
      trackMesh(frostMesh, frostGeo, frostMat);
      break;
    }

    case 'stage-08-sapiens-early': {
      const caveArt = anchors.hotspots.cave_art ?? DEFAULT_HOTSPOT_ANCHORS.cave_art!;
      // Seat cave torch hearth gently in front of the painted cavern wall toward the artist
      const hearthX = caveArt.center[0] - 0.11;
      const hearthZ = Math.min(0.55, caveArt.center[2] + 0.56);
      const hearthY = anchors.sampleY(hearthX, hearthZ);

      // 1. Flickering warm cavern torch/hearth flame
      const torchGeo = createVolumetricFlameGeometry(0.24, 0.38);
      const torchMat = new THREE.ShaderMaterial({
        vertexShader: VOLUMETRIC_FLAME_VERTEX_SHADER,
        fragmentShader: VOLUMETRIC_FLAME_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uFlickerSpeed: { value: 5.8 },
          uCoreColor: { value: new THREE.Color('#FFF0BD') },
          uMidColor: { value: new THREE.Color('#FF9638') },
          uTipColor: { value: new THREE.Color('#C94218') },
          uHdrBoost: { value: 1.8 },
        },
      });
      const torchMesh = new THREE.Mesh(torchGeo, torchMat);
      torchMesh.name = 'biome_08_cave_torch';
      torchMesh.position.set(hearthX, hearthY + 0.04, hearthZ);
      torchMesh.renderOrder = 3;
      trackMesh(torchMesh, torchGeo, torchMat);

      // 2. Warm ochre firelight bounce glow illuminating the cavern hearth & wall base
      const glowGeo = createConformedDiscGeometry(hearthX, hearthZ, 0.58, 0.015, 8, 24, anchors);
      const glowMat = new THREE.ShaderMaterial({
        vertexShader: EMBER_BED_VERTEX_SHADER,
        fragmentShader: EMBER_BED_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uCoreColor: { value: new THREE.Color('#FFAE52') },
          uEdgeColor: { value: new THREE.Color('#9E3E14') },
          uHdrBoost: { value: 1.32 },
          uFlickerSpeed: { value: 6.8 },
        },
      });
      const glowMesh = new THREE.Mesh(glowGeo, glowMat);
      glowMesh.name = 'biome_08_ochre_glow';
      glowMesh.renderOrder = 2;
      trackMesh(glowMesh, glowGeo, glowMat);
      break;
    }

    case 'stage-09-agriculture': {
      const wheatAnchor = anchors.hotspots.wheat_field ?? DEFAULT_HOTSPOT_ANCHORS.wheat_field!;
      const tabletAnchor = anchors.hotspots.cuneiform_tablet;

      // 1. ~124 swaying golden Mesopotamian wheat stalks with grain heads, keeping sheep & Cuneiform tablet crisp
      const wheatCount = resolveBiomeInstanceCount(
        124,
        options.profile,
        options.degraded,
        options.reducedMotion,
      );
      const wheatGeo = createFoliageTuftGeometry({
        bladeCount: 3,
        height: 0.27,
        baseWidth: 0.017,
        segments: 5,
        archOut: 0.14,
        grainHead: true,
      });
      const wheatMat = createWindFoliageMaterial({
        baseColor: '#7A6428',
        tipColor: '#F5CD6E',
        windStrength: 0.062,
        windSpeed: 2.0,
        windFreq: 2.1,
        tipBoost: 1.22,
      });
      const wheatAnchorsWithClearance: BiomeSurfaceAnchors = {
        ...anchors,
        exclusions: [
          ...anchors.exclusions,
          // Keep front viewing corridor of sheep/grain basket and Cuneiform tablet silhouette clear of foreground stalks
          { x: wheatAnchor.center[0] + 0.12, z: wheatAnchor.center[2] + 0.16, radius: 0.42 },
          ...(tabletAnchor
            ? [{ x: tabletAnchor.center[0] - 0.08, z: tabletAnchor.center[2] + 0.18, radius: 0.48 }]
            : []),
        ],
      };
      const wheatMesh = createScatteredInstancedFoliage(
        'biome_09_wheat_field',
        wheatGeo,
        wheatMat,
        wheatAnchorsWithClearance,
        {
          count: wheatCount,
          minRadiusRatio: 0.46,
          maxRadiusRatio: 0.92,
          minScale: 0.72,
          maxScale: 1.18,
          seed: seed ^ 0x909,
          biasPoint: [wheatAnchor.center[0] - 0.34, wheatAnchor.center[2] - 0.24],
          biasWeight: 0.56,
          ...(tabletAnchor
            ? { avoidPoint: [tabletAnchor.center[0], tabletAnchor.center[2], 0.56] as const }
            : {}),
        },
      );
      trackInstanced(wheatMesh, wheatGeo, wheatMat, wheatCount);

      // 2. Shimmering curved irrigation canal strip
      const canalGeo = createIrrigationCanalGeometry(anchors);
      const canalMat = new THREE.ShaderMaterial({
        vertexShader: WATER_RIPPLE_VERTEX_SHADER,
        fragmentShader: WATER_RIPPLE_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uWaveAmp: { value: 0.004 },
          uDeepColor: { value: new THREE.Color('#2A5866') },
          uHighlightColor: { value: new THREE.Color('#F2D694') },
          uInnerRadius: { value: 0 },
          uOuterRadius: { value: 1 },
          uRingMode: { value: 0 },
        },
      });
      const canalMesh = new THREE.Mesh(canalGeo, canalMat);
      canalMesh.name = 'biome_09_irrigation_canal';
      canalMesh.renderOrder = 1;
      trackMesh(canalMesh, canalGeo, canalMat);
      break;
    }

    case 'stage-10-industrial': {
      const stack = anchors.hotspots.smokestack ?? DEFAULT_HOTSPOT_ANCHORS.smokestack!;
      const engine = anchors.hotspots.steam_engine ?? DEFAULT_HOTSPOT_ANCHORS.steam_engine!;

      // 1. Instanced soft volumetric steam & smoke plumes rising from hotspot_smokestack top
      const puffCount = resolveBiomeInstanceCount(
        28,
        options.profile,
        options.degraded,
        options.reducedMotion,
      );
      const puffGeo = new THREE.PlaneGeometry(1, 1);
      const puffSeeds = new Float32Array(puffCount);
      const puffRand = createSeededRandom(seed ^ 0xa0a);
      for (let i = 0; i < puffCount; i += 1) {
        puffSeeds[i] = (i + puffRand() * 0.65) / puffCount;
      }
      puffGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(puffSeeds, 1));

      const puffMat = new THREE.ShaderMaterial({
        vertexShader: STEAM_PLUME_VERTEX_SHADER,
        fragmentShader: STEAM_PLUME_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uAnchorPos: {
            value: new THREE.Vector3(stack.center[0], stack.maxY + 0.04, stack.center[2]),
          },
          uColorWarm: { value: new THREE.Color('#9E8F84') },
          uColorCool: { value: new THREE.Color('#4B4E54') },
        },
      });
      const puffMesh = new THREE.InstancedMesh(puffGeo, puffMat, puffCount);
      puffMesh.name = 'biome_10_steam_plumes';
      puffMesh.castShadow = false;
      puffMesh.receiveShadow = false;
      puffMesh.raycast = NOOP_RAYCAST;
      puffMesh.frustumCulled = false;
      puffMesh.renderOrder = 3;
      const identity = new THREE.Matrix4();
      for (let i = 0; i < puffCount; i += 1) {
        puffMesh.setMatrixAt(i, identity);
      }
      puffMesh.instanceMatrix.needsUpdate = true;
      trackInstanced(puffMesh, puffGeo, puffMat, puffCount);

      // 2. Warm pulsating furnace core glow anchored at hotspot_steam_engine
      const furnaceGeo = createConformedDiscGeometry(
        engine.center[0],
        engine.center[2],
        0.48,
        0.016,
        8,
        24,
        anchors,
      );
      const furnaceMat = new THREE.ShaderMaterial({
        vertexShader: EMBER_BED_VERTEX_SHADER,
        fragmentShader: EMBER_BED_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uCoreColor: { value: new THREE.Color('#FF9F4A') },
          uEdgeColor: { value: new THREE.Color('#C93812') },
          uHdrBoost: { value: 1.65 },
          uFlickerSpeed: { value: 5.4 },
        },
      });
      const furnaceMesh = new THREE.Mesh(furnaceGeo, furnaceMat);
      furnaceMesh.name = 'biome_10_furnace_glow';
      furnaceMesh.renderOrder = 2;
      trackMesh(furnaceMesh, furnaceGeo, furnaceMat);
      break;
    }

    case 'stage-11-digital':
    default: {
      // 1. Ultra-slender optical-fiber circuit halo hugging the exact habitat_ground perimeter
      const ringGeo = createPerimeterRingGeometry(
        anchors.groundRadius - 0.015,
        anchors.groundRadius + 0.075,
        anchors.rimY + 0.01,
        96,
      );
      const ringMat = new THREE.ShaderMaterial({
        vertexShader: RIM_HALO_VERTEX_SHADER,
        fragmentShader: RIM_HALO_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uColorA: { value: new THREE.Color('#38D8FF') },
          uColorB: { value: new THREE.Color('#3BE898') },
          uMode: { value: 2 },
        },
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.name = 'biome_11_optical_halo';
      ringMesh.renderOrder = 2;
      trackMesh(ringMesh, ringGeo, ringMat);

      // 2. Rising thin architectural data-light filaments in background perimeter
      const streakCount = resolveBiomeInstanceCount(
        24,
        options.profile,
        options.degraded,
        options.reducedMotion,
      );
      const streakGeo = new THREE.PlaneGeometry(0.014, 0.42);
      const streakSeeds = new Float32Array(streakCount);
      const streakRand = createSeededRandom(seed ^ 0xb0b);
      const streakMat = new THREE.ShaderMaterial({
        vertexShader: DATA_STREAK_VERTEX_SHADER,
        fragmentShader: DATA_STREAK_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uReveal: { value: 1 },
          uColorA: { value: new THREE.Color('#42E0FF') },
          uColorB: { value: new THREE.Color('#42F2A6') },
        },
      });
      const streakMesh = new THREE.InstancedMesh(streakGeo, streakMat, streakCount);
      streakMesh.name = 'biome_11_data_streaks';
      streakMesh.castShadow = false;
      streakMesh.receiveShadow = false;
      streakMesh.raycast = NOOP_RAYCAST;
      streakMesh.frustumCulled = false;
      streakMesh.renderOrder = 1;

      const dummy = new THREE.Object3D();
      for (let i = 0; i < streakCount; i += 1) {
        // Place predominantly in rear/side arc so foreground specimen stays crystal clear
        const ang = -Math.PI * 0.92 + (i / Math.max(1, streakCount - 1)) * Math.PI * 1.84;
        const rad = anchors.groundRadius + 0.14 + streakRand() * 0.56;
        const x = Math.cos(ang) * rad;
        const z = Math.sin(ang) * rad;
        dummy.position.set(x, anchors.rimY + 0.05, z);
        dummy.rotation.set(0, Math.atan2(-x, -z), 0);
        dummy.scale.set(1, 0.72 + streakRand() * 0.65, 1);
        dummy.updateMatrix();
        streakMesh.setMatrixAt(i, dummy.matrix);
        streakSeeds[i] = streakRand();
      }
      streakGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(streakSeeds, 1));
      streakMesh.instanceMatrix.needsUpdate = true;
      trackInstanced(streakMesh, streakGeo, streakMat, streakCount);
      break;
    }
  }

  let disposed = false;

  const update = (time: number, revealWeight: number) => {
    if (disposed) {
      return;
    }
    const safeTime = Number.isFinite(time) ? time : 0;
    const safeReveal = Number.isFinite(revealWeight) ? Math.max(0, Math.min(1, revealWeight)) : 1;

    for (let i = 0; i < materials.length; i += 1) {
      const mat = materials[i]!;
      const timeUniform = mat.uniforms.uTime as { value: number } | undefined;
      if (timeUniform) {
        timeUniform.value = safeTime;
      }
      const revealUniform = mat.uniforms.uReveal as { value: number } | undefined;
      if (revealUniform) {
        revealUniform.value = safeReveal;
      }
    }
  };

  const dispose = () => {
    if (disposed) {
      return;
    }
    disposed = true;

    for (let i = 0; i < geometries.length; i += 1) {
      geometries[i]!.dispose();
    }
    for (let i = 0; i < materials.length; i += 1) {
      materials[i]!.dispose();
    }
    group.clear();
  };

  return {
    stageId,
    group,
    drawCallCount,
    instanceCount,
    materials,
    geometries,
    update,
    dispose,
  };
}
