/**
 * Shared deterministic surface wave function for the calm lake.
 * Used simultaneously by the bobber (`LineAndFloat`) and water lilies (`LakeEnvironment`)
 * so floating elements bob and tilt organically with the water surface (`04` Section 5 & 6).
 */
export function sampleWaterWaveHeight(x: number, z: number, timeS: number): number {
  const w1 = Math.sin(x * 1.15 + z * 0.72 + timeS * 1.95) * 0.011;
  const w2 = Math.sin(-x * 0.68 + z * 1.48 - timeS * 1.45) * 0.008;
  const w3 = Math.cos((x + z) * 2.1 + timeS * 2.7) * 0.0035;
  return w1 + w2 + w3;
}

export function sampleWaterWaveTilt(
  x: number,
  z: number,
  timeS: number,
): { readonly tiltX: number; readonly tiltZ: number } {
  const eps = 0.08;
  const hCenter = sampleWaterWaveHeight(x, z, timeS);
  const hDx = sampleWaterWaveHeight(x + eps, z, timeS);
  const hDz = sampleWaterWaveHeight(x, z + eps, timeS);
  const dHdX = (hDx - hCenter) / eps;
  const dHdZ = (hDz - hCenter) / eps;
  return {
    tiltX: Math.max(-0.18, Math.min(0.18, dHdZ * 0.55)),
    tiltZ: Math.max(-0.18, Math.min(0.18, -dHdX * 0.55)),
  };
}
