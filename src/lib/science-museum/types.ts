export type ParticleType = 'bubbles' | 'spores' | 'ash' | 'dust' | 'snow' | 'embers' | 'data';

export type HotspotCategory = 'ecology' | 'hazard' | 'intellect';

export type ChapterId = 'ocean-to-land' | 'rise-of-hominins' | 'homo-sapiens';

export type AudioPresetId =
  | 'cosmic'
  | 'ocean-shallow'
  | 'swamp'
  | 'forest-recovery'
  | 'savanna-wind'
  | 'campfire-night'
  | 'blizzard'
  | 'cave-echo'
  | 'river-village'
  | 'industrial-hum'
  | 'city-night';

export type Vec3 = readonly [number, number, number];

export interface CameraPose {
  readonly position: Vec3;
  readonly target: Vec3;
  readonly fov?: number;
}

export interface HotspotDefinition {
  readonly id: string;
  readonly category: HotspotCategory;
  readonly focusCamera: CameraPose;
  readonly focusCameraMobile?: CameraPose;
}

export interface StageAtmosphereDefinition {
  readonly biomeTintLight: string;
  readonly biomeTintDark: string;
  readonly accentColorLight: string;
  readonly accentColorDark: string;
  readonly particleType: ParticleType;
  readonly fogDensity: number;
}

export interface StageLightConfig {
  readonly color: string;
  readonly intensity: number;
  readonly position: Vec3;
}

export interface StageAccentPointLightConfig {
  readonly color: string;
  readonly intensity: number;
  readonly position: Vec3;
  readonly distance: number;
  readonly flicker?: boolean;
}

export interface StageCinematicTheme {
  readonly skyZenith: string;
  readonly skyHorizon: string;
  readonly skyNadir: string;
  readonly horizonGlow: string;
  readonly fogColor: string;
  readonly fogDensity: number;
  readonly groundFallbackTint: string;
  readonly keyLight: StageLightConfig;
  readonly rimLight: StageLightConfig;
  readonly hemiSkyColor: string;
  readonly hemiGroundColor: string;
  readonly hemiIntensity: number;
  readonly accentPointLight?: StageAccentPointLightConfig;
  readonly envIntensity: number;
  readonly bloomStrength: number;
  readonly bloomThreshold: number;
  readonly bloomRadius: number;
  readonly accentHex: string;
}

export interface StageCameraDefinition {
  readonly desktopIdle: CameraPose;
  readonly desktopInspect: CameraPose;
  readonly mobileIdle?: CameraPose;
  readonly mobileInspect?: CameraPose;
}

export interface StageDefinition {
  readonly id: string;
  readonly indexLabel: string;
  readonly chapterId: ChapterId;
  readonly modelPath: string | null;
  readonly posterPath: string | null;
  readonly audioPreset: AudioPresetId;
  readonly atmosphere: StageAtmosphereDefinition;
  readonly cinematicTheme: StageCinematicTheme;
  readonly camera: StageCameraDefinition;
  readonly hotspots: readonly HotspotDefinition[];
}

export interface StageTelemetryItem {
  readonly label: string;
  readonly value: string;
}

export interface StageDossierContent {
  readonly hookSentence: string;
  readonly evolutionStory: string;
  readonly legacyInYou: string;
}

export interface HotspotContent {
  readonly roleLabel: string;
  readonly title: string;
  readonly hoverTeaser: string;
  readonly description: string;
}

export interface StageContent {
  readonly chapterName: string;
  readonly speciesName: string;
  readonly scientificName: string;
  readonly eraName: string;
  readonly timeAgo: string;
  readonly watermarkText: string;
  readonly telemetry: readonly StageTelemetryItem[];
  readonly dossier: StageDossierContent;
  readonly hotspots: Readonly<Record<string, HotspotContent>>;
}

export type MapLane = 'main' | 'branch';

export interface EvolutionMapNodeDefinition {
  readonly stageId: string;
  readonly yearsAgo: number;
  readonly lane: MapLane;
}

export interface RelatedBranchDefinition {
  readonly id: string;
  readonly yearsAgoStart: number;
  readonly yearsAgoEnd: number;
  readonly branchesFromStageId: string;
}

export interface RelatedBranchContent {
  readonly name: string;
  readonly scientificName?: string;
  readonly periodLabel: string;
  readonly summary: string;
}

export interface EvolutionMapContent {
  readonly title: string;
  readonly intro: string;
  readonly legendExhibit: string;
  readonly legendBranch: string;
  readonly legendCurrent: string;
  readonly footnote: string;
  readonly branches: Readonly<Record<string, RelatedBranchContent>>;
}

export interface ExhibitIntroContent {
  readonly title: string;
  readonly subtitle: string;
  readonly beats: readonly [string, string, string, string, string];
}

export interface ExhibitOutroContent {
  readonly message: string;
}

export interface ExhibitContent {
  readonly intro: ExhibitIntroContent;
  readonly outro: ExhibitOutroContent;
  readonly stages: Readonly<Record<string, StageContent>>;
  readonly map: EvolutionMapContent;
}

export interface ExhibitManifest<TId extends string = string> {
  readonly id: TId;
  readonly route: string;
  readonly stages: readonly StageDefinition[];
  readonly loadContent: (locale: 'vi' | 'en') => Promise<ExhibitContent>;
}

export type MuseumPhase =
  | 'BOOTING'
  | 'INTRO_IDLE'
  | 'INTRO_FLYTHROUGH'
  | 'SLIDE_MATERIALIZING'
  | 'SLIDE_BROWSING'
  | 'HOTSPOT_INSPECT'
  | 'DOSSIER_INSPECT'
  | 'OUTRO';

export type AudioPreference = 'unset' | 'enabled' | 'muted';

export type ReadingModeReason = 'manual' | 'unsupported' | 'context-lost' | null;
