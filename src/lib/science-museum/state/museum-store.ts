import { create } from 'zustand';

import { HUMAN_EXHIBIT_ID, HUMAN_STAGES } from '@/lib/science-museum/exhibits/human/stages';
import type { ExhibitProgressRecord } from '@/lib/science-museum/progress/progress-storage';
import {
  createInitialExperienceState,
  experienceReducer,
  type CreateInitialExperienceStateOptions,
  type ExperienceEvent,
  type ExperienceState,
} from '@/lib/science-museum/state/experience-machine';
import type { StageDefinition } from '@/lib/science-museum/types';

export interface MuseumStoreState extends ExperienceState {
  readonly exhibitId: string;
  readonly stages: readonly StageDefinition[];
  readonly lastStageId: string | null;
  readonly visitedStageIds: readonly string[];
  readonly discoveredHotspotIds: readonly string[];
  readonly introSeen: boolean;
  readonly dispatch: (event: ExperienceEvent) => void;
  readonly hydrateProgress: (record: ExhibitProgressRecord) => void;
  readonly recordStageVisited: (stageId: string) => void;
  readonly recordHotspotDiscovered: (hotspotId: string) => void;
  readonly reset: (options?: Partial<CreateMuseumStoreOptions>) => void;
}

export interface CreateMuseumStoreOptions extends Omit<
  CreateInitialExperienceStateOptions,
  'stageCount'
> {
  readonly exhibitId?: string;
  readonly stages?: readonly StageDefinition[];
}

function appendUnique(list: readonly string[], id: string): readonly string[] {
  if (list.includes(id)) {
    return list;
  }
  return [...list, id];
}

function dedupeStrings(list: readonly string[]): readonly string[] {
  return Array.from(new Set(list));
}

function extractExperienceState(state: MuseumStoreState): ExperienceState {
  return {
    phase: state.phase,
    stageIndex: state.stageIndex,
    stageCount: state.stageCount,
    activeHotspotId: state.activeHotspotId,
    introBeatIndex: state.introBeatIndex,
    readingMode: state.readingMode,
    readingModeReason: state.readingModeReason,
    mapOpen: state.mapOpen,
    creditsOpen: state.creditsOpen,
    audioEnabled: state.audioEnabled,
    audioPreference: state.audioPreference,
    reducedMotion: state.reducedMotion,
  };
}

function buildBaseStoreFields(options: CreateMuseumStoreOptions = {}) {
  const stages = options.stages ?? HUMAN_STAGES;
  const exhibitId = options.exhibitId ?? HUMAN_EXHIBIT_ID;
  const initialExperience = createInitialExperienceState({
    ...options,
    stageCount: stages.length,
  });

  return {
    ...initialExperience,
    exhibitId,
    stages,
    lastStageId: null as string | null,
    visitedStageIds: [] as readonly string[],
    discoveredHotspotIds: [] as readonly string[],
    introSeen: false,
  };
}

export function createMuseumStore(initialOptions: CreateMuseumStoreOptions = {}) {
  return create<MuseumStoreState>()((set, get) => ({
    ...buildBaseStoreFields(initialOptions),

    dispatch: (event) => {
      const current = get();
      const prevExperience = extractExperienceState(current);
      const nextExperience = experienceReducer(prevExperience, event, current.stages);

      if (Object.is(nextExperience, prevExperience)) {
        return;
      }

      let nextLastStageId = current.lastStageId;
      let nextVisitedStageIds = current.visitedStageIds;
      let nextDiscoveredHotspotIds = current.discoveredHotspotIds;
      let nextIntroSeen = current.introSeen;

      if (event.type === 'REVEAL_DONE' && nextExperience.phase === 'SLIDE_BROWSING') {
        const activeStage = current.stages[nextExperience.stageIndex];
        if (activeStage) {
          nextLastStageId = activeStage.id;
          nextVisitedStageIds = appendUnique(current.visitedStageIds, activeStage.id);
        }
      }

      if (
        (event.type === 'OPEN_HOTSPOT' ||
          event.type === 'NEXT_HOTSPOT' ||
          event.type === 'PREV_HOTSPOT') &&
        nextExperience.phase === 'HOTSPOT_INSPECT' &&
        nextExperience.activeHotspotId !== null
      ) {
        nextDiscoveredHotspotIds = appendUnique(
          current.discoveredHotspotIds,
          nextExperience.activeHotspotId,
        );
      }

      if (
        event.type === 'SKIP_INTRO' ||
        event.type === 'INTRO_DONE' ||
        event.type === 'RESUME' ||
        (event.type === 'START' && nextExperience.phase === 'SLIDE_MATERIALIZING')
      ) {
        nextIntroSeen = true;
      }

      set({
        ...nextExperience,
        lastStageId: nextLastStageId,
        visitedStageIds: nextVisitedStageIds,
        discoveredHotspotIds: nextDiscoveredHotspotIds,
        introSeen: nextIntroSeen,
      });
    },

    hydrateProgress: (record) => {
      set((current) => ({
        lastStageId: record.lastStageId,
        visitedStageIds: dedupeStrings([...current.visitedStageIds, ...record.visitedStageIds]),
        discoveredHotspotIds: dedupeStrings([
          ...current.discoveredHotspotIds,
          ...record.discoveredHotspotIds,
        ]),
        introSeen: current.introSeen || record.introSeen,
        audioPreference: record.audioPreference,
      }));
    },

    recordStageVisited: (stageId) => {
      set((current) => {
        if (!current.stages.some((stage) => stage.id === stageId)) {
          return current;
        }
        const nextVisited = appendUnique(current.visitedStageIds, stageId);
        if (nextVisited === current.visitedStageIds && current.lastStageId === stageId) {
          return current;
        }
        return {
          lastStageId: stageId,
          visitedStageIds: nextVisited,
        };
      });
    },

    recordHotspotDiscovered: (hotspotId) => {
      set((current) => {
        const isKnownHotspot = current.stages.some((stage) =>
          stage.hotspots.some((hotspot) => hotspot.id === hotspotId),
        );
        if (!isKnownHotspot) {
          return current;
        }
        const nextDiscovered = appendUnique(current.discoveredHotspotIds, hotspotId);
        if (nextDiscovered === current.discoveredHotspotIds) {
          return current;
        }
        return {
          discoveredHotspotIds: nextDiscovered,
        };
      });
    },

    reset: (overrideOptions) => {
      set(buildBaseStoreFields({ ...initialOptions, ...overrideOptions }));
    },
  }));
}

export const useMuseumStore = createMuseumStore({
  exhibitId: HUMAN_EXHIBIT_ID,
  stages: HUMAN_STAGES,
});
