import * as THREE from 'three';

import { sampleShorePoint, SHORE_ORIGIN_Z } from '@/games/mini-fishing/core/shorelineCurve';

function createSeededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds the continuous undulating low earthen shoreline bank using `sampleShorePoint`.
 * Concentrates vertex rings tightly around `dNorm = 0` so the waterline curve & low earthen
 * bank cut (`0 -> +0.28 m`) sit flush with `WaterSurface.tsx` with zero gaps or straight segments.
 */
export function buildCurvedShoreBankGeometry(): THREE.BufferGeometry {
  const arcSegments = 104;
  const dNormRings: readonly number[] = [
    -0.09, -0.032, 0.0, 0.016, 0.042, 0.075, 0.14, 0.25, 0.44, 0.68, 0.92,
  ];
  const radialRings = dNormRings.length;
  const positions: number[] = [];
  const dNorms: number[] = [];
  const angles: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= arcSegments; i += 1) {
    const u = i / arcSegments;
    const angle = -Math.PI * 0.66 + Math.PI * 1.32 * u;
    for (let r = 0; r < radialRings; r += 1) {
      const dNorm = dNormRings[r] ?? 0;
      const pt = sampleShorePoint(angle, dNorm);
      positions.push(pt.x, pt.y, pt.z);
      dNorms.push(dNorm);
      angles.push(angle);
    }
  }

  for (let i = 0; i < arcSegments; i += 1) {
    for (let r = 0; r < radialRings - 1; r += 1) {
      const a = i * radialRings + r;
      const b = a + 1;
      const c = (i + 1) * radialRings + r;
      const d = c + 1;
      // Front-facing upward (+Y) winding: (c - a = +X) x (b - a = -Z) = +Y
      indices.push(a, c, b, b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('aBankDNorm', new THREE.Float32BufferAttribute(dNorms, 1));
  geom.setAttribute('aBankAngle', new THREE.Float32BufferAttribute(angles, 1));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Curved cylindrical ribbon arc for far Canvas-painted treeline billboards at the foot of the mountains.
 */
export function buildDistantTreelineRibbonGeometry(
  radiusX: number,
  radiusZ: number,
  baseY: number,
  height: number,
  repeatU: number,
): THREE.BufferGeometry {
  const segs = 54;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i += 1) {
    const frac = i / segs;
    const angle = -Math.PI * 0.64 + Math.PI * 1.28 * frac;
    const x = Math.sin(angle) * radiusX;
    const z = SHORE_ORIGIN_Z - Math.cos(angle) * radiusZ;
    const u = frac * repeatU;

    positions.push(x, baseY, z);
    uvs.push(u, 0);
    positions.push(x, baseY + height, z);
    uvs.push(u, 1);
  }

  for (let i = 0; i < segs; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    // Face inward toward camera at `(0, 1.2, 0)`
    indices.push(a, c, b, b, c, d);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Appends a smooth swept tapered branch/root tube along a Catmull-Rom curve into indexed arrays.
 */
function appendSweptTube(
  points: readonly THREE.Vector3[],
  rStart: number,
  rEnd: number,
  lengthSegs: number,
  radialSegs: number,
  vScale: number,
  outPos: number[],
  outUv: number[],
  outIdx: number[],
): void {
  const curve = new THREE.CatmullRomCurve3([...points]);
  const frames = curve.computeFrenetFrames(lengthSegs, false);
  const baseVertex = outPos.length / 3;

  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const b = new THREE.Vector3();

  for (let i = 0; i <= lengthSegs; i += 1) {
    const t = i / lengthSegs;
    curve.getPointAt(t, p);
    const r = rStart + (rEnd - rStart) * Math.pow(t, 0.85);
    const normal = frames.normals[i];
    const binormal = frames.binormals[i];
    if (!normal || !binormal) {
      continue;
    }

    for (let j = 0; j <= radialSegs; j += 1) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      n.copy(normal).multiplyScalar(cosT);
      b.copy(binormal).multiplyScalar(sinT);
      outPos.push(p.x + (n.x + b.x) * r, p.y + (n.y + b.y) * r, p.z + (n.z + b.z) * r);
      outUv.push(u, t * vScale);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < lengthSegs; i += 1) {
    for (let j = 0; j < radialSegs; j += 1) {
      const a = baseVertex + i * stride + j;
      const bIdx = a + 1;
      const c = baseVertex + (i + 1) * stride + j;
      const d = c + 1;
      outIdx.push(a, bIdx, c, bIdx, d, c);
    }
  }
}

export interface SubCrownSpec {
  readonly center: readonly [number, number, number];
  readonly rx: number;
  readonly ry: number;
  readonly rz: number;
  readonly cardCount: number;
}

export interface BroadleafTreeBuildResult {
  readonly woodGeometry: THREE.BufferGeometry;
  readonly subCrowns: readonly SubCrownSpec[];
}

/**
 * Builds a single merged wood BufferGeometry (gnarled exposed shoreline roots + organic curved
 * trunk + 4 clearly visible primary boughs + 8 secondary twigs) rooted solidly at `(rootX, rootY, rootZ)`,
 * AND returns the world-space sub-crown anchors attached directly to the real branch tips.
 */
export function buildBroadleafTreeWoodGeometry(
  rootX: number,
  rootY: number,
  rootZ: number,
  rootAngle: number,
  rootDNorm: number,
  yaw: number,
  heightScale: number,
  seed: number,
): BroadleafTreeBuildResult {
  const rand = createSeededRand(seed);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  const rotY = new THREE.Matrix4().makeRotationY(yaw);
  const toWorld = (lx: number, ly: number, lz: number): THREE.Vector3 => {
    const v = new THREE.Vector3(lx * heightScale, ly * heightScale, lz * heightScale);
    v.applyMatrix4(rotY);
    v.x += rootX;
    v.y += rootY;
    v.z += rootZ;
    return v;
  };

  // 1. Main slightly leaning trunk (base buried -0.22 m inside earthen bank so zero float!)
  const trunkPts = [
    toWorld(0, -0.24, 0),
    toWorld(-0.08, 0.72, 0.08),
    toWorld(-0.18, 1.62, 0.16),
    toWorld(-0.1, 2.38, 0.12),
  ];
  appendSweptTube(trunkPts, 0.34 * heightScale, 0.16 * heightScale, 9, 8, 2.4, pos, uv, idx);

  // 2. Five gnarled exposed roots gripping down the earthen bank slope toward the water edge
  const rootSpecs: readonly { dAng: number; dNormDelta: number; midLift: number; thick: number }[] =
    [
      { dAng: -0.022, dNormDelta: -0.056, midLift: 0.14, thick: 0.13 }, // Reaching toward lake edge
      { dAng: 0.008, dNormDelta: -0.062, midLift: 0.11, thick: 0.125 }, // Reaching down into wet mud
      { dAng: 0.032, dNormDelta: -0.044, midLift: 0.13, thick: 0.11 },
      { dAng: -0.034, dNormDelta: -0.015, midLift: 0.09, thick: 0.105 },
      { dAng: 0.028, dNormDelta: 0.036, midLift: 0.08, thick: 0.1 },
    ];

  for (const rs of rootSpecs) {
    const midAngle = rootAngle + rs.dAng * 0.55;
    const midDNorm = rootDNorm + rs.dNormDelta * 0.5;
    const endAngle = rootAngle + rs.dAng;
    const endDNorm = rootDNorm + rs.dNormDelta;

    const midPt = sampleShorePoint(midAngle, midDNorm);
    const endPt = sampleShorePoint(endAngle, endDNorm);
    const rPts = [
      new THREE.Vector3(rootX, rootY + 0.36 * heightScale, rootZ),
      new THREE.Vector3(midPt.x, Math.max(0.03, midPt.y + rs.midLift), midPt.z),
      new THREE.Vector3(endPt.x, Math.max(-0.08, endPt.y - 0.04), endPt.z),
    ];
    appendSweptTube(rPts, rs.thick * heightScale, 0.028 * heightScale, 6, 5, 1.3, pos, uv, idx);
  }

  // 3. Primary boughs + secondary forks with generous open silhouette so trunk & V-forks read clearly
  const boughDefs: readonly {
    startIdx: [number, number, number];
    mid: [number, number, number];
    tip: [number, number, number];
    r0: number;
    r1: number;
    crownRx: number;
    crownRy: number;
    crownRz: number;
    cards: number;
  }[] = [
    // Left sweeping lakeside bough (leans gently out over water!)
    {
      startIdx: [-0.14, 1.78, 0.14],
      mid: [-1.05, 2.38, 0.52],
      tip: [-1.92, 2.74, 0.78],
      r0: 0.145,
      r1: 0.055,
      crownRx: 1.55,
      crownRy: 0.96,
      crownRz: 1.28,
      cards: 62,
    },
    // Right sturdy bough balancing the crown
    {
      startIdx: [-0.1, 1.92, 0.12],
      mid: [0.82, 2.52, 0.28],
      tip: [1.68, 2.95, 0.24],
      r0: 0.135,
      r1: 0.052,
      crownRx: 1.48,
      crownRy: 0.98,
      crownRz: 1.22,
      cards: 58,
    },
    // Upper-left high canopy leader
    {
      startIdx: [-0.12, 2.25, 0.12],
      mid: [-0.62, 3.12, 0.05],
      tip: [-0.95, 3.88, -0.06],
      r0: 0.125,
      r1: 0.045,
      crownRx: 1.58,
      crownRy: 1.08,
      crownRz: 1.32,
      cards: 68,
    },
    // Upper-right sunlit dome leader
    {
      startIdx: [-0.08, 2.32, 0.11],
      mid: [0.46, 3.24, -0.14],
      tip: [0.82, 4.02, -0.25],
      r0: 0.12,
      r1: 0.045,
      crownRx: 1.52,
      crownRy: 1.05,
      crownRz: 1.28,
      cards: 64,
    },
    // Lower back-center depth bough
    {
      startIdx: [-0.11, 2.04, 0.08],
      mid: [0.05, 2.74, -0.68],
      tip: [0.16, 3.25, -1.28],
      r0: 0.11,
      r1: 0.042,
      crownRx: 1.45,
      crownRy: 0.95,
      crownRz: 1.18,
      cards: 48,
    },
  ];

  const subCrowns: SubCrownSpec[] = [];

  for (const b of boughDefs) {
    const p0 = toWorld(b.startIdx[0], b.startIdx[1], b.startIdx[2]);
    const p1 = toWorld(b.mid[0], b.mid[1], b.mid[2]);
    const p2 = toWorld(b.tip[0], b.tip[1], b.tip[2]);
    appendSweptTube([p0, p1, p2], b.r0 * heightScale, b.r1 * heightScale, 7, 6, 1.8, pos, uv, idx);

    // Add 2 visible forked secondary twigs per primary bough reaching up into the foliage
    for (let s = 0; s < 2; s += 1) {
      const sign = s === 0 ? -1 : 1;
      const twigMid = p1
        .clone()
        .lerp(p2, 0.45 + rand() * 0.25)
        .add(
          new THREE.Vector3(
            sign * (0.28 + rand() * 0.22),
            0.34 + rand() * 0.24,
            (rand() - 0.5) * 0.35,
          ),
        );
      const twigTip = twigMid
        .clone()
        .add(
          new THREE.Vector3(
            sign * (0.36 + rand() * 0.26),
            0.42 + rand() * 0.28,
            (rand() - 0.5) * 0.4,
          ),
        );
      appendSweptTube(
        [p1.clone().lerp(p2, 0.38), twigMid, twigTip],
        b.r1 * 1.18 * heightScale,
        0.022 * heightScale,
        4,
        4,
        1.0,
        pos,
        uv,
        idx,
      );
    }

    // Center the sub-crown slightly above the branch tip so the dark lower bough peeks cleanly underneath!
    subCrowns.push({
      center: [p2.x, p2.y + 0.52 * heightScale, p2.z],
      rx: b.crownRx * heightScale,
      ry: b.crownRy * heightScale,
      rz: b.crownRz * heightScale,
      cardCount: b.cards,
    });
  }

  // Top unifying sunlit crest crown sitting high above the upper leaders
  const apexCenter = toWorld(-0.08, 4.62, -0.05);
  subCrowns.push({
    center: [apexCenter.x, apexCenter.y, apexCenter.z],
    rx: 1.42 * heightScale,
    ry: 0.92 * heightScale,
    rz: 1.24 * heightScale,
    cardCount: 54,
  });

  const woodGeometry = new THREE.BufferGeometry();
  woodGeometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  woodGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  woodGeometry.setIndex(idx);
  woodGeometry.computeVertexNormals();

  return { woodGeometry, subCrowns };
}

/**
 * Jointed curving bamboo culm with 3 slender upper side twigs merged into 1 single geometry
 * (pivot strictly at `y = 0`, unit height `1.0`).
 */
export function createJointedBambooCulmGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

  // Main gracefully arching bamboo stalk (base buried slightly below y=0 for zero float)
  const mainPts = [
    new THREE.Vector3(0, -0.08, 0),
    new THREE.Vector3(0.012, 0.25, 0),
    new THREE.Vector3(0.042, 0.55, 0.006),
    new THREE.Vector3(0.095, 0.82, 0.012),
    new THREE.Vector3(0.165, 1.0, 0.018),
  ];
  appendSweptTube(mainPts, 0.044, 0.014, 8, 6, 1.0, pos, uv, idx);

  // 3 delicate lateral bamboo side-shoots branching out in upper half
  const twigs: readonly {
    yFrac: number;
    xBase: number;
    dirX: number;
    dirZ: number;
    rise: number;
  }[] = [
    { yFrac: 0.58, xBase: 0.048, dirX: 0.14, dirZ: 0.08, rise: 0.16 },
    { yFrac: 0.72, xBase: 0.075, dirX: -0.11, dirZ: -0.09, rise: 0.15 },
    { yFrac: 0.84, xBase: 0.112, dirX: 0.13, dirZ: -0.07, rise: 0.13 },
  ];
  for (const tw of twigs) {
    const p0 = new THREE.Vector3(tw.xBase, tw.yFrac, 0.008);
    const p1 = new THREE.Vector3(
      tw.xBase + tw.dirX * 0.55,
      tw.yFrac + tw.rise * 0.65,
      tw.dirZ * 0.55,
    );
    const p2 = new THREE.Vector3(tw.xBase + tw.dirX, tw.yFrac + tw.rise, tw.dirZ);
    appendSweptTube([p0, p1, p2], 0.011, 0.004, 3, 4, 0.5, pos, uv, idx);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geom.setIndex(idx);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Overhanging lakeside shoreline grass tuft (`cỏ rủ xuống nước`, 4 arching curved blades per instance).
 * Pivot sits at the bank lip (`y = 0`), blades rise briefly then droop gracefully outward along `+Z`
 * toward and nearly touching the water surface!
 */
export function createOverhangingShoreGrassGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const tipFactors: number[] = [];
  const indices: number[] = [];

  const bladeSpecs: readonly {
    xOff: number;
    yaw: number;
    len: number;
    arch: number;
    droop: number;
    w: number;
  }[] = [
    { xOff: -0.14, yaw: -0.26, len: 0.82, arch: 0.24, droop: -0.22, w: 0.048 },
    { xOff: -0.04, yaw: -0.06, len: 0.98, arch: 0.3, droop: -0.28, w: 0.054 },
    { xOff: 0.06, yaw: 0.14, len: 0.88, arch: 0.26, droop: -0.24, w: 0.05 },
    { xOff: 0.15, yaw: 0.34, len: 0.72, arch: 0.22, droop: -0.16, w: 0.044 },
  ];

  const segs = 5;
  for (const b of bladeSpecs) {
    const baseVert = pos.length / 3;
    const cosY = Math.cos(b.yaw);
    const sinY = Math.sin(b.yaw);

    for (let i = 0; i <= segs; i += 1) {
      const t = i / segs;
      const forward = t * b.len;
      // Graceful fountain arch: rises over the bank lip, then droops downward toward the water
      const y = Math.sin(t * Math.PI * 0.78) * b.arch + t * t * b.droop;
      const halfW = b.w * (1 - t * 0.86);

      const lx = b.xOff + sinY * forward;
      const lz = cosY * forward;
      const perpX = cosY * halfW;
      const perpZ = -sinY * halfW;

      pos.push(lx - perpX, y, lz - perpZ);
      tipFactors.push(t);
      pos.push(lx + perpX, y, lz + perpZ);
      tipFactors.push(t);
    }

    for (let i = 0; i < segs; i += 1) {
      const v0 = baseVert + i * 2;
      const v1 = v0 + 1;
      const v2 = v0 + 2;
      const v3 = v0 + 3;
      indices.push(v0, v1, v2, v1, v3, v2);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.setAttribute('aTipFactor', new THREE.Float32BufferAttribute(tipFactors, 1));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Smooth sculpted cozy anime river boulder seated solidly on the bank with mossy top factor.
 */
export function createRiverRockGeometry(): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(0.65, 2);
  const posAttr = base.attributes.position as THREE.BufferAttribute;
  const mossFactors = new Float32Array(posAttr.count);

  for (let i = 0; i < posAttr.count; i += 1) {
    let x = posAttr.getX(i);
    let y = posAttr.getY(i);
    let z = posAttr.getZ(i);

    // Smooth organic boulder asymmetry (no spiky noisy triangles)
    const n1 = Math.sin(x * 3.4 + z * 2.1) * 0.08 + Math.cos(y * 3.8 - x * 2.5) * 0.06;
    const scale = 1.0 + n1;
    x *= scale * 1.15;
    z *= scale * 0.96;
    // Flatten underside slightly so boulder embeds firmly into bank slope
    y = y < 0 ? y * 0.58 * scale : y * 0.88 * scale;

    posAttr.setXYZ(i, x, y, z);
    mossFactors[i] = Math.max(0, Math.min(1, (y / 0.55) * 0.85 + 0.15));
  }

  posAttr.needsUpdate = true;
  base.setAttribute('aMossFactor', new THREE.BufferAttribute(mossFactors, 1));
  base.computeVertexNormals();
  return base;
}

/**
 * Single instanced leaf-card quad (`2 triangles`) ready for `InstancedBufferAttribute`
 * per-card placement (`aCardCenter`, `aCanopyNormal`, `aCardParams`).
 */
export function createInstancedLeafCardGeometry(
  centers: Float32Array,
  canopyNormals: Float32Array,
  params: Float32Array,
): THREE.InstancedBufferGeometry {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geom = new THREE.InstancedBufferGeometry();
  geom.index = quad.index ? quad.index.clone() : null;
  geom.attributes.position = (quad.attributes.position as THREE.BufferAttribute).clone();
  geom.attributes.uv = (quad.attributes.uv as THREE.BufferAttribute).clone();
  geom.instanceCount = centers.length / 3;

  geom.setAttribute('aCardCenter', new THREE.InstancedBufferAttribute(centers, 3));
  geom.setAttribute('aCanopyNormal', new THREE.InstancedBufferAttribute(canopyNormals, 3));
  geom.setAttribute('aCardParams', new THREE.InstancedBufferAttribute(params, 4));
  // Large bounding sphere prevents premature frustum culling on camera-space vertex offsets
  geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, -20), 60);
  quad.dispose();
  return geom;
}

/**
 * Helper validating and scattering instanced broadleaf cards across real branch sub-crowns
 * with smooth outward spherical canopy normals (`aCanopyNormal`) and crown height gradient.
 */
export function buildBroadleafCardAttributes(
  subCrowns: readonly SubCrownSpec[],
  densityScale: number,
  seed: number,
): {
  readonly centers: Float32Array;
  readonly canopyNormals: Float32Array;
  readonly params: Float32Array;
  readonly count: number;
} {
  const rand = createSeededRand(seed);
  const centersList: number[] = [];
  const normalsList: number[] = [];
  const paramsList: number[] = [];

  // Compute global vertical bounds of canopy for smooth crown-top yellow -> underside blue shading
  let minY = Infinity;
  let maxY = -Infinity;
  for (const sc of subCrowns) {
    minY = Math.min(minY, sc.center[1] - sc.ry);
    maxY = Math.max(maxY, sc.center[1] + sc.ry);
  }
  const spanY = Math.max(0.5, maxY - minY);

  for (const sc of subCrowns) {
    const nCards = Math.max(12, Math.round(sc.cardCount * densityScale));
    for (let i = 0; i < nCards; i += 1) {
      // Fibonacci-jittered ellipsoid shell distribution -> rich volume with zero clumping or holes!
      const u = (i + 0.5) / nCards;
      const phi = Math.acos(1 - 2 * u);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i + (rand() - 0.5) * 0.45;
      // Place 30% inner shadow core cards + 70% outer shell cards so tree reads solid & painterly
      const radial = i % 3 === 0 ? 0.35 + rand() * 0.42 : 0.72 + rand() * 0.32;

      const sx = Math.sin(phi) * Math.cos(theta);
      const sy = Math.cos(phi);
      const sz = Math.sin(phi) * Math.sin(theta);

      const cx = sc.center[0] + sx * sc.rx * radial;
      const cy = sc.center[1] + sy * sc.ry * radial;
      const cz = sc.center[2] + sz * sc.rz * radial;

      // Spherical outward normal from sub-crown center (lifted subtly upward for soft Ghibli shading)
      let nx = sx;
      let ny = sy * 0.85 + 0.28;
      let nz = sz;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      const crownH = Math.max(0, Math.min(1, (cy - minY) / spanY));
      // Generous painterly cluster card size (`0.95..1.52 m`) -> smooth leafy silhouettes, ZERO stippling!
      const cardSize = (0.98 + rand() * 0.54) * (i % 3 === 0 ? 1.08 : 0.94);
      const roll = rand() * Math.PI * 2;
      const hueShift = (rand() - 0.5) * 0.16;

      centersList.push(cx, cy, cz);
      normalsList.push(nx, ny, nz);
      paramsList.push(cardSize, roll, crownH, hueShift);
    }
  }

  return {
    centers: new Float32Array(centersList),
    canopyNormals: new Float32Array(normalsList),
    params: new Float32Array(paramsList),
    count: centersList.length / 3,
  };
}

/**
 * Scatters airy bamboo leaf-fan cards along real arching bamboo culms, with outward grove
 * normals so top bamboo plumes glow warm golden-green while lower culm interiors stay cool blue-green.
 */
export function buildBambooCardAttributes(
  stalks: readonly {
    readonly baseX: number;
    readonly baseY: number;
    readonly baseZ: number;
    readonly height: number;
    readonly leanAngle: number;
    readonly yaw: number;
  }[],
  groveCenterX: number,
  groveCenterY: number,
  groveCenterZ: number,
  densityScale: number,
  seed: number,
): {
  readonly centers: Float32Array;
  readonly canopyNormals: Float32Array;
  readonly params: Float32Array;
  readonly count: number;
} {
  const rand = createSeededRand(seed);
  const centersList: number[] = [];
  const normalsList: number[] = [];
  const paramsList: number[] = [];

  const cardsPerStalk = Math.max(12, Math.round(22 * densityScale));

  const stalkDummy = new THREE.Object3D();
  const stalkLocal = new THREE.Vector3();

  for (const st of stalks) {
    stalkDummy.position.set(st.baseX, st.baseY, st.baseZ);
    stalkDummy.rotation.set(0, st.yaw, st.leanAngle);
    stalkDummy.scale.set(1, st.height, 1);
    stalkDummy.updateMatrix();

    for (let k = 0; k < cardsPerStalk; k += 1) {
      // Cluster bamboo foliage tightly along upper 56% of each arching culm using exact culm Matrix4
      const frac = 0.44 + (k / Math.max(1, cardsPerStalk - 1)) * 0.58 + (rand() - 0.5) * 0.03;
      const clampedF = Math.max(0.42, Math.min(1.02, frac));
      const localCurveX = Math.pow(clampedF, 1.95) * 0.165;
      const localCurveZ = clampedF * 0.018;
      stalkLocal.set(localCurveX, clampedF, localCurveZ).applyMatrix4(stalkDummy.matrix);

      const spreadR = 0.14 + (1 - Math.abs(clampedF - 0.78)) * 0.32;
      const ang = rand() * Math.PI * 2;
      const cx = stalkLocal.x + Math.cos(ang) * spreadR * (0.4 + rand() * 0.55);
      const cy = stalkLocal.y + (rand() - 0.5) * 0.24;
      const cz = stalkLocal.z + Math.sin(ang) * spreadR * (0.4 + rand() * 0.55);

      // Outward radial normal from overall bamboo grove heart + upward dome lift
      let nx = cx - groveCenterX;
      let ny = (cy - groveCenterY) * 0.85 + 1.05;
      let nz = cz - groveCenterZ;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      const crownH = Math.max(0, Math.min(1, (clampedF - 0.42) / 0.6));
      const cardSize = (0.86 + rand() * 0.44) * (clampedF > 0.9 ? 0.92 : 1.04);
      const roll = (rand() - 0.5) * 0.78; // Keep bamboo fans naturally drooping, never upside down!
      const hueShift = (rand() - 0.5) * 0.18;

      centersList.push(cx, cy, cz);
      normalsList.push(nx, ny, nz);
      paramsList.push(cardSize, roll, crownH, hueShift);
    }
  }

  return {
    centers: new Float32Array(centersList),
    canopyNormals: new Float32Array(normalsList),
    params: new Float32Array(paramsList),
    count: centersList.length / 3,
  };
}
