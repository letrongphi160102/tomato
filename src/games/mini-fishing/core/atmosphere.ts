import { BALANCE } from '@/games/mini-fishing/config/balance';
import { PALETTES, type PeriodId, type ScenePalette } from '@/games/mini-fishing/config/palettes';
import { resolvePeriodForMinutes } from '@/games/mini-fishing/core/timeOfDay';

const MINUTES_PER_DAY = 24 * 60;

export type RgbTuple = [number, number, number];
export type Vec3Tuple = [number, number, number];

export interface AtmosphereState {
  period: PeriodId;
  fromPeriod: PeriodId;
  /** `0..1` smoothstep blend progress inside the first 10 minutes of `period` (`B7`, `AV-11`). */
  transitionProgress: number;
  skyTop: RgbTuple;
  skyMid: RgbTuple;
  skyHorizon: RgbTuple;
  sunColor: RgbTuple;
  sunIntensity: number;
  sunDir: Vec3Tuple;
  hemiSky: RgbTuple;
  hemiGround: RgbTuple;
  fillColor: RgbTuple;
  fillIntensity: number;
  fogColor: RgbTuple;
  fogNear: number;
  fogFar: number;
  waterShallow: RgbTuple;
  waterDeep: RgbTuple;
  cloudTop: RgbTuple;
  cloudMid: RgbTuple;
  cloudUnder: RgbTuple;
  mountainFarBase: RgbTuple;
  mountainFarPeak: RgbTuple;
  mountainMidBase: RgbTuple;
  mountainMidPeak: RgbTuple;
  mountainNearBase: RgbTuple;
  mountainNearPeak: RgbTuple;
  shoreWet: RgbTuple;
  shoreEarth: RgbTuple;
  shoreSun: RgbTuple;
  shoreShade: RgbTuple;
  foliageTint: RgbTuple;
  foliageSunHighlight: RgbTuple;
  foliageMid: RgbTuple;
  foliageCoolShadow: RgbTuple;
  woodBarkSun: RgbTuple;
  woodBarkShade: RgbTuple;
  rockLit: RgbTuple;
  rockShade: RgbTuple;
  farTreeNear: RgbTuple;
  farTreeFar: RgbTuple;
  fireflyColor: RgbTuple;
  dawnMistOpacity: number;
  nightFactor: number;
  bobberGlow: number;
}

interface ParsedPalette {
  readonly skyTop: RgbTuple;
  readonly skyMid: RgbTuple;
  readonly skyHorizon: RgbTuple;
  readonly sunColor: RgbTuple;
  readonly sunIntensity: number;
  readonly sunDir: Vec3Tuple;
  readonly hemiSky: RgbTuple;
  readonly hemiGround: RgbTuple;
  readonly fillColor: RgbTuple;
  readonly fillIntensity: number;
  readonly fogColor: RgbTuple;
  readonly fogNear: number;
  readonly fogFar: number;
  readonly waterShallow: RgbTuple;
  readonly waterDeep: RgbTuple;
  readonly cloudTop: RgbTuple;
  readonly cloudMid: RgbTuple;
  readonly cloudUnder: RgbTuple;
  readonly mountainFarBase: RgbTuple;
  readonly mountainFarPeak: RgbTuple;
  readonly mountainMidBase: RgbTuple;
  readonly mountainMidPeak: RgbTuple;
  readonly mountainNearBase: RgbTuple;
  readonly mountainNearPeak: RgbTuple;
  readonly shoreWet: RgbTuple;
  readonly shoreEarth: RgbTuple;
  readonly shoreSun: RgbTuple;
  readonly shoreShade: RgbTuple;
  readonly foliageTint: RgbTuple;
  readonly foliageSunHighlight: RgbTuple;
  readonly foliageMid: RgbTuple;
  readonly foliageCoolShadow: RgbTuple;
  readonly woodBarkSun: RgbTuple;
  readonly woodBarkShade: RgbTuple;
  readonly rockLit: RgbTuple;
  readonly rockShade: RgbTuple;
  readonly farTreeNear: RgbTuple;
  readonly farTreeFar: RgbTuple;
  readonly fireflyColor: RgbTuple;
  readonly dawnMistOpacity: number;
  readonly nightFactor: number;
  readonly bobberGlow: number;
}

function parseHexToSrgb(hex: string): RgbTuple {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const num = Number.parseInt(clean, 16);
  if (!Number.isFinite(num)) {
    return [1, 1, 1];
  }
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function normalizeVec3(raw: readonly [number, number, number]): Vec3Tuple {
  const len = Math.hypot(raw[0], raw[1], raw[2]) || 1;
  return [raw[0] / len, raw[1] / len, raw[2] / len];
}

function parsePalette(p: ScenePalette): ParsedPalette {
  return {
    skyTop: parseHexToSrgb(p.skyTop),
    skyMid: parseHexToSrgb(p.skyMid),
    skyHorizon: parseHexToSrgb(p.skyHorizon),
    sunColor: parseHexToSrgb(p.sunColor),
    sunIntensity: p.sunIntensity,
    sunDir: normalizeVec3(p.sunDir),
    hemiSky: parseHexToSrgb(p.hemiSky),
    hemiGround: parseHexToSrgb(p.hemiGround),
    fillColor: parseHexToSrgb(p.fillColor),
    fillIntensity: p.fillIntensity,
    fogColor: parseHexToSrgb(p.fogColor),
    fogNear: p.fogNear,
    fogFar: p.fogFar,
    waterShallow: parseHexToSrgb(p.waterShallow),
    waterDeep: parseHexToSrgb(p.waterDeep),
    cloudTop: parseHexToSrgb(p.cloudTop),
    cloudMid: parseHexToSrgb(p.cloudMid),
    cloudUnder: parseHexToSrgb(p.cloudUnder),
    mountainFarBase: parseHexToSrgb(p.mountainFarBase),
    mountainFarPeak: parseHexToSrgb(p.mountainFarPeak),
    mountainMidBase: parseHexToSrgb(p.mountainMidBase),
    mountainMidPeak: parseHexToSrgb(p.mountainMidPeak),
    mountainNearBase: parseHexToSrgb(p.mountainNearBase),
    mountainNearPeak: parseHexToSrgb(p.mountainNearPeak),
    shoreWet: parseHexToSrgb(p.shoreWet),
    shoreEarth: parseHexToSrgb(p.shoreEarth),
    shoreSun: parseHexToSrgb(p.shoreSun),
    shoreShade: parseHexToSrgb(p.shoreShade),
    foliageTint: parseHexToSrgb(p.foliageTint),
    foliageSunHighlight: parseHexToSrgb(p.foliageSunHighlight),
    foliageMid: parseHexToSrgb(p.foliageMid),
    foliageCoolShadow: parseHexToSrgb(p.foliageCoolShadow),
    woodBarkSun: parseHexToSrgb(p.woodBarkSun),
    woodBarkShade: parseHexToSrgb(p.woodBarkShade),
    rockLit: parseHexToSrgb(p.rockLit),
    rockShade: parseHexToSrgb(p.rockShade),
    farTreeNear: parseHexToSrgb(p.farTreeNear),
    farTreeFar: parseHexToSrgb(p.farTreeFar),
    fireflyColor: parseHexToSrgb(p.fireflyColor),
    dawnMistOpacity: p.dawnMistOpacity,
    nightFactor: p.nightFactor,
    bobberGlow: p.bobberGlow,
  };
}

const PARSED_PALETTES: Readonly<Record<PeriodId, ParsedPalette>> = {
  dawn: parsePalette(PALETTES.dawn),
  day: parsePalette(PALETTES.day),
  dusk: parsePalette(PALETTES.dusk),
  night: parsePalette(PALETTES.night),
};

export function getPreviousPeriod(period: PeriodId): PeriodId {
  switch (period) {
    case 'dawn':
      return 'night';
    case 'day':
      return 'dawn';
    case 'dusk':
      return 'day';
    case 'night':
      return 'dusk';
  }
}

function getMinutesSincePeriodStart(normalizedMinutes: number, period: PeriodId): number {
  const startMin = BALANCE.periodStartHour[period] * 60;
  if (period === 'night' && normalizedMinutes < startMin) {
    return normalizedMinutes + (MINUTES_PER_DAY - startMin);
  }
  return Math.max(0, normalizedMinutes - startMin);
}

function lerpScalar(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpTupleInto(a: RgbTuple, b: RgbTuple, t: number, out: RgbTuple): void {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
}

function lerpDirInto(a: Vec3Tuple, b: Vec3Tuple, t: number, out: Vec3Tuple): void {
  const x = a[0] + (b[0] - a[0]) * t;
  const y = a[1] + (b[1] - a[1]) * t;
  const z = a[2] + (b[2] - a[2]) * t;
  const len = Math.hypot(x, y, z) || 1;
  out[0] = x / len;
  out[1] = y / len;
  out[2] = z / len;
}

export function createMutableAtmosphereState(): AtmosphereState {
  const p = PARSED_PALETTES.day;
  return {
    period: 'day',
    fromPeriod: 'dawn',
    transitionProgress: 1,
    skyTop: [...p.skyTop],
    skyMid: [...p.skyMid],
    skyHorizon: [...p.skyHorizon],
    sunColor: [...p.sunColor],
    sunIntensity: p.sunIntensity,
    sunDir: [...p.sunDir],
    hemiSky: [...p.hemiSky],
    hemiGround: [...p.hemiGround],
    fillColor: [...p.fillColor],
    fillIntensity: p.fillIntensity,
    fogColor: [...p.fogColor],
    fogNear: p.fogNear,
    fogFar: p.fogFar,
    waterShallow: [...p.waterShallow],
    waterDeep: [...p.waterDeep],
    cloudTop: [...p.cloudTop],
    cloudMid: [...p.cloudMid],
    cloudUnder: [...p.cloudUnder],
    mountainFarBase: [...p.mountainFarBase],
    mountainFarPeak: [...p.mountainFarPeak],
    mountainMidBase: [...p.mountainMidBase],
    mountainMidPeak: [...p.mountainMidPeak],
    mountainNearBase: [...p.mountainNearBase],
    mountainNearPeak: [...p.mountainNearPeak],
    shoreWet: [...p.shoreWet],
    shoreEarth: [...p.shoreEarth],
    shoreSun: [...p.shoreSun],
    shoreShade: [...p.shoreShade],
    foliageTint: [...p.foliageTint],
    foliageSunHighlight: [...p.foliageSunHighlight],
    foliageMid: [...p.foliageMid],
    foliageCoolShadow: [...p.foliageCoolShadow],
    woodBarkSun: [...p.woodBarkSun],
    woodBarkShade: [...p.woodBarkShade],
    rockLit: [...p.rockLit],
    rockShade: [...p.rockShade],
    farTreeNear: [...p.farTreeNear],
    farTreeFar: [...p.farTreeFar],
    fireflyColor: [...p.fireflyColor],
    dawnMistOpacity: p.dawnMistOpacity,
    nightFactor: p.nightFactor,
    bobberGlow: p.bobberGlow,
  };
}

/**
 * Resolves fractional local minutes since midnight `[0..1440)` or the dev/preview `mf_time` override.
 */
export function resolveMinutesOfDayFromDate(now: Date, debugTimeMinutes?: number | null): number {
  if (typeof debugTimeMinutes === 'number' && Number.isFinite(debugTimeMinutes)) {
    return ((debugTimeMinutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  }
  return now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
}

/**
 * Populates `out` in-place with 0 allocations for `useFrame` (`TK-12`, `B7`, `AV-11`).
 * Interpolates smoothly over the first `BALANCE.periodTransitionMin` (10) minutes of each period.
 */
export function sampleAtmosphereInto(rawMinutes: number, out: AtmosphereState): AtmosphereState {
  const normalized = ((rawMinutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const period = resolvePeriodForMinutes(normalized);
  const fromPeriod = getPreviousPeriod(period);
  const elapsedMin = getMinutesSincePeriodStart(normalized, period);
  const windowMin = Math.max(0.001, BALANCE.periodTransitionMin);
  const rawT = Math.max(0, Math.min(1, elapsedMin / windowMin));
  const t = rawT * rawT * (3 - 2 * rawT);

  const a = PARSED_PALETTES[fromPeriod];
  const b = PARSED_PALETTES[period];

  out.period = period;
  out.fromPeriod = fromPeriod;
  out.transitionProgress = t;

  lerpTupleInto(a.skyTop, b.skyTop, t, out.skyTop);
  lerpTupleInto(a.skyMid, b.skyMid, t, out.skyMid);
  lerpTupleInto(a.skyHorizon, b.skyHorizon, t, out.skyHorizon);
  lerpTupleInto(a.sunColor, b.sunColor, t, out.sunColor);
  out.sunIntensity = lerpScalar(a.sunIntensity, b.sunIntensity, t);
  lerpDirInto(a.sunDir, b.sunDir, t, out.sunDir);
  lerpTupleInto(a.hemiSky, b.hemiSky, t, out.hemiSky);
  lerpTupleInto(a.hemiGround, b.hemiGround, t, out.hemiGround);
  lerpTupleInto(a.fillColor, b.fillColor, t, out.fillColor);
  out.fillIntensity = lerpScalar(a.fillIntensity, b.fillIntensity, t);
  lerpTupleInto(a.fogColor, b.fogColor, t, out.fogColor);
  out.fogNear = lerpScalar(a.fogNear, b.fogNear, t);
  out.fogFar = lerpScalar(a.fogFar, b.fogFar, t);
  lerpTupleInto(a.waterShallow, b.waterShallow, t, out.waterShallow);
  lerpTupleInto(a.waterDeep, b.waterDeep, t, out.waterDeep);
  lerpTupleInto(a.cloudTop, b.cloudTop, t, out.cloudTop);
  lerpTupleInto(a.cloudMid, b.cloudMid, t, out.cloudMid);
  lerpTupleInto(a.cloudUnder, b.cloudUnder, t, out.cloudUnder);
  lerpTupleInto(a.mountainFarBase, b.mountainFarBase, t, out.mountainFarBase);
  lerpTupleInto(a.mountainFarPeak, b.mountainFarPeak, t, out.mountainFarPeak);
  lerpTupleInto(a.mountainMidBase, b.mountainMidBase, t, out.mountainMidBase);
  lerpTupleInto(a.mountainMidPeak, b.mountainMidPeak, t, out.mountainMidPeak);
  lerpTupleInto(a.mountainNearBase, b.mountainNearBase, t, out.mountainNearBase);
  lerpTupleInto(a.mountainNearPeak, b.mountainNearPeak, t, out.mountainNearPeak);
  lerpTupleInto(a.shoreWet, b.shoreWet, t, out.shoreWet);
  lerpTupleInto(a.shoreEarth, b.shoreEarth, t, out.shoreEarth);
  lerpTupleInto(a.shoreSun, b.shoreSun, t, out.shoreSun);
  lerpTupleInto(a.shoreShade, b.shoreShade, t, out.shoreShade);
  lerpTupleInto(a.foliageTint, b.foliageTint, t, out.foliageTint);
  lerpTupleInto(a.foliageSunHighlight, b.foliageSunHighlight, t, out.foliageSunHighlight);
  lerpTupleInto(a.foliageMid, b.foliageMid, t, out.foliageMid);
  lerpTupleInto(a.foliageCoolShadow, b.foliageCoolShadow, t, out.foliageCoolShadow);
  lerpTupleInto(a.woodBarkSun, b.woodBarkSun, t, out.woodBarkSun);
  lerpTupleInto(a.woodBarkShade, b.woodBarkShade, t, out.woodBarkShade);
  lerpTupleInto(a.rockLit, b.rockLit, t, out.rockLit);
  lerpTupleInto(a.rockShade, b.rockShade, t, out.rockShade);
  lerpTupleInto(a.farTreeNear, b.farTreeNear, t, out.farTreeNear);
  lerpTupleInto(a.farTreeFar, b.farTreeFar, t, out.farTreeFar);
  lerpTupleInto(a.fireflyColor, b.fireflyColor, t, out.fireflyColor);
  out.dawnMistOpacity = lerpScalar(a.dawnMistOpacity, b.dawnMistOpacity, t);
  out.nightFactor = lerpScalar(a.nightFactor, b.nightFactor, t);
  out.bobberGlow = lerpScalar(a.bobberGlow, b.bobberGlow, t);

  return out;
}

export function sampleAtmosphere(rawMinutes: number): AtmosphereState {
  return sampleAtmosphereInto(rawMinutes, createMutableAtmosphereState());
}
