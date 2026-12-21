import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import {
  ALLOWED_GLTF_EXTENSIONS,
  ASSET_WEBP_LIMITS,
  FORBIDDEN_GLTF_EXTENSIONS,
  GLB_CHUNK_TYPE_JSON,
  GLB_CONTRACT_LIMITS,
  GLB_MAGIC,
  GLB_VERSION,
  MOBILE_RECOMMENDED_MAX_PRIMITIVES,
  extractStageIdFromAssetFilename,
  parseGlbHeaderAndJson,
  validateGlbContract,
  type GltfJsonDocument,
} from '@/lib/science-museum/assets/glb-contract';
import { extendMuseumGltfLoader } from '@/lib/science-museum/assets/load-museum-gltf';
import { HUMAN_STAGES } from '@/lib/science-museum/exhibits/human/stages';

const GLB_CHUNK_TYPE_BIN = 0x004e4942;

function align4(length: number): number {
  return (length + 3) & ~3;
}

function buildSyntheticGlb(gltfJson: Record<string, unknown>, binBytes?: Uint8Array): Uint8Array {
  const rawJson = new TextEncoder().encode(JSON.stringify(gltfJson));
  const paddedJsonLength = align4(rawJson.byteLength);
  const paddedBinLength = binBytes && binBytes.byteLength > 0 ? align4(binBytes.byteLength) : 0;

  const totalLength = 12 + 8 + paddedJsonLength + (paddedBinLength > 0 ? 8 + paddedBinLength : 0);
  const buffer = new Uint8Array(totalLength);
  const view = new DataView(buffer.buffer);

  // 12-byte GLB header
  view.setUint32(0, GLB_MAGIC, true);
  view.setUint32(4, GLB_VERSION, true);
  view.setUint32(8, totalLength, true);

  // Chunk 0: JSON (padded with 0x20 spaces)
  view.setUint32(12, paddedJsonLength, true);
  view.setUint32(16, GLB_CHUNK_TYPE_JSON, true);
  buffer.set(rawJson, 20);
  buffer.fill(0x20, 20 + rawJson.byteLength, 20 + paddedJsonLength);

  // Optional Chunk 1: BIN (padded with 0x00 bytes)
  if (binBytes && paddedBinLength > 0) {
    const binOffset = 20 + paddedJsonLength;
    view.setUint32(binOffset, paddedBinLength, true);
    view.setUint32(binOffset + 4, GLB_CHUNK_TYPE_BIN, true);
    buffer.set(binBytes, binOffset + 8);
  }

  return buffer;
}

function createValidBaseGltf(overrides: Partial<GltfJsonDocument> = {}): Record<string, unknown> {
  return {
    asset: { version: '2.0', generator: 'synthetic-test' },
    scene: 0,
    scenes: [{ nodes: [0, 1, 2] }],
    nodes: [
      { name: 'specimen_main', mesh: 0 },
      { name: 'habitat_ground', mesh: 1 },
      { name: 'hotspot_anomalocaris', mesh: 2, translation: [-0.6, 0.2, 0.3] },
    ],
    meshes: [
      {
        name: 'specimen_mesh',
        primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }],
      },
      {
        name: 'ground_mesh',
        primitives: [{ attributes: { POSITION: 2 }, mode: 5 }],
      },
      {
        name: 'hotspot_mesh',
        primitives: [{ attributes: { POSITION: 3 }, mode: 6 }],
      },
    ],
    accessors: [
      // 0: specimen POSITION (bounds: [-0.5, 0, -0.5] .. [0.5, 1.8, 0.5])
      { componentType: 5126, count: 120, type: 'VEC3', min: [-0.5, 0, -0.5], max: [0.5, 1.8, 0.5] },
      // 1: specimen indices (300 indices -> 100 triangles)
      { componentType: 5123, count: 300, type: 'SCALAR' },
      // 2: ground POSITION (TRIANGLE_STRIP with 22 verts -> 20 triangles)
      {
        componentType: 5126,
        count: 22,
        type: 'VEC3',
        min: [-1.4, 0, -1.4],
        max: [1.4, 0.1, 1.4],
      },
      // 3: hotspot POSITION (TRIANGLE_FAN with 12 verts -> 10 triangles)
      {
        componentType: 5126,
        count: 12,
        type: 'VEC3',
        min: [-0.2, 0, -0.2],
        max: [0.2, 0.4, 0.2],
      },
    ],
    ...overrides,
  };
}

function collectGlbFiles(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectGlbFiles(fullPath));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.glb')) {
      results.push(fullPath);
    }
  }
  results.sort();
  return results;
}

describe('Science Museum — GLB 2.0 Asset Contract Parser & Validator', () => {
  it('accepts a valid synthetic GLB and computes exact triangles, primitives, nodeNames, and world bounding box', () => {
    const glb = buildSyntheticGlb(createValidBaseGltf());
    const parsed = parseGlbHeaderAndJson(glb);
    expect(parsed.asset?.version).toBe('2.0');

    const result = validateGlbContract(glb, { expectedHotspotIds: ['anomalocaris'] });
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.stats.bytes).toBe(glb.byteLength);
    expect(result.stats.triangles).toBe(100 + 20 + 10);
    expect(result.stats.primitives).toBe(3);
    expect(result.stats.nodeNames).toEqual([
      'specimen_main',
      'habitat_ground',
      'hotspot_anomalocaris',
    ]);
    expect(result.stats.boundingBox).not.toBeNull();
    expect(result.stats.boundingBox!.min[0]).toBeCloseTo(-1.4, 5);
    expect(result.stats.boundingBox!.min[1]).toBeCloseTo(0, 5);
    expect(result.stats.boundingBox!.max[1]).toBeCloseTo(1.8, 5);
    expect(result.stats.boundingBox!.height).toBeCloseTo(1.8, 5);
    expect(result.stats.boundingBox!.baseDiameter).toBeCloseTo(2.8, 5);
  });

  it('dequantizes normalized integer POSITION accessors for KHR_mesh_quantization assets', () => {
    const glb = buildSyntheticGlb({
      asset: { version: '2.0' },
      extensionsUsed: ['KHR_mesh_quantization', 'EXT_texture_webp'],
      extensionsRequired: ['KHR_mesh_quantization', 'EXT_texture_webp'],
      scene: 0,
      scenes: [{ nodes: [0, 1] }],
      nodes: [
        {
          name: 'specimen_main',
          mesh: 0,
          scale: [1.2, 1.6, 1.2],
          translation: [0, 0, 0],
        },
        {
          name: 'habitat_ground',
          mesh: 1,
          scale: [2.6, 0.2, 2.6],
          translation: [0, 0, 0],
        },
      ],
      meshes: [
        { primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] },
        { primitives: [{ attributes: { POSITION: 1 }, mode: 4 }] },
      ],
      accessors: [
        // Normalized INT16 [-16384..16384] -> [-0.5..0.5], Y [0..32767] -> [0..1]
        {
          componentType: 5122,
          normalized: true,
          count: 300,
          type: 'VEC3',
          min: [-16384, 0, -16384],
          max: [16384, 32767, 16384],
        },
        {
          componentType: 5122,
          normalized: true,
          count: 60,
          type: 'VEC3',
          min: [-16384, 0, -16384],
          max: [16384, 32767, 16384],
        },
      ],
    });

    const result = validateGlbContract(glb);
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.stats.extensionsRequired).toEqual(['KHR_mesh_quantization', 'EXT_texture_webp']);
    expect(result.stats.boundingBox!.height).toBeCloseTo(1.6, 3);
    expect(result.stats.boundingBox!.baseDiameter).toBeCloseTo(2.6, 3);
    expect(result.stats.boundingBox!.min[1]).toBeCloseTo(0, 3);
  });

  it('rejects malformed GLB headers and wrong glTF binary versions', () => {
    const truncated = new Uint8Array(10);
    expect(validateGlbContract(truncated).ok).toBe(false);

    const badMagic = buildSyntheticGlb(createValidBaseGltf());
    new DataView(badMagic.buffer).setUint32(0, 0xdeadbeef, true);
    expect(validateGlbContract(badMagic).errors[0]).toContain('magic');

    const badVersion = buildSyntheticGlb(createValidBaseGltf());
    new DataView(badVersion.buffer).setUint32(4, 1, true);
    expect(validateGlbContract(badVersion).errors[0]).toContain('version');
  });

  it('exposes the V4.0 Pro Max GLB, primitive, and WebP budget constants', () => {
    expect(GLB_CONTRACT_LIMITS).toEqual({
      maxBytes: 6 * 1024 * 1024,
      maxTriangles: 120_000,
      maxPrimitives: 48,
      maxHeight: 2.4,
      maxBaseDiameter: 3.2,
      dimensionTolerance: 0.05,
      maxGroundOffsetY: 0.1,
    });
    expect(MOBILE_RECOMMENDED_MAX_PRIMITIVES).toBe(36);
    expect(ASSET_WEBP_LIMITS).toEqual({
      maxPosterBytes: 220 * 1024,
      maxTextureBytes: 320 * 1024,
    });
  });

  it('accepts GLB buffers up to 6 MB and rejects buffers larger than 6 MB', () => {
    const withinV4BudgetBin = new Uint8Array(4 * 1024 * 1024);
    const validV4Glb = buildSyntheticGlb(createValidBaseGltf(), withinV4BudgetBin);
    expect(validateGlbContract(validV4Glb).ok).toBe(true);

    const oversizedBin = new Uint8Array(GLB_CONTRACT_LIMITS.maxBytes + 64);
    const glb = buildSyntheticGlb(createValidBaseGltf(), oversizedBin);
    const result = validateGlbContract(glb);

    expect(result.ok).toBe(false);
    expect(result.errors.some((err) => err.includes('File size'))).toBe(true);
  });

  it('accepts EXT_meshopt_compression while rejecting forbidden extensions (Draco, BasisU) and unknown required extensions', () => {
    expect(ALLOWED_GLTF_EXTENSIONS).toContain('EXT_meshopt_compression');
    expect(FORBIDDEN_GLTF_EXTENSIONS).toEqual(['KHR_draco_mesh_compression', 'KHR_texture_basisu']);

    const meshoptGlb = buildSyntheticGlb(
      createValidBaseGltf({
        extensionsUsed: ['EXT_meshopt_compression', 'KHR_mesh_quantization', 'EXT_texture_webp'],
        extensionsRequired: [
          'EXT_meshopt_compression',
          'KHR_mesh_quantization',
          'EXT_texture_webp',
        ],
      }),
    );
    const meshoptRes = validateGlbContract(meshoptGlb);
    expect(meshoptRes.ok).toBe(true);
    expect(meshoptRes.errors).toEqual([]);
    expect(meshoptRes.warnings).toEqual([]);

    for (const forbiddenExt of FORBIDDEN_GLTF_EXTENSIONS) {
      const glbUsed = buildSyntheticGlb(
        createValidBaseGltf({
          extensionsUsed: [forbiddenExt],
          extensionsRequired: [forbiddenExt],
        }),
      );
      const res = validateGlbContract(glbUsed);
      expect(res.ok, `Expected ${forbiddenExt} to be rejected`).toBe(false);
      expect(res.errors.some((err) => err.includes(forbiddenExt))).toBe(true);
    }

    const unknownReq = buildSyntheticGlb(
      createValidBaseGltf({
        extensionsUsed: ['EXT_custom_unknown'],
        extensionsRequired: ['EXT_custom_unknown'],
      }),
    );
    const resUnknown = validateGlbContract(unknownReq);
    expect(resUnknown.ok).toBe(false);
    expect(resUnknown.errors.some((err) => err.includes('EXT_custom_unknown'))).toBe(true);

    // Every allowlisted extension passes cleanly
    const allAllowed = buildSyntheticGlb(
      createValidBaseGltf({
        extensionsUsed: [...ALLOWED_GLTF_EXTENSIONS],
        extensionsRequired: [...ALLOWED_GLTF_EXTENSIONS],
      }),
    );
    expect(validateGlbContract(allAllowed).ok).toBe(true);
  });

  it('rejects missing or duplicate specimen_main / habitat_ground nodes', () => {
    const missingSpecimen = buildSyntheticGlb(
      createValidBaseGltf({
        scenes: [{ nodes: [1, 2] }],
      }),
    );
    const res1 = validateGlbContract(missingSpecimen);
    expect(res1.ok).toBe(false);
    expect(res1.errors.some((err) => err.includes('specimen_main'))).toBe(true);

    const missingGround = buildSyntheticGlb(
      createValidBaseGltf({
        scenes: [{ nodes: [0, 2] }],
      }),
    );
    const res2 = validateGlbContract(missingGround);
    expect(res2.ok).toBe(false);
    expect(res2.errors.some((err) => err.includes('habitat_ground'))).toBe(true);

    const duplicateSpecimen = buildSyntheticGlb({
      ...createValidBaseGltf(),
      scenes: [{ nodes: [0, 1, 2, 3] }],
      nodes: [
        { name: 'specimen_main', mesh: 0 },
        { name: 'habitat_ground', mesh: 1 },
        { name: 'hotspot_anomalocaris', mesh: 2 },
        { name: 'specimen_main', mesh: 0 },
      ],
    });
    const res3 = validateGlbContract(duplicateSpecimen);
    expect(res3.ok).toBe(false);
    expect(
      res3.errors.some((err) => err.includes('Expected exactly 1 node named "specimen_main"')),
    ).toBe(true);
  });

  it('rejects missing expected hotspot_<id> nodes and unexpected extra hotspot_* nodes', () => {
    const glb = buildSyntheticGlb(createValidBaseGltf());

    const missingHotspot = validateGlbContract(glb, {
      expectedHotspotIds: ['anomalocaris', 'microbial_mat'],
    });
    expect(missingHotspot.ok).toBe(false);
    expect(missingHotspot.errors.some((err) => err.includes('hotspot_microbial_mat'))).toBe(true);

    const unexpectedHotspot = validateGlbContract(glb, {
      expectedHotspotIds: [],
    });
    expect(unexpectedHotspot.ok).toBe(false);
    expect(unexpectedHotspot.errors.some((err) => err.includes('Unexpected hotspot node'))).toBe(
      true,
    );
  });

  it('enforces V4 triangle cap (120,000), mobile primitive warning (> 36), and hard primitive cap (48)', () => {
    const validHighDetailTris = buildSyntheticGlb(
      createValidBaseGltf({
        accessors: [
          {
            componentType: 5126,
            count: 100,
            type: 'VEC3',
            min: [-0.5, 0, -0.5],
            max: [0.5, 1.5, 0.5],
          },
          // 300,000 indices -> 100,000 triangles (allowed under V4 120,000 limit)
          { componentType: 5125, count: 300_000, type: 'SCALAR' },
          { componentType: 5126, count: 6, type: 'VEC3', min: [-1, 0, -1], max: [1, 0.1, 1] },
          {
            componentType: 5126,
            count: 6,
            type: 'VEC3',
            min: [-0.1, 0, -0.1],
            max: [0.1, 0.2, 0.1],
          },
        ],
      }),
    );
    expect(validateGlbContract(validHighDetailTris).ok).toBe(true);

    const tooManyTris = buildSyntheticGlb(
      createValidBaseGltf({
        accessors: [
          {
            componentType: 5126,
            count: 100,
            type: 'VEC3',
            min: [-0.5, 0, -0.5],
            max: [0.5, 1.5, 0.5],
          },
          // 360,003 indices -> 120,001 triangles
          { componentType: 5125, count: 360_003, type: 'SCALAR' },
          { componentType: 5126, count: 6, type: 'VEC3', min: [-1, 0, -1], max: [1, 0.1, 1] },
          {
            componentType: 5126,
            count: 6,
            type: 'VEC3',
            min: [-0.1, 0, -0.1],
            max: [0.1, 0.2, 0.1],
          },
        ],
      }),
    );
    const trisRes = validateGlbContract(tooManyTris);
    expect(trisRes.ok).toBe(false);
    expect(trisRes.errors.some((err) => err.includes('Triangle count'))).toBe(true);

    // 38 + 1 + 1 = 40 primitives: valid (<= 48), emits mobile warning (> 36)
    const thirtyEightPrimitives = Array.from({ length: 38 }, () => ({
      attributes: { POSITION: 0 },
      indices: 1,
      mode: 4,
    }));
    const mobileWarnPrims = buildSyntheticGlb(
      createValidBaseGltf({
        meshes: [
          { name: 'detailed', primitives: thirtyEightPrimitives },
          { name: 'ground', primitives: [{ attributes: { POSITION: 2 }, mode: 4 }] },
          { name: 'hs', primitives: [{ attributes: { POSITION: 3 }, mode: 4 }] },
        ],
      }),
    );
    const mobileWarnRes = validateGlbContract(mobileWarnPrims);
    expect(mobileWarnRes.ok).toBe(true);
    expect(mobileWarnRes.warnings.some((warn) => warn.includes('mobile target (36)'))).toBe(true);

    // 47 + 1 + 1 = 49 primitives: rejected (> 48)
    const fortySevenPrimitives = Array.from({ length: 47 }, () => ({
      attributes: { POSITION: 0 },
      indices: 1,
      mode: 4,
    }));
    const tooManyPrims = buildSyntheticGlb(
      createValidBaseGltf({
        meshes: [
          { name: 'heavy', primitives: fortySevenPrimitives },
          { name: 'ground', primitives: [{ attributes: { POSITION: 2 }, mode: 4 }] },
          { name: 'hs', primitives: [{ attributes: { POSITION: 3 }, mode: 4 }] },
        ],
      }),
    );
    const primRes = validateGlbContract(tooManyPrims);
    expect(primRes.ok).toBe(false);
    expect(primRes.errors.some((err) => err.includes('primitive count'))).toBe(true);
  });

  it('enforces V4 bounding box limits: height (2.4m + 0.05m), base diameter (3.2m + 0.05m), and ground offset (0.1m)', () => {
    const withinV4Bounds = buildSyntheticGlb(
      createValidBaseGltf({
        accessors: [
          {
            componentType: 5126,
            count: 12,
            type: 'VEC3',
            min: [-0.5, 0, -0.5],
            max: [0.5, 2.38, 0.5],
          },
          { componentType: 5123, count: 12, type: 'SCALAR' },
          {
            componentType: 5126,
            count: 6,
            type: 'VEC3',
            min: [-1.59, 0, -1.0],
            max: [1.59, 0.1, 1.0],
          },
          {
            componentType: 5126,
            count: 6,
            type: 'VEC3',
            min: [-0.1, 0, -0.1],
            max: [0.1, 0.2, 0.1],
          },
        ],
      }),
    );
    expect(validateGlbContract(withinV4Bounds).ok).toBe(true);

    const tooTall = buildSyntheticGlb(
      createValidBaseGltf({
        accessors: [
          {
            componentType: 5126,
            count: 12,
            type: 'VEC3',
            min: [-0.5, 0, -0.5],
            max: [0.5, 2.5, 0.5],
          },
          { componentType: 5123, count: 12, type: 'SCALAR' },
          { componentType: 5126, count: 6, type: 'VEC3', min: [-1, 0, -1], max: [1, 0.1, 1] },
          {
            componentType: 5126,
            count: 6,
            type: 'VEC3',
            min: [-0.1, 0, -0.1],
            max: [0.1, 0.2, 0.1],
          },
        ],
      }),
    );
    const tallRes = validateGlbContract(tooTall);
    expect(tallRes.ok).toBe(false);
    expect(tallRes.errors.some((err) => err.includes('height'))).toBe(true);

    const tooWide = buildSyntheticGlb(
      createValidBaseGltf({
        accessors: [
          {
            componentType: 5126,
            count: 12,
            type: 'VEC3',
            min: [-0.5, 0, -0.5],
            max: [0.5, 1.5, 0.5],
          },
          { componentType: 5123, count: 12, type: 'SCALAR' },
          {
            componentType: 5126,
            count: 6,
            type: 'VEC3',
            min: [-1.65, 0, -1.0],
            max: [1.65, 0.1, 1.0],
          },
          {
            componentType: 5126,
            count: 6,
            type: 'VEC3',
            min: [-0.1, 0, -0.1],
            max: [0.1, 0.2, 0.1],
          },
        ],
      }),
    );
    const wideRes = validateGlbContract(tooWide);
    expect(wideRes.ok).toBe(false);
    expect(wideRes.errors.some((err) => err.includes('base diameter'))).toBe(true);

    const floatingBase = buildSyntheticGlb(
      createValidBaseGltf({
        accessors: [
          {
            componentType: 5126,
            count: 12,
            type: 'VEC3',
            min: [-0.5, 0.25, -0.5],
            max: [0.5, 1.5, 0.5],
          },
          { componentType: 5123, count: 12, type: 'SCALAR' },
          { componentType: 5126, count: 6, type: 'VEC3', min: [-1, 0.25, -1], max: [1, 0.35, 1] },
          {
            componentType: 5126,
            count: 6,
            type: 'VEC3',
            min: [-0.1, 0.25, -0.1],
            max: [0.1, 0.4, 0.1],
          },
        ],
      }),
    );
    const floatRes = validateGlbContract(floatingBase);
    expect(floatRes.ok).toBe(false);
    expect(floatRes.errors.some((err) => err.includes('ground offset'))).toBe(true);
  });

  it('validates every committed .glb file under public/science-museum/ against HUMAN_STAGES contracts', () => {
    const museumDir = join(process.cwd(), 'public', 'science-museum');
    const glbFiles = collectGlbFiles(museumDir);
    const hotspotsByStageId = new Map(
      HUMAN_STAGES.map((stage) => [stage.id, stage.hotspots.map((hotspot) => hotspot.id)]),
    );

    for (const fullPath of glbFiles) {
      const rel = relative(process.cwd(), fullPath).replace(/\\/g, '/');
      const stageId = extractStageIdFromAssetFilename(rel);
      const expectedHotspotIds = stageId ? hotspotsByStageId.get(stageId) : undefined;
      const bytes = readFileSync(fullPath);

      const result = validateGlbContract(
        bytes,
        expectedHotspotIds ? { expectedHotspotIds } : undefined,
      );

      expect(result.ok, `Contract violations in ${rel}:\n${result.errors.join('\n')}`).toBe(true);
      expect(result.errors).toEqual([]);
    }
  });

  it('wires Three.js self-hosted MeshoptDecoder onto GLTFLoader via extendMuseumGltfLoader', async () => {
    const setMeshoptDecoder = vi.fn();
    extendMuseumGltfLoader({ setMeshoptDecoder });

    expect(setMeshoptDecoder).toHaveBeenCalledTimes(1);
    const decoder = setMeshoptDecoder.mock.calls[0]?.[0] as
      { supported?: boolean; ready?: Promise<void>; decodeGltfBufferAsync?: unknown } | undefined;
    expect(decoder?.supported).toBe(true);
    expect(typeof decoder?.decodeGltfBufferAsync).toBe('function');
    await expect(decoder?.ready).resolves.toBeUndefined();
  });
});
