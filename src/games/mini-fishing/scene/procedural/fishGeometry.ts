import * as THREE from 'three';

import type { FishPreset } from '@/games/mini-fishing/config/species';

export interface FishAnatomyAnchors {
  readonly tailJoinY: number;
  readonly eyePos: readonly [number, number, number];
  readonly eyeRadius: number;
  readonly pectoralPos: readonly [number, number, number];
  readonly barbelMouthPos: readonly [number, number, number];
}

export interface BuiltFishGeometries {
  readonly body: THREE.BufferGeometry;
  readonly tail: THREE.BufferGeometry;
  readonly dorsal: THREE.BufferGeometry;
  readonly anal: THREE.BufferGeometry | null;
  readonly pectoral: THREE.BufferGeometry;
  readonly pelvic: THREE.BufferGeometry | null;
  readonly barbels: THREE.BufferGeometry[];
  readonly anchors: FishAnatomyAnchors;
  readonly dispose: () => void;
}

interface LoftRing {
  /** Longitudinal position from snout `0` down to tail peduncle (negative Y). */
  readonly y: number;
  /** Dorsal edge magnitude (extends in `-X`, positive number). */
  readonly dorsal: number;
  /** Ventral belly edge magnitude (extends in `+X`, positive number). */
  readonly ventral: number;
  /** Half lateral thickness (extends in `±Z`, positive number). */
  readonly widthZ: number;
}

/**
 * Builds a closed, smooth, GUARANTEED outward-facing lofted 3D fish body geometry from longitudinal
 * cross-section rings ordered from tail (`i = 0`) up to snout (`i = rings.length - 1`).
 *
 * UV layout matches `createFishSkinTexture`:
 * - `u = seg / radialSegments` around `phi ∈ [0, 2π]` (`x = sin(phi)`, `z = cos(phi)`)
 *   - `phi = 0` (`u = 0`) -> `+Z` flank
 *   - `phi = π/2` (`u = 0.25`) -> `+X` ventral belly
 *   - `phi = π` (`u = 0.5`) -> `-Z` flank
 *   - `phi = 3π/2` (`u = 0.75`) -> `-X` dorsal back
 * - `v = i / (rings.length - 1)`: `0` at tail, `1` at snout.
 */
function sampleCatmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function subdivideLoftRings(
  controlRings: readonly LoftRing[],
  subdivisionsPerSpan = 3,
): LoftRing[] {
  if (controlRings.length < 3 || subdivisionsPerSpan <= 1) {
    return [...controlRings];
  }
  const out: LoftRing[] = [];
  const last = controlRings.length - 1;
  for (let i = 0; i < last; i += 1) {
    const r0 = controlRings[Math.max(0, i - 1)]!;
    const r1 = controlRings[i]!;
    const r2 = controlRings[i + 1]!;
    const r3 = controlRings[Math.min(last, i + 2)]!;
    for (let s = 0; s < subdivisionsPerSpan; s += 1) {
      const t = s / subdivisionsPerSpan;
      out.push({
        y: r1.y + (r2.y - r1.y) * t,
        dorsal: Math.max(0.004, sampleCatmull(r0.dorsal, r1.dorsal, r2.dorsal, r3.dorsal, t)),
        ventral: Math.max(0.004, sampleCatmull(r0.ventral, r1.ventral, r2.ventral, r3.ventral, t)),
        widthZ: Math.max(0.004, sampleCatmull(r0.widthZ, r1.widthZ, r2.widthZ, r3.widthZ, t)),
      });
    }
  }
  out.push(controlRings[last]!);
  return out;
}

function buildLoftedBodyGeometry(
  rawRings: readonly LoftRing[],
  radialSegments = 30,
  subdivisionsPerSpan = 3,
): THREE.BufferGeometry {
  const rings = subdivideLoftRings(rawRings, subdivisionsPerSpan);
  const numRings = rings.length;
  const cols = radialSegments + 1;
  const positions = new Float32Array(numRings * cols * 3);
  const uvs = new Float32Array(numRings * cols * 2);
  const indices: number[] = [];

  for (let r = 0; r < numRings; r += 1) {
    const ring = rings[r]!;
    const v = r / Math.max(1, numRings - 1);
    const centerX = (ring.ventral - ring.dorsal) * 0.5;
    const halfX = (ring.ventral + ring.dorsal) * 0.5;

    for (let c = 0; c <= radialSegments; c += 1) {
      const u = c / radialSegments;
      const phi = u * Math.PI * 2;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);

      const x = centerX + halfX * sinP;
      const y = ring.y;
      const z = ring.widthZ * cosP;

      const vIdx = r * cols + c;
      positions[vIdx * 3] = x;
      positions[vIdx * 3 + 1] = y;
      positions[vIdx * 3 + 2] = z;

      uvs[vIdx * 2] = u;
      uvs[vIdx * 2 + 1] = v;
    }
  }

  // Ascending Y (`r` -> `r + 1`) with right-handed `(x=sin(phi), y, z=cos(phi))`:
  // Tangent along +phi points (+cosP, 0, -sinP), tangent along +y points (0, +1, 0).
  // Cross(+phi, +y) = (+sinP, 0, +cosP) = OUTWARD normal!
  // So CCW outward winding is (a, b, d) and (a, d, c) where a=(r,c), b=(r,c+1), c=(r+1,c), d=(r+1,c+1).
  for (let r = 0; r < numRings - 1; r += 1) {
    for (let c = 0; c < radialSegments; c += 1) {
      const a = r * cols + c;
      const b = a + 1;
      const cIdx = (r + 1) * cols + c;
      const d = cIdx + 1;
      indices.push(a, b, d);
      indices.push(a, d, cIdx);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function getRingsAndAnchors(preset: FishPreset): {
  rings: LoftRing[];
  anchors: FishAnatomyAnchors;
} {
  switch (preset.shape) {
    case 'oval': {
      // Subtle species-tuned proportions across the 5 Vietnamese oval species
      const isDeepGourami = Boolean(preset.pelvicFeelers); // Cá sặc rằn (flat deep diamond-oval)
      const isTilapia = preset.dorsalStyle === 'long' && preset.barbelPairs === 0; // Cá rô phi (tall oval)
      const isCarp = preset.barbelPairs > 0; // Cá chép (plump golden carp)
      const isPerch = preset.dorsalStyle === 'spiny'; // Cá rô đồng (stout compact perch)

      const dMul = isDeepGourami ? 1.18 : isTilapia ? 1.14 : isPerch ? 0.96 : 1.04;
      const vMul = isDeepGourami ? 1.24 : isTilapia ? 1.14 : isCarp ? 1.12 : 1.04;
      const zMul = isDeepGourami ? 0.62 : isCarp ? 1.22 : isPerch ? 1.14 : 0.92;
      const tailJoinY = -0.75;

      const rings: LoftRing[] = [
        { y: tailJoinY, dorsal: 0.028 * dMul, ventral: 0.028 * vMul, widthZ: 0.018 * zMul },
        { y: -0.68, dorsal: 0.056 * dMul, ventral: 0.054 * vMul, widthZ: 0.028 * zMul },
        { y: -0.57, dorsal: 0.106 * dMul, ventral: 0.104 * vMul, widthZ: 0.048 * zMul },
        { y: -0.43, dorsal: 0.145 * dMul, ventral: 0.148 * vMul, widthZ: 0.068 * zMul },
        { y: -0.28, dorsal: 0.156 * dMul, ventral: 0.158 * vMul, widthZ: 0.075 * zMul },
        { y: -0.15, dorsal: 0.122 * dMul, ventral: 0.118 * vMul, widthZ: 0.064 * zMul },
        { y: -0.06, dorsal: 0.068 * dMul, ventral: 0.062 * vMul, widthZ: 0.042 * zMul },
        { y: 0.0, dorsal: 0.01, ventral: 0.01, widthZ: 0.01 },
      ];

      return {
        rings,
        anchors: {
          tailJoinY,
          eyePos: [-0.014 * dMul, -0.135, 0.056 * zMul],
          eyeRadius: isPerch ? 0.022 : 0.019,
          pectoralPos: [0.036 * vMul, -0.24, 0.068 * zMul],
          barbelMouthPos: [0.02, -0.038, 0.026 * zMul],
        },
      };
    }

    case 'elongated': {
      // Cá trê vàng (Bighead catfish): broad horizontally flattened shovel head tapering to sleek tail!
      const tailJoinY = -0.82;
      const rings: LoftRing[] = [
        { y: tailJoinY, dorsal: 0.02, ventral: 0.02, widthZ: 0.016 },
        { y: -0.71, dorsal: 0.042, ventral: 0.042, widthZ: 0.034 },
        { y: -0.57, dorsal: 0.066, ventral: 0.068, widthZ: 0.056 },
        { y: -0.41, dorsal: 0.082, ventral: 0.088, widthZ: 0.078 },
        { y: -0.25, dorsal: 0.086, ventral: 0.094, widthZ: 0.098 },
        { y: -0.12, dorsal: 0.072, ventral: 0.078, widthZ: 0.106 }, // Wide flat catfish head!
        { y: -0.045, dorsal: 0.044, ventral: 0.048, widthZ: 0.082 },
        { y: 0.0, dorsal: 0.012, ventral: 0.014, widthZ: 0.035 },
      ];
      return {
        rings,
        anchors: {
          tailJoinY,
          eyePos: [-0.038, -0.105, 0.088],
          eyeRadius: 0.014,
          pectoralPos: [0.038, -0.21, 0.096],
          barbelMouthPos: [0.016, -0.024, 0.062],
        },
      };
    }

    case 'cylindrical': {
      // Cá lóc (Striped snakehead): sleek tubular predator body + wedge-flat snake head
      const tailJoinY = -0.81;
      const rings: LoftRing[] = [
        { y: tailJoinY, dorsal: 0.028, ventral: 0.028, widthZ: 0.022 },
        { y: -0.7, dorsal: 0.056, ventral: 0.056, widthZ: 0.045 },
        { y: -0.56, dorsal: 0.082, ventral: 0.084, widthZ: 0.068 },
        { y: -0.4, dorsal: 0.094, ventral: 0.098, widthZ: 0.078 },
        { y: -0.25, dorsal: 0.09, ventral: 0.096, widthZ: 0.08 },
        { y: -0.13, dorsal: 0.068, ventral: 0.074, widthZ: 0.076 }, // Flat wedge snakehead
        { y: -0.05, dorsal: 0.038, ventral: 0.044, widthZ: 0.056 },
        { y: 0.0, dorsal: 0.01, ventral: 0.012, widthZ: 0.024 },
      ];
      return {
        rings,
        anchors: {
          tailJoinY,
          eyePos: [-0.024, -0.095, 0.064],
          eyeRadius: 0.016,
          pectoralPos: [0.04, -0.22, 0.076],
          barbelMouthPos: [0.015, -0.03, 0.04],
        },
      };
    }

    case 'knife': {
      // Cá thát lát (Bronze featherback): razor-thin flat blade, dramatic humped back, tiny snout!
      const tailJoinY = -0.88;
      const rings: LoftRing[] = [
        { y: tailJoinY, dorsal: 0.018, ventral: 0.02, widthZ: 0.009 },
        { y: -0.74, dorsal: 0.068, ventral: 0.054, widthZ: 0.018 },
        { y: -0.58, dorsal: 0.128, ventral: 0.088, widthZ: 0.026 },
        { y: -0.42, dorsal: 0.172, ventral: 0.105, widthZ: 0.033 }, // High humped back!
        { y: -0.26, dorsal: 0.158, ventral: 0.102, widthZ: 0.035 },
        { y: -0.14, dorsal: 0.086, ventral: 0.076, widthZ: 0.031 }, // Sharp dip to compact head
        { y: -0.055, dorsal: 0.042, ventral: 0.048, widthZ: 0.022 },
        { y: 0.0, dorsal: 0.008, ventral: 0.01, widthZ: 0.008 },
      ];
      return {
        rings,
        anchors: {
          tailJoinY,
          eyePos: [-0.014, -0.105, 0.027],
          eyeRadius: 0.018,
          pectoralPos: [0.048, -0.21, 0.032],
          barbelMouthPos: [0.01, -0.03, 0.015],
        },
      };
    }

    case 'bulky':
    case 'prawn': {
      // Cá bống tượng (Marble goby): oversized broad blunt head, chunky heavy body
      const tailJoinY = -0.78;
      const rings: LoftRing[] = [
        { y: tailJoinY, dorsal: 0.034, ventral: 0.034, widthZ: 0.024 },
        { y: -0.68, dorsal: 0.064, ventral: 0.062, widthZ: 0.044 },
        { y: -0.54, dorsal: 0.098, ventral: 0.1, widthZ: 0.074 },
        { y: -0.38, dorsal: 0.122, ventral: 0.128, widthZ: 0.098 },
        { y: -0.22, dorsal: 0.128, ventral: 0.136, widthZ: 0.116 }, // Massive broad goby head
        { y: -0.11, dorsal: 0.104, ventral: 0.116, widthZ: 0.112 },
        { y: -0.045, dorsal: 0.064, ventral: 0.078, widthZ: 0.088 }, // Blunt wide jaw
        { y: 0.0, dorsal: 0.018, ventral: 0.024, widthZ: 0.045 },
      ];
      return {
        rings,
        anchors: {
          tailJoinY,
          eyePos: [-0.048, -0.115, 0.095],
          eyeRadius: 0.019,
          pectoralPos: [0.048, -0.25, 0.108],
          barbelMouthPos: [0.02, -0.03, 0.05],
        },
      };
    }
  }
}

function buildTailGeometry(preset: FishPreset, tailJoinY: number): THREE.BufferGeometry {
  const tailLen = Math.max(0.14, 1.0 + tailJoinY);
  const shape = new THREE.Shape();

  switch (preset.tail) {
    case 'forked': {
      // Deeply forked graceful tail (Cá diếc, Cá chép, Cá sặc rằn)
      const spread = preset.barbelPairs > 0 ? 0.175 : 0.155;
      shape.moveTo(0, 0);
      shape.quadraticCurveTo(spread * 0.72, -tailLen * 0.36, spread, -tailLen);
      shape.quadraticCurveTo(spread * 0.3, -tailLen * 0.68, 0, -tailLen * 0.48);
      shape.quadraticCurveTo(-spread * 0.3, -tailLen * 0.68, -spread, -tailLen);
      shape.quadraticCurveTo(-spread * 0.72, -tailLen * 0.36, 0, 0);
      break;
    }

    case 'rounded': {
      // Broad rounded fan/paddle tail (Cá rô phi, Cá rô đồng, Cá trê, Cá lóc, Cá bống tượng)
      const spread =
        preset.shape === 'bulky' ? 0.145 : preset.shape === 'elongated' ? 0.095 : 0.135;
      shape.moveTo(0.022, 0);
      shape.quadraticCurveTo(spread * 0.95, -tailLen * 0.25, spread, -tailLen * 0.65);
      shape.quadraticCurveTo(spread * 0.75, -tailLen * 1.02, 0, -tailLen);
      shape.quadraticCurveTo(-spread * 0.75, -tailLen * 1.02, -spread, -tailLen * 0.65);
      shape.quadraticCurveTo(-spread * 0.95, -tailLen * 0.25, -0.022, 0);
      shape.closePath();
      break;
    }

    case 'continuous':
    case 'fan': {
      // Cá thát lát: pointed continuous ribbon tip seamlessly extending the anal fin!
      shape.moveTo(0.024, 0.02);
      shape.quadraticCurveTo(0.082, -tailLen * 0.32, 0.022, -tailLen);
      shape.quadraticCurveTo(-0.022, -tailLen * 0.75, -0.024, 0.02);
      shape.closePath();
      break;
    }
  }

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.011,
    bevelEnabled: false,
    curveSegments: 10,
  });
  geom.translate(0, 0, -0.0055);
  return geom;
}

function buildDorsalGeometry(preset: FishPreset): THREE.BufferGeometry {
  const style = preset.dorsalStyle ?? 'standard';
  const shape = new THREE.Shape();

  if (style === 'feather') {
    // Cá thát lát: iconic tiny little feather-flag dorsal fin perched on top of the humped back!
    shape.moveTo(-0.145, -0.35);
    shape.quadraticCurveTo(-0.245, -0.39, -0.22, -0.49);
    shape.quadraticCurveTo(-0.17, -0.47, -0.145, -0.45);
    shape.closePath();
  } else if (style === 'spiny') {
    // Cá rô đồng: serrated spiny dorsal ridge running along upper back
    shape.moveTo(-0.11, -0.19);
    shape.lineTo(-0.215, -0.24);
    shape.lineTo(-0.175, -0.27);
    shape.lineTo(-0.23, -0.32);
    shape.lineTo(-0.185, -0.36);
    shape.lineTo(-0.225, -0.42);
    shape.lineTo(-0.18, -0.46);
    shape.lineTo(-0.21, -0.53);
    shape.quadraticCurveTo(-0.16, -0.61, -0.09, -0.61);
    shape.closePath();
  } else if (style === 'twin') {
    // Cá bống tượng: twin rounded dorsal fins (anterior spiny lobe + posterior soft lobe)
    shape.moveTo(-0.112, -0.26);
    shape.quadraticCurveTo(-0.225, -0.31, -0.21, -0.42);
    shape.lineTo(-0.115, -0.44);
    shape.lineTo(-0.11, -0.48);
    shape.quadraticCurveTo(-0.22, -0.53, -0.19, -0.66);
    shape.lineTo(-0.072, -0.66);
    shape.closePath();
  } else if (style === 'long') {
    // Cá rô phi, Cá chép, Cá trê vàng, Cá lóc: long sweeping continuous dorsal ribbon
    const isSlender = preset.shape === 'elongated' || preset.shape === 'cylindrical';
    const baseX = isSlender ? -0.076 : -0.125;
    const peakX = isSlender ? -0.165 : -0.255;
    const startY = isSlender ? -0.22 : -0.2;
    const endY = isSlender ? -0.76 : -0.64;
    shape.moveTo(baseX, startY);
    shape.quadraticCurveTo(peakX, startY - 0.07, peakX * 0.96, (startY + endY) * 0.52);
    shape.quadraticCurveTo(peakX * 0.92, endY + 0.04, baseX * 0.62, endY);
    shape.closePath();
  } else {
    // Standard graceful arched dorsal fin (Cá diếc, Cá sặc rằn)
    shape.moveTo(-0.125, -0.24);
    shape.quadraticCurveTo(-0.275, -0.34, -0.21, -0.54);
    shape.lineTo(-0.105, -0.52);
    shape.closePath();
  }

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.01,
    bevelEnabled: false,
    curveSegments: 8,
  });
  geom.translate(0, 0, -0.005);
  return geom;
}

function buildAnalGeometry(preset: FishPreset): THREE.BufferGeometry {
  const shape = new THREE.Shape();

  if (preset.shape === 'knife') {
    // Cá thát lát: HUGE iconic continuous ribbon anal fin sweeping from belly all the way into the tail!
    shape.moveTo(0.088, -0.25);
    shape.quadraticCurveTo(0.225, -0.36, 0.195, -0.58);
    shape.quadraticCurveTo(0.155, -0.77, 0.068, -0.92);
    shape.lineTo(0.016, -0.89);
    shape.lineTo(0.082, -0.27);
    shape.closePath();
  } else if (preset.shape === 'elongated' || preset.shape === 'cylindrical') {
    // Long low anal fin hugging the rear underside (Cá trê, Cá lóc)
    shape.moveTo(0.072, -0.38);
    shape.quadraticCurveTo(0.155, -0.49, 0.14, -0.68);
    shape.quadraticCurveTo(0.11, -0.78, 0.032, -0.78);
    shape.closePath();
  } else {
    // Classic ventral anal fin
    const depthX = preset.pelvicFeelers ? 0.215 : 0.185;
    shape.moveTo(0.102, -0.48);
    shape.quadraticCurveTo(depthX, -0.56, 0.135, -0.68);
    shape.lineTo(0.056, -0.66);
    shape.closePath();
  }

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.009,
    bevelEnabled: false,
    curveSegments: 8,
  });
  geom.translate(0, 0, -0.0045);
  return geom;
}

function buildPectoralGeometry(preset: FishPreset): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const wide = preset.shape === 'bulky' ? 1.35 : 1.0;
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.062 * wide, -0.035, 0.048 * wide, -0.135 * wide);
  shape.quadraticCurveTo(0.004, -0.095 * wide, 0, 0);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.008,
    bevelEnabled: false,
    curveSegments: 6,
  });
  geom.translate(0, 0, -0.004);
  return geom;
}

function buildPelvicGeometry(preset: FishPreset): THREE.BufferGeometry | null {
  if (preset.pelvicFeelers) {
    // Cá sặc rằn: signature long slender thread-like trailing pelvic feeler!
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.095, -0.24, 0.015),
      new THREE.Vector3(0.195, -0.4, 0.032),
      new THREE.Vector3(0.24, -0.58, 0.02),
      new THREE.Vector3(0.215, -0.74, 0.01),
    ]);
    return new THREE.TubeGeometry(curve, 16, 0.006, 6, false);
  }
  return null;
}

function buildBarbelGeometries(
  preset: FishPreset,
  mouthAnchor: readonly [number, number, number],
): THREE.BufferGeometry[] {
  const pairs = Math.max(0, Math.min(4, Math.floor(preset.barbelPairs)));
  if (pairs === 0) {
    return [];
  }

  const geoms: THREE.BufferGeometry[] = [];
  const isCatfish = preset.shape === 'elongated';
  const [mx, my, mz] = mouthAnchor;

  for (let p = 0; p < pairs; p += 1) {
    const frac = pairs > 1 ? p / (pairs - 1) : 0.5;
    const len = isCatfish ? 0.19 - p * 0.024 : 0.085 - p * 0.018;
    const radius = isCatfish ? 0.0055 : 0.0045;
    const spreadX = (frac - 0.5) * (isCatfish ? 0.13 : 0.05);

    for (const sideSign of [1, -1] as const) {
      const start = new THREE.Vector3(mx + spreadX * 0.35, my - p * 0.006, mz * sideSign);
      const mid = new THREE.Vector3(
        mx + spreadX * 1.15 + (isCatfish ? 0.04 : 0.03),
        my - len * 0.35,
        (mz + len * 0.65) * sideSign,
      );
      const tip = new THREE.Vector3(
        mx + spreadX * 1.55 + (isCatfish ? 0.06 : 0.055),
        my - len * 0.92,
        (mz + len * 0.85) * sideSign,
      );
      const curve = new THREE.CatmullRomCurve3([start, mid, tip]);
      geoms.push(new THREE.TubeGeometry(curve, 12, radius, 6, false));
    }
  }

  return geoms;
}

/**
 * Constructs all procedural geometries for any non-prawn fish `FishPreset`.
 * Every geometry is guaranteed outward-wound and normalized to nose `(0, 0, 0)` -> tail `(0, -1.0, 0)`.
 */
export function buildProceduralFishGeometries(preset: FishPreset): BuiltFishGeometries {
  const { rings, anchors } = getRingsAndAnchors(preset);
  const body = buildLoftedBodyGeometry(rings, 28);
  const tail = buildTailGeometry(preset, anchors.tailJoinY);
  const dorsal = buildDorsalGeometry(preset);
  const anal = buildAnalGeometry(preset);
  const pectoral = buildPectoralGeometry(preset);
  const pelvic = buildPelvicGeometry(preset);
  const barbels = buildBarbelGeometries(preset, anchors.barbelMouthPos);

  return {
    body,
    tail,
    dorsal,
    anal,
    pectoral,
    pelvic,
    barbels,
    anchors,
    dispose: () => {
      body.dispose();
      tail.dispose();
      dorsal.dispose();
      anal.dispose();
      pectoral.dispose();
      pelvic?.dispose();
      for (const b of barbels) {
        b.dispose();
      }
    },
  };
}

export interface BuiltPrawnGeometries {
  readonly carapace: THREE.BufferGeometry;
  readonly rostrum: THREE.BufferGeometry;
  readonly abdomenSegments: THREE.BufferGeometry[];
  readonly fanBlades: THREE.BufferGeometry;
  readonly clawArms: THREE.BufferGeometry[];
  readonly antennae: THREE.BufferGeometry[];
  readonly legs: THREE.BufferGeometry[];
  readonly dispose: () => void;
}

/**
 * Dedicated procedural crustacean anatomy builder for `tom_cang_xanh` (Giant river prawn):
 * - Curved serrated rostrum at snout `(0, 0, 0)`
 * - Translucent blue-teal cephalothorax carapace
 * - 5 overlapping curved abdominal segments + 5-blade fan tail at `y = -1.0`
 * - 2 iconic long cobalt-blue `#2F5FA8` segmented pincer arms with open pincer claws
 * - Sweeping antennae & delicate walking legs
 */
export function buildProceduralPrawnGeometries(): BuiltPrawnGeometries {
  // 1. Cephalothorax carapace (`y = -0.14` to `-0.46`)
  const carapaceRings: LoftRing[] = [
    { y: -0.46, dorsal: 0.072, ventral: 0.068, widthZ: 0.068 },
    { y: -0.36, dorsal: 0.084, ventral: 0.08, widthZ: 0.078 },
    { y: -0.25, dorsal: 0.078, ventral: 0.076, widthZ: 0.072 },
    { y: -0.17, dorsal: 0.056, ventral: 0.054, widthZ: 0.05 },
    { y: -0.12, dorsal: 0.022, ventral: 0.022, widthZ: 0.022 },
  ];
  const carapace = buildLoftedBodyGeometry(carapaceRings, 22);

  // 2. Iconic curved serrated rostrum (chủy cong) sweeping from head up to tip `(0, 0, 0)`
  const rostrumCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.028, -0.16, 0),
    new THREE.Vector3(-0.044, -0.08, 0),
    new THREE.Vector3(-0.018, -0.02, 0),
    new THREE.Vector3(0.0, 0.0, 0),
  ]);
  const rostrum = new THREE.TubeGeometry(rostrumCurve, 14, 0.013, 8, false);

  // 3. 5 overlapping curved abdominal tail segments (`y = -0.44` -> `-0.85`)
  const abdomenSegments: THREE.BufferGeometry[] = [];
  const segCount = 5;
  for (let i = 0; i < segCount; i += 1) {
    const t0 = i / segCount;
    const t1 = (i + 1) / segCount;
    const y0 = -0.44 - t0 * 0.4;
    const y1 = -0.44 - t1 * 0.4 - 0.018;
    const bendX0 = t0 * t0 * 0.12;
    const bendX1 = t1 * t1 * 0.12;
    const r0 = 0.072 * (1 - t0 * 0.56);
    const r1 = 0.072 * (1 - t1 * 0.56);

    const segRings: LoftRing[] = [
      {
        y: y1,
        dorsal: Math.max(0.012, r1 - bendX1 * 0.5),
        ventral: r1 + bendX1 * 0.5,
        widthZ: r1 * 0.9,
      },
      {
        y: (y0 + y1) * 0.5,
        dorsal: Math.max(0.015, (r0 + r1) * 0.52 - (bendX0 + bendX1) * 0.25),
        ventral: (r0 + r1) * 0.52 + (bendX0 + bendX1) * 0.25,
        widthZ: (r0 + r1) * 0.48,
      },
      {
        y: y0,
        dorsal: Math.max(0.018, r0 - bendX0 * 0.5),
        ventral: r0 + bendX0 * 0.5,
        widthZ: r0 * 0.92,
      },
    ];
    abdomenSegments.push(buildLoftedBodyGeometry(segRings, 18));
  }

  // 4. Broad fan tail blade geometry (instantiated 5 times in a fanned arc at the tail pivot!)
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, 0);
  bladeShape.quadraticCurveTo(0.036, -0.055, 0.028, -0.145);
  bladeShape.quadraticCurveTo(0, -0.165, -0.028, -0.145);
  bladeShape.quadraticCurveTo(-0.036, -0.055, 0, 0);
  const fanBlades = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.008,
    bevelEnabled: false,
    curveSegments: 8,
  });
  fanBlades.translate(0, 0, -0.004);

  // 5. Two iconic long vibrant cobalt-blue pincer arms + open twin claws (chelae)
  const clawArms: THREE.BufferGeometry[] = [];
  for (const sideSign of [1, -1] as const) {
    // Upper arm + forearm reaching forward & gracefully outward
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.055, -0.32, 0.05 * sideSign),
      new THREE.Vector3(0.14, -0.24, 0.125 * sideSign),
      new THREE.Vector3(0.175, -0.08, 0.165 * sideSign),
      new THREE.Vector3(0.12, 0.09, 0.145 * sideSign),
    ]);
    clawArms.push(new THREE.TubeGeometry(armCurve, 16, 0.016, 8, false));

    // Fixed outer pincer finger
    const outerFinger = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.12, 0.09, 0.145 * sideSign),
      new THREE.Vector3(0.135, 0.18, 0.165 * sideSign),
      new THREE.Vector3(0.09, 0.25, 0.14 * sideSign),
    ]);
    clawArms.push(new THREE.TubeGeometry(outerFinger, 10, 0.011, 7, false));

    // Movable inner pincer finger (forms unmistakable classic prawn pincer!)
    const innerFinger = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.12, 0.09, 0.145 * sideSign),
      new THREE.Vector3(0.085, 0.17, 0.115 * sideSign),
      new THREE.Vector3(0.075, 0.235, 0.125 * sideSign),
    ]);
    clawArms.push(new THREE.TubeGeometry(innerFinger, 10, 0.009, 7, false));
  }

  // 6. Long sweeping antennae & 3 pairs of delicate walking legs
  const antennae: THREE.BufferGeometry[] = [];
  const legs: THREE.BufferGeometry[] = [];
  for (const sideSign of [1, -1] as const) {
    const antCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.015, -0.15, 0.032 * sideSign),
      new THREE.Vector3(0.06, -0.02, 0.11 * sideSign),
      new THREE.Vector3(-0.04, -0.28, 0.18 * sideSign),
      new THREE.Vector3(-0.09, -0.62, 0.14 * sideSign),
    ]);
    antennae.push(new THREE.TubeGeometry(antCurve, 18, 0.004, 6, false));

    for (let l = 0; l < 3; l += 1) {
      const ly = -0.34 - l * 0.055;
      const legCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.06, ly, 0.048 * sideSign),
        new THREE.Vector3(0.135, ly - 0.03, 0.09 * sideSign),
        new THREE.Vector3(0.11, ly - 0.11, 0.065 * sideSign),
      ]);
      legs.push(new THREE.TubeGeometry(legCurve, 8, 0.0055, 6, false));
    }
  }

  return {
    carapace,
    rostrum,
    abdomenSegments,
    fanBlades,
    clawArms,
    antennae,
    legs,
    dispose: () => {
      carapace.dispose();
      rostrum.dispose();
      for (const g of abdomenSegments) {
        g.dispose();
      }
      fanBlades.dispose();
      for (const g of clawArms) {
        g.dispose();
      }
      for (const g of antennae) {
        g.dispose();
      }
      for (const g of legs) {
        g.dispose();
      }
    },
  };
}
