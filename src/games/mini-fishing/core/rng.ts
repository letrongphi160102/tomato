export type RngFn = () => number;

/**
 * Deterministic Mulberry32 PRNG producing values in `[0, 1)` for repeatable tests & `mf_seed` (`GP-13`).
 */
export function createSeededRng(seed: number): RngFn {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function createDefaultRng(): RngFn {
  return () => Math.random();
}

export function resolveFishingRng(seed: number | null | undefined): RngFn {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return createSeededRng(Math.trunc(seed));
  }
  return createDefaultRng();
}
