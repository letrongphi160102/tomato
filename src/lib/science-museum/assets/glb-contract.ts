export const GLB_MAGIC = 0x46546c67; // "glTF" (little-endian)
export const GLB_VERSION = 2;
export const GLB_CHUNK_TYPE_JSON = 0x4e4f534a; // "JSON" (little-endian)

export const GLB_CONTRACT_LIMITS = {
  maxBytes: 6 * 1024 * 1024,
  maxTriangles: 120_000,
  maxPrimitives: 48,
  maxHeight: 2.4,
  maxBaseDiameter: 3.2,
  dimensionTolerance: 0.05,
  maxGroundOffsetY: 0.1,
} as const;

export const MOBILE_RECOMMENDED_MAX_PRIMITIVES = 36;

export const ASSET_WEBP_LIMITS = {
  maxPosterBytes: 220 * 1024,
  maxTextureBytes: 320 * 1024,
} as const;

export const ALLOWED_GLTF_EXTENSIONS = [
  'KHR_mesh_quantization',
  'EXT_meshopt_compression',
  'EXT_texture_webp',
  'KHR_texture_transform',
  'KHR_materials_emissive_strength',
] as const;

export const FORBIDDEN_GLTF_EXTENSIONS = [
  'KHR_draco_mesh_compression',
  'KHR_texture_basisu',
] as const;

const ALLOWED_EXTENSION_SET: ReadonlySet<string> = new Set(ALLOWED_GLTF_EXTENSIONS);
const FORBIDDEN_EXTENSION_SET: ReadonlySet<string> = new Set(FORBIDDEN_GLTF_EXTENSIONS);

const GLTF_COMPONENT_BYTE = 5120;
const GLTF_COMPONENT_UNSIGNED_BYTE = 5121;
const GLTF_COMPONENT_SHORT = 5122;
const GLTF_COMPONENT_UNSIGNED_SHORT = 5123;

const GLTF_MODE_TRIANGLES = 4;
const GLTF_MODE_TRIANGLE_STRIP = 5;
const GLTF_MODE_TRIANGLE_FAN = 6;

export interface GltfAccessorJson {
  readonly componentType?: number;
  readonly normalized?: boolean;
  readonly count?: number;
  readonly type?: string;
  readonly min?: readonly number[];
  readonly max?: readonly number[];
}

export interface GltfMeshPrimitiveJson {
  readonly attributes?: Readonly<Record<string, number>>;
  readonly indices?: number;
  readonly mode?: number;
}

export interface GltfMeshJson {
  readonly name?: string;
  readonly primitives?: readonly GltfMeshPrimitiveJson[];
}

export interface GltfNodeJson {
  readonly name?: string;
  readonly mesh?: number;
  readonly children?: readonly number[];
  readonly matrix?: readonly number[];
  readonly translation?: readonly number[];
  readonly rotation?: readonly number[];
  readonly scale?: readonly number[];
}

export interface GltfSceneJson {
  readonly name?: string;
  readonly nodes?: readonly number[];
}

export interface GltfJsonDocument {
  readonly asset?: {
    readonly version?: string;
    readonly generator?: string;
  };
  readonly scene?: number;
  readonly scenes?: readonly GltfSceneJson[];
  readonly nodes?: readonly GltfNodeJson[];
  readonly meshes?: readonly GltfMeshJson[];
  readonly accessors?: readonly GltfAccessorJson[];
  readonly extensionsUsed?: readonly string[];
  readonly extensionsRequired?: readonly string[];
}

export interface GlbBoundingBox {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
  readonly widthX: number;
  readonly height: number;
  readonly depthZ: number;
  readonly baseDiameter: number;
}

export interface GlbValidationStats {
  readonly bytes: number;
  readonly triangles: number;
  readonly primitives: number;
  readonly nodeNames: readonly string[];
  readonly extensionsUsed: readonly string[];
  readonly extensionsRequired: readonly string[];
  readonly boundingBox: GlbBoundingBox | null;
}

export interface GlbValidationOptions {
  readonly expectedHotspotIds?: readonly string[];
}

export interface GlbValidationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
  readonly stats: GlbValidationStats;
}

type Mat4 = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

function createIdentityMat4(): Mat4 {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function multiplyMat4(a: Mat4, b: Mat4): Mat4 {
  const out = createIdentityMat4();
  for (let col = 0; col < 4; col += 1) {
    const cOffset = col * 4;
    const b0 = b[cOffset] ?? 0;
    const b1 = b[cOffset + 1] ?? 0;
    const b2 = b[cOffset + 2] ?? 0;
    const b3 = b[cOffset + 3] ?? 0;
    for (let row = 0; row < 4; row += 1) {
      out[cOffset + row] =
        (a[row] ?? 0) * b0 +
        (a[4 + row] ?? 0) * b1 +
        (a[8 + row] ?? 0) * b2 +
        (a[12 + row] ?? 0) * b3;
    }
  }
  return out;
}

function createMat4FromNode(node: GltfNodeJson): Mat4 {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) {
    const valid = node.matrix.every((v) => typeof v === 'number' && Number.isFinite(v));
    if (valid) {
      return [
        node.matrix[0]!,
        node.matrix[1]!,
        node.matrix[2]!,
        node.matrix[3]!,
        node.matrix[4]!,
        node.matrix[5]!,
        node.matrix[6]!,
        node.matrix[7]!,
        node.matrix[8]!,
        node.matrix[9]!,
        node.matrix[10]!,
        node.matrix[11]!,
        node.matrix[12]!,
        node.matrix[13]!,
        node.matrix[14]!,
        node.matrix[15]!,
      ];
    }
  }

  const tx = node.translation?.[0] ?? 0;
  const ty = node.translation?.[1] ?? 0;
  const tz = node.translation?.[2] ?? 0;

  let qx = node.rotation?.[0] ?? 0;
  let qy = node.rotation?.[1] ?? 0;
  let qz = node.rotation?.[2] ?? 0;
  let qw = node.rotation?.[3] ?? 1;
  const qLen = Math.hypot(qx, qy, qz, qw);
  if (qLen > 0) {
    qx /= qLen;
    qy /= qLen;
    qz /= qLen;
    qw /= qLen;
  } else {
    qx = 0;
    qy = 0;
    qz = 0;
    qw = 1;
  }

  const sx = node.scale?.[0] ?? 1;
  const sy = node.scale?.[1] ?? 1;
  const sz = node.scale?.[2] ?? 1;

  const x2 = qx + qx;
  const y2 = qy + qy;
  const z2 = qz + qz;
  const xx = qx * x2;
  const xy = qx * y2;
  const xz = qx * z2;
  const yy = qy * y2;
  const yz = qy * z2;
  const zz = qz * z2;
  const wx = qw * x2;
  const wy = qw * y2;
  const wz = qw * z2;

  return [
    (1 - (yy + zz)) * sx,
    (xy + wz) * sx,
    (xz - wy) * sx,
    0,
    (xy - wz) * sy,
    (1 - (xx + zz)) * sy,
    (yz + wx) * sy,
    0,
    (xz + wy) * sz,
    (yz - wx) * sz,
    (1 - (xx + yy)) * sz,
    0,
    tx,
    ty,
    tz,
    1,
  ];
}

function transformPoint(
  m: Mat4,
  x: number,
  y: number,
  z: number,
): readonly [number, number, number] {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

function dequantizeComponent(
  value: number,
  componentType: number | undefined,
  normalized: boolean | undefined,
): number {
  if (!normalized) {
    return value;
  }
  switch (componentType) {
    case GLTF_COMPONENT_BYTE:
      return Math.max(value / 127, -1);
    case GLTF_COMPONENT_UNSIGNED_BYTE:
      return value / 255;
    case GLTF_COMPONENT_SHORT:
      return Math.max(value / 32767, -1);
    case GLTF_COMPONENT_UNSIGNED_SHORT:
      return value / 65535;
    default:
      return value;
  }
}

function resolveRootNodeIndices(gltf: GltfJsonDocument): readonly number[] {
  const scenes = gltf.scenes;
  if (Array.isArray(scenes) && scenes.length > 0) {
    const activeIndex = typeof gltf.scene === 'number' ? gltf.scene : 0;
    const activeScene = scenes[activeIndex] ?? scenes[0];
    if (activeScene && Array.isArray(activeScene.nodes)) {
      return activeScene.nodes;
    }
    return [];
  }

  const nodes = gltf.nodes;
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return [];
  }

  const childIndices = new Set<number>();
  for (const node of nodes) {
    if (Array.isArray(node.children)) {
      for (const childIdx of node.children) {
        childIndices.add(childIdx);
      }
    }
  }

  const roots: number[] = [];
  for (let idx = 0; idx < nodes.length; idx += 1) {
    if (!childIndices.has(idx)) {
      roots.push(idx);
    }
  }
  return roots;
}

function countPrimitiveTriangles(
  primitive: GltfMeshPrimitiveJson,
  accessors: readonly GltfAccessorJson[],
): number {
  const mode = primitive.mode ?? GLTF_MODE_TRIANGLES;

  let vertexCount = 0;
  if (typeof primitive.indices === 'number') {
    const idxAccessor = accessors[primitive.indices];
    if (idxAccessor && typeof idxAccessor.count === 'number' && idxAccessor.count > 0) {
      vertexCount = idxAccessor.count;
    }
  } else if (primitive.attributes && typeof primitive.attributes.POSITION === 'number') {
    const posAccessor = accessors[primitive.attributes.POSITION];
    if (posAccessor && typeof posAccessor.count === 'number' && posAccessor.count > 0) {
      vertexCount = posAccessor.count;
    }
  }

  if (vertexCount <= 0) {
    return 0;
  }

  if (mode === GLTF_MODE_TRIANGLES) {
    return Math.floor(vertexCount / 3);
  }
  if (mode === GLTF_MODE_TRIANGLE_STRIP || mode === GLTF_MODE_TRIANGLE_FAN) {
    return Math.max(0, vertexCount - 2);
  }
  return 0;
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

export function parseGlbHeaderAndJson(bytes: Uint8Array): GltfJsonDocument {
  if (bytes.byteLength < 20) {
    throw new Error(`Invalid GLB: buffer too short (${bytes.byteLength} bytes, minimum 20).`);
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== GLB_MAGIC) {
    throw new Error(
      `Invalid GLB magic header: expected 0x${GLB_MAGIC.toString(16)}, got 0x${magic.toString(16)}.`,
    );
  }

  const version = view.getUint32(4, true);
  if (version !== GLB_VERSION) {
    throw new Error(`Unsupported GLB version: expected ${GLB_VERSION}, got ${version}.`);
  }

  const totalLength = view.getUint32(8, true);
  if (totalLength < 20 || totalLength > bytes.byteLength) {
    throw new Error(
      `Invalid GLB declared length: header reports ${totalLength} bytes, buffer has ${bytes.byteLength} bytes.`,
    );
  }

  const chunk0Length = view.getUint32(12, true);
  const chunk0Type = view.getUint32(16, true);
  if (chunk0Type !== GLB_CHUNK_TYPE_JSON) {
    throw new Error(
      `Invalid GLB chunk 0 type: expected JSON (0x${GLB_CHUNK_TYPE_JSON.toString(16)}), got 0x${chunk0Type.toString(16)}.`,
    );
  }

  if (chunk0Length === 0 || 20 + chunk0Length > totalLength) {
    throw new Error(
      `Invalid GLB JSON chunk length: ${chunk0Length} bytes exceeds total length ${totalLength}.`,
    );
  }

  const jsonBytes = bytes.subarray(20, 20 + chunk0Length);
  const jsonText = new TextDecoder('utf-8', { fatal: true }).decode(jsonBytes);

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'unknown JSON parse error';
    throw new Error(`Invalid GLB JSON chunk: ${detail}.`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid GLB JSON chunk: root value must be a JSON object.');
  }

  return parsed as GltfJsonDocument;
}

export function extractStageIdFromAssetFilename(fileName: string): string | null {
  const baseName = fileName.replace(/\\/g, '/').split('/').pop() ?? '';
  const match = /^(stage-\d{2}-[a-z0-9-]+)(?:\.v\d+)?\.(?:glb|webp)$/i.exec(baseName);
  return match?.[1]?.toLowerCase() ?? null;
}

export function validateGlbContract(
  bytes: Uint8Array,
  options: GlbValidationOptions = {},
): GlbValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  let gltf: GltfJsonDocument;
  try {
    gltf = parseGlbHeaderAndJson(bytes);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to parse GLB binary.';
    return {
      ok: false,
      errors: [message],
      warnings: [],
      stats: {
        bytes: bytes.byteLength,
        triangles: 0,
        primitives: 0,
        nodeNames: [],
        extensionsUsed: [],
        extensionsRequired: [],
        boundingBox: null,
      },
    };
  }

  if (bytes.byteLength > GLB_CONTRACT_LIMITS.maxBytes) {
    const actualMb = (bytes.byteLength / (1024 * 1024)).toFixed(2);
    const maxMb = (GLB_CONTRACT_LIMITS.maxBytes / (1024 * 1024)).toFixed(2);
    errors.push(
      `File size ${bytes.byteLength} bytes (${actualMb} MB) exceeds maximum ${GLB_CONTRACT_LIMITS.maxBytes} bytes (${maxMb} MB).`,
    );
  }

  const extensionsUsed = isStringArray(gltf.extensionsUsed) ? [...gltf.extensionsUsed] : [];
  const extensionsRequired = isStringArray(gltf.extensionsRequired)
    ? [...gltf.extensionsRequired]
    : [];

  const flaggedForbidden = new Set<string>();
  for (const ext of [...extensionsRequired, ...extensionsUsed]) {
    if (FORBIDDEN_EXTENSION_SET.has(ext) && !flaggedForbidden.has(ext)) {
      flaggedForbidden.add(ext);
      errors.push(`Forbidden glTF extension "${ext}" is not allowed under strict CSP.`);
    }
  }

  for (const ext of extensionsRequired) {
    if (!ALLOWED_EXTENSION_SET.has(ext) && !flaggedForbidden.has(ext)) {
      errors.push(
        `Disallowed required glTF extension "${ext}". Allowed: ${ALLOWED_GLTF_EXTENSIONS.join(', ')}.`,
      );
    }
  }

  for (const ext of extensionsUsed) {
    if (!ALLOWED_EXTENSION_SET.has(ext) && !flaggedForbidden.has(ext)) {
      warnings.push(`Non-allowlisted optional glTF extension used: "${ext}".`);
    }
  }

  const nodes = Array.isArray(gltf.nodes) ? gltf.nodes : [];
  const meshes = Array.isArray(gltf.meshes) ? gltf.meshes : [];
  const accessors = Array.isArray(gltf.accessors) ? gltf.accessors : [];

  const nodeNameCounts = new Map<string, number>();
  const visitedNodeNames: string[] = [];

  let triangles = 0;
  let primitives = 0;

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  let hasBounds = false;

  const visitNode = (nodeIndex: number, parentWorld: Mat4, ancestors: Set<number>): void => {
    if (ancestors.has(nodeIndex)) {
      errors.push(`Cyclic node hierarchy detected at node index ${nodeIndex}.`);
      return;
    }

    const node = nodes[nodeIndex];
    if (!node) {
      errors.push(`Scene references missing node index ${nodeIndex}.`);
      return;
    }

    if (typeof node.name === 'string' && node.name.length > 0) {
      visitedNodeNames.push(node.name);
      nodeNameCounts.set(node.name, (nodeNameCounts.get(node.name) ?? 0) + 1);
    }

    const localMatrix = createMat4FromNode(node);
    const worldMatrix = multiplyMat4(parentWorld, localMatrix);

    if (typeof node.mesh === 'number') {
      const mesh = meshes[node.mesh];
      if (!mesh) {
        errors.push(`Node "${node.name ?? `#${nodeIndex}`}" references missing mesh ${node.mesh}.`);
      } else if (Array.isArray(mesh.primitives)) {
        for (const primitive of mesh.primitives) {
          primitives += 1;
          triangles += countPrimitiveTriangles(primitive, accessors);

          const posIdx = primitive.attributes?.POSITION;
          const posAccessor = typeof posIdx === 'number' ? accessors[posIdx] : undefined;
          if (
            posAccessor &&
            Array.isArray(posAccessor.min) &&
            posAccessor.min.length >= 3 &&
            Array.isArray(posAccessor.max) &&
            posAccessor.max.length >= 3
          ) {
            const pMinX = dequantizeComponent(
              posAccessor.min[0]!,
              posAccessor.componentType,
              posAccessor.normalized,
            );
            const pMinY = dequantizeComponent(
              posAccessor.min[1]!,
              posAccessor.componentType,
              posAccessor.normalized,
            );
            const pMinZ = dequantizeComponent(
              posAccessor.min[2]!,
              posAccessor.componentType,
              posAccessor.normalized,
            );
            const pMaxX = dequantizeComponent(
              posAccessor.max[0]!,
              posAccessor.componentType,
              posAccessor.normalized,
            );
            const pMaxY = dequantizeComponent(
              posAccessor.max[1]!,
              posAccessor.componentType,
              posAccessor.normalized,
            );
            const pMaxZ = dequantizeComponent(
              posAccessor.max[2]!,
              posAccessor.componentType,
              posAccessor.normalized,
            );

            for (let xi = 0; xi < 2; xi += 1) {
              const cx = xi === 0 ? pMinX : pMaxX;
              for (let yi = 0; yi < 2; yi += 1) {
                const cy = yi === 0 ? pMinY : pMaxY;
                for (let zi = 0; zi < 2; zi += 1) {
                  const cz = zi === 0 ? pMinZ : pMaxZ;
                  const [wx, wy, wz] = transformPoint(worldMatrix, cx, cy, cz);
                  if (wx < minX) minX = wx;
                  if (wy < minY) minY = wy;
                  if (wz < minZ) minZ = wz;
                  if (wx > maxX) maxX = wx;
                  if (wy > maxY) maxY = wy;
                  if (wz > maxZ) maxZ = wz;
                  hasBounds = true;
                }
              }
            }
          }
        }
      }
    }

    if (Array.isArray(node.children) && node.children.length > 0) {
      ancestors.add(nodeIndex);
      for (const childIdx of node.children) {
        visitNode(childIdx, worldMatrix, ancestors);
      }
      ancestors.delete(nodeIndex);
    }
  };

  const identity = createIdentityMat4();
  const rootIndices = resolveRootNodeIndices(gltf);
  for (const rootIndex of rootIndices) {
    visitNode(rootIndex, identity, new Set<number>());
  }

  const specimenCount = nodeNameCounts.get('specimen_main') ?? 0;
  if (specimenCount === 0) {
    errors.push('Missing required node "specimen_main".');
  } else if (specimenCount > 1) {
    errors.push(`Expected exactly 1 node named "specimen_main", found ${specimenCount}.`);
  }

  const groundCount = nodeNameCounts.get('habitat_ground') ?? 0;
  if (groundCount === 0) {
    errors.push('Missing required node "habitat_ground".');
  } else if (groundCount > 1) {
    errors.push(`Expected exactly 1 node named "habitat_ground", found ${groundCount}.`);
  }

  if (options.expectedHotspotIds !== undefined) {
    const expectedHotspotNames = new Set(options.expectedHotspotIds.map((id) => `hotspot_${id}`));
    for (const expectedName of expectedHotspotNames) {
      const count = nodeNameCounts.get(expectedName) ?? 0;
      if (count === 0) {
        errors.push(`Missing expected hotspot node "${expectedName}".`);
      } else if (count > 1) {
        errors.push(`Expected exactly 1 hotspot node "${expectedName}", found ${count}.`);
      }
    }

    for (const nodeName of nodeNameCounts.keys()) {
      if (nodeName.startsWith('hotspot_') && !expectedHotspotNames.has(nodeName)) {
        errors.push(`Unexpected hotspot node "${nodeName}" not declared for this stage.`);
      }
    }
  }

  if (triangles > GLB_CONTRACT_LIMITS.maxTriangles) {
    errors.push(`Triangle count ${triangles} exceeds maximum ${GLB_CONTRACT_LIMITS.maxTriangles}.`);
  }

  if (primitives > GLB_CONTRACT_LIMITS.maxPrimitives) {
    errors.push(
      `Draw call / primitive count ${primitives} exceeds maximum ${GLB_CONTRACT_LIMITS.maxPrimitives}.`,
    );
  } else if (primitives > MOBILE_RECOMMENDED_MAX_PRIMITIVES) {
    warnings.push(
      `Draw call / primitive count ${primitives} exceeds mobile target (${MOBILE_RECOMMENDED_MAX_PRIMITIVES}).`,
    );
  }

  let boundingBox: GlbBoundingBox | null = null;
  if (!hasBounds) {
    errors.push('Unable to compute bounding box: no mesh primitive with POSITION min/max found.');
  } else {
    const widthX = maxX - minX;
    const height = maxY - minY;
    const depthZ = maxZ - minZ;
    const baseDiameter = Math.max(widthX, depthZ);

    boundingBox = {
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
      widthX,
      height,
      depthZ,
      baseDiameter,
    };

    const maxAllowedHeight = GLB_CONTRACT_LIMITS.maxHeight + GLB_CONTRACT_LIMITS.dimensionTolerance;
    if (height > maxAllowedHeight) {
      errors.push(
        `Bounding box height ${height.toFixed(3)} exceeds limit ${GLB_CONTRACT_LIMITS.maxHeight} (+${GLB_CONTRACT_LIMITS.dimensionTolerance} tolerance = ${maxAllowedHeight.toFixed(2)}).`,
      );
    }

    const maxAllowedDiameter =
      GLB_CONTRACT_LIMITS.maxBaseDiameter + GLB_CONTRACT_LIMITS.dimensionTolerance;
    if (baseDiameter > maxAllowedDiameter) {
      errors.push(
        `Bounding box base diameter ${baseDiameter.toFixed(3)} (widthX=${widthX.toFixed(3)}, depthZ=${depthZ.toFixed(3)}) exceeds limit ${GLB_CONTRACT_LIMITS.maxBaseDiameter} (+${GLB_CONTRACT_LIMITS.dimensionTolerance} tolerance = ${maxAllowedDiameter.toFixed(2)}).`,
      );
    }

    if (Math.abs(minY) > GLB_CONTRACT_LIMITS.maxGroundOffsetY) {
      errors.push(
        `Bounding box ground offset |minY| = ${Math.abs(minY).toFixed(3)} (minY=${minY.toFixed(3)}) exceeds limit ${GLB_CONTRACT_LIMITS.maxGroundOffsetY}.`,
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      bytes: bytes.byteLength,
      triangles,
      primitives,
      nodeNames: visitedNodeNames,
      extensionsUsed,
      extensionsRequired,
      boundingBox,
    },
  };
}
