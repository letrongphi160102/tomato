import { describe, expect, it } from 'vitest';

import { HUMAN_STAGES } from '@/lib/science-museum/exhibits/human/stages';
import {
  createInitialExperienceState,
  experienceReducer,
  INTRO_BEAT_COUNT,
  type ExperienceEvent,
  type ExperienceState,
} from '@/lib/science-museum/state/experience-machine';
import { createMuseumStore } from '@/lib/science-museum/state/museum-store';

function runSequence(
  initial: ExperienceState,
  events: readonly ExperienceEvent[],
): ExperienceState {
  return events.reduce((state, event) => experienceReducer(state, event, HUMAN_STAGES), initial);
}

describe('Science Museum — Experience State Machine & Store', () => {
  it('exercises the full Spec §5.2 lifecycle from BOOTING through OUTRO and RESTART', () => {
    let state = createInitialExperienceState({ stageCount: HUMAN_STAGES.length });
    expect(state.phase).toBe('BOOTING');
    expect(state.stageIndex).toBe(0);

    state = experienceReducer(state, { type: 'ASSETS_READY' }, HUMAN_STAGES);
    expect(state.phase).toBe('INTRO_IDLE');

    expect(INTRO_BEAT_COUNT).toBe(5);

    state = experienceReducer(state, { type: 'START' }, HUMAN_STAGES);
    expect(state.phase).toBe('INTRO_FLYTHROUGH');
    expect(state.introBeatIndex).toBe(0);

    // Valid transitions across all 5 intro beats (0..4)
    for (const beatIndex of [1, 2, 3, 4]) {
      state = experienceReducer(state, { type: 'SET_INTRO_BEAT', beatIndex }, HUMAN_STAGES);
      expect(state.introBeatIndex).toBe(beatIndex);
    }

    // Out-of-bounds (-1, 5) and non-integer beats are rejected as strict no-ops
    expect(
      Object.is(
        experienceReducer(state, { type: 'SET_INTRO_BEAT', beatIndex: -1 }, HUMAN_STAGES),
        state,
      ),
    ).toBe(true);
    expect(
      Object.is(
        experienceReducer(state, { type: 'SET_INTRO_BEAT', beatIndex: 5 }, HUMAN_STAGES),
        state,
      ),
    ).toBe(true);
    expect(
      Object.is(
        experienceReducer(state, { type: 'SET_INTRO_BEAT', beatIndex: 2.5 }, HUMAN_STAGES),
        state,
      ),
    ).toBe(true);

    state = experienceReducer(state, { type: 'INTRO_DONE' }, HUMAN_STAGES);
    expect(state.phase).toBe('SLIDE_MATERIALIZING');
    expect(state.stageIndex).toBe(0);

    state = experienceReducer(state, { type: 'REVEAL_DONE' }, HUMAN_STAGES);
    expect(state.phase).toBe('SLIDE_BROWSING');

    // Open hotspot & return
    state = experienceReducer(
      state,
      { type: 'OPEN_HOTSPOT', hotspotId: 'anomalocaris' },
      HUMAN_STAGES,
    );
    expect(state.phase).toBe('HOTSPOT_INSPECT');
    expect(state.activeHotspotId).toBe('anomalocaris');

    state = experienceReducer(state, { type: 'CLOSE' }, HUMAN_STAGES);
    expect(state.phase).toBe('SLIDE_BROWSING');
    expect(state.activeHotspotId).toBeNull();

    // Open dossier & return
    state = experienceReducer(state, { type: 'OPEN_DOSSIER' }, HUMAN_STAGES);
    expect(state.phase).toBe('DOSSIER_INSPECT');

    state = experienceReducer(state, { type: 'CLOSE' }, HUMAN_STAGES);
    expect(state.phase).toBe('SLIDE_BROWSING');

    // Step forward to next stage and jump to final stage
    state = experienceReducer(state, { type: 'NEXT' }, HUMAN_STAGES);
    expect(state.phase).toBe('SLIDE_MATERIALIZING');
    expect(state.stageIndex).toBe(1);

    state = experienceReducer(state, { type: 'REVEAL_DONE' }, HUMAN_STAGES);
    state = experienceReducer(state, { type: 'GO_TO', stageIndex: 10 }, HUMAN_STAGES);
    expect(state.phase).toBe('SLIDE_MATERIALIZING');
    expect(state.stageIndex).toBe(10);

    state = experienceReducer(state, { type: 'REVEAL_DONE' }, HUMAN_STAGES);
    expect(state.phase).toBe('SLIDE_BROWSING');

    // NEXT at last stage enters OUTRO
    state = experienceReducer(state, { type: 'NEXT' }, HUMAN_STAGES);
    expect(state.phase).toBe('OUTRO');

    // PREV from OUTRO returns to last stage
    const backToLast = experienceReducer(state, { type: 'PREV' }, HUMAN_STAGES);
    expect(backToLast.phase).toBe('SLIDE_MATERIALIZING');
    expect(backToLast.stageIndex).toBe(10);

    // RESTART from OUTRO returns to INTRO_IDLE at index 0
    const restarted = experienceReducer(state, { type: 'RESTART' }, HUMAN_STAGES);
    expect(restarted.phase).toBe('INTRO_IDLE');
    expect(restarted.stageIndex).toBe(0);
    expect(restarted.activeHotspotId).toBeNull();
  });

  it('supports RESUME and SKIP_INTRO from intro phases', () => {
    const introIdle = runSequence(
      createInitialExperienceState({ stageCount: HUMAN_STAGES.length }),
      [{ type: 'ASSETS_READY' }],
    );

    const resumed = experienceReducer(introIdle, { type: 'RESUME', stageIndex: 4 }, HUMAN_STAGES);
    expect(resumed.phase).toBe('SLIDE_MATERIALIZING');
    expect(resumed.stageIndex).toBe(4);

    const skippedFromIdle = experienceReducer(introIdle, { type: 'SKIP_INTRO' }, HUMAN_STAGES);
    expect(skippedFromIdle.phase).toBe('SLIDE_MATERIALIZING');
    expect(skippedFromIdle.stageIndex).toBe(0);

    const flythrough = experienceReducer(introIdle, { type: 'START' }, HUMAN_STAGES);
    const skippedFromFlythrough = experienceReducer(
      flythrough,
      { type: 'SKIP_INTRO' },
      HUMAN_STAGES,
    );
    expect(skippedFromFlythrough.phase).toBe('SLIDE_MATERIALIZING');
    expect(skippedFromFlythrough.stageIndex).toBe(0);
  });

  it('ignores NEXT, PREV, and GO_TO (returning exact same state reference) during INTRO_FLYTHROUGH, HOTSPOT_INSPECT, and DOSSIER_INSPECT', () => {
    const flythrough = runSequence(
      createInitialExperienceState({ stageCount: HUMAN_STAGES.length }),
      [{ type: 'ASSETS_READY' }, { type: 'START' }],
    );

    const browsing = runSequence(flythrough, [{ type: 'INTRO_DONE' }, { type: 'REVEAL_DONE' }]);
    const hotspotInspect = experienceReducer(
      browsing,
      { type: 'OPEN_HOTSPOT', hotspotId: 'anomalocaris' },
      HUMAN_STAGES,
    );
    const dossierInspect = experienceReducer(browsing, { type: 'OPEN_DOSSIER' }, HUMAN_STAGES);

    const blockedEvents: readonly ExperienceEvent[] = [
      { type: 'NEXT' },
      { type: 'PREV' },
      { type: 'GO_TO', stageIndex: 3 },
    ];

    for (const lockedState of [flythrough, hotspotInspect, dossierInspect]) {
      for (const event of blockedEvents) {
        const next = experienceReducer(lockedState, event, HUMAN_STAGES);
        expect(Object.is(next, lockedState)).toBe(true);
      }
    }

    // PREV at stage 0 in SLIDE_BROWSING is also a strict no-op returning the exact same reference
    const prevAtZero = experienceReducer(browsing, { type: 'PREV' }, HUMAN_STAGES);
    expect(Object.is(prevAtZero, browsing)).toBe(true);

    // Out-of-bounds GO_TO and unknown hotspot ID return exact same reference
    expect(
      Object.is(
        experienceReducer(browsing, { type: 'GO_TO', stageIndex: 99 }, HUMAN_STAGES),
        browsing,
      ),
    ).toBe(true);
    expect(
      Object.is(
        experienceReducer(
          browsing,
          { type: 'OPEN_HOTSPOT', hotspotId: 'nonexistent' },
          HUMAN_STAGES,
        ),
        browsing,
      ),
    ).toBe(true);
  });

  it('skips INTRO_FLYTHROUGH straight into SLIDE_MATERIALIZING when START fires with reducedMotion=true', () => {
    const introIdle = createInitialExperienceState({
      stageCount: HUMAN_STAGES.length,
      phase: 'INTRO_IDLE',
      reducedMotion: true,
    });

    const next = experienceReducer(introIdle, { type: 'START' }, HUMAN_STAGES);
    expect(next.phase).toBe('SLIDE_MATERIALIZING');
    expect(next.stageIndex).toBe(0);
  });

  it('wraps NEXT_HOTSPOT and PREV_HOTSPOT cleanly within a stage', () => {
    // Stage 07 (index 6) has 4 hotspots: glacier, mammoth, levallois_spear, cave_shelter
    let state = createInitialExperienceState({
      stageCount: HUMAN_STAGES.length,
      phase: 'SLIDE_BROWSING',
      stageIndex: 6,
    });

    state = experienceReducer(state, { type: 'OPEN_HOTSPOT', hotspotId: 'glacier' }, HUMAN_STAGES);
    expect(state.activeHotspotId).toBe('glacier');

    // Wrap backward from first to last
    state = experienceReducer(state, { type: 'PREV_HOTSPOT' }, HUMAN_STAGES);
    expect(state.activeHotspotId).toBe('cave_shelter');

    // Wrap forward from last back to first
    state = experienceReducer(state, { type: 'NEXT_HOTSPOT' }, HUMAN_STAGES);
    expect(state.activeHotspotId).toBe('glacier');

    state = experienceReducer(state, { type: 'NEXT_HOTSPOT' }, HUMAN_STAGES);
    expect(state.activeHotspotId).toBe('mammoth');

    state = experienceReducer(state, { type: 'NEXT_HOTSPOT' }, HUMAN_STAGES);
    expect(state.activeHotspotId).toBe('levallois_spear');
  });

  it('handles CONTEXT_LOST, CONTEXT_RESTORED, WEBGL_UNAVAILABLE, and TOGGLE_READING_MODE guards cleanly', () => {
    const browsing = createInitialExperienceState({
      stageCount: HUMAN_STAGES.length,
      phase: 'SLIDE_BROWSING',
    });

    const lost = experienceReducer(browsing, { type: 'CONTEXT_LOST' }, HUMAN_STAGES);
    expect(lost.phase).toBe('SLIDE_BROWSING');
    expect(lost.readingMode).toBe(true);
    expect(lost.readingModeReason).toBe('context-lost');

    const restored = experienceReducer(lost, { type: 'CONTEXT_RESTORED' }, HUMAN_STAGES);
    expect(restored.readingMode).toBe(false);
    expect(restored.readingModeReason).toBeNull();

    const unsupported = experienceReducer(browsing, { type: 'WEBGL_UNAVAILABLE' }, HUMAN_STAGES);
    expect(unsupported.readingMode).toBe(true);
    expect(unsupported.readingModeReason).toBe('unsupported');

    // Cannot exit reading mode when WebGL is unsupported
    const attemptedExit = experienceReducer(
      unsupported,
      { type: 'TOGGLE_READING_MODE', enabled: false },
      HUMAN_STAGES,
    );
    expect(Object.is(attemptedExit, unsupported)).toBe(true);

    // Manual toggle works when WebGL is supported
    const manualOn = experienceReducer(browsing, { type: 'TOGGLE_READING_MODE' }, HUMAN_STAGES);
    expect(manualOn.readingMode).toBe(true);
    expect(manualOn.readingModeReason).toBe('manual');

    const manualOff = experienceReducer(manualOn, { type: 'TOGGLE_READING_MODE' }, HUMAN_STAGES);
    expect(manualOff.readingMode).toBe(false);
    expect(manualOff.readingModeReason).toBeNull();

    // Automatic fallback recovery remains resilient during active hotspot inspection and intro
    const inspecting = experienceReducer(
      browsing,
      { type: 'OPEN_HOTSPOT', hotspotId: 'anomalocaris' },
      HUMAN_STAGES,
    );
    const lostWhileInspecting = experienceReducer(
      inspecting,
      { type: 'CONTEXT_LOST' },
      HUMAN_STAGES,
    );
    expect(lostWhileInspecting.readingMode).toBe(true);
    expect(lostWhileInspecting.readingModeReason).toBe('context-lost');

    const restoredWhileInspecting = experienceReducer(
      lostWhileInspecting,
      { type: 'CONTEXT_RESTORED' },
      HUMAN_STAGES,
    );
    expect(restoredWhileInspecting.readingMode).toBe(false);
    expect(restoredWhileInspecting.readingModeReason).toBeNull();
    expect(restoredWhileInspecting.activeHotspotId).toBe('anomalocaris');

    // CONTEXT_RESTORED is strictly a no-op when WebGL is permanently unsupported
    const restoreUnsupported = experienceReducer(
      unsupported,
      { type: 'CONTEXT_RESTORED' },
      HUMAN_STAGES,
    );
    expect(Object.is(restoreUnsupported, unsupported)).toBe(true);
  });

  it('synchronizes visited stages, discovered hotspots, hydration, and RESTART preservation in the Zustand store', () => {
    const store = createMuseumStore({ stages: HUMAN_STAGES });

    store.getState().hydrateProgress({
      lastStageId: 'stage-04-lucy',
      visitedStageIds: ['stage-01-pikaia', 'stage-04-lucy'],
      discoveredHotspotIds: ['anomalocaris'],
      introSeen: true,
      audioPreference: 'muted',
      updatedAt: '2026-12-14T00:00:00.000Z',
    });

    expect(store.getState().audioPreference).toBe('muted');
    expect(store.getState().visitedStageIds).toEqual(['stage-01-pikaia', 'stage-04-lucy']);
    expect(store.getState().discoveredHotspotIds).toEqual(['anomalocaris']);

    store.getState().dispatch({ type: 'ASSETS_READY' });
    store.getState().dispatch({ type: 'SKIP_INTRO' });
    store.getState().dispatch({ type: 'REVEAL_DONE' });
    store.getState().dispatch({ type: 'OPEN_HOTSPOT', hotspotId: 'anomalocaris' });
    store.getState().dispatch({ type: 'NEXT_HOTSPOT' });

    expect(store.getState().discoveredHotspotIds).toEqual(['anomalocaris', 'microbial_mat']);

    store.getState().dispatch({ type: 'CLOSE' });
    store.getState().dispatch({ type: 'GO_TO', stageIndex: 10 });
    store.getState().dispatch({ type: 'REVEAL_DONE' });
    store.getState().dispatch({ type: 'NEXT' });
    expect(store.getState().phase).toBe('OUTRO');

    // RESTART returns to INTRO_IDLE without wiping saved discovery arrays
    store.getState().dispatch({ type: 'RESTART' });
    expect(store.getState().phase).toBe('INTRO_IDLE');
    expect(store.getState().visitedStageIds).toContain('stage-11-digital');
    expect(store.getState().discoveredHotspotIds).toEqual(['anomalocaris', 'microbial_mat']);
  });

  it('allows GO_TO from EvolutionMapModal in Reading Mode even when entered during HOTSPOT_INSPECT or DOSSIER_INSPECT, and keeps mapOpen/creditsOpen mutually exclusive', () => {
    const hotspotInReadingMode = runSequence(
      createInitialExperienceState({
        stageCount: HUMAN_STAGES.length,
        phase: 'SLIDE_BROWSING',
        stageIndex: 0,
      }),
      [
        { type: 'OPEN_HOTSPOT', hotspotId: 'anomalocaris' },
        { type: 'TOGGLE_READING_MODE', enabled: true },
        { type: 'SET_CREDITS_OPEN', open: true },
        { type: 'SET_MAP_OPEN', open: true },
      ],
    );

    expect(hotspotInReadingMode.readingMode).toBe(true);
    expect(hotspotInReadingMode.mapOpen).toBe(true);
    expect(hotspotInReadingMode.creditsOpen).toBe(false);

    const jumped = experienceReducer(
      hotspotInReadingMode,
      { type: 'GO_TO', stageIndex: 5 },
      HUMAN_STAGES,
    );
    expect(jumped.stageIndex).toBe(5);
    expect(jumped.phase).toBe('SLIDE_MATERIALIZING');
    expect(jumped.activeHotspotId).toBeNull();
    expect(jumped.mapOpen).toBe(false);

    // Opening Credits closes Map cleanly
    const mapThenCredits = runSequence(jumped, [
      { type: 'REVEAL_DONE' },
      { type: 'SET_MAP_OPEN', open: true },
      { type: 'SET_CREDITS_OPEN', open: true },
    ]);
    expect(mapThenCredits.creditsOpen).toBe(true);
    expect(mapThenCredits.mapOpen).toBe(false);
  });

  it('allows rapid NEXT, PREV, and GO_TO interruption during 3.2s SLIDE_MATERIALIZING without getting stuck', () => {
    const materializingStage1 = createInitialExperienceState({
      stageCount: HUMAN_STAGES.length,
      phase: 'SLIDE_MATERIALIZING',
      stageIndex: 1,
    });

    const nextRapid = experienceReducer(materializingStage1, { type: 'NEXT' }, HUMAN_STAGES);
    expect(nextRapid.phase).toBe('SLIDE_MATERIALIZING');
    expect(nextRapid.stageIndex).toBe(2);

    const prevRapid = experienceReducer(nextRapid, { type: 'PREV' }, HUMAN_STAGES);
    expect(prevRapid.phase).toBe('SLIDE_MATERIALIZING');
    expect(prevRapid.stageIndex).toBe(1);

    const jumpRapid = experienceReducer(prevRapid, { type: 'GO_TO', stageIndex: 8 }, HUMAN_STAGES);
    expect(jumpRapid.phase).toBe('SLIDE_MATERIALIZING');
    expect(jumpRapid.stageIndex).toBe(8);

    // Re-selecting the same stage index during SLIDE_MATERIALIZING (with map closed) is a no-op
    const sameStageNoop = experienceReducer(
      jumpRapid,
      { type: 'GO_TO', stageIndex: 8 },
      HUMAN_STAGES,
    );
    expect(Object.is(sameStageNoop, jumpRapid)).toBe(true);

    // NEXT on the final stage during SLIDE_MATERIALIZING transitions smoothly to OUTRO
    const lastMaterializing = createInitialExperienceState({
      stageCount: HUMAN_STAGES.length,
      phase: 'SLIDE_MATERIALIZING',
      stageIndex: HUMAN_STAGES.length - 1,
    });
    const toOutro = experienceReducer(lastMaterializing, { type: 'NEXT' }, HUMAN_STAGES);
    expect(toOutro.phase).toBe('OUTRO');

    // Settle cleanly once REVEAL_DONE arrives
    const settled = experienceReducer(jumpRapid, { type: 'REVEAL_DONE' }, HUMAN_STAGES);
    expect(settled.phase).toBe('SLIDE_BROWSING');
    expect(settled.stageIndex).toBe(8);
  });
});
