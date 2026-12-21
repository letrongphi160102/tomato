import * as React from 'react';

import { MuseumAudioEngine, type UiAudioCue } from '@/lib/science-museum/audio/museum-audio-engine';
import { HUMAN_EXHIBIT_ID } from '@/lib/science-museum/exhibits/human/stages';
import { setExhibitAudioPreference } from '@/lib/science-museum/progress/progress-storage';
import { useMuseumStore } from '@/lib/science-museum/state/museum-store';
import type {
  AudioPreference,
  AudioPresetId,
  MuseumPhase,
  StageDefinition,
} from '@/lib/science-museum/types';

export interface ResolveAudioPresetInput {
  readonly phase: MuseumPhase;
  readonly readingMode: boolean;
  readonly stages: readonly StageDefinition[];
  readonly stageIndex: number;
  readonly readingStageId?: string | null;
}

export interface AudioTransitionSnapshot {
  readonly phase: MuseumPhase;
  readonly stageIndex: number;
  readonly activeHotspotId: string | null;
  readonly readingMode: boolean;
}

export interface UseMuseumAudioOptions {
  readonly isMobile: boolean;
  readonly readingStageId?: string | null;
}

export interface UseMuseumAudioResult {
  readonly handleStartWithIntroAudio: () => void;
  readonly handleToggleAudio: () => void;
  readonly handleSkipOrResumeAudio: (targetStageIndex: number) => void;
  readonly playHotspotCue: () => void;
  readonly playOceanPlungeCue: () => void;
  readonly playStrataWakeCue: () => void;
}

/**
 * Pure selector mapping current museum experience state to its active soundscape preset.
 */
export function resolveTargetAudioPreset({
  phase,
  readingMode,
  stages,
  stageIndex,
  readingStageId,
}: ResolveAudioPresetInput): AudioPresetId {
  if (readingMode) {
    if (readingStageId) {
      const matched = stages.find((stage) => stage.id === readingStageId);
      if (matched) {
        return matched.audioPreset;
      }
    }
    return stages[stageIndex]?.audioPreset ?? stages[0]?.audioPreset ?? 'ocean-shallow';
  }

  if (
    phase === 'BOOTING' ||
    phase === 'INTRO_IDLE' ||
    phase === 'INTRO_FLYTHROUGH' ||
    phase === 'OUTRO'
  ) {
    return 'cosmic';
  }

  return stages[stageIndex]?.audioPreset ?? 'cosmic';
}

/**
 * Pure transition mapper determining which tactile UI cue(s) should play on a state change.
 */
export function resolveTransitionUiCue(
  prev: AudioTransitionSnapshot,
  next: AudioTransitionSnapshot,
): readonly UiAudioCue[] {
  if (next.readingMode) {
    return [];
  }

  if (
    next.phase === 'SLIDE_MATERIALIZING' &&
    (prev.phase === 'BOOTING' ||
      prev.phase === 'INTRO_IDLE' ||
      prev.phase === 'INTRO_FLYTHROUGH' ||
      prev.phase === 'OUTRO')
  ) {
    return ['materialize'];
  }

  if (
    prev.phase === 'SLIDE_BROWSING' &&
    next.phase === 'SLIDE_MATERIALIZING' &&
    prev.stageIndex !== next.stageIndex
  ) {
    return ['step'];
  }

  if (prev.phase === 'SLIDE_BROWSING' && next.phase === 'OUTRO') {
    return ['step'];
  }

  if (prev.phase === 'SLIDE_BROWSING' && next.phase === 'HOTSPOT_INSPECT') {
    return ['hotspot'];
  }

  if (
    prev.phase === 'HOTSPOT_INSPECT' &&
    next.phase === 'HOTSPOT_INSPECT' &&
    prev.activeHotspotId !== next.activeHotspotId &&
    next.activeHotspotId !== null
  ) {
    return ['step'];
  }

  if (prev.phase === 'SLIDE_BROWSING' && next.phase === 'DOSSIER_INSPECT') {
    return ['dossier-open'];
  }

  if (
    (prev.phase === 'DOSSIER_INSPECT' || prev.phase === 'HOTSPOT_INSPECT') &&
    next.phase === 'SLIDE_BROWSING'
  ) {
    return ['dossier-close'];
  }

  return [];
}

/**
 * Integrates `MuseumAudioEngine` with `useMuseumStore`, gesture-gated unlock,
 * era crossfades, -6 dB reading ducking, tactile UI cues, and tab visibility suspension.
 * Kept outside `'use client'` modules per the React #441 client-boundary guard.
 */
export function useMuseumAudio({
  isMobile,
  readingStageId = null,
}: UseMuseumAudioOptions): UseMuseumAudioResult {
  const phase = useMuseumStore((state) => state.phase);
  const stages = useMuseumStore((state) => state.stages);
  const stageIndex = useMuseumStore((state) => state.stageIndex);
  const activeHotspotId = useMuseumStore((state) => state.activeHotspotId);
  const introBeatIndex = useMuseumStore((state) => state.introBeatIndex);
  const readingMode = useMuseumStore((state) => state.readingMode);
  const dispatch = useMuseumStore((state) => state.dispatch);

  const engineRef = React.useRef<MuseumAudioEngine | null>(null);
  const isMobileRef = React.useRef(isMobile);
  const readingStageIdRef = React.useRef(readingStageId);
  const prevTransitionRef = React.useRef<AudioTransitionSnapshot | null>(null);

  React.useEffect(() => {
    isMobileRef.current = isMobile;
  }, [isMobile]);

  React.useEffect(() => {
    readingStageIdRef.current = readingStageId;
  }, [readingStageId]);

  const targetPreset = resolveTargetAudioPreset({
    phase,
    readingMode,
    stages,
    stageIndex,
    readingStageId,
  });

  const isDucked = readingMode || phase === 'DOSSIER_INSPECT' || phase === 'HOTSPOT_INSPECT';

  const getOrCreateEngine = React.useCallback((): MuseumAudioEngine => {
    if (!engineRef.current) {
      engineRef.current = new MuseumAudioEngine({ isMobile: isMobileRef.current });
    }
    return engineRef.current;
  }, []);

  // Lifecycle mount/cleanup safe under React 19 Strict Mode (0 AudioContext created before gesture).
  React.useEffect(() => {
    const engine = new MuseumAudioEngine({ isMobile: isMobileRef.current });
    engineRef.current = engine;

    const currentState = useMuseumStore.getState();
    engine.setDucked(
      currentState.readingMode ||
        currentState.phase === 'DOSSIER_INSPECT' ||
        currentState.phase === 'HOTSPOT_INSPECT',
    );
    engine.setPreset(
      resolveTargetAudioPreset({
        phase: currentState.phase,
        readingMode: currentState.readingMode,
        stages: currentState.stages,
        stageIndex: currentState.stageIndex,
        readingStageId: readingStageIdRef.current,
      }),
    );

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined') {
        engine.setPageHidden(document.hidden);
      }
    };

    if (typeof document !== 'undefined') {
      engine.setPageHidden(document.hidden);
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      engine.dispose();
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
    };
  }, []);

  // Dynamically tune micro-event density when viewport crosses mobile breakpoint.
  React.useEffect(() => {
    engineRef.current?.setMobileMode(isMobile);
  }, [isMobile]);

  // Smoothly crossfade soundscapes when active exhibit/phase/reading section changes.
  React.useEffect(() => {
    engineRef.current?.setPreset(targetPreset);
  }, [targetPreset]);

  // Modulate the 18-second `cosmic` harmonic pad & cloud-wind arc across the 5 intro acts.
  React.useEffect(() => {
    engineRef.current?.setCosmicIntroBeat(
      phase === 'INTRO_FLYTHROUGH' && !readingMode ? introBeatIndex : null,
    );
  }, [introBeatIndex, phase, readingMode]);

  // Softly duck ambient bed (-6 dB) while reading Dossiers, Hotspots, or Reading Mode.
  React.useEffect(() => {
    engineRef.current?.setDucked(isDucked);
  }, [isDucked]);

  // Trigger subtle tactile UI cues on real phase/stage/hotspot transitions (never on initial mount).
  React.useEffect(() => {
    const currentSnapshot: AudioTransitionSnapshot = {
      phase,
      stageIndex,
      activeHotspotId,
      readingMode,
    };

    const previousSnapshot = prevTransitionRef.current;
    prevTransitionRef.current = currentSnapshot;

    if (!previousSnapshot) {
      return;
    }

    const cues = resolveTransitionUiCue(previousSnapshot, currentSnapshot);
    const engine = engineRef.current;
    if (!engine || cues.length === 0) {
      return;
    }

    for (const cue of cues) {
      engine.playUiCue(cue);
    }
  }, [activeHotspotId, phase, readingMode, stageIndex]);

  const handleStartWithIntroAudio = React.useCallback(() => {
    const state = useMuseumStore.getState();
    const initialPreset: AudioPresetId = state.reducedMotion
      ? (state.stages[0]?.audioPreset ?? 'ocean-shallow')
      : 'cosmic';

    const engine = getOrCreateEngine();
    const started = engine.startFromIntroGesture(state.audioPreference, initialPreset);
    if (started && initialPreset === 'cosmic') {
      engine.setCosmicIntroBeat(0);
    }
    if (started && !state.audioEnabled) {
      // Preserve `audioPreference` ('unset' stays 'unset' until the visitor explicitly toggles Mute/Unmute).
      dispatch({ type: 'SET_AUDIO_STATE', enabled: true });
    }
  }, [dispatch, getOrCreateEngine]);

  const handleToggleAudio = React.useCallback(() => {
    const state = useMuseumStore.getState();
    const nextEnabled = !state.audioEnabled;
    const nextPreference: AudioPreference = nextEnabled ? 'enabled' : 'muted';
    const engine = getOrCreateEngine();

    if (nextEnabled) {
      const activePreset = resolveTargetAudioPreset({
        phase: state.phase,
        readingMode: state.readingMode,
        stages: state.stages,
        stageIndex: state.stageIndex,
        readingStageId: readingStageIdRef.current,
      });
      engine.setDucked(
        state.readingMode || state.phase === 'DOSSIER_INSPECT' || state.phase === 'HOTSPOT_INSPECT',
      );
      const started = engine.enable(activePreset);
      dispatch({
        type: 'SET_AUDIO_STATE',
        enabled: started,
        preference: nextPreference,
      });
    } else {
      engine.disable();
      dispatch({
        type: 'SET_AUDIO_STATE',
        enabled: false,
        preference: nextPreference,
      });
    }

    setExhibitAudioPreference(HUMAN_EXHIBIT_ID, nextPreference);
  }, [dispatch, getOrCreateEngine]);

  const handleSkipOrResumeAudio = React.useCallback(
    (targetStageIndex: number) => {
      const state = useMuseumStore.getState();
      if (state.audioPreference !== 'enabled' || state.audioEnabled) {
        return;
      }

      const targetPresetForStage: AudioPresetId =
        state.stages[targetStageIndex]?.audioPreset ?? 'ocean-shallow';
      const engine = getOrCreateEngine();
      const started = engine.enable(targetPresetForStage);
      if (started) {
        dispatch({ type: 'SET_AUDIO_STATE', enabled: true });
      }
    },
    [dispatch, getOrCreateEngine],
  );

  const playHotspotCue = React.useCallback(() => {
    engineRef.current?.playUiCue('hotspot');
  }, []);

  const playOceanPlungeCue = React.useCallback(() => {
    engineRef.current?.playOceanPlungeCue();
  }, []);

  const playStrataWakeCue = React.useCallback(() => {
    engineRef.current?.playStrataWakeCue();
  }, []);

  return {
    handleStartWithIntroAudio,
    handleToggleAudio,
    handleSkipOrResumeAudio,
    playHotspotCue,
    playOceanPlungeCue,
    playStrataWakeCue,
  };
}
