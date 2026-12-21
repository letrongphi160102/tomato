import type {
  AudioPreference,
  MuseumPhase,
  ReadingModeReason,
  StageDefinition,
} from '@/lib/science-museum/types';

export const INTRO_BEAT_COUNT = 5;

export interface ExperienceState {
  readonly phase: MuseumPhase;
  readonly stageIndex: number;
  readonly stageCount: number;
  readonly activeHotspotId: string | null;
  readonly introBeatIndex: number;
  readonly readingMode: boolean;
  readonly readingModeReason: ReadingModeReason;
  readonly mapOpen: boolean;
  readonly creditsOpen: boolean;
  readonly audioEnabled: boolean;
  readonly audioPreference: AudioPreference;
  readonly reducedMotion: boolean;
}

export interface CreateInitialExperienceStateOptions {
  readonly stageCount: number;
  readonly phase?: MuseumPhase;
  readonly stageIndex?: number;
  readonly readingMode?: boolean;
  readonly readingModeReason?: ReadingModeReason;
  readonly audioPreference?: AudioPreference;
  readonly reducedMotion?: boolean;
}

export type ExperienceEvent =
  | { readonly type: 'ASSETS_READY' }
  | { readonly type: 'START' }
  | { readonly type: 'RESUME'; readonly stageIndex: number }
  | { readonly type: 'SKIP_INTRO' }
  | { readonly type: 'SET_INTRO_BEAT'; readonly beatIndex: number }
  | { readonly type: 'INTRO_DONE' }
  | { readonly type: 'REVEAL_DONE' }
  | { readonly type: 'GO_TO'; readonly stageIndex: number }
  | { readonly type: 'NEXT' }
  | { readonly type: 'PREV' }
  | { readonly type: 'OPEN_HOTSPOT'; readonly hotspotId: string }
  | { readonly type: 'NEXT_HOTSPOT' }
  | { readonly type: 'PREV_HOTSPOT' }
  | { readonly type: 'OPEN_DOSSIER' }
  | { readonly type: 'CLOSE' }
  | { readonly type: 'RESTART' }
  | { readonly type: 'TOGGLE_READING_MODE'; readonly enabled?: boolean }
  | { readonly type: 'WEBGL_UNAVAILABLE' }
  | { readonly type: 'CONTEXT_LOST' }
  | { readonly type: 'CONTEXT_RESTORED' }
  | { readonly type: 'SET_MAP_OPEN'; readonly open: boolean }
  | { readonly type: 'SET_CREDITS_OPEN'; readonly open: boolean }
  | {
      readonly type: 'SET_AUDIO_STATE';
      readonly enabled?: boolean;
      readonly preference?: AudioPreference;
    }
  | { readonly type: 'SET_REDUCED_MOTION'; readonly reducedMotion: boolean };

function isValidStageIndex(index: number, stageCount: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < stageCount;
}

function clampInitialStageIndex(index: number | undefined, stageCount: number): number {
  if (stageCount <= 0 || index === undefined || !Number.isInteger(index)) {
    return 0;
  }
  return Math.max(0, Math.min(stageCount - 1, index));
}

export function createInitialExperienceState(
  options: CreateInitialExperienceStateOptions,
): ExperienceState {
  const stageCount = Math.max(0, Math.floor(options.stageCount));
  const readingMode = options.readingMode ?? false;
  const readingModeReason = readingMode ? (options.readingModeReason ?? 'manual') : null;

  return {
    phase: options.phase ?? 'BOOTING',
    stageIndex: clampInitialStageIndex(options.stageIndex, stageCount),
    stageCount,
    activeHotspotId: null,
    introBeatIndex: 0,
    readingMode,
    readingModeReason,
    mapOpen: false,
    creditsOpen: false,
    audioEnabled: false,
    audioPreference: options.audioPreference ?? 'unset',
    reducedMotion: options.reducedMotion ?? false,
  };
}

export function experienceReducer(
  state: ExperienceState,
  event: ExperienceEvent,
  stages: readonly StageDefinition[],
): ExperienceState {
  const stageCount = stages.length > 0 ? stages.length : state.stageCount;

  switch (event.type) {
    case 'ASSETS_READY': {
      if (state.phase !== 'BOOTING') {
        return state;
      }
      return {
        ...state,
        phase: 'INTRO_IDLE',
      };
    }

    case 'START': {
      if (state.phase !== 'INTRO_IDLE') {
        return state;
      }
      if (state.reducedMotion) {
        if (stageCount <= 0) {
          return state;
        }
        return {
          ...state,
          phase: 'SLIDE_MATERIALIZING',
          stageIndex: 0,
          activeHotspotId: null,
          introBeatIndex: 0,
        };
      }
      return {
        ...state,
        phase: 'INTRO_FLYTHROUGH',
        stageIndex: 0,
        activeHotspotId: null,
        introBeatIndex: 0,
      };
    }

    case 'RESUME': {
      if (state.phase !== 'INTRO_IDLE' || !isValidStageIndex(event.stageIndex, stageCount)) {
        return state;
      }
      return {
        ...state,
        phase: 'SLIDE_MATERIALIZING',
        stageIndex: event.stageIndex,
        activeHotspotId: null,
        mapOpen: false,
      };
    }

    case 'SKIP_INTRO': {
      if ((state.phase !== 'INTRO_IDLE' && state.phase !== 'INTRO_FLYTHROUGH') || stageCount <= 0) {
        return state;
      }
      return {
        ...state,
        phase: 'SLIDE_MATERIALIZING',
        stageIndex: 0,
        activeHotspotId: null,
        introBeatIndex: 0,
      };
    }

    case 'SET_INTRO_BEAT': {
      if (
        state.phase !== 'INTRO_FLYTHROUGH' ||
        !Number.isInteger(event.beatIndex) ||
        event.beatIndex < 0 ||
        event.beatIndex >= INTRO_BEAT_COUNT ||
        event.beatIndex === state.introBeatIndex
      ) {
        return state;
      }
      return {
        ...state,
        introBeatIndex: event.beatIndex,
      };
    }

    case 'INTRO_DONE': {
      if (state.phase !== 'INTRO_FLYTHROUGH' || stageCount <= 0) {
        return state;
      }
      return {
        ...state,
        phase: 'SLIDE_MATERIALIZING',
        stageIndex: 0,
        activeHotspotId: null,
      };
    }

    case 'REVEAL_DONE': {
      if (state.phase !== 'SLIDE_MATERIALIZING') {
        return state;
      }
      return {
        ...state,
        phase: 'SLIDE_BROWSING',
      };
    }

    case 'GO_TO': {
      const canJumpFromPhase =
        state.phase === 'SLIDE_BROWSING' ||
        state.phase === 'SLIDE_MATERIALIZING' ||
        state.phase === 'OUTRO' ||
        (state.phase === 'INTRO_IDLE' && state.mapOpen) ||
        (state.readingMode && state.mapOpen);

      if (!canJumpFromPhase || !isValidStageIndex(event.stageIndex, stageCount)) {
        return state;
      }

      if (
        (state.phase === 'SLIDE_BROWSING' || state.phase === 'SLIDE_MATERIALIZING') &&
        event.stageIndex === state.stageIndex
      ) {
        if (!state.mapOpen) {
          return state;
        }
        return {
          ...state,
          mapOpen: false,
        };
      }

      return {
        ...state,
        phase: 'SLIDE_MATERIALIZING',
        stageIndex: event.stageIndex,
        activeHotspotId: null,
        mapOpen: false,
      };
    }

    case 'NEXT': {
      if (
        (state.phase !== 'SLIDE_BROWSING' && state.phase !== 'SLIDE_MATERIALIZING') ||
        stageCount <= 0
      ) {
        return state;
      }
      if (state.stageIndex >= stageCount - 1) {
        return {
          ...state,
          phase: 'OUTRO',
          activeHotspotId: null,
        };
      }
      return {
        ...state,
        phase: 'SLIDE_MATERIALIZING',
        stageIndex: state.stageIndex + 1,
        activeHotspotId: null,
      };
    }

    case 'PREV': {
      if (state.phase === 'OUTRO') {
        if (stageCount <= 0) {
          return state;
        }
        return {
          ...state,
          phase: 'SLIDE_MATERIALIZING',
          stageIndex: stageCount - 1,
          activeHotspotId: null,
        };
      }
      if (
        (state.phase !== 'SLIDE_BROWSING' && state.phase !== 'SLIDE_MATERIALIZING') ||
        state.stageIndex <= 0
      ) {
        return state;
      }
      return {
        ...state,
        phase: 'SLIDE_MATERIALIZING',
        stageIndex: state.stageIndex - 1,
        activeHotspotId: null,
      };
    }

    case 'OPEN_HOTSPOT': {
      if (state.phase !== 'SLIDE_BROWSING' && state.phase !== 'HOTSPOT_INSPECT') {
        return state;
      }
      const currentStage = stages[state.stageIndex];
      if (!currentStage) {
        return state;
      }
      const hasHotspot = currentStage.hotspots.some((h) => h.id === event.hotspotId);
      if (!hasHotspot) {
        return state;
      }
      if (state.phase === 'HOTSPOT_INSPECT' && state.activeHotspotId === event.hotspotId) {
        return state;
      }
      return {
        ...state,
        phase: 'HOTSPOT_INSPECT',
        activeHotspotId: event.hotspotId,
      };
    }

    case 'NEXT_HOTSPOT':
    case 'PREV_HOTSPOT': {
      if (state.phase !== 'HOTSPOT_INSPECT' || state.activeHotspotId === null) {
        return state;
      }
      const currentStage = stages[state.stageIndex];
      if (!currentStage || currentStage.hotspots.length <= 1) {
        return state;
      }
      const currentIdx = currentStage.hotspots.findIndex((h) => h.id === state.activeHotspotId);
      if (currentIdx === -1) {
        return state;
      }
      const delta = event.type === 'NEXT_HOTSPOT' ? 1 : -1;
      const nextIdx =
        (currentIdx + delta + currentStage.hotspots.length) % currentStage.hotspots.length;
      const nextHotspot = currentStage.hotspots[nextIdx];
      if (!nextHotspot || nextHotspot.id === state.activeHotspotId) {
        return state;
      }
      return {
        ...state,
        activeHotspotId: nextHotspot.id,
      };
    }

    case 'OPEN_DOSSIER': {
      if (state.phase !== 'SLIDE_BROWSING') {
        return state;
      }
      return {
        ...state,
        phase: 'DOSSIER_INSPECT',
        activeHotspotId: null,
      };
    }

    case 'CLOSE': {
      if (state.phase !== 'HOTSPOT_INSPECT' && state.phase !== 'DOSSIER_INSPECT') {
        return state;
      }
      return {
        ...state,
        phase: 'SLIDE_BROWSING',
        activeHotspotId: null,
      };
    }

    case 'RESTART': {
      if (state.phase !== 'OUTRO') {
        return state;
      }
      return {
        ...state,
        phase: 'INTRO_IDLE',
        stageIndex: 0,
        activeHotspotId: null,
        introBeatIndex: 0,
        mapOpen: false,
      };
    }

    case 'TOGGLE_READING_MODE': {
      const nextReadingMode = event.enabled ?? !state.readingMode;
      if (!nextReadingMode && state.readingModeReason === 'unsupported') {
        return state;
      }
      const nextReason: ReadingModeReason = nextReadingMode ? 'manual' : null;
      if (state.readingMode === nextReadingMode && state.readingModeReason === nextReason) {
        return state;
      }
      return {
        ...state,
        readingMode: nextReadingMode,
        readingModeReason: nextReason,
      };
    }

    case 'WEBGL_UNAVAILABLE': {
      if (state.readingMode && state.readingModeReason === 'unsupported') {
        return state;
      }
      return {
        ...state,
        readingMode: true,
        readingModeReason: 'unsupported',
      };
    }

    case 'CONTEXT_LOST': {
      if (state.readingMode && state.readingModeReason === 'context-lost') {
        return state;
      }
      return {
        ...state,
        readingMode: true,
        readingModeReason: 'context-lost',
      };
    }

    case 'CONTEXT_RESTORED': {
      if (state.readingModeReason !== 'context-lost') {
        return state;
      }
      return {
        ...state,
        readingMode: false,
        readingModeReason: null,
      };
    }

    case 'SET_MAP_OPEN': {
      if (state.mapOpen === event.open) {
        return state;
      }
      return {
        ...state,
        mapOpen: event.open,
        creditsOpen: event.open ? false : state.creditsOpen,
      };
    }

    case 'SET_CREDITS_OPEN': {
      if (state.creditsOpen === event.open) {
        return state;
      }
      return {
        ...state,
        creditsOpen: event.open,
        mapOpen: event.open ? false : state.mapOpen,
      };
    }

    case 'SET_AUDIO_STATE': {
      const nextEnabled = event.enabled ?? state.audioEnabled;
      const nextPreference = event.preference ?? state.audioPreference;
      if (nextEnabled === state.audioEnabled && nextPreference === state.audioPreference) {
        return state;
      }
      return {
        ...state,
        audioEnabled: nextEnabled,
        audioPreference: nextPreference,
      };
    }

    case 'SET_REDUCED_MOTION': {
      if (state.reducedMotion === event.reducedMotion) {
        return state;
      }
      return {
        ...state,
        reducedMotion: event.reducedMotion,
      };
    }
  }
}
