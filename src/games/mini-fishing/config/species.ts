import type { BaitId, LocationId } from '@/games/mini-fishing/config/balance';
import type { PeriodId } from '@/games/mini-fishing/config/palettes';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'very_rare';
export type FishBodyShape = 'oval' | 'elongated' | 'cylindrical' | 'knife' | 'bulky' | 'prawn';
export type FishPattern = 'none' | 'bars' | 'diagonal' | 'chevrons' | 'spots' | 'marble';
export type FishTailType = 'forked' | 'rounded' | 'continuous' | 'fan';
export type FishDorsalStyle = 'standard' | 'long' | 'spiny' | 'feather' | 'twin';
export type FishScaleEmphasis = 'subtle' | 'bold' | 'smooth';

export interface FishPreset {
  readonly shape: FishBodyShape;
  readonly colors: {
    readonly back: string;
    readonly side: string;
    readonly belly: string;
    readonly fin: string;
  };
  readonly pattern: FishPattern;
  readonly barbelPairs: number;
  readonly tail: FishTailType;
  /** Optional silhouette & surface details kept strictly data-driven (`03` Section 9). */
  readonly dorsalStyle?: FishDorsalStyle;
  readonly scaleEmphasis?: FishScaleEmphasis;
  readonly tailBaseSpot?: boolean;
  readonly pelvicFeelers?: boolean;
}

export type SpeciesVisual =
  | { readonly type: 'procedural'; readonly preset: FishPreset }
  | { readonly type: 'glb'; readonly url: string; readonly scale: number };

export interface Species {
  readonly id: string;
  readonly name: { readonly vi: string; readonly en: string };
  readonly scientificName: string;
  readonly rarity: Rarity;
  readonly spawnWeight: number;
  readonly lengthCm: readonly [min: number, max: number];
  readonly weightG: readonly [min: number, max: number];
  readonly habitat: string;
  readonly locations: readonly LocationId[];
  readonly baitAffinity: Readonly<Record<BaitId, number>>;
  readonly periodActivity: Readonly<Record<PeriodId, number>>;
  readonly visual: SpeciesVisual;
}

/**
 * Complete 10-species Vietnamese freshwater catalog matching `docs/mini-fishing/03-du-lieu.md`
 * Sections 2.1–2.3. Adding future species requires ONLY appending a new `Species` record here.
 */
const RAW_SPECIES_LIST: readonly Species[] = [
  {
    id: 'ca_ro_phi',
    name: { vi: 'Cá rô phi', en: 'Nile tilapia' },
    scientificName: 'Oreochromis niloticus',
    rarity: 'common',
    spawnWeight: 100,
    lengthCm: [10, 35],
    weightG: [50, 1_500],
    habitat: 'Tầng giữa, gần bờ',
    locations: ['ho_que'],
    baitAffinity: { trun_dat: 2, cam: 3, tep: 1, bap: 2 },
    periodActivity: { dawn: 1.0, day: 1.5, dusk: 1.2, night: 0.3 },
    visual: {
      type: 'procedural',
      preset: {
        shape: 'oval',
        colors: { back: '#5E7272', side: '#9AAAA4', belly: '#E6E4DA', fin: '#8C7A74' },
        pattern: 'bars',
        barbelPairs: 0,
        tail: 'rounded',
        dorsalStyle: 'long',
        scaleEmphasis: 'subtle',
      },
    },
  },
  {
    id: 'ca_ro_dong',
    name: { vi: 'Cá rô đồng', en: 'Climbing perch' },
    scientificName: 'Anabas testudineus',
    rarity: 'common',
    spawnWeight: 100,
    lengthCm: [8, 22],
    weightG: [20, 250],
    habitat: 'Ven bờ nhiều cỏ',
    locations: ['ho_que'],
    baitAffinity: { trun_dat: 3, cam: 1, tep: 2, bap: 0 },
    periodActivity: { dawn: 1.5, day: 1.0, dusk: 1.5, night: 0.5 },
    visual: {
      type: 'procedural',
      preset: {
        shape: 'oval',
        colors: { back: '#4D5A32', side: '#7C8450', belly: '#D8CC94', fin: '#6E6440' },
        pattern: 'none',
        barbelPairs: 0,
        tail: 'rounded',
        dorsalStyle: 'spiny',
        scaleEmphasis: 'bold',
        tailBaseSpot: true,
      },
    },
  },
  {
    id: 'ca_diec',
    name: { vi: 'Cá diếc', en: 'Wild goldfish' },
    scientificName: 'Carassius auratus',
    rarity: 'common',
    spawnWeight: 80,
    lengthCm: [10, 22],
    weightG: [30, 350],
    habitat: 'Tầng đáy, nước lặng',
    locations: ['ho_que'],
    baitAffinity: { trun_dat: 3, cam: 2, tep: 1, bap: 1 },
    periodActivity: { dawn: 1.3, day: 1.0, dusk: 1.3, night: 0.6 },
    visual: {
      type: 'procedural',
      preset: {
        shape: 'oval',
        colors: { back: '#8A8660', side: '#C9C59A', belly: '#F0EAD2', fin: '#B5A36A' },
        pattern: 'none',
        barbelPairs: 0,
        tail: 'forked',
        dorsalStyle: 'standard',
        scaleEmphasis: 'subtle',
      },
    },
  },
  {
    id: 'ca_sac_ran',
    name: { vi: 'Cá sặc rằn', en: 'Snakeskin gourami' },
    scientificName: 'Trichopodus pectoralis',
    rarity: 'common',
    spawnWeight: 60,
    lengthCm: [8, 22],
    weightG: [20, 300],
    habitat: 'Đám thực vật thủy sinh',
    locations: ['ho_que'],
    baitAffinity: { trun_dat: 2, cam: 2, tep: 1, bap: 0 },
    periodActivity: { dawn: 1.2, day: 1.0, dusk: 1.2, night: 0.4 },
    visual: {
      type: 'procedural',
      preset: {
        shape: 'oval',
        colors: { back: '#5A5846', side: '#8F8A6A', belly: '#D9D2B4', fin: '#77704E' },
        pattern: 'diagonal',
        barbelPairs: 0,
        tail: 'forked',
        dorsalStyle: 'standard',
        scaleEmphasis: 'subtle',
        pelvicFeelers: true,
      },
    },
  },
  {
    id: 'ca_tre_vang',
    name: { vi: 'Cá trê vàng', en: 'Bighead catfish' },
    scientificName: 'Clarias macrocephalus',
    rarity: 'uncommon',
    spawnWeight: 40,
    lengthCm: [15, 40],
    weightG: [80, 800],
    habitat: 'Đáy bùn',
    locations: ['ho_que'],
    baitAffinity: { trun_dat: 3, cam: 1, tep: 2, bap: 0 },
    periodActivity: { dawn: 1.0, day: 0.4, dusk: 1.5, night: 2.0 },
    visual: {
      type: 'procedural',
      preset: {
        shape: 'elongated',
        colors: { back: '#5C4420', side: '#A57C32', belly: '#E8CF8A', fin: '#7A5C28' },
        pattern: 'spots',
        barbelPairs: 4,
        tail: 'rounded',
        dorsalStyle: 'long',
        scaleEmphasis: 'smooth',
      },
    },
  },
  {
    id: 'ca_chep',
    name: { vi: 'Cá chép', en: 'Common carp' },
    scientificName: 'Cyprinus carpio',
    rarity: 'uncommon',
    spawnWeight: 35,
    lengthCm: [20, 60],
    weightG: [300, 4_000],
    habitat: 'Đáy, vùng nước sâu',
    locations: ['ho_que'],
    baitAffinity: { trun_dat: 1, cam: 2, tep: 0.25, bap: 3 },
    periodActivity: { dawn: 2.0, day: 0.8, dusk: 1.5, night: 0.6 },
    visual: {
      type: 'procedural',
      preset: {
        shape: 'oval',
        colors: { back: '#8A6A2A', side: '#D9A441', belly: '#F4DFA0', fin: '#C9702E' },
        pattern: 'none',
        barbelPairs: 2,
        tail: 'forked',
        dorsalStyle: 'long',
        scaleEmphasis: 'bold',
      },
    },
  },
  {
    id: 'tom_cang_xanh',
    name: { vi: 'Tôm càng xanh', en: 'Giant river prawn' },
    scientificName: 'Macrobrachium rosenbergii',
    rarity: 'uncommon',
    spawnWeight: 25,
    lengthCm: [10, 25],
    weightG: [30, 250],
    habitat: 'Đáy, gần rễ cây',
    locations: ['ho_que'],
    baitAffinity: { trun_dat: 3, cam: 1, tep: 2, bap: 0 },
    periodActivity: { dawn: 1.0, day: 0.3, dusk: 1.5, night: 2.0 },
    visual: {
      type: 'procedural',
      preset: {
        shape: 'prawn',
        colors: { back: '#3F6E8C', side: '#7FA9B8', belly: '#CFE0DD', fin: '#2F5FA8' },
        pattern: 'none',
        barbelPairs: 0,
        tail: 'fan',
        scaleEmphasis: 'smooth',
      },
    },
  },
  {
    id: 'ca_loc',
    name: { vi: 'Cá lóc', en: 'Striped snakehead' },
    scientificName: 'Channa striata',
    rarity: 'rare',
    spawnWeight: 20,
    lengthCm: [20, 60],
    weightG: [150, 2_500],
    habitat: 'Rìa lau sậy',
    locations: ['ho_que'],
    baitAffinity: { trun_dat: 1, cam: 0, tep: 3, bap: 0 },
    periodActivity: { dawn: 1.8, day: 1.0, dusk: 1.6, night: 0.4 },
    visual: {
      type: 'procedural',
      preset: {
        shape: 'cylindrical',
        colors: { back: '#232A22', side: '#4A5240', belly: '#D8D6C4', fin: '#333A2C' },
        pattern: 'chevrons',
        barbelPairs: 0,
        tail: 'rounded',
        dorsalStyle: 'long',
        scaleEmphasis: 'subtle',
      },
    },
  },
  {
    id: 'ca_that_lat',
    name: { vi: 'Cá thát lát', en: 'Bronze featherback' },
    scientificName: 'Notopterus notopterus',
    rarity: 'rare',
    spawnWeight: 15,
    lengthCm: [15, 35],
    weightG: [50, 400],
    habitat: 'Chỗ tối, nhiều chà',
    locations: ['ho_que'],
    baitAffinity: { trun_dat: 2, cam: 0, tep: 3, bap: 0 },
    periodActivity: { dawn: 1.0, day: 0.3, dusk: 1.8, night: 2.0 },
    visual: {
      type: 'procedural',
      preset: {
        shape: 'knife',
        colors: { back: '#6E737A', side: '#B9BEC2', belly: '#E9EAE6', fin: '#8D9094' },
        pattern: 'none',
        barbelPairs: 0,
        tail: 'continuous',
        dorsalStyle: 'feather',
        scaleEmphasis: 'smooth',
      },
    },
  },
  {
    id: 'ca_bong_tuong',
    name: { vi: 'Cá bống tượng', en: 'Marble goby' },
    scientificName: 'Oxyeleotris marmorata',
    rarity: 'very_rare',
    spawnWeight: 6,
    lengthCm: [20, 45],
    weightG: [100, 1_500],
    habitat: 'Hốc đá, gốc cây chìm',
    locations: ['ho_que'],
    baitAffinity: { trun_dat: 1, cam: 0, tep: 3, bap: 0 },
    periodActivity: { dawn: 0.8, day: 0.2, dusk: 1.5, night: 2.0 },
    visual: {
      type: 'procedural',
      preset: {
        shape: 'bulky',
        colors: { back: '#3E2F1E', side: '#8C6B3C', belly: '#C9AE7A', fin: '#5A4228' },
        pattern: 'marble',
        barbelPairs: 0,
        tail: 'rounded',
        dorsalStyle: 'twin',
        scaleEmphasis: 'smooth',
      },
    },
  },
];

export const SPECIES_LIST: readonly Species[] = Object.freeze(
  RAW_SPECIES_LIST.map((species) => Object.freeze(species)),
);

const SPECIES_BY_ID: ReadonlyMap<string, Species> = new Map(
  SPECIES_LIST.map((species) => [species.id, species] as const),
);

export function getSpeciesById(id: string): Species | undefined {
  return SPECIES_BY_ID.get(id);
}
