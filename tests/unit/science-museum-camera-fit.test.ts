import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import {
  parseGlbHeaderAndJson,
  type GltfJsonDocument,
  type GltfNodeJson,
} from '@/lib/science-museum/assets/glb-contract';
import {
  computeStagePose,
  MOBILE_LANDSCAPE_TARGET_X_SHIFT,
  MOBILE_PORTRAIT_DISTANCE_FACTOR,
  MOBILE_PORTRAIT_FOV,
  MOBILE_PORTRAIT_TARGET_Y_SHIFT,
  TABLET_Z_PULLBACK_FACTOR,
} from '@/lib/science-museum/camera/camera-fit';
import { HUMAN_STAGES } from '@/lib/science-museum/exhibits/human/stages';
import type { CameraPose, StageDefinition, Vec3 } from '@/lib/science-museum/types';

function distanceBetween(a: Vec3, b: Vec3): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.hypot(dx, dy, dz);
}

describe('Science Museum — Responsive Camera Pose Calculator (computeStagePose)', () => {
  const firstStage = HUMAN_STAGES[0];
  if (!firstStage) {
    throw new Error('Expected HUMAN_STAGES[0] to exist');
  }

  it('returns the unadjusted desktop idle, inspect, and hotspot poses on desktop', () => {
    const desktopProfile = { kind: 'desktop', orientation: 'landscape' } as const;

    const idle = computeStagePose(firstStage, desktopProfile, 'idle');
    expect(idle).toEqual({
      position: firstStage.camera.desktopIdle.position,
      target: firstStage.camera.desktopIdle.target,
      fov: firstStage.camera.desktopIdle.fov,
    });

    const inspect = computeStagePose(firstStage, desktopProfile, 'inspect');
    expect(inspect).toEqual({
      position: firstStage.camera.desktopInspect.position,
      target: firstStage.camera.desktopInspect.target,
      fov: firstStage.camera.desktopInspect.fov,
    });

    const firstHotspot = firstStage.hotspots[0];
    if (!firstHotspot) {
      throw new Error('Expected first stage to have at least one hotspot');
    }

    const hotspotPose = computeStagePose(firstStage, desktopProfile, 'hotspot', firstHotspot.id);
    expect(hotspotPose).toEqual({
      position: firstHotspot.focusCamera.position,
      target: firstHotspot.focusCamera.target,
      fov: firstHotspot.focusCamera.fov,
    });

    // Unknown hotspot ID cleanly falls back to desktopIdle
    const fallbackPose = computeStagePose(firstStage, desktopProfile, 'hotspot', 'unknown_hotspot');
    expect(fallbackPose).toEqual(idle);
  });

  it('pulls camera z back by 1.14x on tablet viewports', () => {
    const tabletProfile = { kind: 'tablet', orientation: 'portrait' } as const;
    const desktop = computeStagePose(
      firstStage,
      { kind: 'desktop', orientation: 'landscape' },
      'idle',
    );
    const tablet = computeStagePose(firstStage, tabletProfile, 'idle');

    const expectedZ =
      desktop.target[2] + (desktop.position[2] - desktop.target[2]) * TABLET_Z_PULLBACK_FACTOR;

    expect(tablet.position[0]).toBeCloseTo(desktop.position[0], 6);
    expect(tablet.position[1]).toBeCloseTo(desktop.position[1], 6);
    expect(tablet.position[2]).toBeCloseTo(expectedZ, 6);
    expect(tablet.position[2]).toBeGreaterThan(desktop.position[2]);
    expect(tablet.target).toEqual(desktop.target);
    expect(tablet.fov).toBe(desktop.fov);
  });

  it('elevates the exhibit into the upper 58% safe zone with 1.35x distance and fov=50 on mobile portrait when no explicit mobile override exists', () => {
    const mobilePortrait = { kind: 'mobile', orientation: 'portrait' } as const;
    const stageWithoutMobileOverrides: StageDefinition = {
      ...firstStage,
      camera: {
        desktopIdle: firstStage.camera.desktopIdle,
        desktopInspect: firstStage.camera.desktopInspect,
      },
    };
    const desktop = computeStagePose(
      stageWithoutMobileOverrides,
      { kind: 'desktop', orientation: 'landscape' },
      'idle',
    );
    const derived = computeStagePose(stageWithoutMobileOverrides, mobilePortrait, 'idle');

    expect(derived.target[1]).toBeCloseTo(desktop.target[1] + MOBILE_PORTRAIT_TARGET_Y_SHIFT, 6);
    expect(derived.target[1]).toBeLessThan(desktop.target[1]);
    expect(derived.fov).toBe(MOBILE_PORTRAIT_FOV);

    const desktopDist = distanceBetween(desktop.position, desktop.target);
    const mobileDist = distanceBetween(derived.position, derived.target);
    expect(mobileDist).toBeCloseTo(desktopDist * MOBILE_PORTRAIT_DISTANCE_FACTOR, 5);
  });

  it('prefers explicit mobileIdle, mobileInspect, and focusCameraMobile overrides when defined', () => {
    const customStage: StageDefinition = {
      ...firstStage,
      camera: {
        ...firstStage.camera,
        mobileIdle: { position: [0, 1.3, 4.9], target: [0, 0.2, 0], fov: 52 },
        mobileInspect: { position: [0.1, 1.0, 3.1], target: [0.05, 0.3, 0], fov: 46 },
      },
      hotspots: firstStage.hotspots.map((hotspot, index) =>
        index === 0
          ? {
              ...hotspot,
              focusCameraMobile: { position: [-1.4, 0.9, 2.2], target: [-0.6, 0.2, 0.3], fov: 48 },
            }
          : hotspot,
      ),
    };

    const mobilePortrait = { kind: 'mobile', orientation: 'portrait' } as const;

    expect(computeStagePose(customStage, mobilePortrait, 'idle')).toEqual({
      position: [0, 1.3, 4.9],
      target: [0, 0.2, 0],
      fov: 52,
    });
    expect(computeStagePose(customStage, mobilePortrait, 'inspect')).toEqual({
      position: [0.1, 1.0, 3.1],
      target: [0.05, 0.3, 0],
      fov: 46,
    });
    expect(
      computeStagePose(customStage, mobilePortrait, 'hotspot', customStage.hotspots[0]?.id),
    ).toEqual({
      position: [-1.4, 0.9, 2.2],
      target: [-0.6, 0.2, 0.3],
      fov: 48,
    });
  });

  it('shifts target[0] right on mobile landscape so the diorama frames cleanly in the left 60%', () => {
    const mobileLandscape = { kind: 'mobile', orientation: 'landscape' } as const;
    const desktop = computeStagePose(
      firstStage,
      { kind: 'desktop', orientation: 'landscape' },
      'idle',
    );
    const landscape = computeStagePose(firstStage, mobileLandscape, 'idle');

    expect(landscape.target[0]).toBeCloseTo(desktop.target[0] + MOBILE_LANDSCAPE_TARGET_X_SHIFT, 6);
    expect(landscape.target[0]).toBeGreaterThan(desktop.target[0]);
    expect(landscape.target[1]).toBeCloseTo(desktop.target[1], 6);
    expect(distanceBetween(landscape.position, landscape.target)).toBeGreaterThan(
      distanceBetween(desktop.position, desktop.target),
    );
  });
});

function buildNodeMatrix(node: GltfNodeJson): THREE.Matrix4 {
  const mat = new THREE.Matrix4();
  if (Array.isArray(node.matrix) && node.matrix.length === 16) {
    mat.fromArray(node.matrix);
    return mat;
  }
  const translation = new THREE.Vector3(
    node.translation?.[0] ?? 0,
    node.translation?.[1] ?? 0,
    node.translation?.[2] ?? 0,
  );
  const rotation = new THREE.Quaternion(
    node.rotation?.[0] ?? 0,
    node.rotation?.[1] ?? 0,
    node.rotation?.[2] ?? 0,
    node.rotation?.[3] ?? 1,
  );
  const scale = new THREE.Vector3(node.scale?.[0] ?? 1, node.scale?.[1] ?? 1, node.scale?.[2] ?? 1);
  return mat.compose(translation, rotation, scale);
}

function dequantizeAccessorComponent(
  raw: number,
  componentType: number | undefined,
  normalized: boolean | undefined,
): number {
  if (!normalized) {
    return raw;
  }
  switch (componentType) {
    case 5120: // BYTE
      return Math.max(raw / 127, -1);
    case 5121: // UNSIGNED_BYTE
      return raw / 255;
    case 5122: // SHORT
      return Math.max(raw / 32767, -1);
    case 5123: // UNSIGNED_SHORT
      return raw / 65535;
    default:
      return raw;
  }
}

function extractGlbNodeBoxes(gltf: GltfJsonDocument): Map<string, THREE.Box3> {
  const nodes = gltf.nodes ?? [];
  const meshes = gltf.meshes ?? [];
  const accessors = gltf.accessors ?? [];
  const boxes = new Map<string, THREE.Box3>();

  const walk = (nodeIndex: number, parentWorld: THREE.Matrix4, activeBucket: string | null) => {
    const node = nodes[nodeIndex];
    if (!node) {
      return;
    }
    const world = new THREE.Matrix4().multiplyMatrices(parentWorld, buildNodeMatrix(node));
    const nodeName = node.name ?? '';
    const nextBucket =
      nodeName === 'specimen_main' ||
      nodeName === 'habitat_ground' ||
      nodeName.startsWith('hotspot_')
        ? nodeName
        : activeBucket;

    if (typeof node.mesh === 'number' && nextBucket) {
      let box = boxes.get(nextBucket);
      if (!box) {
        box = new THREE.Box3();
        boxes.set(nextBucket, box);
      }
      const mesh = meshes[node.mesh];
      for (const primitive of mesh?.primitives ?? []) {
        const posIdx = primitive.attributes?.POSITION;
        const posAccessor = typeof posIdx === 'number' ? accessors[posIdx] : undefined;
        if (
          posAccessor &&
          Array.isArray(posAccessor.min) &&
          posAccessor.min.length >= 3 &&
          Array.isArray(posAccessor.max) &&
          posAccessor.max.length >= 3
        ) {
          const minX = dequantizeAccessorComponent(
            posAccessor.min[0]!,
            posAccessor.componentType,
            posAccessor.normalized,
          );
          const minY = dequantizeAccessorComponent(
            posAccessor.min[1]!,
            posAccessor.componentType,
            posAccessor.normalized,
          );
          const minZ = dequantizeAccessorComponent(
            posAccessor.min[2]!,
            posAccessor.componentType,
            posAccessor.normalized,
          );
          const maxX = dequantizeAccessorComponent(
            posAccessor.max[0]!,
            posAccessor.componentType,
            posAccessor.normalized,
          );
          const maxY = dequantizeAccessorComponent(
            posAccessor.max[1]!,
            posAccessor.componentType,
            posAccessor.normalized,
          );
          const maxZ = dequantizeAccessorComponent(
            posAccessor.max[2]!,
            posAccessor.componentType,
            posAccessor.normalized,
          );
          for (const x of [minX, maxX]) {
            for (const y of [minY, maxY]) {
              for (const z of [minZ, maxZ]) {
                box.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(world));
              }
            }
          }
        }
      }
    }

    for (const childIdx of node.children ?? []) {
      walk(childIdx, world, nextBucket);
    }
  };

  const activeScene = gltf.scenes?.[gltf.scene ?? 0];
  for (const rootIdx of activeScene?.nodes ?? []) {
    walk(rootIdx, new THREE.Matrix4(), null);
  }
  return boxes;
}

function projectBoxToViewport(
  box: THREE.Box3,
  pose: CameraPose,
  width: number,
  height: number,
): {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  readonly clipped: boolean;
} {
  const camera = new THREE.PerspectiveCamera(pose.fov ?? 40, width / height, 0.1, 160);
  camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
  camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  let x0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  let clipped = false;

  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        const projected = new THREE.Vector3(x, y, z).project(camera);
        if (projected.z < -1 || projected.z > 1) {
          clipped = true;
        }
        const px = (projected.x + 1) * 0.5 * width;
        const py = (1 - projected.y) * 0.5 * height;
        x0 = Math.min(x0, px);
        x1 = Math.max(x1, px);
        y0 = Math.min(y0, py);
        y1 = Math.max(y1, py);
      }
    }
  }

  return { x0, x1, y0, y1, clipped };
}

describe('Science Museum MS-09 — Live 11-Diorama & 34-Hotspot Safe-Zone Camera Framing', () => {
  it('frames every specimen_main and all 34 hotspot_* nodes inside unobstructed Desktop and Mobile HUD safe zones with zero clipping', () => {
    const desktopProfile = { kind: 'desktop', orientation: 'landscape' } as const;
    const mobilePortrait = { kind: 'mobile', orientation: 'portrait' } as const;
    const mobileLandscape = { kind: 'mobile', orientation: 'landscape' } as const;

    for (const stage of HUMAN_STAGES) {
      expect(stage.modelPath, `Expected live GLB path for ${stage.id}`).not.toBeNull();
      const glbPath = join(process.cwd(), 'public', stage.modelPath!.replace(/^\//, ''));
      const gltf = parseGlbHeaderAndJson(new Uint8Array(readFileSync(glbPath)));
      const boxes = extractGlbNodeBoxes(gltf);

      const specimenBox = boxes.get('specimen_main');
      expect(specimenBox, `Missing specimen_main box for ${stage.id}`).toBeDefined();
      if (!specimenBox) {
        continue;
      }

      // Desktop Idle (1440x900 & 1280x720)
      const idlePose = computeStagePose(stage, desktopProfile, 'idle');
      const d1440Idle = projectBoxToViewport(specimenBox, idlePose, 1440, 900);
      expect(d1440Idle.clipped, `${stage.id} D1440 idle clipped`).toBe(false);
      expect(d1440Idle.x0, `${stage.id} D1440 idle left`).toBeGreaterThanOrEqual(80);
      expect(d1440Idle.x1, `${stage.id} D1440 idle right`).toBeLessThanOrEqual(1340);
      expect(d1440Idle.y0, `${stage.id} D1440 idle top`).toBeGreaterThanOrEqual(84);
      expect(d1440Idle.y1, `${stage.id} D1440 idle bottom`).toBeLessThanOrEqual(830);

      // Desktop Inspect (Dossier panel occupies right min(520px, 42vw) -> 920px clear at 1440, 742px at 1280)
      const inspectPose = computeStagePose(stage, desktopProfile, 'inspect');
      const d1440Insp = projectBoxToViewport(specimenBox, inspectPose, 1440, 900);
      const d1280Insp = projectBoxToViewport(specimenBox, inspectPose, 1280, 720);
      expect(d1440Insp.clipped, `${stage.id} D1440 inspect clipped`).toBe(false);
      expect(d1440Insp.x0, `${stage.id} D1440 inspect left`).toBeGreaterThanOrEqual(36);
      expect(d1440Insp.x1, `${stage.id} D1440 inspect overlaps Dossier`).toBeLessThanOrEqual(905);
      expect(d1440Insp.y0, `${stage.id} D1440 inspect top`).toBeGreaterThanOrEqual(80);
      expect(d1440Insp.y1, `${stage.id} D1440 inspect bottom`).toBeLessThanOrEqual(845);

      expect(d1280Insp.clipped, `${stage.id} D1280 inspect clipped`).toBe(false);
      expect(d1280Insp.x0, `${stage.id} D1280 inspect left`).toBeGreaterThanOrEqual(24);
      expect(d1280Insp.x1, `${stage.id} D1280 inspect overlaps Dossier`).toBeLessThanOrEqual(734);
      expect(d1280Insp.y0, `${stage.id} D1280 inspect top`).toBeGreaterThanOrEqual(70);
      expect(d1280Insp.y1, `${stage.id} D1280 inspect bottom`).toBeLessThanOrEqual(675);

      // Mobile Portrait Idle (390x844: upper 58% safe zone <= 488px above MobileStageBar)
      const mobileIdlePose = computeStagePose(stage, mobilePortrait, 'idle');
      const mPortIdle = projectBoxToViewport(specimenBox, mobileIdlePose, 390, 844);
      expect(mPortIdle.clipped, `${stage.id} M390 idle clipped`).toBe(false);
      expect(mPortIdle.x0, `${stage.id} M390 idle left`).toBeGreaterThanOrEqual(12);
      expect(mPortIdle.x1, `${stage.id} M390 idle right`).toBeLessThanOrEqual(378);
      expect(mPortIdle.y0, `${stage.id} M390 idle top`).toBeGreaterThanOrEqual(70);
      expect(mPortIdle.y1, `${stage.id} M390 idle overlaps MobileStageBar`).toBeLessThanOrEqual(
        485,
      );

      // Mobile Landscape Idle (844x390: left 60% safe zone <= 506px)
      const mobileLandPose = computeStagePose(stage, mobileLandscape, 'idle');
      const mLandIdle = projectBoxToViewport(specimenBox, mobileLandPose, 844, 390);
      expect(mLandIdle.clipped, `${stage.id} M844 landscape clipped`).toBe(false);
      expect(mLandIdle.x0, `${stage.id} M844 landscape left`).toBeGreaterThanOrEqual(12);
      expect(mLandIdle.x1, `${stage.id} M844 landscape overlaps right HUD`).toBeLessThanOrEqual(
        506,
      );

      // All 34 Hotspots (Desktop HotspotCard right 340+28px; Mobile 45dvh BottomSheet)
      for (const hotspot of stage.hotspots) {
        const hotspotBox = boxes.get(`hotspot_${hotspot.id}`);
        expect(hotspotBox, `Missing hotspot_${hotspot.id} box in ${stage.id}`).toBeDefined();
        if (!hotspotBox) {
          continue;
        }

        const hsDesktopPose = computeStagePose(stage, desktopProfile, 'hotspot', hotspot.id);
        const hs1440 = projectBoxToViewport(hotspotBox, hsDesktopPose, 1440, 900);
        const hs1280 = projectBoxToViewport(hotspotBox, hsDesktopPose, 1280, 720);

        expect(hs1440.clipped, `${stage.id}/${hotspot.id} D1440 clipped`).toBe(false);
        expect(hs1440.x0, `${stage.id}/${hotspot.id} D1440 left`).toBeGreaterThanOrEqual(32);
        expect(
          hs1440.x1,
          `${stage.id}/${hotspot.id} D1440 overlaps HotspotCard`,
        ).toBeLessThanOrEqual(1045);
        expect(hs1440.y0, `${stage.id}/${hotspot.id} D1440 top`).toBeGreaterThanOrEqual(80);
        expect(hs1440.y1, `${stage.id}/${hotspot.id} D1440 bottom`).toBeLessThanOrEqual(845);

        expect(hs1280.clipped, `${stage.id}/${hotspot.id} D1280 clipped`).toBe(false);
        expect(hs1280.x0, `${stage.id}/${hotspot.id} D1280 left`).toBeGreaterThanOrEqual(24);
        expect(
          hs1280.x1,
          `${stage.id}/${hotspot.id} D1280 overlaps HotspotCard`,
        ).toBeLessThanOrEqual(896);
        expect(hs1280.y0, `${stage.id}/${hotspot.id} D1280 top`).toBeGreaterThanOrEqual(68);
        expect(hs1280.y1, `${stage.id}/${hotspot.id} D1280 bottom`).toBeLessThanOrEqual(676);

        const hsMobilePose = computeStagePose(stage, mobilePortrait, 'hotspot', hotspot.id);
        const hsMob = projectBoxToViewport(hotspotBox, hsMobilePose, 390, 844);
        expect(hsMob.clipped, `${stage.id}/${hotspot.id} M390 clipped`).toBe(false);
        expect(hsMob.x0, `${stage.id}/${hotspot.id} M390 left`).toBeGreaterThanOrEqual(12);
        expect(hsMob.x1, `${stage.id}/${hotspot.id} M390 right`).toBeLessThanOrEqual(378);
        expect(hsMob.y0, `${stage.id}/${hotspot.id} M390 top`).toBeGreaterThanOrEqual(68);
        expect(
          hsMob.y1,
          `${stage.id}/${hotspot.id} M390 overlaps Hotspot BottomSheet`,
        ).toBeLessThanOrEqual(460);
      }
    }
  });
});
