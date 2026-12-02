import type { FlappyOrbsMapId, FlappyOrbsSkinId } from '@/lib/flappy-orbs/catalog';
import type { WeightedDeckItem } from '@/lib/flappy-orbs/parallax-deck';

export type RgbTuple = readonly [number, number, number];

export interface TimeOfDayPalette {
  readonly zenith: RgbTuple;
  readonly horizon: RgbTuple;
  readonly cloudRim: RgbTuple;
  readonly sunColor: RgbTuple;
  readonly fog: RgbTuple;
  readonly starIntensity: number;
  readonly cloudDensity: number;
}

export interface SkyCycleSpec {
  readonly dawn: TimeOfDayPalette;
  readonly day: TimeOfDayPalette;
  readonly sunset: TimeOfDayPalette;
  readonly night: TimeOfDayPalette;
}

export type BiomeAmbientKind =
  'bokeh' | 'spray' | 'sparkles' | 'fireflies' | 'mist' | 'sand' | 'snow' | 'leaves' | 'petals';

export type ScenicArchetype =
  | 'city_tower'
  | 'city_bridge'
  | 'city_billboard'
  | 'city_watertower'
  | 'ocean_island'
  | 'ocean_lighthouse'
  | 'ocean_sailboat'
  | 'ocean_seastack'
  | 'beach_palm'
  | 'beach_cabana'
  | 'beach_cliff'
  | 'beach_dune'
  | 'forest_redwood'
  | 'forest_pine_ridge'
  | 'forest_cabin'
  | 'forest_waterfall'
  | 'mountain_peak'
  | 'mountain_ridge'
  | 'mountain_tower'
  | 'mountain_pine'
  | 'desert_dune'
  | 'desert_mesa'
  | 'desert_cactus'
  | 'desert_pyramid'
  | 'snow_peak'
  | 'snow_pine'
  | 'snow_chalet'
  | 'snow_spire'
  | 'country_hill'
  | 'country_windmill'
  | 'country_barn'
  | 'country_cottage'
  | 'meadow_hill'
  | 'meadow_oak'
  | 'meadow_fence'
  | 'meadow_brook'
  | 'flower_terrace'
  | 'flower_gazebo'
  | 'flower_sakura'
  | 'flower_arch'
  | 'christmas_tree'
  | 'christmas_house'
  | 'christmas_lamp'
  | 'christmas_sleigh';

export interface BiomeScenicDescriptor extends WeightedDeckItem {
  readonly id: string;
  readonly layer: 'far' | 'mid';
  readonly archetype: ScenicArchetype;
  readonly variant: number;
  readonly width: number;
  readonly height: number;
  readonly weight: number;
}

export interface BiomeObstacleTheme {
  readonly bodyBase: string;
  readonly bodyLight: string;
  readonly bodyShadow: string;
  readonly capBase: string;
  readonly capAccent: string;
  readonly pattern:
    | 'neon_glass'
    | 'coral'
    | 'bamboo'
    | 'moss_bark'
    | 'granite'
    | 'sandstone'
    | 'icicle'
    | 'brick_silo'
    | 'oak_hedge'
    | 'floral_trellis'
    | 'candy_cane';
}

export interface BiomeGroundTheme {
  readonly topStrip: string;
  readonly midFill: string;
  readonly deepFill: string;
  readonly accent: string;
  readonly style:
    'asphalt' | 'wave' | 'sand' | 'moss' | 'slate' | 'dune' | 'snow' | 'grass' | 'flowerbed';
}

export interface BiomeAmbienceAudioSpec {
  readonly filterType: 'lowpass' | 'bandpass';
  readonly baseFreq: number;
  readonly q: number;
  readonly gain: number;
  readonly lfoRate: number;
}

export interface BiomeManifest {
  readonly id: FlappyOrbsMapId;
  readonly previewGradient: string;
  readonly accentHex: string;
  readonly skyCycle: SkyCycleSpec;
  readonly hasWaterReflection: boolean;
  readonly waterTintRgb: RgbTuple;
  readonly auroraStrength: number;
  readonly godRayColorHex: number | null;
  readonly godRayAlpha: number;
  readonly ambientKind: BiomeAmbientKind;
  readonly ambientColorRgb: RgbTuple;
  readonly farSilhouetteHex: string;
  readonly midSilhouetteHex: string;
  readonly accentDetailHex: string;
  readonly obstacle: BiomeObstacleTheme;
  readonly ground: BiomeGroundTheme;
  readonly scenicPieces: readonly BiomeScenicDescriptor[];
  readonly ambience: BiomeAmbienceAudioSpec;
}

export interface OrbSkinManifest {
  readonly id: FlappyOrbsSkinId;
  readonly shaderId: number;
  readonly swatchGradient: string;
  readonly ringHex: string;
  readonly primaryRgb: RgbTuple;
  readonly secondaryRgb: RgbTuple;
  readonly glowRgb: RgbTuple;
  readonly trailRgb: RgbTuple;
  readonly isRainbowTrail: boolean;
}

export const BIOME_MANIFESTS: Readonly<Record<FlappyOrbsMapId, BiomeManifest>> = Object.freeze({
  city: {
    id: 'city',
    previewGradient: 'linear-gradient(135deg, #1d3557 0%, #457b9d 48%, #f4a261 100%)',
    accentHex: '#38bdf8',
    skyCycle: {
      dawn: {
        zenith: [0.16, 0.25, 0.45],
        horizon: [0.95, 0.62, 0.52],
        cloudRim: [1.0, 0.82, 0.72],
        sunColor: [1.0, 0.85, 0.62],
        fog: [0.76, 0.56, 0.58],
        starIntensity: 0.2,
        cloudDensity: 0.45,
      },
      day: {
        zenith: [0.16, 0.48, 0.82],
        horizon: [0.64, 0.84, 0.96],
        cloudRim: [1.0, 0.99, 0.96],
        sunColor: [1.0, 0.97, 0.86],
        fog: [0.58, 0.76, 0.9],
        starIntensity: 0.0,
        cloudDensity: 0.52,
      },
      sunset: {
        zenith: [0.18, 0.14, 0.36],
        horizon: [0.96, 0.44, 0.3],
        cloudRim: [1.0, 0.66, 0.42],
        sunColor: [1.0, 0.56, 0.24],
        fog: [0.72, 0.34, 0.38],
        starIntensity: 0.28,
        cloudDensity: 0.55,
      },
      night: {
        zenith: [0.04, 0.06, 0.16],
        horizon: [0.14, 0.16, 0.34],
        cloudRim: [0.32, 0.46, 0.72],
        sunColor: [0.85, 0.92, 1.0],
        fog: [0.12, 0.15, 0.3],
        starIntensity: 0.92,
        cloudDensity: 0.36,
      },
    },
    hasWaterReflection: false,
    waterTintRgb: [0.12, 0.22, 0.38],
    auroraStrength: 0,
    godRayColorHex: 0xffe4b5,
    godRayAlpha: 0.08,
    ambientKind: 'bokeh',
    ambientColorRgb: [0.45, 0.85, 1.0],
    farSilhouetteHex: '#2c3e5e',
    midSilhouetteHex: '#1b2842',
    accentDetailHex: '#fde047',
    obstacle: {
      bodyBase: '#27354d',
      bodyLight: '#496187',
      bodyShadow: '#151f30',
      capBase: '#334866',
      capAccent: '#38bdf8',
      pattern: 'neon_glass',
    },
    ground: {
      topStrip: '#475569',
      midFill: '#1e293b',
      deepFill: '#0f172a',
      accent: '#38bdf8',
      style: 'asphalt',
    },
    scenicPieces: [
      {
        id: 'city_far_1',
        layer: 'far',
        archetype: 'city_tower',
        variant: 0,
        width: 150,
        height: 220,
        weight: 3,
      },
      {
        id: 'city_far_2',
        layer: 'far',
        archetype: 'city_tower',
        variant: 1,
        width: 170,
        height: 250,
        weight: 2,
      },
      {
        id: 'city_far_3',
        layer: 'far',
        archetype: 'city_bridge',
        variant: 0,
        width: 220,
        height: 150,
        weight: 2,
      },
      {
        id: 'city_far_4',
        layer: 'far',
        archetype: 'city_tower',
        variant: 2,
        width: 140,
        height: 200,
        weight: 2,
      },
      {
        id: 'city_mid_1',
        layer: 'mid',
        archetype: 'city_tower',
        variant: 3,
        width: 130,
        height: 260,
        weight: 3,
      },
      {
        id: 'city_mid_2',
        layer: 'mid',
        archetype: 'city_billboard',
        variant: 0,
        width: 145,
        height: 210,
        weight: 2,
      },
      {
        id: 'city_mid_3',
        layer: 'mid',
        archetype: 'city_watertower',
        variant: 0,
        width: 120,
        height: 200,
        weight: 2,
      },
      {
        id: 'city_mid_4',
        layer: 'mid',
        archetype: 'city_tower',
        variant: 4,
        width: 165,
        height: 275,
        weight: 3,
      },
      {
        id: 'city_mid_5',
        layer: 'mid',
        archetype: 'city_billboard',
        variant: 1,
        width: 135,
        height: 190,
        weight: 2,
      },
    ],
    ambience: { filterType: 'lowpass', baseFreq: 260, q: 0.8, gain: 0.015, lfoRate: 0.14 },
  },

  ocean: {
    id: 'ocean',
    previewGradient: 'linear-gradient(135deg, #0369a1 0%, #0ea5e9 52%, #38bdf8 100%)',
    accentHex: '#0ea5e9',
    skyCycle: {
      dawn: {
        zenith: [0.14, 0.34, 0.56],
        horizon: [0.96, 0.72, 0.6],
        cloudRim: [1.0, 0.88, 0.78],
        sunColor: [1.0, 0.88, 0.66],
        fog: [0.68, 0.76, 0.84],
        starIntensity: 0.15,
        cloudDensity: 0.48,
      },
      day: {
        zenith: [0.05, 0.42, 0.78],
        horizon: [0.46, 0.84, 0.96],
        cloudRim: [1.0, 1.0, 1.0],
        sunColor: [1.0, 0.98, 0.88],
        fog: [0.45, 0.78, 0.92],
        starIntensity: 0.0,
        cloudDensity: 0.5,
      },
      sunset: {
        zenith: [0.16, 0.22, 0.46],
        horizon: [0.98, 0.54, 0.32],
        cloudRim: [1.0, 0.74, 0.48],
        sunColor: [1.0, 0.64, 0.26],
        fog: [0.74, 0.48, 0.42],
        starIntensity: 0.25,
        cloudDensity: 0.52,
      },
      night: {
        zenith: [0.02, 0.08, 0.2],
        horizon: [0.06, 0.22, 0.38],
        cloudRim: [0.35, 0.65, 0.82],
        sunColor: [0.84, 0.95, 1.0],
        fog: [0.06, 0.18, 0.32],
        starIntensity: 0.95,
        cloudDensity: 0.35,
      },
    },
    hasWaterReflection: true,
    waterTintRgb: [0.05, 0.36, 0.58],
    auroraStrength: 0,
    godRayColorHex: 0xcffafe,
    godRayAlpha: 0.12,
    ambientKind: 'spray',
    ambientColorRgb: [0.75, 0.95, 1.0],
    farSilhouetteHex: '#1e5b82',
    midSilhouetteHex: '#13405e',
    accentDetailHex: '#f8fafc',
    obstacle: {
      bodyBase: '#0f5e78',
      bodyLight: '#2ca2be',
      bodyShadow: '#083a4d',
      capBase: '#1b7f9e',
      capAccent: '#fb7185',
      pattern: 'coral',
    },
    ground: {
      topStrip: '#38bdf8',
      midFill: '#0369a1',
      deepFill: '#0c4a6e',
      accent: '#e0f2fe',
      style: 'wave',
    },
    scenicPieces: [
      {
        id: 'ocean_far_1',
        layer: 'far',
        archetype: 'ocean_island',
        variant: 0,
        width: 220,
        height: 120,
        weight: 3,
      },
      {
        id: 'ocean_far_2',
        layer: 'far',
        archetype: 'ocean_seastack',
        variant: 0,
        width: 130,
        height: 150,
        weight: 2,
      },
      {
        id: 'ocean_far_3',
        layer: 'far',
        archetype: 'ocean_island',
        variant: 1,
        width: 250,
        height: 105,
        weight: 2,
      },
      {
        id: 'ocean_mid_1',
        layer: 'mid',
        archetype: 'ocean_lighthouse',
        variant: 0,
        width: 130,
        height: 220,
        weight: 2,
      },
      {
        id: 'ocean_mid_2',
        layer: 'mid',
        archetype: 'ocean_sailboat',
        variant: 0,
        width: 110,
        height: 140,
        weight: 3,
      },
      {
        id: 'ocean_mid_3',
        layer: 'mid',
        archetype: 'ocean_seastack',
        variant: 1,
        width: 150,
        height: 175,
        weight: 2,
      },
      {
        id: 'ocean_mid_4',
        layer: 'mid',
        archetype: 'ocean_sailboat',
        variant: 1,
        width: 95,
        height: 125,
        weight: 3,
      },
      {
        id: 'ocean_mid_5',
        layer: 'mid',
        archetype: 'ocean_island',
        variant: 2,
        width: 190,
        height: 135,
        weight: 2,
      },
    ],
    ambience: { filterType: 'bandpass', baseFreq: 420, q: 0.7, gain: 0.022, lfoRate: 0.22 },
  },

  beach: {
    id: 'beach',
    previewGradient: 'linear-gradient(135deg, #06b6d4 0%, #38bdf8 48%, #fbbf24 100%)',
    accentHex: '#f59e0b',
    skyCycle: {
      dawn: {
        zenith: [0.22, 0.5, 0.74],
        horizon: [0.98, 0.78, 0.62],
        cloudRim: [1.0, 0.92, 0.8],
        sunColor: [1.0, 0.88, 0.6],
        fog: [0.85, 0.78, 0.72],
        starIntensity: 0.12,
        cloudDensity: 0.42,
      },
      day: {
        zenith: [0.08, 0.56, 0.88],
        horizon: [0.58, 0.91, 0.98],
        cloudRim: [1.0, 1.0, 0.98],
        sunColor: [1.0, 0.96, 0.78],
        fog: [0.58, 0.86, 0.94],
        starIntensity: 0.0,
        cloudDensity: 0.46,
      },
      sunset: {
        zenith: [0.28, 0.2, 0.48],
        horizon: [1.0, 0.48, 0.36],
        cloudRim: [1.0, 0.72, 0.5],
        sunColor: [1.0, 0.58, 0.25],
        fog: [0.88, 0.52, 0.44],
        starIntensity: 0.25,
        cloudDensity: 0.5,
      },
      night: {
        zenith: [0.04, 0.09, 0.24],
        horizon: [0.1, 0.24, 0.42],
        cloudRim: [0.42, 0.64, 0.84],
        sunColor: [0.92, 0.96, 1.0],
        fog: [0.08, 0.2, 0.34],
        starIntensity: 0.92,
        cloudDensity: 0.32,
      },
    },
    hasWaterReflection: true,
    waterTintRgb: [0.09, 0.56, 0.68],
    auroraStrength: 0,
    godRayColorHex: 0xfef08a,
    godRayAlpha: 0.14,
    ambientKind: 'sparkles',
    ambientColorRgb: [1.0, 0.93, 0.68],
    farSilhouetteHex: '#297296',
    midSilhouetteHex: '#1f594f',
    accentDetailHex: '#fbbf24',
    obstacle: {
      bodyBase: '#8c6239',
      bodyLight: '#c49a6c',
      bodyShadow: '#593c1f',
      capBase: '#a67c52',
      capAccent: '#2dd4bf',
      pattern: 'bamboo',
    },
    ground: {
      topStrip: '#fde68a',
      midFill: '#eab308',
      deepFill: '#b45309',
      accent: '#38bdf8',
      style: 'sand',
    },
    scenicPieces: [
      {
        id: 'beach_far_1',
        layer: 'far',
        archetype: 'beach_cliff',
        variant: 0,
        width: 220,
        height: 150,
        weight: 2,
      },
      {
        id: 'beach_far_2',
        layer: 'far',
        archetype: 'beach_dune',
        variant: 0,
        width: 210,
        height: 100,
        weight: 3,
      },
      {
        id: 'beach_far_3',
        layer: 'far',
        archetype: 'ocean_sailboat',
        variant: 0,
        width: 100,
        height: 120,
        weight: 2,
      },
      {
        id: 'beach_mid_1',
        layer: 'mid',
        archetype: 'beach_palm',
        variant: 0,
        width: 150,
        height: 240,
        weight: 3,
      },
      {
        id: 'beach_mid_2',
        layer: 'mid',
        archetype: 'beach_cabana',
        variant: 0,
        width: 145,
        height: 155,
        weight: 2,
      },
      {
        id: 'beach_mid_3',
        layer: 'mid',
        archetype: 'beach_palm',
        variant: 1,
        width: 140,
        height: 220,
        weight: 3,
      },
      {
        id: 'beach_mid_4',
        layer: 'mid',
        archetype: 'beach_dune',
        variant: 1,
        width: 190,
        height: 110,
        weight: 2,
      },
      {
        id: 'beach_mid_5',
        layer: 'mid',
        archetype: 'beach_cabana',
        variant: 1,
        width: 135,
        height: 145,
        weight: 2,
      },
    ],
    ambience: { filterType: 'bandpass', baseFreq: 480, q: 0.65, gain: 0.02, lfoRate: 0.18 },
  },

  forest: {
    id: 'forest',
    previewGradient: 'linear-gradient(135deg, #14532d 0%, #15803d 52%, #86efac 100%)',
    accentHex: '#22c55e',
    skyCycle: {
      dawn: {
        zenith: [0.14, 0.34, 0.3],
        horizon: [0.82, 0.86, 0.62],
        cloudRim: [0.98, 0.94, 0.78],
        sunColor: [1.0, 0.92, 0.66],
        fog: [0.46, 0.64, 0.52],
        starIntensity: 0.14,
        cloudDensity: 0.45,
      },
      day: {
        zenith: [0.12, 0.48, 0.56],
        horizon: [0.64, 0.88, 0.78],
        cloudRim: [0.98, 1.0, 0.95],
        sunColor: [1.0, 0.97, 0.8],
        fog: [0.42, 0.72, 0.58],
        starIntensity: 0.0,
        cloudDensity: 0.48,
      },
      sunset: {
        zenith: [0.16, 0.22, 0.34],
        horizon: [0.92, 0.55, 0.3],
        cloudRim: [1.0, 0.76, 0.46],
        sunColor: [1.0, 0.65, 0.28],
        fog: [0.56, 0.44, 0.34],
        starIntensity: 0.26,
        cloudDensity: 0.5,
      },
      night: {
        zenith: [0.03, 0.09, 0.14],
        horizon: [0.08, 0.22, 0.24],
        cloudRim: [0.28, 0.52, 0.54],
        sunColor: [0.82, 0.96, 0.92],
        fog: [0.07, 0.18, 0.2],
        starIntensity: 0.9,
        cloudDensity: 0.35,
      },
    },
    hasWaterReflection: false,
    waterTintRgb: [0.08, 0.28, 0.22],
    auroraStrength: 0,
    godRayColorHex: 0xd9f99d,
    godRayAlpha: 0.16,
    ambientKind: 'fireflies',
    ambientColorRgb: [0.78, 1.0, 0.42],
    farSilhouetteHex: '#1f4d3a',
    midSilhouetteHex: '#133626',
    accentDetailHex: '#86efac',
    obstacle: {
      bodyBase: '#4d331f',
      bodyLight: '#735032',
      bodyShadow: '#2e1d10',
      capBase: '#2f6838',
      capAccent: '#4ade80',
      pattern: 'moss_bark',
    },
    ground: {
      topStrip: '#22c55e',
      midFill: '#166534',
      deepFill: '#14532d',
      accent: '#86efac',
      style: 'moss',
    },
    scenicPieces: [
      {
        id: 'forest_far_1',
        layer: 'far',
        archetype: 'forest_pine_ridge',
        variant: 0,
        width: 240,
        height: 175,
        weight: 3,
      },
      {
        id: 'forest_far_2',
        layer: 'far',
        archetype: 'forest_pine_ridge',
        variant: 1,
        width: 220,
        height: 155,
        weight: 3,
      },
      {
        id: 'forest_far_3',
        layer: 'far',
        archetype: 'forest_waterfall',
        variant: 0,
        width: 170,
        height: 195,
        weight: 2,
      },
      {
        id: 'forest_mid_1',
        layer: 'mid',
        archetype: 'forest_redwood',
        variant: 0,
        width: 155,
        height: 270,
        weight: 3,
      },
      {
        id: 'forest_mid_2',
        layer: 'mid',
        archetype: 'forest_redwood',
        variant: 1,
        width: 140,
        height: 245,
        weight: 3,
      },
      {
        id: 'forest_mid_3',
        layer: 'mid',
        archetype: 'forest_cabin',
        variant: 0,
        width: 155,
        height: 165,
        weight: 2,
      },
      {
        id: 'forest_mid_4',
        layer: 'mid',
        archetype: 'forest_pine_ridge',
        variant: 2,
        width: 190,
        height: 195,
        weight: 2,
      },
      {
        id: 'forest_mid_5',
        layer: 'mid',
        archetype: 'forest_redwood',
        variant: 2,
        width: 165,
        height: 260,
        weight: 2,
      },
    ],
    ambience: { filterType: 'bandpass', baseFreq: 560, q: 1.1, gain: 0.016, lfoRate: 0.3 },
  },

  mountain: {
    id: 'mountain',
    previewGradient: 'linear-gradient(135deg, #334155 0%, #64748b 50%, #e2e8f0 100%)',
    accentHex: '#94a3b8',
    skyCycle: {
      dawn: {
        zenith: [0.18, 0.28, 0.5],
        horizon: [0.94, 0.68, 0.66],
        cloudRim: [1.0, 0.86, 0.82],
        sunColor: [1.0, 0.88, 0.72],
        fog: [0.7, 0.64, 0.72],
        starIntensity: 0.22,
        cloudDensity: 0.5,
      },
      day: {
        zenith: [0.14, 0.42, 0.76],
        horizon: [0.72, 0.86, 0.96],
        cloudRim: [1.0, 1.0, 1.0],
        sunColor: [1.0, 0.98, 0.9],
        fog: [0.64, 0.78, 0.9],
        starIntensity: 0.0,
        cloudDensity: 0.54,
      },
      sunset: {
        zenith: [0.2, 0.16, 0.42],
        horizon: [0.94, 0.46, 0.42],
        cloudRim: [1.0, 0.68, 0.58],
        sunColor: [1.0, 0.56, 0.36],
        fog: [0.66, 0.42, 0.52],
        starIntensity: 0.34,
        cloudDensity: 0.48,
      },
      night: {
        zenith: [0.03, 0.05, 0.16],
        horizon: [0.11, 0.16, 0.32],
        cloudRim: [0.42, 0.54, 0.76],
        sunColor: [0.9, 0.95, 1.0],
        fog: [0.1, 0.14, 0.28],
        starIntensity: 1.0,
        cloudDensity: 0.3,
      },
    },
    hasWaterReflection: false,
    waterTintRgb: [0.16, 0.22, 0.34],
    auroraStrength: 0,
    godRayColorHex: 0xf1f5f9,
    godRayAlpha: 0.1,
    ambientKind: 'mist',
    ambientColorRgb: [0.88, 0.94, 1.0],
    farSilhouetteHex: '#475569',
    midSilhouetteHex: '#334155',
    accentDetailHex: '#f8fafc',
    obstacle: {
      bodyBase: '#526072',
      bodyLight: '#7d8fa6',
      bodyShadow: '#2f3845',
      capBase: '#cbd5e1',
      capAccent: '#f8fafc',
      pattern: 'granite',
    },
    ground: {
      topStrip: '#94a3b8',
      midFill: '#475569',
      deepFill: '#1e293b',
      accent: '#e2e8f0',
      style: 'slate',
    },
    scenicPieces: [
      {
        id: 'mtn_far_1',
        layer: 'far',
        archetype: 'mountain_peak',
        variant: 0,
        width: 260,
        height: 245,
        weight: 3,
      },
      {
        id: 'mtn_far_2',
        layer: 'far',
        archetype: 'mountain_peak',
        variant: 1,
        width: 240,
        height: 225,
        weight: 3,
      },
      {
        id: 'mtn_far_3',
        layer: 'far',
        archetype: 'mountain_ridge',
        variant: 0,
        width: 260,
        height: 185,
        weight: 2,
      },
      {
        id: 'mtn_mid_1',
        layer: 'mid',
        archetype: 'mountain_ridge',
        variant: 1,
        width: 210,
        height: 195,
        weight: 3,
      },
      {
        id: 'mtn_mid_2',
        layer: 'mid',
        archetype: 'mountain_tower',
        variant: 0,
        width: 130,
        height: 215,
        weight: 2,
      },
      {
        id: 'mtn_mid_3',
        layer: 'mid',
        archetype: 'mountain_pine',
        variant: 0,
        width: 155,
        height: 175,
        weight: 3,
      },
      {
        id: 'mtn_mid_4',
        layer: 'mid',
        archetype: 'mountain_peak',
        variant: 2,
        width: 210,
        height: 220,
        weight: 2,
      },
      {
        id: 'mtn_mid_5',
        layer: 'mid',
        archetype: 'mountain_pine',
        variant: 1,
        width: 145,
        height: 160,
        weight: 2,
      },
    ],
    ambience: { filterType: 'bandpass', baseFreq: 340, q: 1.4, gain: 0.018, lfoRate: 0.16 },
  },

  desert: {
    id: 'desert',
    previewGradient: 'linear-gradient(135deg, #c2410c 0%, #f59e0b 52%, #fde68a 100%)',
    accentHex: '#f97316',
    skyCycle: {
      dawn: {
        zenith: [0.34, 0.24, 0.42],
        horizon: [0.98, 0.64, 0.36],
        cloudRim: [1.0, 0.84, 0.56],
        sunColor: [1.0, 0.82, 0.44],
        fog: [0.88, 0.6, 0.42],
        starIntensity: 0.18,
        cloudDensity: 0.28,
      },
      day: {
        zenith: [0.22, 0.52, 0.8],
        horizon: [0.96, 0.84, 0.64],
        cloudRim: [1.0, 0.96, 0.86],
        sunColor: [1.0, 0.95, 0.72],
        fog: [0.92, 0.78, 0.56],
        starIntensity: 0.0,
        cloudDensity: 0.26,
      },
      sunset: {
        zenith: [0.28, 0.12, 0.32],
        horizon: [0.96, 0.36, 0.2],
        cloudRim: [1.0, 0.62, 0.34],
        sunColor: [1.0, 0.46, 0.18],
        fog: [0.84, 0.38, 0.28],
        starIntensity: 0.3,
        cloudDensity: 0.34,
      },
      night: {
        zenith: [0.05, 0.04, 0.18],
        horizon: [0.18, 0.12, 0.32],
        cloudRim: [0.46, 0.38, 0.66],
        sunColor: [0.94, 0.92, 1.0],
        fog: [0.16, 0.11, 0.28],
        starIntensity: 1.0,
        cloudDensity: 0.2,
      },
    },
    hasWaterReflection: false,
    waterTintRgb: [0.55, 0.32, 0.16],
    auroraStrength: 0,
    godRayColorHex: 0xfde68a,
    godRayAlpha: 0.15,
    ambientKind: 'sand',
    ambientColorRgb: [1.0, 0.84, 0.52],
    farSilhouetteHex: '#9a4f26',
    midSilhouetteHex: '#783515',
    accentDetailHex: '#fcd34d',
    obstacle: {
      bodyBase: '#b4692e',
      bodyLight: '#e09a52',
      bodyShadow: '#733b14',
      capBase: '#ca8a04',
      capAccent: '#fde047',
      pattern: 'sandstone',
    },
    ground: {
      topStrip: '#f59e0b',
      midFill: '#b45309',
      deepFill: '#78350f',
      accent: '#fde68a',
      style: 'dune',
    },
    scenicPieces: [
      {
        id: 'desert_far_1',
        layer: 'far',
        archetype: 'desert_pyramid',
        variant: 0,
        width: 220,
        height: 170,
        weight: 2,
      },
      {
        id: 'desert_far_2',
        layer: 'far',
        archetype: 'desert_mesa',
        variant: 0,
        width: 240,
        height: 145,
        weight: 3,
      },
      {
        id: 'desert_far_3',
        layer: 'far',
        archetype: 'desert_dune',
        variant: 0,
        width: 260,
        height: 110,
        weight: 3,
      },
      {
        id: 'desert_mid_1',
        layer: 'mid',
        archetype: 'desert_cactus',
        variant: 0,
        width: 110,
        height: 185,
        weight: 3,
      },
      {
        id: 'desert_mid_2',
        layer: 'mid',
        archetype: 'desert_dune',
        variant: 1,
        width: 230,
        height: 120,
        weight: 3,
      },
      {
        id: 'desert_mid_3',
        layer: 'mid',
        archetype: 'desert_mesa',
        variant: 1,
        width: 185,
        height: 165,
        weight: 2,
      },
      {
        id: 'desert_mid_4',
        layer: 'mid',
        archetype: 'desert_cactus',
        variant: 1,
        width: 125,
        height: 170,
        weight: 3,
      },
      {
        id: 'desert_mid_5',
        layer: 'mid',
        archetype: 'desert_pyramid',
        variant: 1,
        width: 175,
        height: 150,
        weight: 2,
      },
    ],
    ambience: { filterType: 'bandpass', baseFreq: 680, q: 1.6, gain: 0.015, lfoRate: 0.25 },
  },

  snowy_valley: {
    id: 'snowy_valley',
    previewGradient: 'linear-gradient(135deg, #1e3a8a 0%, #38bdf8 48%, #a7f3d0 100%)',
    accentHex: '#67e8f9',
    skyCycle: {
      dawn: {
        zenith: [0.18, 0.34, 0.56],
        horizon: [0.92, 0.78, 0.88],
        cloudRim: [1.0, 0.92, 0.96],
        sunColor: [1.0, 0.92, 0.86],
        fog: [0.78, 0.84, 0.94],
        starIntensity: 0.3,
        cloudDensity: 0.44,
      },
      day: {
        zenith: [0.22, 0.52, 0.82],
        horizon: [0.8, 0.92, 0.99],
        cloudRim: [1.0, 1.0, 1.0],
        sunColor: [0.98, 0.99, 1.0],
        fog: [0.76, 0.89, 0.98],
        starIntensity: 0.0,
        cloudDensity: 0.48,
      },
      sunset: {
        zenith: [0.16, 0.22, 0.46],
        horizon: [0.92, 0.6, 0.72],
        cloudRim: [1.0, 0.82, 0.88],
        sunColor: [1.0, 0.76, 0.68],
        fog: [0.72, 0.62, 0.78],
        starIntensity: 0.45,
        cloudDensity: 0.42,
      },
      night: {
        zenith: [0.03, 0.09, 0.22],
        horizon: [0.08, 0.26, 0.36],
        cloudRim: [0.38, 0.82, 0.78],
        sunColor: [0.88, 0.98, 1.0],
        fog: [0.08, 0.22, 0.34],
        starIntensity: 0.98,
        cloudDensity: 0.3,
      },
    },
    hasWaterReflection: false,
    waterTintRgb: [0.2, 0.42, 0.56],
    auroraStrength: 0.85,
    godRayColorHex: 0xe0f2fe,
    godRayAlpha: 0.1,
    ambientKind: 'snow',
    ambientColorRgb: [0.95, 0.99, 1.0],
    farSilhouetteHex: '#5b7aa1',
    midSilhouetteHex: '#375478',
    accentDetailHex: '#fde68a',
    obstacle: {
      bodyBase: '#5ba4cf',
      bodyLight: '#b9e5fb',
      bodyShadow: '#2a5f85',
      capBase: '#e0f2fe',
      capAccent: '#67e8f9',
      pattern: 'icicle',
    },
    ground: {
      topStrip: '#f8fafc',
      midFill: '#cbd5e1',
      deepFill: '#64748b',
      accent: '#7dd3fc',
      style: 'snow',
    },
    scenicPieces: [
      {
        id: 'snow_far_1',
        layer: 'far',
        archetype: 'snow_peak',
        variant: 0,
        width: 250,
        height: 235,
        weight: 3,
      },
      {
        id: 'snow_far_2',
        layer: 'far',
        archetype: 'snow_peak',
        variant: 1,
        width: 230,
        height: 210,
        weight: 3,
      },
      {
        id: 'snow_far_3',
        layer: 'far',
        archetype: 'snow_spire',
        variant: 0,
        width: 150,
        height: 205,
        weight: 2,
      },
      {
        id: 'snow_mid_1',
        layer: 'mid',
        archetype: 'snow_pine',
        variant: 0,
        width: 150,
        height: 215,
        weight: 3,
      },
      {
        id: 'snow_mid_2',
        layer: 'mid',
        archetype: 'snow_chalet',
        variant: 0,
        width: 165,
        height: 170,
        weight: 2,
      },
      {
        id: 'snow_mid_3',
        layer: 'mid',
        archetype: 'snow_pine',
        variant: 1,
        width: 135,
        height: 195,
        weight: 3,
      },
      {
        id: 'snow_mid_4',
        layer: 'mid',
        archetype: 'snow_spire',
        variant: 1,
        width: 145,
        height: 190,
        weight: 2,
      },
      {
        id: 'snow_mid_5',
        layer: 'mid',
        archetype: 'snow_chalet',
        variant: 1,
        width: 155,
        height: 160,
        weight: 2,
      },
    ],
    ambience: { filterType: 'bandpass', baseFreq: 520, q: 1.8, gain: 0.017, lfoRate: 0.19 },
  },

  countryside: {
    id: 'countryside',
    previewGradient: 'linear-gradient(135deg, #2563eb 0%, #65a30d 55%, #f59e0b 100%)',
    accentHex: '#84cc16',
    skyCycle: {
      dawn: {
        zenith: [0.22, 0.42, 0.68],
        horizon: [0.98, 0.78, 0.56],
        cloudRim: [1.0, 0.92, 0.76],
        sunColor: [1.0, 0.88, 0.58],
        fog: [0.84, 0.78, 0.68],
        starIntensity: 0.14,
        cloudDensity: 0.45,
      },
      day: {
        zenith: [0.18, 0.52, 0.86],
        horizon: [0.7, 0.9, 0.97],
        cloudRim: [1.0, 1.0, 0.98],
        sunColor: [1.0, 0.97, 0.82],
        fog: [0.68, 0.86, 0.88],
        starIntensity: 0.0,
        cloudDensity: 0.5,
      },
      sunset: {
        zenith: [0.24, 0.2, 0.42],
        horizon: [0.98, 0.54, 0.26],
        cloudRim: [1.0, 0.78, 0.44],
        sunColor: [1.0, 0.64, 0.24],
        fog: [0.82, 0.54, 0.36],
        starIntensity: 0.24,
        cloudDensity: 0.52,
      },
      night: {
        zenith: [0.05, 0.08, 0.2],
        horizon: [0.14, 0.18, 0.34],
        cloudRim: [0.42, 0.52, 0.72],
        sunColor: [0.95, 0.95, 0.88],
        fog: [0.12, 0.16, 0.28],
        starIntensity: 0.9,
        cloudDensity: 0.34,
      },
    },
    hasWaterReflection: false,
    waterTintRgb: [0.2, 0.36, 0.24],
    auroraStrength: 0,
    godRayColorHex: 0xfef3c7,
    godRayAlpha: 0.13,
    ambientKind: 'leaves',
    ambientColorRgb: [0.95, 0.88, 0.55],
    farSilhouetteHex: '#4d7c4f',
    midSilhouetteHex: '#345c36',
    accentDetailHex: '#f59e0b',
    obstacle: {
      bodyBase: '#8c3b2b',
      bodyLight: '#c4634b',
      bodyShadow: '#572015',
      capBase: '#785134',
      capAccent: '#fbbf24',
      pattern: 'brick_silo',
    },
    ground: {
      topStrip: '#84cc16',
      midFill: '#4d7c0f',
      deepFill: '#365314',
      accent: '#fde047',
      style: 'grass',
    },
    scenicPieces: [
      {
        id: 'country_far_1',
        layer: 'far',
        archetype: 'country_hill',
        variant: 0,
        width: 260,
        height: 135,
        weight: 3,
      },
      {
        id: 'country_far_2',
        layer: 'far',
        archetype: 'country_hill',
        variant: 1,
        width: 240,
        height: 120,
        weight: 3,
      },
      {
        id: 'country_far_3',
        layer: 'far',
        archetype: 'country_windmill',
        variant: 0,
        width: 145,
        height: 185,
        weight: 2,
      },
      {
        id: 'country_mid_1',
        layer: 'mid',
        archetype: 'country_barn',
        variant: 0,
        width: 175,
        height: 165,
        weight: 3,
      },
      {
        id: 'country_mid_2',
        layer: 'mid',
        archetype: 'country_windmill',
        variant: 1,
        width: 155,
        height: 215,
        weight: 2,
      },
      {
        id: 'country_mid_3',
        layer: 'mid',
        archetype: 'country_cottage',
        variant: 0,
        width: 160,
        height: 155,
        weight: 3,
      },
      {
        id: 'country_mid_4',
        layer: 'mid',
        archetype: 'country_hill',
        variant: 2,
        width: 210,
        height: 130,
        weight: 2,
      },
      {
        id: 'country_mid_5',
        layer: 'mid',
        archetype: 'country_cottage',
        variant: 1,
        width: 150,
        height: 145,
        weight: 2,
      },
    ],
    ambience: { filterType: 'lowpass', baseFreq: 380, q: 0.7, gain: 0.015, lfoRate: 0.2 },
  },

  meadow: {
    id: 'meadow',
    previewGradient: 'linear-gradient(135deg, #38bdf8 0%, #4ade80 54%, #a3e635 100%)',
    accentHex: '#4ade80',
    skyCycle: {
      dawn: {
        zenith: [0.24, 0.5, 0.78],
        horizon: [0.98, 0.84, 0.7],
        cloudRim: [1.0, 0.95, 0.88],
        sunColor: [1.0, 0.92, 0.72],
        fog: [0.8, 0.88, 0.8],
        starIntensity: 0.1,
        cloudDensity: 0.44,
      },
      day: {
        zenith: [0.14, 0.56, 0.9],
        horizon: [0.68, 0.93, 0.98],
        cloudRim: [1.0, 1.0, 1.0],
        sunColor: [1.0, 0.98, 0.85],
        fog: [0.64, 0.9, 0.86],
        starIntensity: 0.0,
        cloudDensity: 0.52,
      },
      sunset: {
        zenith: [0.26, 0.24, 0.48],
        horizon: [0.98, 0.62, 0.46],
        cloudRim: [1.0, 0.84, 0.68],
        sunColor: [1.0, 0.7, 0.36],
        fog: [0.82, 0.62, 0.54],
        starIntensity: 0.24,
        cloudDensity: 0.46,
      },
      night: {
        zenith: [0.05, 0.1, 0.24],
        horizon: [0.12, 0.24, 0.38],
        cloudRim: [0.46, 0.64, 0.82],
        sunColor: [0.92, 0.98, 1.0],
        fog: [0.12, 0.22, 0.32],
        starIntensity: 0.92,
        cloudDensity: 0.32,
      },
    },
    hasWaterReflection: false,
    waterTintRgb: [0.16, 0.44, 0.32],
    auroraStrength: 0,
    godRayColorHex: 0xecfccb,
    godRayAlpha: 0.13,
    ambientKind: 'sparkles',
    ambientColorRgb: [0.92, 1.0, 0.68],
    farSilhouetteHex: '#4e965b',
    midSilhouetteHex: '#2f7340',
    accentDetailHex: '#bef264',
    obstacle: {
      bodyBase: '#3f7d38',
      bodyLight: '#6ec45e',
      bodyShadow: '#234f20',
      capBase: '#855834',
      capAccent: '#bef264',
      pattern: 'oak_hedge',
    },
    ground: {
      topStrip: '#4ade80',
      midFill: '#22c55e',
      deepFill: '#15803d',
      accent: '#d9f99d',
      style: 'grass',
    },
    scenicPieces: [
      {
        id: 'meadow_far_1',
        layer: 'far',
        archetype: 'meadow_hill',
        variant: 0,
        width: 260,
        height: 130,
        weight: 3,
      },
      {
        id: 'meadow_far_2',
        layer: 'far',
        archetype: 'meadow_hill',
        variant: 1,
        width: 250,
        height: 115,
        weight: 3,
      },
      {
        id: 'meadow_far_3',
        layer: 'far',
        archetype: 'meadow_brook',
        variant: 0,
        width: 220,
        height: 105,
        weight: 2,
      },
      {
        id: 'meadow_mid_1',
        layer: 'mid',
        archetype: 'meadow_oak',
        variant: 0,
        width: 175,
        height: 220,
        weight: 3,
      },
      {
        id: 'meadow_mid_2',
        layer: 'mid',
        archetype: 'meadow_fence',
        variant: 0,
        width: 165,
        height: 115,
        weight: 2,
      },
      {
        id: 'meadow_mid_3',
        layer: 'mid',
        archetype: 'meadow_oak',
        variant: 1,
        width: 160,
        height: 200,
        weight: 3,
      },
      {
        id: 'meadow_mid_4',
        layer: 'mid',
        archetype: 'meadow_hill',
        variant: 2,
        width: 220,
        height: 125,
        weight: 2,
      },
      {
        id: 'meadow_mid_5',
        layer: 'mid',
        archetype: 'meadow_fence',
        variant: 1,
        width: 155,
        height: 110,
        weight: 2,
      },
    ],
    ambience: { filterType: 'bandpass', baseFreq: 620, q: 0.9, gain: 0.014, lfoRate: 0.24 },
  },

  flower_field: {
    id: 'flower_field',
    previewGradient: 'linear-gradient(135deg, #ec4899 0%, #a855f7 52%, #fbbf24 100%)',
    accentHex: '#f472b6',
    skyCycle: {
      dawn: {
        zenith: [0.36, 0.34, 0.68],
        horizon: [1.0, 0.76, 0.84],
        cloudRim: [1.0, 0.92, 0.95],
        sunColor: [1.0, 0.9, 0.78],
        fog: [0.92, 0.76, 0.88],
        starIntensity: 0.16,
        cloudDensity: 0.44,
      },
      day: {
        zenith: [0.24, 0.56, 0.9],
        horizon: [0.84, 0.9, 0.99],
        cloudRim: [1.0, 0.98, 1.0],
        sunColor: [1.0, 0.97, 0.88],
        fog: [0.82, 0.86, 0.96],
        starIntensity: 0.0,
        cloudDensity: 0.48,
      },
      sunset: {
        zenith: [0.3, 0.18, 0.48],
        horizon: [0.98, 0.54, 0.64],
        cloudRim: [1.0, 0.78, 0.84],
        sunColor: [1.0, 0.68, 0.54],
        fog: [0.84, 0.56, 0.7],
        starIntensity: 0.3,
        cloudDensity: 0.46,
      },
      night: {
        zenith: [0.09, 0.06, 0.24],
        horizon: [0.22, 0.16, 0.42],
        cloudRim: [0.64, 0.52, 0.86],
        sunColor: [0.98, 0.92, 1.0],
        fog: [0.2, 0.15, 0.38],
        starIntensity: 0.96,
        cloudDensity: 0.32,
      },
    },
    hasWaterReflection: false,
    waterTintRgb: [0.4, 0.24, 0.5],
    auroraStrength: 0,
    godRayColorHex: 0xfce7f3,
    godRayAlpha: 0.13,
    ambientKind: 'petals',
    ambientColorRgb: [1.0, 0.72, 0.88],
    farSilhouetteHex: '#5ca37a',
    midSilhouetteHex: '#2f7250',
    accentDetailHex: '#f472b6',
    obstacle: {
      bodyBase: '#f1f5f9',
      bodyLight: '#ffffff',
      bodyShadow: '#94a3b8',
      capBase: '#f472b6',
      capAccent: '#fde047',
      pattern: 'floral_trellis',
    },
    ground: {
      topStrip: '#4ade80',
      midFill: '#166534',
      deepFill: '#14532d',
      accent: '#f472b6',
      style: 'flowerbed',
    },
    scenicPieces: [
      {
        id: 'flower_far_1',
        layer: 'far',
        archetype: 'flower_terrace',
        variant: 0,
        width: 260,
        height: 130,
        weight: 3,
      },
      {
        id: 'flower_far_2',
        layer: 'far',
        archetype: 'flower_terrace',
        variant: 1,
        width: 240,
        height: 118,
        weight: 3,
      },
      {
        id: 'flower_far_3',
        layer: 'far',
        archetype: 'flower_arch',
        variant: 0,
        width: 160,
        height: 155,
        weight: 2,
      },
      {
        id: 'flower_mid_1',
        layer: 'mid',
        archetype: 'flower_sakura',
        variant: 0,
        width: 185,
        height: 220,
        weight: 3,
      },
      {
        id: 'flower_mid_2',
        layer: 'mid',
        archetype: 'flower_gazebo',
        variant: 0,
        width: 170,
        height: 185,
        weight: 2,
      },
      {
        id: 'flower_mid_3',
        layer: 'mid',
        archetype: 'flower_sakura',
        variant: 1,
        width: 175,
        height: 205,
        weight: 3,
      },
      {
        id: 'flower_mid_4',
        layer: 'mid',
        archetype: 'flower_terrace',
        variant: 2,
        width: 220,
        height: 125,
        weight: 2,
      },
      {
        id: 'flower_mid_5',
        layer: 'mid',
        archetype: 'flower_arch',
        variant: 1,
        width: 150,
        height: 170,
        weight: 2,
      },
    ],
    ambience: { filterType: 'bandpass', baseFreq: 720, q: 0.9, gain: 0.013, lfoRate: 0.28 },
  },

  christmas: {
    id: 'christmas',
    previewGradient: 'linear-gradient(135deg, #0f172a 0%, #991b1b 52%, #166534 100%)',
    accentHex: '#ef4444',
    skyCycle: {
      dawn: {
        zenith: [0.06, 0.14, 0.3],
        horizon: [0.46, 0.36, 0.54],
        cloudRim: [0.96, 0.84, 0.72],
        sunColor: [1.0, 0.9, 0.65],
        fog: [0.34, 0.3, 0.48],
        starIntensity: 0.72,
        cloudDensity: 0.38,
      },
      day: {
        zenith: [0.08, 0.22, 0.44],
        horizon: [0.42, 0.62, 0.78],
        cloudRim: [0.96, 0.98, 1.0],
        sunColor: [1.0, 0.94, 0.78],
        fog: [0.36, 0.54, 0.72],
        starIntensity: 0.42,
        cloudDensity: 0.4,
      },
      sunset: {
        zenith: [0.08, 0.1, 0.26],
        horizon: [0.68, 0.26, 0.32],
        cloudRim: [1.0, 0.72, 0.52],
        sunColor: [1.0, 0.82, 0.45],
        fog: [0.46, 0.24, 0.34],
        starIntensity: 0.82,
        cloudDensity: 0.36,
      },
      night: {
        zenith: [0.02, 0.06, 0.18],
        horizon: [0.08, 0.22, 0.32],
        cloudRim: [0.44, 0.86, 0.68],
        sunColor: [1.0, 0.96, 0.82],
        fog: [0.08, 0.18, 0.28],
        starIntensity: 1.0,
        cloudDensity: 0.28,
      },
    },
    hasWaterReflection: false,
    waterTintRgb: [0.14, 0.26, 0.36],
    auroraStrength: 0.75,
    godRayColorHex: 0xfef08a,
    godRayAlpha: 0.12,
    ambientKind: 'snow',
    ambientColorRgb: [1.0, 0.97, 0.9],
    farSilhouetteHex: '#1f3a52',
    midSilhouetteHex: '#152a3d',
    accentDetailHex: '#facc15',
    obstacle: {
      bodyBase: '#dc2626',
      bodyLight: '#ffffff',
      bodyShadow: '#991b1b',
      capBase: '#15803d',
      capAccent: '#facc15',
      pattern: 'candy_cane',
    },
    ground: {
      topStrip: '#ffffff',
      midFill: '#dbeafe',
      deepFill: '#64748b',
      accent: '#facc15',
      style: 'snow',
    },
    scenicPieces: [
      {
        id: 'xmas_far_1',
        layer: 'far',
        archetype: 'snow_peak',
        variant: 0,
        width: 240,
        height: 205,
        weight: 3,
      },
      {
        id: 'xmas_far_2',
        layer: 'far',
        archetype: 'christmas_sleigh',
        variant: 0,
        width: 170,
        height: 110,
        weight: 2,
      },
      {
        id: 'xmas_far_3',
        layer: 'far',
        archetype: 'snow_pine',
        variant: 0,
        width: 165,
        height: 175,
        weight: 3,
      },
      {
        id: 'xmas_mid_1',
        layer: 'mid',
        archetype: 'christmas_tree',
        variant: 0,
        width: 155,
        height: 235,
        weight: 3,
      },
      {
        id: 'xmas_mid_2',
        layer: 'mid',
        archetype: 'christmas_house',
        variant: 0,
        width: 175,
        height: 175,
        weight: 3,
      },
      {
        id: 'xmas_mid_3',
        layer: 'mid',
        archetype: 'christmas_lamp',
        variant: 0,
        width: 95,
        height: 185,
        weight: 2,
      },
      {
        id: 'xmas_mid_4',
        layer: 'mid',
        archetype: 'christmas_tree',
        variant: 1,
        width: 145,
        height: 215,
        weight: 3,
      },
      {
        id: 'xmas_mid_5',
        layer: 'mid',
        archetype: 'christmas_house',
        variant: 1,
        width: 165,
        height: 165,
        weight: 2,
      },
    ],
    ambience: { filterType: 'bandpass', baseFreq: 540, q: 1.5, gain: 0.015, lfoRate: 0.16 },
  },
});

export const SKIN_MANIFESTS: Readonly<Record<FlappyOrbsSkinId, OrbSkinManifest>> = Object.freeze({
  rainbow_prism: {
    id: 'rainbow_prism',
    shaderId: 0,
    swatchGradient:
      'radial-gradient(circle at 30% 28%, #ffffff 0%, #ff4d8d 22%, #ffb703 45%, #2ec4b6 70%, #4361ee 100%)',
    ringHex: '#38bdf8',
    primaryRgb: [1.0, 0.35, 0.55],
    secondaryRgb: [0.22, 0.85, 0.96],
    glowRgb: [1.0, 0.86, 0.45],
    trailRgb: [0.98, 0.55, 0.9],
    isRainbowTrail: true,
  },
  magma_core: {
    id: 'magma_core',
    shaderId: 1,
    swatchGradient:
      'radial-gradient(circle at 32% 30%, #fef08a 0%, #f97316 38%, #dc2626 70%, #270a0a 100%)',
    ringHex: '#f97316',
    primaryRgb: [1.0, 0.42, 0.08],
    secondaryRgb: [1.0, 0.88, 0.25],
    glowRgb: [1.0, 0.38, 0.08],
    trailRgb: [1.0, 0.46, 0.12],
    isRainbowTrail: false,
  },
  aqua_droplet: {
    id: 'aqua_droplet',
    shaderId: 2,
    swatchGradient:
      'radial-gradient(circle at 28% 26%, #ffffff 0%, #a5f3fc 26%, #0ea5e9 65%, #0369a1 100%)',
    ringHex: '#38bdf8',
    primaryRgb: [0.16, 0.78, 0.98],
    secondaryRgb: [0.78, 0.98, 1.0],
    glowRgb: [0.35, 0.88, 1.0],
    trailRgb: [0.45, 0.9, 1.0],
    isRainbowTrail: false,
  },
  cosmic_void: {
    id: 'cosmic_void',
    shaderId: 3,
    swatchGradient:
      'radial-gradient(circle at 42% 40%, #090314 0%, #4c1d95 45%, #a855f7 74%, #38bdf8 100%)',
    ringHex: '#a855f7',
    primaryRgb: [0.58, 0.24, 0.96],
    secondaryRgb: [0.22, 0.78, 1.0],
    glowRgb: [0.68, 0.36, 1.0],
    trailRgb: [0.64, 0.32, 0.98],
    isRainbowTrail: false,
  },
  neon_pulse: {
    id: 'neon_pulse',
    shaderId: 4,
    swatchGradient:
      'radial-gradient(circle at 30% 30%, #e0f2fe 0%, #06b6d4 38%, #d946ef 74%, #1e1b4b 100%)',
    ringHex: '#22d3ee',
    primaryRgb: [0.06, 0.94, 0.98],
    secondaryRgb: [0.96, 0.24, 0.86],
    glowRgb: [0.18, 0.95, 0.98],
    trailRgb: [0.12, 0.92, 0.96],
    isRainbowTrail: false,
  },
  frost_crystal: {
    id: 'frost_crystal',
    shaderId: 5,
    swatchGradient:
      'radial-gradient(circle at 30% 26%, #ffffff 0%, #cffafe 32%, #60a5fa 68%, #1d4ed8 100%)',
    ringHex: '#93c5fd',
    primaryRgb: [0.64, 0.92, 1.0],
    secondaryRgb: [0.95, 0.99, 1.0],
    glowRgb: [0.68, 0.92, 1.0],
    trailRgb: [0.76, 0.95, 1.0],
    isRainbowTrail: false,
  },
  solar_flare: {
    id: 'solar_flare',
    shaderId: 6,
    swatchGradient:
      'radial-gradient(circle at 34% 30%, #ffffff 0%, #fef08a 30%, #f59e0b 66%, #b45309 100%)',
    ringHex: '#fbbf24',
    primaryRgb: [1.0, 0.82, 0.16],
    secondaryRgb: [1.0, 0.96, 0.72],
    glowRgb: [1.0, 0.78, 0.2],
    trailRgb: [1.0, 0.84, 0.28],
    isRainbowTrail: false,
  },
  emerald_spirit: {
    id: 'emerald_spirit',
    shaderId: 7,
    swatchGradient:
      'radial-gradient(circle at 30% 28%, #ecfdf5 0%, #6ee7b7 32%, #10b981 68%, #064e3b 100%)',
    ringHex: '#34d399',
    primaryRgb: [0.14, 0.86, 0.56],
    secondaryRgb: [0.74, 1.0, 0.82],
    glowRgb: [0.25, 0.95, 0.62],
    trailRgb: [0.35, 0.94, 0.65],
    isRainbowTrail: false,
  },
  sakura_pearl: {
    id: 'sakura_pearl',
    shaderId: 8,
    swatchGradient:
      'radial-gradient(circle at 28% 26%, #ffffff 0%, #fce7f3 34%, #f472b6 72%, #be185d 100%)',
    ringHex: '#f472b6',
    primaryRgb: [0.98, 0.56, 0.76],
    secondaryRgb: [1.0, 0.92, 0.96],
    glowRgb: [1.0, 0.68, 0.84],
    trailRgb: [1.0, 0.74, 0.88],
    isRainbowTrail: false,
  },
  holiday_ornament: {
    id: 'holiday_ornament',
    shaderId: 9,
    swatchGradient:
      'radial-gradient(circle at 30% 28%, #fef08a 0%, #ef4444 40%, #b91c1c 74%, #450a0a 100%)',
    ringHex: '#facc15',
    primaryRgb: [0.92, 0.16, 0.2],
    secondaryRgb: [1.0, 0.84, 0.26],
    glowRgb: [1.0, 0.78, 0.3],
    trailRgb: [1.0, 0.86, 0.38],
    isRainbowTrail: false,
  },
});
