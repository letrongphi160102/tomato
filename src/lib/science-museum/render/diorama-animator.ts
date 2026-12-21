import * as THREE from 'three';

import {
  HOTSPOT_NODE_PREFIX,
  SPECIMEN_MAIN_NODE_NAME,
} from '@/lib/science-museum/render/scene-registry';

export const ANIM_NODE_PREFIX = 'anim_';

const MAX_ANIM_DELTA_SECONDS = 0.05;
const EMISSIVE_EPSILON = 0.001;

type ProceduralMotionKind =
  | 'aquatic-swim'
  | 'aquatic-stalk'
  | 'tiktaalik-breath'
  | 'dunkleosteus-glide'
  | 'meteor-plunge'
  | 'terrestrial-breath'
  | 'jwst-orbit'
  | 'rotor-spin'
  | 'generic-anim-sway';

type EmissivePulseKind = 'campfire' | 'cave-torch' | 'meteor' | 'furnace' | 'microchip';

interface TrackedEmissiveMaterial {
  readonly material: THREE.MeshStandardMaterial;
  readonly baseIntensity: number;
}

interface TrackedTransformNode {
  readonly node: THREE.Object3D;
  readonly kind: ProceduralMotionKind;
  readonly basePos: THREE.Vector3;
  readonly baseQuat: THREE.Quaternion;
  readonly baseScale: THREE.Vector3;
  readonly localPivot: THREE.Vector3;
  readonly originalPivotInParent: THREE.Vector3;
  readonly breathFreq: number;
  readonly phaseOffset: number;
  readonly spinSpeed: number;
  spinAngle: number;
  readonly dampedByClip: boolean;
}

interface TrackedEmissiveNode {
  readonly kind: EmissivePulseKind;
  readonly materials: readonly TrackedEmissiveMaterial[];
}

export interface DioramaAnimatorHandle {
  readonly hasEmbeddedClips: boolean;
  readonly animatedNodeCount: number;
  readonly emissiveNodeCount: number;
  readonly setActivityWeight: (weight01: number) => void;
  readonly update: (dt: number, elapsed: number, reducedMotion: boolean) => void;
  readonly dispose: () => void;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

function resolveSpecimenBreathFrequency(stageId: string): number {
  switch (stageId) {
    case 'stage-03-purgatorius':
      return 2.05;
    case 'stage-04-lucy':
      return 1.55;
    case 'stage-05-habilis':
      return 1.48;
    case 'stage-06-erectus':
      return 1.38;
    case 'stage-07-neanderthal':
      return 1.28;
    case 'stage-08-sapiens-early':
      return 1.42;
    case 'stage-09-agriculture':
      return 1.35;
    case 'stage-10-industrial':
      return 1.45;
    case 'stage-11-digital':
      return 1.32;
    default:
      return 1.45;
  }
}

function resolveEmissivePulseKind(stageId: string, hotspotId: string): EmissivePulseKind | null {
  if (stageId === 'stage-03-purgatorius' && hotspotId === 'meteor') {
    return 'meteor';
  }
  if (stageId === 'stage-06-erectus' && hotspotId === 'campfire') {
    return 'campfire';
  }
  if (stageId === 'stage-08-sapiens-early' && hotspotId === 'cave_art') {
    return 'cave-torch';
  }
  if (stageId === 'stage-10-industrial' && hotspotId === 'steam_engine') {
    return 'furnace';
  }
  if (stageId === 'stage-11-digital' && hotspotId === 'microchip') {
    return 'microchip';
  }
  return null;
}

function isSpinningAnimNode(lowerName: string): boolean {
  return (
    lowerName.includes('turbine') ||
    lowerName.includes('blade') ||
    lowerName.includes('rotor') ||
    lowerName.includes('flywheel') ||
    lowerName.includes('wheel') ||
    lowerName.includes('gear')
  );
}

/**
 * Computes a node's local-space bounding box relative to `node` itself (handling both
 * world-baked meshes with `(0, 0, 0)` origin and meshes with clean local pivots).
 */
function computeLocalPivot(node: THREE.Object3D, anchorMode: 'ground' | 'center'): THREE.Vector3 {
  node.updateWorldMatrix(true, true);

  const invNodeWorld = new THREE.Matrix4().copy(node.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();
  const corner = new THREE.Vector3();
  const localBox = new THREE.Box3();

  node.traverse((descendant) => {
    if (!(descendant instanceof THREE.Mesh)) {
      return;
    }
    const geometry = descendant.geometry;
    if (!(geometry instanceof THREE.BufferGeometry)) {
      return;
    }
    if (!geometry.boundingBox) {
      geometry.computeBoundingBox();
    }
    const meshBox = geometry.boundingBox;
    if (!meshBox || meshBox.isEmpty()) {
      return;
    }

    if (descendant === node) {
      localBox.union(meshBox);
      return;
    }

    relMatrix.multiplyMatrices(invNodeWorld, descendant.matrixWorld);
    for (const x of [meshBox.min.x, meshBox.max.x] as const) {
      for (const y of [meshBox.min.y, meshBox.max.y] as const) {
        for (const z of [meshBox.min.z, meshBox.max.z] as const) {
          corner.set(x, y, z).applyMatrix4(relMatrix);
          localBox.expandByPoint(corner);
        }
      }
    }
  });

  if (localBox.isEmpty()) {
    return new THREE.Vector3(0, 0, 0);
  }

  const center = new THREE.Vector3();
  localBox.getCenter(center);

  if (anchorMode === 'ground') {
    return new THREE.Vector3(center.x, localBox.min.y, center.z);
  }

  return center;
}

function collectEmissiveMaterials(
  node: THREE.Object3D,
  seen: Set<THREE.MeshStandardMaterial>,
): TrackedEmissiveMaterial[] {
  const results: TrackedEmissiveMaterial[] = [];

  const inspectMaterial = (raw: THREE.Material) => {
    if (!(raw instanceof THREE.MeshStandardMaterial) || seen.has(raw)) {
      return;
    }
    const hasNonBlackEmissive =
      raw.emissive.r + raw.emissive.g + raw.emissive.b > EMISSIVE_EPSILON ||
      raw.emissiveMap !== null;
    if (!hasNonBlackEmissive) {
      return;
    }
    seen.add(raw);
    results.push({
      material: raw,
      baseIntensity: raw.emissiveIntensity,
    });
  };

  node.traverse((descendant) => {
    if (!(descendant instanceof THREE.Mesh)) {
      return;
    }
    const mat = descendant.material;
    if (Array.isArray(mat)) {
      for (const item of mat) {
        if (item instanceof THREE.Material) {
          inspectMaterial(item);
        }
      }
    } else if (mat instanceof THREE.Material) {
      inspectMaterial(mat);
    }
  });

  return results;
}

function collectClipTargetNames(animations: readonly THREE.AnimationClip[]): ReadonlySet<string> {
  const names = new Set<string>();
  for (const clip of animations) {
    for (const track of clip.tracks) {
      const dotIndex = track.name.indexOf('.');
      const targetName = dotIndex > 0 ? track.name.slice(0, dotIndex) : track.name;
      if (targetName) {
        names.add(targetName);
      }
    }
  }
  return names;
}

function hasDescendantClipTarget(node: THREE.Object3D, clipTargets: ReadonlySet<string>): boolean {
  if (clipTargets.size === 0) {
    return false;
  }
  let matched = false;
  node.traverse((descendant) => {
    if (!matched && descendant !== node && clipTargets.has(descendant.name)) {
      matched = true;
    }
  });
  return matched;
}

/**
 * Pure TypeScript diorama life engine combining embedded glTF `THREE.AnimationMixer` playback
 * with subtle, mathematically pivot-compensated procedural idle life (`0` allocations in `update`).
 *
 * - Plays all embedded glTF `AnimationClip`s smoothly with `THREE.LoopRepeat` and scales their
 *   effective weight by `setActivityWeight(0..1)` so life awakens alongside Strata-Weave Act 3.
 * - Keeps standing specimens (`stage-03`–`stage-11`) strictly grounded at their local `minY`
 *   pivot (`0.000mm` vertical foot lift) during organic breathing and subtle living yaw.
 * - Immediately restores bit-exact base transforms & emissive intensities when `reducedMotion`
 *   is enabled or `dispose()` is invoked.
 */
export function createDioramaAnimator(
  root: THREE.Object3D,
  animations: readonly THREE.AnimationClip[],
  stageId: string,
): DioramaAnimatorHandle {
  root.updateWorldMatrix(true, true);

  const validClips = animations.filter(
    (clip): clip is THREE.AnimationClip => Boolean(clip) && clip.tracks.length > 0,
  );
  const clipTargetNames = collectClipTargetNames(validClips);

  let mixer: THREE.AnimationMixer | null = null;
  const actions: THREE.AnimationAction[] = [];

  if (validClips.length > 0) {
    mixer = new THREE.AnimationMixer(root);
    for (const clip of validClips) {
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Number.POSITIVE_INFINITY);
      action.enabled = true;
      action.setEffectiveWeight(1);
      action.play();
      actions.push(action);
    }
  }

  const trackedNodes: TrackedTransformNode[] = [];
  const trackedEmissives: TrackedEmissiveNode[] = [];
  const seenTransformNodes = new Set<THREE.Object3D>();
  const seenEmissiveMaterials = new Set<THREE.MeshStandardMaterial>();

  const registerTransformNode = (
    node: THREE.Object3D,
    kind: ProceduralMotionKind,
    anchorMode: 'ground' | 'center',
    phaseOffset: number,
  ) => {
    if (seenTransformNodes.has(node)) {
      return;
    }
    // If an embedded glTF clip directly keyframes this exact node, defer to the clip.
    if (clipTargetNames.has(node.name)) {
      return;
    }
    seenTransformNodes.add(node);

    const basePos = node.position.clone();
    const baseQuat = node.quaternion.clone();
    const baseScale = node.scale.clone();
    // For spinning rotors (e.g. asymmetric 3-blade `anim_turbine_blades`), prefer the authored
    // local origin `(0, 0, 0)` whenever the node carries an explicit hub offset so bounding-box
    // asymmetry never introduces eccentric rotor wobble; world-baked zero-origin meshes still
    // fall back to `computeLocalPivot(node, 'center')`.
    const localPivot =
      kind === 'rotor-spin' && basePos.lengthSq() > 1e-6
        ? new THREE.Vector3(0, 0, 0)
        : computeLocalPivot(node, anchorMode);
    const originalPivotInParent = localPivot.clone().multiply(baseScale).applyQuaternion(baseQuat);

    trackedNodes.push({
      node,
      kind,
      basePos,
      baseQuat,
      baseScale,
      localPivot,
      originalPivotInParent,
      breathFreq: resolveSpecimenBreathFrequency(stageId),
      phaseOffset,
      spinSpeed: kind === 'rotor-spin' ? 1.35 : 0,
      spinAngle: 0,
      dampedByClip: hasDescendantClipTarget(node, clipTargetNames),
    });
  };

  let animNodeCounter = 0;

  root.traverse((node) => {
    const name = node.name;
    if (!name) {
      return;
    }

    if (name === SPECIMEN_MAIN_NODE_NAME) {
      if (stageId === 'stage-01-pikaia') {
        registerTransformNode(node, 'aquatic-swim', 'center', 0);
      } else if (stageId === 'stage-02-tiktaalik') {
        registerTransformNode(node, 'tiktaalik-breath', 'ground', 0);
      } else {
        registerTransformNode(node, 'terrestrial-breath', 'ground', 0);
      }
      return;
    }

    if (name.startsWith(HOTSPOT_NODE_PREFIX)) {
      const hotspotId = name.slice(HOTSPOT_NODE_PREFIX.length);

      if (stageId === 'stage-01-pikaia' && hotspotId === 'anomalocaris') {
        registerTransformNode(node, 'aquatic-stalk', 'center', 1.1);
      } else if (stageId === 'stage-02-tiktaalik' && hotspotId === 'dunkleosteus') {
        registerTransformNode(node, 'dunkleosteus-glide', 'center', 0.65);
      } else if (stageId === 'stage-03-purgatorius' && hotspotId === 'meteor') {
        registerTransformNode(node, 'meteor-plunge', 'center', 0.35);
      } else if (stageId === 'stage-11-digital' && hotspotId === 'rocket_telescope') {
        registerTransformNode(node, 'jwst-orbit', 'center', 0.4);
      }

      const emissiveKind = resolveEmissivePulseKind(stageId, hotspotId);
      if (emissiveKind !== null) {
        const materials = collectEmissiveMaterials(node, seenEmissiveMaterials);
        if (materials.length > 0) {
          trackedEmissives.push({ kind: emissiveKind, materials });
        }
      }
      return;
    }

    const lowerName = name.toLowerCase();
    if (lowerName.startsWith(ANIM_NODE_PREFIX)) {
      animNodeCounter += 1;
      const kind: ProceduralMotionKind = isSpinningAnimNode(lowerName)
        ? 'rotor-spin'
        : 'generic-anim-sway';
      registerTransformNode(node, kind, 'center', animNodeCounter * 0.9);
    }
  });

  // Reusable scratch objects (zero heap allocations during `update`)
  const scratchScale = new THREE.Vector3();
  const scratchEuler = new THREE.Euler(0, 0, 0, 'XYZ');
  const scratchDeltaQuat = new THREE.Quaternion();
  const scratchQuat = new THREE.Quaternion();
  const scratchTransformedPivot = new THREE.Vector3();

  let activityWeight = 1;
  let restoredForReducedMotion = false;
  let disposed = false;

  const restoreAllBaseState = () => {
    for (let i = 0; i < trackedNodes.length; i += 1) {
      const entry = trackedNodes[i]!;
      entry.node.position.copy(entry.basePos);
      entry.node.quaternion.copy(entry.baseQuat);
      entry.node.scale.copy(entry.baseScale);
    }
    for (let i = 0; i < trackedEmissives.length; i += 1) {
      const group = trackedEmissives[i]!;
      for (let j = 0; j < group.materials.length; j += 1) {
        const item = group.materials[j]!;
        item.material.emissiveIntensity = item.baseIntensity;
      }
    }
  };

  const applyPivotTransform = (
    entry: TrackedTransformNode,
    dx: number,
    dy: number,
    dz: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number,
  ) => {
    scratchScale.set(entry.baseScale.x * sx, entry.baseScale.y * sy, entry.baseScale.z * sz);
    scratchEuler.set(rx, ry, rz, 'XYZ');
    scratchDeltaQuat.setFromEuler(scratchEuler);
    scratchQuat.copy(entry.baseQuat).multiply(scratchDeltaQuat);

    scratchTransformedPivot
      .copy(entry.localPivot)
      .multiply(scratchScale)
      .applyQuaternion(scratchQuat);

    entry.node.scale.copy(scratchScale);
    entry.node.quaternion.copy(scratchQuat);
    entry.node.position
      .copy(entry.basePos)
      .add(entry.originalPivotInParent)
      .sub(scratchTransformedPivot);

    entry.node.position.x += dx;
    entry.node.position.y += dy;
    entry.node.position.z += dz;
  };

  const setActivityWeight = (weight01: number) => {
    if (disposed) {
      return;
    }
    activityWeight = clamp01(weight01);
    for (let i = 0; i < actions.length; i += 1) {
      actions[i]!.setEffectiveWeight(activityWeight);
    }
  };

  const update = (dt: number, elapsed: number, reducedMotion: boolean) => {
    if (disposed) {
      return;
    }

    if (reducedMotion) {
      if (!restoredForReducedMotion) {
        if (mixer) {
          for (let i = 0; i < actions.length; i += 1) {
            actions[i]!.paused = true;
          }
          mixer.setTime(0);
        }
        restoreAllBaseState();
        restoredForReducedMotion = true;
      }
      return;
    }

    if (restoredForReducedMotion) {
      if (mixer) {
        for (let i = 0; i < actions.length; i += 1) {
          actions[i]!.paused = false;
        }
      }
      restoredForReducedMotion = false;
    }

    const safeDt = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, MAX_ANIM_DELTA_SECONDS));
    const safeElapsed = Number.isFinite(elapsed) ? elapsed : 0;

    if (mixer && activityWeight > 0.0001) {
      mixer.update(safeDt);
    }

    if (activityWeight <= 0.0001) {
      restoreAllBaseState();
      return;
    }

    for (let i = 0; i < trackedNodes.length; i += 1) {
      const entry = trackedNodes[i]!;
      const w = entry.dampedByClip ? activityWeight * 0.35 : activityWeight;
      const t = safeElapsed;
      const p = entry.phaseOffset;

      switch (entry.kind) {
        case 'aquatic-swim': {
          const dy = Math.sin(t * 1.45 + p) * 0.025 * w;
          const dx = Math.cos(t * 0.85 + p) * 0.011 * w;
          const ry = Math.sin(t * 1.85 + p) * 0.048 * w;
          const rz = Math.cos(t * 1.45 + p) * 0.032 * w;
          applyPivotTransform(entry, dx, dy, 0, 0, ry, rz, 1, 1, 1);
          break;
        }
        case 'aquatic-stalk': {
          const dy = Math.sin(t * 1.18 + p) * 0.022 * w;
          const rx = Math.cos(t * 1.18 + p) * 0.026 * w;
          const ry = Math.sin(t * 1.52 + p * 0.7) * 0.052 * w;
          applyPivotTransform(entry, 0, dy, 0, rx, ry, 0, 1, 1, 1);
          break;
        }
        case 'tiktaalik-breath': {
          // Grounded pectoral fins: only vertical breath scale + gentle yaw keep minY locked
          const breath = Math.sin(t * 1.75 + p) * 0.011 * w;
          const sy = 1 + breath;
          const sxz = 1 - breath * 0.25;
          const ry = Math.sin(t * 0.72 + p) * 0.02 * w;
          applyPivotTransform(entry, 0, 0, 0, 0, ry, 0, sxz, sy, sxz);
          break;
        }
        case 'dunkleosteus-glide': {
          const dy = Math.sin(t * 1.08 + p) * 0.02 * w;
          const dz = Math.sin(t * 0.74 + p) * 0.016 * w;
          const ry = Math.sin(t * 1.24 + p) * 0.046 * w;
          const rz = Math.cos(t * 1.08 + p) * 0.022 * w;
          applyPivotTransform(entry, 0, dy, dz, 0, ry, rz, 1, 1, 1);
          break;
        }
        case 'meteor-plunge': {
          // Subtle high-frequency atmospheric-entry tremor + dramatic slow roll while keeping pin clickable
          const dx = (Math.sin(t * 14.5 + p) * 0.0045 + Math.cos(t * 23.0) * 0.002) * w;
          const dy = (Math.cos(t * 17.2 + p) * 0.0045 + Math.sin(t * 9.6) * 0.004) * w;
          const dz = Math.sin(t * 15.8 + p) * 0.0035 * w;
          const rx = Math.sin(t * 0.82 + p) * 0.055 * w;
          const ry = Math.cos(t * 0.64 + p) * 0.075 * w;
          const rz = Math.sin(t * 1.18 + p) * 0.045 * w;
          applyPivotTransform(entry, dx, dy, dz, rx, ry, rz, 1, 1, 1);
          break;
        }
        case 'terrestrial-breath': {
          // Strictly grounded breathing around local minY: zero rx/rz guarantees 0.000mm foot lift
          const breath = Math.sin(t * entry.breathFreq + p) * 0.008 * w;
          const sy = 1 + breath;
          const sxz = 1 - breath * 0.22;
          const ry = Math.sin(t * 0.44 + 0.5 + p) * 0.022 * w;
          applyPivotTransform(entry, 0, 0, 0, 0, ry, 0, sxz, sy, sxz);
          break;
        }
        case 'jwst-orbit': {
          const dy = Math.sin(t * 0.85 + p) * 0.035 * w;
          const rx = Math.sin(t * 0.42 + p) * 0.022 * w;
          const ry = Math.sin(t * 0.34 + p) * 0.075 * w;
          const rz = Math.cos(t * 0.48 + p) * 0.034 * w;
          applyPivotTransform(entry, 0, dy, 0, rx, ry, rz, 1, 1, 1);
          break;
        }
        case 'rotor-spin': {
          entry.spinAngle = (entry.spinAngle + safeDt * entry.spinSpeed * w) % (Math.PI * 2);
          applyPivotTransform(entry, 0, 0, 0, 0, 0, entry.spinAngle, 1, 1, 1);
          break;
        }
        case 'generic-anim-sway': {
          const ry = Math.sin(t * 1.05 + p) * 0.036 * w;
          applyPivotTransform(entry, 0, 0, 0, 0, ry, 0, 1, 1, 1);
          break;
        }
      }
    }

    for (let i = 0; i < trackedEmissives.length; i += 1) {
      const group = trackedEmissives[i]!;
      let multiplier = 1;

      switch (group.kind) {
        case 'campfire':
          multiplier =
            1 +
            (0.16 * Math.sin(safeElapsed * 7.3) + 0.1 * Math.sin(safeElapsed * 13.1 + 1.4)) *
              activityWeight;
          break;
        case 'cave-torch':
          multiplier =
            1 +
            (0.13 * Math.sin(safeElapsed * 6.8) + 0.08 * Math.sin(safeElapsed * 12.4 + 0.8)) *
              activityWeight;
          break;
        case 'meteor':
          multiplier =
            1 +
            (0.17 * Math.sin(safeElapsed * 2.4) + 0.08 * Math.sin(safeElapsed * 5.3)) *
              activityWeight;
          break;
        case 'furnace':
          multiplier =
            1 +
            (0.14 * Math.sin(safeElapsed * 4.9) + 0.07 * Math.sin(safeElapsed * 9.7)) *
              activityWeight;
          break;
        case 'microchip':
          multiplier = 1 + 0.22 * (0.5 + 0.5 * Math.sin(safeElapsed * 2.8)) * activityWeight;
          break;
      }

      for (let j = 0; j < group.materials.length; j += 1) {
        const item = group.materials[j]!;
        item.material.emissiveIntensity = Math.max(0, item.baseIntensity * multiplier);
      }
    }
  };

  const dispose = () => {
    if (disposed) {
      return;
    }
    disposed = true;

    if (mixer) {
      mixer.stopAllAction();
      for (let i = 0; i < validClips.length; i += 1) {
        mixer.uncacheClip(validClips[i]!);
      }
      mixer.uncacheRoot(root);
      mixer = null;
    }
    actions.length = 0;

    restoreAllBaseState();
    trackedNodes.length = 0;
    trackedEmissives.length = 0;
    seenTransformNodes.clear();
    seenEmissiveMaterials.clear();
  };

  return {
    hasEmbeddedClips: validClips.length > 0,
    animatedNodeCount: trackedNodes.length,
    emissiveNodeCount: trackedEmissives.length,
    setActivityWeight,
    update,
    dispose,
  };
}
