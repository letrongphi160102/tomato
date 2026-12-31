/**
 * Pure analytical shoreline curve & Round 1 sample placement coordinates.
 * Shared verbatim (constants + wobble harmonics) between TypeScript placement
 * and `WaterSurface.tsx` GLSL so the water edge, dark shoreline reflection,
 * earthen bank mesh, trees, rocks, roots, and hanging grass align to the millimeter
 * with zero floating vegetation (`05` TK-10 — zero Three.js/DOM imports).
 */

export const SHORE_ORIGIN_Z = 1.5;
export const SHORE_RX = 16.5;
export const SHORE_RZ = 24.5;

export interface ShoreWorldPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dNorm: number;
  readonly angle: number;
}

export interface ShoreDistanceSample {
  readonly dNorm: number;
  readonly angle: number;
  readonly shoreNorm: number;
  readonly waterlineRadius: number;
}

/**
 * Undulating normalized shoreline radius perturbation around `1.0`.
 * MUST remain mathematically identical to `shoreWobble(float ang)` in `WaterSurface.tsx`.
 *
 * Designed so:
 * - Left-center (`angle ≈ -0.27..-0.15`) forms a cozy gently jutting grassy spit (`z ≈ -19..-21m`)
 *   framing the sample bamboo grove cleanly inside BOTH 390×844 portrait and 1917×949 desktop.
 * - Center (`angle ≈ -0.05..+0.08`) curves softly back (`z ≈ -23.5m`) to open the mountain vista.
 * - Right-center (`angle ≈ +0.16..+0.26`) curves gently forward (`z ≈ -20.5..-21.5m`) for the
 *   hero broadleaf tree & exposed roots, clearly visible above the rod shaft on BOTH portrait & desktop.
 */
export function computeShorelineWobble(angle: number): number {
  return (
    0.055 * Math.sin(angle * 3.0 + 1.45) +
    0.042 * Math.cos(angle * 5.0 - 0.55) +
    0.022 * Math.sin(angle * 8.0 + 0.35)
  );
}

/**
 * Evaluates signed normalized distance from the exact waterline for any world `(x, z)`.
 * - `dNorm < 0`: open lake water
 * - `dNorm === 0`: exact waterline (`y = 0`)
 * - `dNorm > 0`: solid shoreline bank land (`y > 0`)
 */
export function computeNormalizedShoreDistance(x: number, z: number): ShoreDistanceSample {
  const ex = x / SHORE_RX;
  const ez = -(z - SHORE_ORIGIN_Z) / SHORE_RZ;
  const angle = Math.atan2(ex, ez);
  const shoreNorm = Math.hypot(ex, ez);
  const waterlineRadius = 1.0 + computeShorelineWobble(angle);
  return {
    dNorm: shoreNorm - waterlineRadius,
    angle,
    shoreNorm,
    waterlineRadius,
  };
}

/**
 * Computes terrain elevation `y` (meters) from signed normalized distance `dNorm` and `angle`.
 * - Underwater lakebed (`dNorm < 0`) drops smoothly to `-0.62 m` so water never leaks underneath.
 * - Waterline (`dNorm === 0`) sits strictly at `y = 0`.
 * - Low earthen bank cut (`0 < dNorm <= 0.055`) rises gently `0 -> +0.28 m`.
 * - Grassy riverside terrace (`0.055 < dNorm <= 0.28`) rises `+0.28 -> +0.88 m`.
 * - Gentle back meadow slope (`dNorm > 0.28`) rises smoothly toward distant trees & hills.
 */
export function sampleShoreHeight(dNorm: number, angle: number): number {
  if (dNorm === 0) {
    return 0;
  }
  if (dNorm < 0) {
    const t = Math.max(0, Math.min(1, -dNorm / 0.075));
    return -0.62 * Math.pow(t, 0.85);
  }

  const gentleRoll = 0.9 + 0.16 * Math.sin(angle * 5.0 + 0.6) + 0.08 * Math.cos(angle * 9.0);

  if (dNorm <= 0.062) {
    const t = dNorm / 0.062;
    // Crisp low damp earthen bank cut rising ~0.36m above water before meeting overhanging grass
    const lip = Math.pow(t, 0.68);
    return 0.36 * lip * gentleRoll;
  }

  if (dNorm <= 0.3) {
    const t = (dNorm - 0.062) / (0.3 - 0.062);
    return (0.36 + 0.74 * Math.pow(t, 0.92)) * gentleRoll;
  }

  const t = Math.min(1, (dNorm - 0.3) / 0.58);
  return (1.1 + 1.55 * Math.pow(t, 1.04)) * gentleRoll;
}

/**
 * Projects `(angle, dNormOffset)` onto exact world `(x, y, z)` on the shoreline terrain surface.
 */
export function sampleShorePoint(angle: number, dNormOffset: number): ShoreWorldPoint {
  const waterlineRadius = 1.0 + computeShorelineWobble(angle);
  const rNorm = Math.max(0.05, waterlineRadius + dNormOffset);
  const x = Math.sin(angle) * rNorm * SHORE_RX;
  const z = SHORE_ORIGIN_Z - Math.cos(angle) * rNorm * SHORE_RZ;
  const y = sampleShoreHeight(dNormOffset, angle);
  return { x, y, z, dNorm: dNormOffset, angle };
}

/**
 * Guard predicate verifying that a world `(x, z)` sits strictly on dry shoreline land
 * (never floating in open water).
 */
export function isPointOnShoreLand(x: number, z: number, minDNorm = 0.004): boolean {
  const sample = computeNormalizedShoreDistance(x, z);
  return sample.dNorm >= minDNorm && sampleShoreHeight(sample.dNorm, sample.angle) > 0.01;
}

export interface ShoreRockPlacement {
  readonly angle: number;
  readonly dNorm: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly scaleZ: number;
  readonly rotY: number;
}

export interface BambooStalkPlacement {
  readonly angle: number;
  readonly dNorm: number;
  readonly height: number;
  readonly leanAngle: number;
  readonly yaw: number;
  readonly radiusScale: number;
}

export interface BroadleafTreeAnchor {
  readonly angle: number;
  readonly dNorm: number;
  readonly heightScale: number;
  readonly yaw: number;
  readonly seed: number;
}

export interface RoundOneSampleLayout {
  /** Sample Hero Bamboo Grove (`lũy tre` — left-center spit, visible on 390×844 & 1917×949). */
  readonly bambooGroveCenter: { readonly angle: number; readonly dNorm: number };
  readonly bambooStalks: readonly BambooStalkPlacement[];
  /** Sample Hero Broadleaf Lakeside Tree (right-center bank, visible above rod on 390×844 & 1917×949). */
  readonly broadleafTree: BroadleafTreeAnchor;
  /** Lakeside mossy stones tucked tightly along the damp earthen sample bank. */
  readonly shoreRocks: readonly ShoreRockPlacement[];
  /** Angle span `[minAngle, maxAngle]` for dense overhanging shore grass in Round 1 sample. */
  readonly sampleGrassAngles: readonly [number, number];
}

/**
 * Deterministic Round 1 sample layout:
 * - Bamboo grove around `angle ≈ -0.22` (`x ≈ -3.7 m, z ≈ -20.5 m` -> ~17% X on 390×844, ~41% X on 1917×949).
 * - Broadleaf hero tree around `angle ≈ +0.165` (`x ≈ +2.85 m, z ≈ -21.2 m` -> ~72% X on 390×844, ~57% X on 1917×949).
 * - Sample earthen bank with overhanging grass, stones & roots connecting cleanly across both.
 */
export const ROUND_ONE_SAMPLE_LAYOUT: RoundOneSampleLayout = Object.freeze({
  bambooGroveCenter: Object.freeze({ angle: -0.22, dNorm: 0.085 }),
  bambooStalks: Object.freeze([
    // Graceful arching Vietnamese bamboo fountain (`lũy tre làng`):
    // `leanAngle < 0` aligns with culm's +X arch so `yaw` aims arch direction cleanly:
    // yaw ≈ π arches left (-X), yaw ≈ -π/2 arches forward (+Z over lake), yaw ≈ 0 arches right (+X).
    { angle: -0.278, dNorm: 0.072, height: 4.4, leanAngle: -0.24, yaw: 3.35, radiusScale: 1.0 },
    { angle: -0.264, dNorm: 0.105, height: 5.3, leanAngle: -0.17, yaw: 2.95, radiusScale: 1.12 },
    { angle: -0.251, dNorm: 0.058, height: 3.9, leanAngle: -0.22, yaw: 3.75, radiusScale: 0.92 },
    { angle: -0.239, dNorm: 0.088, height: 5.7, leanAngle: -0.11, yaw: 2.35, radiusScale: 1.18 },
    { angle: -0.226, dNorm: 0.116, height: 6.0, leanAngle: -0.08, yaw: 1.35, radiusScale: 1.2 },
    { angle: -0.214, dNorm: 0.054, height: 4.1, leanAngle: -0.19, yaw: -1.45, radiusScale: 0.95 },
    { angle: -0.204, dNorm: 0.084, height: 5.4, leanAngle: -0.12, yaw: -0.65, radiusScale: 1.08 },
    { angle: -0.192, dNorm: 0.108, height: 4.9, leanAngle: -0.18, yaw: -0.18, radiusScale: 1.02 },
    { angle: -0.181, dNorm: 0.064, height: 3.7, leanAngle: -0.24, yaw: -0.42, radiusScale: 0.9 },
    { angle: -0.288, dNorm: 0.098, height: 4.7, leanAngle: -0.21, yaw: 3.1, radiusScale: 1.02 },
    { angle: -0.244, dNorm: 0.134, height: 5.5, leanAngle: -0.1, yaw: 2.05, radiusScale: 1.1 },
    { angle: -0.202, dNorm: 0.128, height: 4.8, leanAngle: -0.15, yaw: 0.35, radiusScale: 0.98 },
  ]),
  broadleafTree: Object.freeze({
    angle: 0.165,
    dNorm: 0.072,
    heightScale: 1.0,
    yaw: -0.42,
    seed: 51407,
  }),
  shoreRocks: Object.freeze([
    // Left bank stones tucked below bamboo grove & spit edge
    { angle: -0.285, dNorm: 0.022, scaleX: 0.62, scaleY: 0.34, scaleZ: 0.48, rotY: 0.6 },
    { angle: -0.236, dNorm: 0.016, scaleX: 0.54, scaleY: 0.3, scaleZ: 0.44, rotY: 2.1 },
    { angle: -0.214, dNorm: 0.028, scaleX: 0.36, scaleY: 0.22, scaleZ: 0.32, rotY: 1.2 },
    { angle: -0.162, dNorm: 0.018, scaleX: 0.48, scaleY: 0.27, scaleZ: 0.42, rotY: 3.4 },
    // Center cove stones grounding the sample earthen bank
    { angle: -0.078, dNorm: 0.02, scaleX: 0.52, scaleY: 0.26, scaleZ: 0.4, rotY: 0.9 },
    { angle: -0.062, dNorm: 0.032, scaleX: 0.32, scaleY: 0.19, scaleZ: 0.28, rotY: 2.7 },
    { angle: 0.048, dNorm: 0.019, scaleX: 0.46, scaleY: 0.25, scaleZ: 0.38, rotY: 4.1 },
    // Right-center stones nestled around the hero broadleaf tree's exposed roots
    { angle: 0.132, dNorm: 0.017, scaleX: 0.58, scaleY: 0.32, scaleZ: 0.45, rotY: 1.8 },
    { angle: 0.155, dNorm: 0.022, scaleX: 0.42, scaleY: 0.24, scaleZ: 0.36, rotY: 5.0 },
    { angle: 0.198, dNorm: 0.019, scaleX: 0.66, scaleY: 0.35, scaleZ: 0.5, rotY: 0.4 },
    { angle: 0.224, dNorm: 0.031, scaleX: 0.38, scaleY: 0.22, scaleZ: 0.34, rotY: 2.5 },
    // Gentle outer desktop-width bank stones so ultrawide 1917×949 bank feels natural
    { angle: -0.44, dNorm: 0.024, scaleX: 0.65, scaleY: 0.33, scaleZ: 0.52, rotY: 1.1 },
    { angle: 0.38, dNorm: 0.022, scaleX: 0.62, scaleY: 0.31, scaleZ: 0.48, rotY: 3.7 },
  ]),
  sampleGrassAngles: Object.freeze([-1.28, 1.28] as const),
});
