'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { AlertCircle, Loader2, RotateCcw } from 'lucide-react';

import { useDeviceProfile } from '@/components/science-museum/hooks/use-device-profile';
import { useMuseumAudio } from '@/components/science-museum/hooks/use-museum-audio';
import { useStageNavigation } from '@/components/science-museum/hooks/use-stage-navigation';
import { MobileStageBar } from '@/components/science-museum/hud/mobile-stage-bar';
import { MuseumTooltipProvider } from '@/components/science-museum/hud/museum-tooltip';
import { StageWatermark } from '@/components/science-museum/hud/stage-watermark';
import { TelemetryHUD } from '@/components/science-museum/hud/telemetry-hud';
import { TimelineRuler } from '@/components/science-museum/hud/timeline-ruler';
import { TopNavBar } from '@/components/science-museum/hud/top-nav-bar';
import { CosmicOverlay } from '@/components/science-museum/overlays/cosmic-overlay';
import { DossierModal } from '@/components/science-museum/overlays/dossier-modal';
import { HotspotCard } from '@/components/science-museum/overlays/hotspot-card';
import { HotspotMarkers } from '@/components/science-museum/scene/hotspot-markers';
import type { Locale } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/locale-context';
import { isCameraTunerQueryEnabled } from '@/lib/science-museum/dev/camera-tuner-helpers';
import { HUMAN_EXHIBIT_MANIFEST } from '@/lib/science-museum/exhibits/human/manifest';
import { HUMAN_EXHIBIT_ID } from '@/lib/science-museum/exhibits/human/stages';
import {
  markExhibitIntroSeen,
  markHotspotDiscovered,
  markStageVisited,
  readMuseumProgress,
} from '@/lib/science-museum/progress/progress-storage';
import {
  createMuseumSceneBridge,
  type MuseumSceneBridge,
} from '@/lib/science-museum/render/scene-registry';
import { useMuseumStore } from '@/lib/science-museum/state/museum-store';
import type { ExhibitContent } from '@/lib/science-museum/types';
import { cn } from '@/lib/utils';

interface LoadedContentState {
  readonly locale: Locale | null;
  readonly content: ExhibitContent | null;
  readonly error: boolean;
}

const DynamicSceneRoot = dynamic(
  () => import('@/components/science-museum/scene/scene-root').then((mod) => mod.SceneRoot),
  { ssr: false },
);

const DynamicReadingModeView = dynamic(
  () =>
    import('@/components/science-museum/reading/reading-mode-view').then(
      (mod) => mod.ReadingModeView,
    ),
  { ssr: false },
);

const DynamicEvolutionMapModal = dynamic(
  () =>
    import('@/components/science-museum/overlays/evolution-map-modal').then(
      (mod) => mod.EvolutionMapModal,
    ),
  { ssr: false },
);

const DynamicCreditsDialog = dynamic(
  () =>
    import('@/components/science-museum/overlays/credits-dialog').then((mod) => mod.CreditsDialog),
  { ssr: false },
);

const LazyDevCameraTuner =
  process.env.NODE_ENV === 'development'
    ? React.lazy(() =>
        import('@/components/science-museum/dev/camera-tuner-panel').then((mod) => ({
          default: mod.CameraTunerPanel,
        })),
      )
    : null;

export function HumanMuseumExperience() {
  const { locale, t } = useI18n();
  const deviceProfile = useDeviceProfile();

  const phase = useMuseumStore((state) => state.phase);
  const stages = useMuseumStore((state) => state.stages);
  const stageIndex = useMuseumStore((state) => state.stageIndex);
  const activeHotspotId = useMuseumStore((state) => state.activeHotspotId);
  const introBeatIndex = useMuseumStore((state) => state.introBeatIndex);
  const mapOpen = useMuseumStore((state) => state.mapOpen);
  const creditsOpen = useMuseumStore((state) => state.creditsOpen);
  const readingMode = useMuseumStore((state) => state.readingMode);
  const readingModeReason = useMuseumStore((state) => state.readingModeReason);
  const audioEnabled = useMuseumStore((state) => state.audioEnabled);
  const storeReducedMotion = useMuseumStore((state) => state.reducedMotion);
  const visitedStageIds = useMuseumStore((state) => state.visitedStageIds);
  const discoveredHotspotIds = useMuseumStore((state) => state.discoveredHotspotIds);
  const dispatch = useMuseumStore((state) => state.dispatch);
  const hydrateProgress = useMuseumStore((state) => state.hydrateProgress);
  const recordStageVisited = useMuseumStore((state) => state.recordStageVisited);
  const recordHotspotDiscovered = useMuseumStore((state) => state.recordHotspotDiscovered);
  const resetStore = useMuseumStore((state) => state.reset);

  const [sceneBridge] = React.useState<MuseumSceneBridge>(createMuseumSceneBridge);
  const viewportRef = React.useRef<HTMLDivElement | null>(null);
  const lastTriggerRef = React.useRef<HTMLElement | null>(null);
  const mapTriggerRef = React.useRef<HTMLElement | null>(null);
  const creditsTriggerRef = React.useRef<HTMLElement | null>(null);
  const topNavMapButtonRef = React.useRef<HTMLButtonElement | null>(null);
  const dossierTriggerRef = React.useRef<HTMLButtonElement | null>(null);
  const lastAnnouncedStageKeyRef = React.useRef<string | null>(null);
  const initialDeviceRef = React.useRef(deviceProfile);

  const [canvasMountKey, setCanvasMountKey] = React.useState(0);
  const [stageAnnouncement, setStageAnnouncement] = React.useState('');
  const [readingStageId, setReadingStageId] = React.useState<string | null>(null);
  const [contentState, setContentState] = React.useState<LoadedContentState>({
    locale: null,
    content: null,
    error: false,
  });
  const [retryCount, setRetryCount] = React.useState(0);
  const [devTunerEnabled] = React.useState(() =>
    process.env.NODE_ENV === 'development' && typeof window !== 'undefined'
      ? isCameraTunerQueryEnabled(window.location.search)
      : false,
  );
  const [devBloomOverride, setDevBloomOverride] = React.useState<boolean | null>(null);
  const [devHideHud, setDevHideHud] = React.useState(false);
  const [isColdLoadingModel, setIsColdLoadingModel] = React.useState(false);
  const [failedModelStageId, setFailedModelStageId] = React.useState<string | null>(null);
  const [modelRetryNonce, setModelRetryNonce] = React.useState(0);

  const isContentReady = contentState.content !== null;
  const shouldMountCanvas =
    isContentReady && deviceProfile.webglSupported && readingModeReason !== 'unsupported';

  // Reset transient phase to BOOTING and hydrate saved localStorage progress on every fresh mount.
  React.useEffect(() => {
    const saved = readMuseumProgress();
    const initialDevice = initialDeviceRef.current;

    resetStore({
      phase: 'BOOTING',
      stageIndex: 0,
      readingMode: !initialDevice.webglSupported,
      readingModeReason: !initialDevice.webglSupported ? 'unsupported' : null,
      audioPreference: saved.exhibits.human.audioPreference,
      reducedMotion: initialDevice.reducedMotion,
    });
    hydrateProgress(saved.exhibits.human);
  }, [hydrateProgress, resetStore]);

  // Sync reduced-motion and WebGL capability into the museum experience store.
  React.useEffect(() => {
    dispatch({ type: 'SET_REDUCED_MOTION', reducedMotion: deviceProfile.reducedMotion });
  }, [deviceProfile.reducedMotion, dispatch]);

  React.useEffect(() => {
    if (!deviceProfile.webglSupported) {
      dispatch({ type: 'WEBGL_UNAVAILABLE' });
    }
  }, [deviceProfile.webglSupported, dispatch]);

  // Lazy-load bilingual exhibit content with React 19 Strict Mode cancellation safety.
  React.useEffect(() => {
    let cancelled = false;

    HUMAN_EXHIBIT_MANIFEST.loadContent(locale)
      .then((loaded) => {
        if (!cancelled) {
          setContentState({
            locale,
            content: loaded,
            error: false,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setContentState((prev) => ({
            locale,
            content: prev.locale === locale ? prev.content : null,
            error: true,
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [locale, retryCount]);

  // MS-07 Cosmic Bookend entry lifecycle:
  // Once exhibit content is ready, advance BOOTING -> INTRO_IDLE and let the visitor begin,
  // resume from saved exhibit, or skip into Exhibit 01.
  React.useEffect(() => {
    if (!isContentReady) {
      return;
    }
    if (phase === 'BOOTING') {
      dispatch({ type: 'ASSETS_READY' });
    }
  }, [dispatch, isContentReady, phase]);

  // Persist introSeen once the visitor enters any exhibit stage.
  React.useEffect(() => {
    if (phase === 'SLIDE_MATERIALIZING' || phase === 'SLIDE_BROWSING') {
      markExhibitIntroSeen(HUMAN_EXHIBIT_ID);
    }
  }, [phase]);

  // Non-3D reveal fallback: when in Reading Mode or when the WebGL Canvas is unmounted,
  // settle SLIDE_MATERIALIZING directly since StageDiorama's frame loop is inactive.
  React.useEffect(() => {
    if (!isContentReady || phase !== 'SLIDE_MATERIALIZING') {
      return;
    }
    if (!readingMode && shouldMountCanvas) {
      return;
    }

    dispatch({ type: 'REVEAL_DONE' });
  }, [dispatch, isContentReady, phase, readingMode, shouldMountCanvas]);

  // Persist visited stage progress to localStorage whenever an exhibit settles into SLIDE_BROWSING.
  React.useEffect(() => {
    if (!isContentReady || phase !== 'SLIDE_BROWSING') {
      return;
    }
    const activeStage = stages[stageIndex];
    if (activeStage) {
      markStageVisited(HUMAN_EXHIBIT_ID, activeStage.id);
    }
  }, [isContentReady, phase, stageIndex, stages]);

  // Persist newly inspected hotspots (covers OPEN_HOTSPOT, NEXT_HOTSPOT, PREV_HOTSPOT).
  React.useEffect(() => {
    if (phase !== 'HOTSPOT_INSPECT' || activeHotspotId === null) {
      return;
    }
    const activeStage = stages[stageIndex];
    if (activeStage) {
      markStageVisited(HUMAN_EXHIBIT_ID, activeStage.id);
    }
    markHotspotDiscovered(HUMAN_EXHIBIT_ID, activeHotspotId);
  }, [activeHotspotId, phase, stageIndex, stages]);

  // Screen-reader aria-live announcement whenever a new exhibit settles into SLIDE_BROWSING or OUTRO.
  React.useEffect(() => {
    const content = contentState.content;
    if (!content || contentState.locale !== locale || readingMode) {
      return;
    }

    if (phase === 'INTRO_IDLE') {
      lastAnnouncedStageKeyRef.current = null;
      return;
    }

    if (phase === 'OUTRO') {
      const outroKey = `outro:${locale}`;
      if (lastAnnouncedStageKeyRef.current !== outroKey) {
        lastAnnouncedStageKeyRef.current = outroKey;
        setStageAnnouncement(content.outro.message);
      }
      return;
    }

    if (phase === 'SLIDE_BROWSING') {
      const activeStage = stages[stageIndex];
      const activeStageContent = activeStage ? content.stages[activeStage.id] : undefined;
      if (!activeStage || !activeStageContent) {
        return;
      }
      const nextKey = `${activeStage.id}:${locale}`;
      if (lastAnnouncedStageKeyRef.current !== nextKey) {
        lastAnnouncedStageKeyRef.current = nextKey;
        setStageAnnouncement(
          t('museum.stage.changedAnnouncement', {
            index: activeStage.indexLabel,
            name: activeStageContent.speciesName,
          }),
        );
      }
    }
  }, [
    contentState.content,
    contentState.locale,
    locale,
    phase,
    readingMode,
    stageIndex,
    stages,
    t,
  ]);

  // Bind wheel, touch swipe, and keyboard exhibit navigation in 3D Explore Mode.
  useStageNavigation({
    containerRef: viewportRef,
    enabled: isContentReady && !readingMode,
  });

  // Procedural Web Audio soundscape synthesizer & tactile UI cues (MS-08 + V4-MS-05/06 cues).
  const {
    handleStartWithIntroAudio,
    handleToggleAudio,
    handleSkipOrResumeAudio,
    playHotspotCue,
    playOceanPlungeCue,
    playStrataWakeCue,
  } = useMuseumAudio({
    isMobile: deviceProfile.kind === 'mobile',
    readingStageId,
  });

  const handleDiscoverHotspot = React.useCallback(
    (stageId: string, hotspotId: string) => {
      setReadingStageId(stageId);
      playHotspotCue();
      markStageVisited(HUMAN_EXHIBIT_ID, stageId);
      markHotspotDiscovered(HUMAN_EXHIBIT_ID, hotspotId);
      recordStageVisited(stageId);
      recordHotspotDiscovered(hotspotId);
    },
    [playHotspotCue, recordHotspotDiscovered, recordStageVisited],
  );

  const handleVisitStage = React.useCallback(
    (stageId: string) => {
      setReadingStageId(stageId);
      markStageVisited(HUMAN_EXHIBIT_ID, stageId);
      recordStageVisited(stageId);
    },
    [recordStageVisited],
  );

  const handleOpenDossierFromUi = React.useCallback(
    (triggerElement: HTMLElement | null) => {
      lastTriggerRef.current = triggerElement;
      dispatch({ type: 'OPEN_DOSSIER' });
    },
    [dispatch],
  );

  const handleOpenDossierFromScene = React.useCallback(() => {
    lastTriggerRef.current = dossierTriggerRef.current;
    dispatch({ type: 'OPEN_DOSSIER' });
  }, [dispatch]);

  const handleOpenHotspotFromUi = React.useCallback(
    (hotspotId: string, triggerElement: HTMLElement | null) => {
      lastTriggerRef.current = triggerElement;
      dispatch({ type: 'OPEN_HOTSPOT', hotspotId });
    },
    [dispatch],
  );

  const handleOpenHotspotFromScene = React.useCallback(
    (hotspotId: string) => {
      lastTriggerRef.current = sceneBridge.markerElements.get(hotspotId) ?? null;
      dispatch({ type: 'OPEN_HOTSPOT', hotspotId });
    },
    [dispatch, sceneBridge],
  );

  const handleCloseInspect = React.useCallback(() => {
    dispatch({ type: 'CLOSE' });
  }, [dispatch]);

  const handlePrevHotspot = React.useCallback(() => {
    dispatch({ type: 'PREV_HOTSPOT' });
  }, [dispatch]);

  const handleNextHotspot = React.useCallback(() => {
    dispatch({ type: 'NEXT_HOTSPOT' });
  }, [dispatch]);

  const handleContextLost = React.useCallback(() => {
    dispatch({ type: 'CONTEXT_LOST' });
  }, [dispatch]);

  const handleContextRestored = React.useCallback(() => {
    dispatch({ type: 'CONTEXT_RESTORED' });
  }, [dispatch]);

  const handleRetry3d = React.useCallback(() => {
    setReadingStageId(null);
    setCanvasMountKey((prev) => prev + 1);
    dispatch({ type: 'CONTEXT_RESTORED' });
  }, [dispatch]);

  const handleSelectStage = React.useCallback(
    (targetIndex: number) => {
      dispatch({ type: 'GO_TO', stageIndex: targetIndex });
    },
    [dispatch],
  );

  const handlePrevStage = React.useCallback(() => {
    dispatch({ type: 'PREV' });
  }, [dispatch]);

  const handleNextStage = React.useCallback(() => {
    dispatch({ type: 'NEXT' });
  }, [dispatch]);

  const handleStartJourney = React.useCallback(() => {
    handleStartWithIntroAudio();
    dispatch({ type: 'START' });
  }, [dispatch, handleStartWithIntroAudio]);

  const handleSkipIntro = React.useCallback(() => {
    handleSkipOrResumeAudio(0);
    markExhibitIntroSeen(HUMAN_EXHIBIT_ID);
    dispatch({ type: 'SKIP_INTRO' });
  }, [dispatch, handleSkipOrResumeAudio]);

  const handleOpenMapFromUi = React.useCallback(
    (triggerElement: HTMLElement | null) => {
      mapTriggerRef.current = triggerElement ?? topNavMapButtonRef.current;
      const isOpen = useMuseumStore.getState().mapOpen;
      dispatch({ type: 'SET_MAP_OPEN', open: !isOpen });
    },
    [dispatch],
  );

  const handleCloseMap = React.useCallback(() => {
    dispatch({ type: 'SET_MAP_OPEN', open: false });
  }, [dispatch]);

  const handleOpenCreditsFromUi = React.useCallback(
    (triggerElement: HTMLElement | null) => {
      creditsTriggerRef.current = triggerElement;
      dispatch({ type: 'SET_CREDITS_OPEN', open: true });
    },
    [dispatch],
  );

  const handleCloseCredits = React.useCallback(() => {
    dispatch({ type: 'SET_CREDITS_OPEN', open: false });
  }, [dispatch]);

  const handleSelectStageFromMap = React.useCallback(
    (targetIndex: number) => {
      const state = useMuseumStore.getState();
      const targetStage = state.stages[targetIndex];
      if (!targetStage) {
        return;
      }

      if (state.readingMode) {
        dispatch({ type: 'GO_TO', stageIndex: targetIndex });
        if (useMuseumStore.getState().mapOpen) {
          dispatch({ type: 'SET_MAP_OPEN', open: false });
        }
        handleVisitStage(targetStage.id);

        if (typeof document !== 'undefined') {
          window.requestAnimationFrame(() => {
            const articleEl = document.getElementById(targetStage.id);
            articleEl?.scrollIntoView({
              behavior: state.reducedMotion ? 'auto' : 'smooth',
              block: 'start',
            });
          });
        }
        return;
      }

      markExhibitIntroSeen(HUMAN_EXHIBIT_ID);
      dispatch({ type: 'GO_TO', stageIndex: targetIndex });
    },
    [dispatch, handleVisitStage],
  );

  const handleRestartJourney = React.useCallback(() => {
    dispatch({ type: 'RESTART' });
  }, [dispatch]);

  const handleRetryModelLoad = React.useCallback(() => {
    setFailedModelStageId(null);
    setModelRetryNonce((n) => n + 1);
  }, []);

  if (!contentState.content) {
    if (contentState.error) {
      return (
        <div className="museum-cinematic-hud flex min-h-dvh items-center justify-center bg-[var(--evo-bg-base)] px-4 py-12">
          <div
            role="alert"
            className="museum-surface flex max-w-md flex-col items-center gap-4 rounded-2xl p-6 text-center sm:p-8"
          >
            <AlertCircle className="size-6 text-[var(--evo-tag-hazard-text)]" aria-hidden="true" />
            <p className="text-sm leading-relaxed text-[var(--evo-text-primary)]">
              {t('museum.reading.loadError')}
            </p>
            <button
              type="button"
              onClick={() => setRetryCount((n) => n + 1)}
              className="museum-cta inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--evo-bg-base)]"
            >
              <RotateCcw className="size-4 shrink-0" aria-hidden="true" />
              <span>{t('museum.reading.retryLoad')}</span>
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        role="status"
        aria-live="polite"
        className="museum-cinematic-hud flex min-h-dvh flex-col items-center justify-center gap-3 bg-[var(--evo-bg-base)] px-6 text-center"
      >
        <Loader2
          className="size-6 animate-spin text-[var(--evo-accent-primary)] motion-reduce:animate-none"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-[var(--evo-text-muted)]">
          {t('museum.boot.loading')}
        </p>
      </div>
    );
  }

  const content = contentState.content;
  const activeStage = stages[stageIndex] ?? stages[0];
  const activeStageContent = activeStage ? content.stages[activeStage.id] : undefined;
  const lastStage = stages[stages.length - 1];
  const lastStageIndexLabel = lastStage?.indexLabel ?? String(stages.length).padStart(2, '0');

  const isIntroPhase =
    phase === 'BOOTING' || phase === 'INTRO_IDLE' || phase === 'INTRO_FLYTHROUGH';
  const isOutro = phase === 'OUTRO';
  const isCosmicOverlayPhase =
    phase === 'INTRO_IDLE' || phase === 'INTRO_FLYTHROUGH' || phase === 'OUTRO';
  const isHotspotInspect = phase === 'HOTSPOT_INSPECT';
  const isDossierInspect = phase === 'DOSSIER_INSPECT';
  const isInspecting = isHotspotInspect || isDossierInspect;
  const isMobile = deviceProfile.kind === 'mobile';
  const isMobilePortrait = isMobile && deviceProfile.orientation === 'portrait';

  const hideChromeForDevTuner =
    process.env.NODE_ENV === 'development' && devTunerEnabled && devHideHud;
  const canOpenMap = phase === 'SLIDE_BROWSING' || phase === 'OUTRO' || phase === 'INTRO_IDLE';
  const showTopNavBar = !isIntroPhase && !hideChromeForDevTuner;
  const showExhibitChrome = !isIntroPhase && !isOutro;
  const showMobileStageBar =
    isMobile && showExhibitChrome && !isInspecting && !hideChromeForDevTuner;
  const showTelemetryHud = !isMobile && showExhibitChrome && !hideChromeForDevTuner;
  const showTimelineRuler =
    !isMobile && showExhibitChrome && !isInspecting && !hideChromeForDevTuner;
  const showCurrentMapIndicator = !isIntroPhase && !isOutro;

  return (
    <MuseumTooltipProvider>
      <div
        ref={viewportRef}
        className={cn(
          !readingMode && 'museum-viewport-lock museum-cinematic-hud relative w-full select-none',
        )}
      >
        {/* Single persistent 3D Canvas — locked to cinematic nocturnal atmosphere */}
        {shouldMountCanvas ? (
          <DynamicSceneRoot
            key={canvasMountKey}
            profile={deviceProfile}
            isDark={true}
            readingMode={readingMode}
            ariaLabel={t('museum.aria.canvas')}
            sceneBridge={sceneBridge}
            devTunerEnabled={process.env.NODE_ENV === 'development' && devTunerEnabled}
            devBloomOverride={process.env.NODE_ENV === 'development' ? devBloomOverride : null}
            modelRetryNonce={modelRetryNonce}
            backdropSlot={
              showExhibitChrome && activeStageContent && !hideChromeForDevTuner ? (
                <StageWatermark
                  text={activeStageContent.watermarkText}
                  isMobilePortrait={isMobilePortrait}
                />
              ) : null
            }
            onOpenDossier={handleOpenDossierFromScene}
            onOpenHotspot={handleOpenHotspotFromScene}
            onCloseInspect={handleCloseInspect}
            onOceanPlunge={playOceanPlungeCue}
            onStrataWakeCue={playStrataWakeCue}
            onColdLoadingChange={setIsColdLoadingModel}
            onModelErrorChange={setFailedModelStageId}
            onContextLost={handleContextLost}
            onContextRestored={handleContextRestored}
          />
        ) : null}

        {readingMode ? (
          <div className="relative z-10">
            <DynamicReadingModeView
              stages={stages}
              content={content}
              visitedStageIds={visitedStageIds}
              discoveredHotspotIds={discoveredHotspotIds}
              readingModeReason={readingModeReason}
              audioEnabled={audioEnabled}
              mapOpen={mapOpen}
              creditsOpen={creditsOpen}
              onToggleAudio={handleToggleAudio}
              onOpenMap={handleOpenMapFromUi}
              onOpenCredits={handleOpenCreditsFromUi}
              onDiscoverHotspot={handleDiscoverHotspot}
              onVisitStage={handleVisitStage}
              onRetry3d={deviceProfile.webglSupported ? handleRetry3d : undefined}
            />
          </div>
        ) : (
          <div className="pointer-events-none fixed inset-0 z-10">
            {/* Screen-reader live exhibit announcement */}
            <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
              {stageAnnouncement}
            </div>

            {/* Calm atmospheric overlay strictly during rare initial cold fetch (zero geometric placeholders) */}
            {isColdLoadingModel && showExhibitChrome && !hideChromeForDevTuner ? (
              <div
                role="status"
                aria-live="polite"
                className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center px-6"
              >
                <div className="flex items-center gap-2.5 rounded-full border border-[var(--evo-border-hairline)] bg-[var(--evo-bg-surface)] px-4 py-2 text-sm font-medium text-[var(--evo-text-primary)] backdrop-blur-md">
                  <Loader2
                    className="size-4 shrink-0 animate-spin text-[var(--evo-accent-primary)] motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  <span>{t('museum.boot.loading')}</span>
                </div>
              </div>
            ) : null}

            {/* Quiet non-blocking retry notice on rare runtime exhibit load failure */}
            {failedModelStageId !== null &&
            failedModelStageId === activeStage?.id &&
            showExhibitChrome &&
            !hideChromeForDevTuner ? (
              <div
                role="alert"
                className="pointer-events-none fixed inset-x-0 top-24 z-20 flex justify-center px-4"
              >
                <div className="pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl border border-[var(--evo-border-hairline)] bg-[var(--evo-bg-surface)] px-4 py-2.5 backdrop-blur-md">
                  <AlertCircle
                    className="size-4 shrink-0 text-[var(--evo-tag-hazard-text)]"
                    aria-hidden="true"
                  />
                  <p className="text-xs leading-relaxed text-[var(--evo-text-primary)]">
                    {t('museum.stage.modelUnavailable')}
                  </p>
                  <button
                    type="button"
                    onClick={handleRetryModelLoad}
                    className="museum-control inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-[var(--evo-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
                  >
                    <RotateCcw className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{t('museum.reading.retryLoad')}</span>
                  </button>
                </div>
              </div>
            ) : null}

            {/* Zero-re-render projected semantic hotspot buttons */}
            {showExhibitChrome && activeStage && activeStageContent && !hideChromeForDevTuner ? (
              <HotspotMarkers
                sceneBridge={sceneBridge}
                stage={activeStage}
                stageContent={activeStageContent}
                phase={phase}
                activeHotspotId={activeHotspotId}
                discoveredHotspotIds={discoveredHotspotIds}
                onSelectHotspot={handleOpenHotspotFromUi}
              />
            ) : null}

            {/* Persistent Minimalist Top Navigation Bar (hidden during Intro; cosmic-styled during Outro) */}
            {showTopNavBar ? (
              <TopNavBar
                chapterName={
                  showExhibitChrome && activeStageContent ? activeStageContent.chapterName : ''
                }
                audioEnabled={audioEnabled}
                mapOpen={mapOpen}
                canOpenMap={canOpenMap}
                isCosmicSurface={isOutro}
                mapTriggerRef={topNavMapButtonRef}
                onToggleAudio={handleToggleAudio}
                onToggleMap={handleOpenMapFromUi}
              />
            ) : null}

            {/* Exhibit HUD (Desktop/Tablet Frameless Editorial Overlay or Mobile Stage Bar) */}
            {activeStage && activeStageContent ? (
              <>
                {showMobileStageBar ? (
                  <MobileStageBar
                    stage={activeStage}
                    stageContent={activeStageContent}
                    stageIndex={stageIndex}
                    totalStages={stages.length}
                    orientation={deviceProfile.orientation}
                    discoveredHotspotIds={discoveredHotspotIds}
                    dossierTriggerRef={dossierTriggerRef}
                    onPrev={handlePrevStage}
                    onNext={handleNextStage}
                    onOpenDossier={handleOpenDossierFromUi}
                    onOpenHotspot={handleOpenHotspotFromUi}
                  />
                ) : null}

                {showTelemetryHud ? (
                  <TelemetryHUD
                    stage={activeStage}
                    stageContent={activeStageContent}
                    hidden={isInspecting}
                    dossierTriggerRef={dossierTriggerRef}
                    onOpenDossier={handleOpenDossierFromUi}
                  />
                ) : null}
              </>
            ) : null}

            {showTimelineRuler ? (
              <TimelineRuler
                stages={stages}
                content={content}
                activeStageIndex={stageIndex}
                isOutro={isOutro}
                visitedStageIds={visitedStageIds}
                onSelectStage={handleSelectStage}
              />
            ) : null}

            {/* Hotspot inspection card (Desktop 340px panel / Mobile 45dvh BottomSheet) */}
            {showExhibitChrome && activeStage && activeStageContent ? (
              <HotspotCard
                stage={activeStage}
                stageContent={activeStageContent}
                activeHotspotId={activeHotspotId}
                open={isHotspotInspect}
                profile={deviceProfile}
                discoveredHotspotIds={discoveredHotspotIds}
                restoreFocusToRef={lastTriggerRef}
                fallbackRestoreRef={dossierTriggerRef}
                onClose={handleCloseInspect}
                onPrevHotspot={handlePrevHotspot}
                onNextHotspot={handleNextHotspot}
              />
            ) : null}

            {/* Deep Specimen Dossier modal (CSS 12px blur scrim, responsive Desktop/Tablet/Mobile) */}
            {showExhibitChrome && activeStage && activeStageContent ? (
              <DossierModal
                stage={activeStage}
                stageContent={activeStageContent}
                open={isDossierInspect}
                profile={deviceProfile}
                restoreFocusToRef={lastTriggerRef}
                fallbackRestoreRef={dossierTriggerRef}
                onClose={handleCloseInspect}
              />
            ) : null}

            {/* Cosmic Intro (INTRO_IDLE, INTRO_FLYTHROUGH) & Orbital Outro Overlay */}
            {isCosmicOverlayPhase ? (
              <CosmicOverlay
                phase={phase}
                content={content}
                introBeatIndex={introBeatIndex}
                audioEnabled={audioEnabled}
                lastStageIndexLabel={lastStageIndexLabel}
                onStart={handleStartJourney}
                onSkipIntro={handleSkipIntro}
                onToggleAudio={handleToggleAudio}
                onOpenMap={handleOpenMapFromUi}
                onRestart={handleRestartJourney}
                onPrevStage={handlePrevStage}
              />
            ) : null}
          </div>
        )}

        {/* Interactive Branching Evolution Map Modal (lazy-loaded on first open) */}
        {mapOpen ? (
          <DynamicEvolutionMapModal
            open={mapOpen}
            stages={stages}
            content={content}
            currentStageIndex={stageIndex}
            showCurrentIndicator={showCurrentMapIndicator}
            visitedStageIds={visitedStageIds}
            reducedMotion={storeReducedMotion || deviceProfile.reducedMotion}
            restoreFocusToRef={mapTriggerRef}
            onClose={handleCloseMap}
            onSelectExhibit={handleSelectStageFromMap}
          />
        ) : null}

        {/* Archival Attribution & Licensing Modal (lazy-loaded on first open) */}
        {creditsOpen ? (
          <DynamicCreditsDialog
            open={creditsOpen}
            restoreFocusToRef={creditsTriggerRef}
            onClose={handleCloseCredits}
          />
        ) : null}

        {/* Development-only Leva Camera Tuner & 1600x900 Poster Capture (`?tune=1`, zero prod bundle) */}
        {process.env.NODE_ENV === 'development' &&
        devTunerEnabled &&
        !readingMode &&
        LazyDevCameraTuner ? (
          <React.Suspense fallback={null}>
            <LazyDevCameraTuner
              sceneBridge={sceneBridge}
              bloomOverride={devBloomOverride}
              hideHud={devHideHud}
              onChangeBloomOverride={setDevBloomOverride}
              onChangeHideHud={setDevHideHud}
            />
          </React.Suspense>
        ) : null}
      </div>
    </MuseumTooltipProvider>
  );
}
