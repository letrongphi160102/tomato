export type PeriodId = 'dawn' | 'day' | 'dusk' | 'night';

export interface ScenePalette {
  readonly skyTop: string;
  readonly skyMid: string;
  readonly skyHorizon: string;
  readonly sunColor: string;
  readonly sunIntensity: number;
  readonly sunDir: readonly [number, number, number];
  readonly hemiSky: string;
  readonly hemiGround: string;
  readonly fillColor: string;
  readonly fillIntensity: number;
  readonly fogColor: string;
  readonly fogNear: number;
  readonly fogFar: number;
  readonly waterShallow: string;
  readonly waterDeep: string;
  readonly cloudTop: string;
  readonly cloudMid: string;
  readonly cloudUnder: string;
  readonly mountainFarBase: string;
  readonly mountainFarPeak: string;
  readonly mountainMidBase: string;
  readonly mountainMidPeak: string;
  readonly mountainNearBase: string;
  readonly mountainNearPeak: string;
  readonly shoreWet: string;
  readonly shoreEarth: string;
  readonly shoreSun: string;
  readonly shoreShade: string;
  readonly foliageTint: string;
  readonly foliageSunHighlight: string;
  readonly foliageMid: string;
  readonly foliageCoolShadow: string;
  readonly woodBarkSun: string;
  readonly woodBarkShade: string;
  readonly rockLit: string;
  readonly rockShade: string;
  readonly farTreeNear: string;
  readonly farTreeFar: string;
  readonly fireflyColor: string;
  readonly dawnMistOpacity: number;
  readonly nightFactor: number;
  readonly bobberGlow: number;
}

/**
 * Full 4-period color & lighting palettes from `docs/mini-fishing/04-hinh-anh-am-thanh.md` (Section 3).
 * Centralized here so sky dome, clouds, mountains, shore, bamboo, water, lights, fog,
 * fireflies & luminescent bobber all read from one config source (TK-13, AV-10, AV-11).
 */
export const PALETTES: Readonly<Record<PeriodId, ScenePalette>> = Object.freeze({
  dawn: Object.freeze({
    skyTop: '#9CB8E0',
    skyMid: '#D4C7DB',
    skyHorizon: '#FFD7B5',
    sunColor: '#FFC59A',
    sunIntensity: 0.9,
    sunDir: Object.freeze([-0.3, 0.21, -0.93] as const),
    hemiSky: '#CFE0FF',
    hemiGround: '#7A8B6A',
    fillColor: '#FFE8D6',
    fillIntensity: 0.42,
    fogColor: '#E9E2E6',
    fogNear: 12,
    fogFar: 62,
    waterShallow: '#8FB3B8',
    waterDeep: '#3F6672',
    cloudTop: '#FFF4E8',
    cloudMid: '#F3E0E4',
    cloudUnder: '#B9C0D8',
    mountainFarBase: '#D8CED8',
    mountainFarPeak: '#A6B1CB',
    mountainMidBase: '#B5B7C8',
    mountainMidPeak: '#8293B0',
    mountainNearBase: '#879FA4',
    mountainNearPeak: '#5F7F85',
    shoreWet: '#645A4A',
    shoreEarth: '#8B7459',
    shoreSun: '#84A86B',
    shoreShade: '#4B6B52',
    foliageTint: '#E0E8D2',
    foliageSunHighlight: '#D6D98B',
    foliageMid: '#6E9A61',
    foliageCoolShadow: '#2F4D4F',
    woodBarkSun: '#8B6D52',
    woodBarkShade: '#463C38',
    rockLit: '#9D9B8B',
    rockShade: '#545E5E',
    farTreeNear: '#6B8B7E',
    farTreeFar: '#93A6B2',
    fireflyColor: '#E6FF8F',
    dawnMistOpacity: 0.56,
    nightFactor: 0.0,
    bobberGlow: 0.14,
  }),
  day: Object.freeze({
    skyTop: '#58A8E8',
    skyMid: '#8AC8F3',
    skyHorizon: '#D6F0FF',
    sunColor: '#FFF3D6',
    sunIntensity: 1.4,
    sunDir: Object.freeze([-0.24, 0.42, -0.87] as const),
    hemiSky: '#DCEEFF',
    hemiGround: '#8A9A5B',
    fillColor: '#EEF6FF',
    fillIntensity: 0.45,
    fogColor: '#CFE6F2',
    fogNear: 20,
    fogFar: 95,
    waterShallow: '#5CC1B6',
    waterDeep: '#1E6A86',
    cloudTop: '#FFFDF8',
    cloudMid: '#EEF7FE',
    cloudUnder: '#C4DEF5',
    mountainFarBase: '#B5D5E8',
    mountainFarPeak: '#8CB6D2',
    mountainMidBase: '#95BFCE',
    mountainMidPeak: '#6D9EB2',
    mountainNearBase: '#78A89F',
    mountainNearPeak: '#53887D',
    shoreWet: '#6B5C43',
    shoreEarth: '#957752',
    shoreSun: '#82B559',
    shoreShade: '#4A7F4A',
    foliageTint: '#FFFFFF',
    foliageSunHighlight: '#CFE36B',
    foliageMid: '#589D50',
    foliageCoolShadow: '#2E6264',
    woodBarkSun: '#8F6A47',
    woodBarkShade: '#453528',
    rockLit: '#9CA195',
    rockShade: '#506462',
    farTreeNear: '#588E77',
    farTreeFar: '#7DA8B5',
    fireflyColor: '#E6FF8F',
    dawnMistOpacity: 0.0,
    nightFactor: 0.0,
    bobberGlow: 0.0,
  }),
  dusk: Object.freeze({
    skyTop: '#4E5A97',
    skyMid: '#B86E7E',
    skyHorizon: '#FF9A62',
    sunColor: '#FF8145',
    sunIntensity: 1.0,
    sunDir: Object.freeze([0.22, 0.17, -0.96] as const),
    hemiSky: '#FFB58A',
    hemiGround: '#4E4A5E',
    fillColor: '#FFCCA8',
    fillIntensity: 0.42,
    fogColor: '#E7A58C',
    fogNear: 16,
    fogFar: 75,
    waterShallow: '#D98A63',
    waterDeep: '#3B3F6E',
    cloudTop: '#FFD8A8',
    cloudMid: '#E69A86',
    cloudUnder: '#6F5B84',
    mountainFarBase: '#C8908E',
    mountainFarPeak: '#7D668F',
    mountainMidBase: '#9D6E7B',
    mountainMidPeak: '#5C527B',
    mountainNearBase: '#725A6A',
    mountainNearPeak: '#464360',
    shoreWet: '#5B4239',
    shoreEarth: '#885C47',
    shoreSun: '#A1834C',
    shoreShade: '#494B49',
    foliageTint: '#FFD3AF',
    foliageSunHighlight: '#E9AA5B',
    foliageMid: '#797E49',
    foliageCoolShadow: '#313251',
    woodBarkSun: '#8A5640',
    woodBarkShade: '#3C2A32',
    rockLit: '#987E73',
    rockShade: '#4A4154',
    farTreeNear: '#5E5366',
    farTreeFar: '#856F86',
    fireflyColor: '#E6FF8F',
    dawnMistOpacity: 0.1,
    nightFactor: 0.06,
    bobberGlow: 0.28,
  }),
  night: Object.freeze({
    skyTop: '#0A1330',
    skyMid: '#15244E',
    skyHorizon: '#243561',
    sunColor: '#AFC4FF',
    sunIntensity: 0.56,
    sunDir: Object.freeze([-0.16, 0.25, -0.955] as const),
    hemiSky: '#3B4F86',
    hemiGround: '#1B2A38',
    fillColor: '#6F89BF',
    fillIntensity: 0.54,
    fogColor: '#18244A',
    fogNear: 15,
    fogFar: 72,
    waterShallow: '#1B2F55',
    waterDeep: '#0A1230',
    cloudTop: '#4A5F94',
    cloudMid: '#2D3E6A',
    cloudUnder: '#162143',
    mountainFarBase: '#253762',
    mountainFarPeak: '#1A294E',
    mountainMidBase: '#1E3156',
    mountainMidPeak: '#152544',
    mountainNearBase: '#1B2E47',
    mountainNearPeak: '#14253B',
    shoreWet: '#1B2838',
    shoreEarth: '#273444',
    shoreSun: '#2F5056',
    shoreShade: '#162838',
    foliageTint: '#6B8CA8',
    foliageSunHighlight: '#5E84A2',
    foliageMid: '#274857',
    foliageCoolShadow: '#112036',
    woodBarkSun: '#3B485A',
    woodBarkShade: '#182130',
    rockLit: '#42556B',
    rockShade: '#1B283B',
    farTreeNear: '#1C304A',
    farTreeFar: '#223659',
    fireflyColor: '#E6FF8F',
    dawnMistOpacity: 0.08,
    nightFactor: 1.0,
    bobberGlow: 1.0,
  }),
});
