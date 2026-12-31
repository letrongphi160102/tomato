'use client';

import '@fontsource/baloo-2/latin-700.css';
import '@fontsource/baloo-2/vietnamese-700.css';
import './mini-fishing.css';

import * as React from 'react';

import { FishingAudioManager } from '@/games/mini-fishing/audio/audioManager';
import { FileAmbientBackend } from '@/games/mini-fishing/audio/fileAmbientBackend';
import type { BaitId } from '@/games/mini-fishing/config/balance';
import { formatLocalDateKey } from '@/games/mini-fishing/core/dateKey';
import { parseMiniFishingDebugParams } from '@/games/mini-fishing/core/debugGate';
import { ScreenWakeLockController } from '@/games/mini-fishing/core/wakeLock';
import {
  createFishingDiaryRepo,
  type CatchRecord,
  type FishingDiaryRepo,
} from '@/games/mini-fishing/data/diaryRepo';
import {
  loadMiniFishingSettings,
  saveMiniFishingSettings,
  type QualitySetting,
} from '@/games/mini-fishing/data/settingsStorage';
import { FishingCanvas } from '@/games/mini-fishing/scene/FishingCanvas';
import { ModelGalleryScene } from '@/games/mini-fishing/scene/ModelGalleryScene';
import { isWebGlAvailable } from '@/games/mini-fishing/scene/webglSupport';
import { useFishingStore } from '@/games/mini-fishing/store/fishingStore';
import type { MiniFishingCopy, MiniFishingLocale } from '@/games/mini-fishing/ui/copyTypes';
import { DebugOverlay } from '@/games/mini-fishing/ui/DebugOverlay';
import { DiaryPanel } from '@/games/mini-fishing/ui/DiaryPanel';
import { ErrorScreen, type MiniFishingErrorKind } from '@/games/mini-fishing/ui/ErrorScreen';
import { LoadingScreen } from '@/games/mini-fishing/ui/LoadingScreen';
import { MiniFishingErrorBoundary } from '@/games/mini-fishing/ui/MiniFishingErrorBoundary';
import { RotateOverlay } from '@/games/mini-fishing/ui/RotateOverlay';
import { SettingsPanel } from '@/games/mini-fishing/ui/SettingsPanel';
import { StageOneHud } from '@/games/mini-fishing/ui/StageOneHud';

export interface MiniFishingGameProps {
  readonly userKey: string;
  readonly locale: MiniFishingLocale;
  readonly allowDebug: boolean;
  readonly copy: MiniFishingCopy;
  readonly backHref?: string;
}

const FONT_PRELOAD_TIMEOUT_MS = 2_000;
const LANDSCAPE_PHONE_QUERY =
  '(orientation: landscape) and (pointer: coarse) and (max-height: 500px)';

function detectLandscapePhone(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(LANDSCAPE_PHONE_QUERY).matches;
}

export function MiniFishingGame({
  userKey,
  locale,
  allowDebug,
  copy,
  backHref = '/games',
}: MiniFishingGameProps) {
  // MiniFishingGame is strictly loaded client-side via `dynamic(..., { ssr: false })`.
  const [webglSupported] = React.useState<boolean>(() => isWebGlAvailable());
  const [fontReady, setFontReady] = React.useState(false);
  const [canvasReady, setCanvasReady] = React.useState(false);
  const [isTabVisible, setIsTabVisible] = React.useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible',
  );
  const [isLandscapePhone, setIsLandscapePhone] = React.useState<boolean>(() =>
    detectLandscapePhone(),
  );
  const [errorKind, setErrorKind] = React.useState<MiniFishingErrorKind | null>(() =>
    webglSupported ? null : 'webgl_unavailable',
  );
  const [canvasMountKey, setCanvasMountKey] = React.useState(0);
  const [diaryOpen, setDiaryOpen] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [diaryRecords, setDiaryRecords] = React.useState<readonly CatchRecord[]>([]);
  const [storageFallbackActive, setStorageFallbackActive] = React.useState(false);
  const [storageWarningShownOnce, setStorageWarningShownOnce] = React.useState(false);

  const phase = useFishingStore((state) => state.phase);
  const period = useFishingStore((state) => state.period);
  const soundEnabled = useFishingStore((state) => state.soundEnabled);
  const qualitySetting = useFishingStore((state) => state.qualitySetting);

  const audioManagerRef = React.useRef<FishingAudioManager | null>(null);
  const wakeLockRef = React.useRef<ScreenWakeLockController | null>(null);
  const diaryRepoRef = React.useRef<FishingDiaryRepo | null>(null);
  const diaryButtonRef = React.useRef<HTMLButtonElement | null>(null);
  const settingsButtonRef = React.useRef<HTMLButtonElement | null>(null);

  // Parsed strictly through the server-provided `allowDebug` gate (always disabled in Production).
  const debugOverrides = React.useMemo(() => {
    if (typeof window === 'undefined') {
      return parseMiniFishingDebugParams('', false);
    }
    return parseMiniFishingDebugParams(window.location.search, allowDebug);
  }, [allowDebug]);

  // Initialize audio, wake lock, diary repo, persisted settings & store listener; clean up fully on unmount (TK-22).
  React.useEffect(() => {
    let active = true;
    const audio = new FishingAudioManager({
      ambientBackend: new FileAmbientBackend(),
    });
    const wakeLock = new ScreenWakeLockController();
    const diaryRepo = createFishingDiaryRepo();
    audioManagerRef.current = audio;
    wakeLockRef.current = wakeLock;
    diaryRepoRef.current = diaryRepo;

    const savedSettings = loadMiniFishingSettings();
    const store = useFishingStore.getState();
    store.reset(savedSettings.bait);
    store.setSoundEnabled(!savedSettings.muted);
    store.setQualitySetting(savedSettings.quality);
    store.configureDebug({
      allowDebug,
      biteChance: debugOverrides.biteChance,
      seed: debugOverrides.seed,
      speciesId: debugOverrides.speciesId,
      timeMinutes: debugOverrides.timeMinutes,
    });
    if (debugOverrides.qualityTier) {
      store.setQualityTier(debugOverrides.qualityTier, true);
    }
    audio.setEnabled(!savedSettings.muted);
    audio.setPeriod(useFishingStore.getState().period, 0.2);

    // Load user's saved catches strictly isolated by `userKey` (`B3`, `PR-05`)
    void diaryRepo.listByUser(userKey).then((rows) => {
      if (!active) {
        return;
      }
      setDiaryRecords(rows);
      if (diaryRepo.isUsingMemoryFallback()) {
        setStorageFallbackActive(true);
      }
    });

    store.setEffectListener((effects) => {
      audio.handleEffects(effects);
      wakeLock.handleEffects(effects);

      // Q4 & PR-05: Record catch idempotently ONCE at HOOKED -> SHOWING (`fish_surfaced`), zero popup (`R4`)
      for (const effect of effects) {
        if (effect.type === 'fish_surfaced') {
          const now = new Date();
          const record: CatchRecord = {
            id: effect.catchId,
            userKey,
            speciesId: effect.activeCatch.speciesId,
            weightG: effect.activeCatch.weightG,
            caughtAt: now.toISOString(),
            dateKey: formatLocalDateKey(now),
            schemaVersion: 1,
          };
          setDiaryRecords((prev) => {
            if (prev.some((item) => item.id === record.id)) {
              return prev;
            }
            return [record, ...prev];
          });
          void diaryRepo.saveCatch(record).then((result) => {
            if (active && !result.persisted) {
              setStorageFallbackActive(true);
            }
          });
        }
      }
    });

    return () => {
      active = false;
      useFishingStore.getState().setEffectListener(null);
      useFishingStore.getState().reset();
      wakeLock.dispose();
      audio.dispose();
      wakeLockRef.current = null;
      audioManagerRef.current = null;
      diaryRepoRef.current = null;
    };
  }, [
    userKey,
    allowDebug,
    debugOverrides.biteChance,
    debugOverrides.seed,
    debugOverrides.speciesId,
    debugOverrides.timeMinutes,
    debugOverrides.qualityTier,
  ]);

  // Sync mute state & 4-period 3-second ambient crossfade into Web Audio manager
  React.useEffect(() => {
    audioManagerRef.current?.setEnabled(soundEnabled);
  }, [soundEnabled]);

  React.useEffect(() => {
    audioManagerRef.current?.setPeriod(period, 3);
  }, [period]);

  // B1: Track document visibility
  React.useEffect(() => {
    const syncVisibility = () => {
      setIsTabVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, []);

  // B13: Track landscape phone orientation (`(orientation: landscape) and (pointer: coarse) and (max-height: 500px)`)
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia(LANDSCAPE_PHONE_QUERY);
    const onChange = (event: MediaQueryListEvent) => {
      setIsLandscapePhone(event.matches);
    };
    mq.addEventListener('change', onChange);
    return () => {
      mq.removeEventListener('change', onChange);
    };
  }, []);

  // Unified pause gate (B1 tab hide + B13 landscape phone + B2 wake lock + TK-22 GPU halt)
  const isGameplayPaused = !isTabVisible || isLandscapePhone;
  React.useEffect(() => {
    useFishingStore.getState().setPaused(isGameplayPaused);
    audioManagerRef.current?.setPaused(isGameplayPaused);
    wakeLockRef.current?.handleVisibilityChange(!isGameplayPaused);
  }, [isGameplayPaused]);

  React.useEffect(() => {
    if (!webglSupported) {
      return;
    }

    let cancelled = false;
    const markFontReady = () => {
      if (!cancelled) {
        setFontReady(true);
      }
    };

    const timeoutId = window.setTimeout(markFontReady, FONT_PRELOAD_TIMEOUT_MS);
    if (typeof document !== 'undefined' && 'fonts' in document) {
      void document.fonts.load('700 16px "Baloo 2"').then(markFontReady).catch(markFontReady);
    } else {
      queueMicrotask(markFontReady);
    }

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [webglSupported]);

  // Stable callbacks so PullButton stays strictly invariant across WAITING <-> BITING (GP-02)
  const handleCast = React.useCallback(() => {
    setDiaryOpen(false);
    setSettingsOpen(false);
    audioManagerRef.current?.unlock();
    useFishingStore.getState().cast();
  }, []);

  const handlePull = React.useCallback(() => {
    audioManagerRef.current?.unlock();
    useFishingStore.getState().pull();
  }, []);

  const handleSelectBait = React.useCallback((bait: BaitId) => {
    audioManagerRef.current?.unlock();
    audioManagerRef.current?.playSfx('ui_tap');
    useFishingStore.getState().selectBait(bait);
    const currentSettings = loadMiniFishingSettings();
    saveMiniFishingSettings({ ...currentSettings, bait });
  }, []);

  const handleOpenDiary = React.useCallback(() => {
    audioManagerRef.current?.unlock();
    audioManagerRef.current?.playSfx('ui_tap');
    setSettingsOpen(false);
    setDiaryOpen(true);
  }, []);

  const handleCloseDiary = React.useCallback(() => {
    setDiaryOpen(false);
    if (storageFallbackActive) {
      setStorageWarningShownOnce(true);
    }
    queueMicrotask(() => {
      diaryButtonRef.current?.focus();
    });
  }, [storageFallbackActive]);

  const handleOpenSettings = React.useCallback(() => {
    audioManagerRef.current?.unlock();
    audioManagerRef.current?.playSfx('ui_tap');
    setDiaryOpen(false);
    setSettingsOpen(true);
  }, []);

  const handleCloseSettings = React.useCallback(() => {
    setSettingsOpen(false);
    queueMicrotask(() => {
      settingsButtonRef.current?.focus();
    });
  }, []);

  const handleSelectQuality = React.useCallback((setting: QualitySetting) => {
    audioManagerRef.current?.unlock();
    audioManagerRef.current?.playSfx('ui_tap');
    useFishingStore.getState().setQualitySetting(setting);
    const currentSettings = loadMiniFishingSettings();
    saveMiniFishingSettings({ ...currentSettings, quality: setting });
  }, []);

  const handleToggleSound = React.useCallback((enabled: boolean) => {
    useFishingStore.getState().setSoundEnabled(enabled);
    if (enabled) {
      audioManagerRef.current?.setEnabled(true);
      audioManagerRef.current?.unlock();
      audioManagerRef.current?.playSfx('ui_tap');
    } else {
      audioManagerRef.current?.setEnabled(false);
    }
    const currentSettings = loadMiniFishingSettings();
    saveMiniFishingSettings({ ...currentSettings, muted: !enabled });
  }, []);

  const handleCanvasReady = React.useCallback(() => {
    setCanvasReady(true);
  }, []);

  const handleContextLost = React.useCallback(() => {
    setErrorKind('context_lost');
  }, []);

  const handleRetry = React.useCallback(() => {
    setErrorKind(null);
    setCanvasReady(false);
    setCanvasMountKey((prev) => prev + 1);
  }, []);

  const isGalleryMode = debugOverrides.showGallery;
  const isReady = webglSupported && fontReady && canvasReady && errorKind === null;
  const isDiaryVisible =
    isReady && !isGalleryMode && !isLandscapePhone && diaryOpen && phase === 'IDLE';
  const isSettingsVisible =
    isReady && !isGalleryMode && !isLandscapePhone && settingsOpen && phase === 'IDLE';
  const loadingProgress =
    (webglSupported ? 25 : 10) + (fontReady ? 35 : 0) + (canvasReady ? 40 : 0);

  return (
    <div
      className="mf-root"
      lang={locale}
      data-mini-fishing-ready={isReady ? 'true' : 'false'}
      data-allow-debug={allowDebug ? 'true' : 'false'}
      data-phase={phase}
      data-period={period}
      data-gallery={isGalleryMode ? 'true' : 'false'}
    >
      {webglSupported && errorKind === null ? (
        <MiniFishingErrorBoundary copy={copy} backHref={backHref} onReset={handleRetry}>
          {isGalleryMode ? (
            <ModelGalleryScene
              onReady={handleCanvasReady}
              backHref={backHref}
              initialSpeciesId={debugOverrides.speciesId}
            />
          ) : (
            <FishingCanvas
              key={canvasMountKey}
              ariaLabel={copy.canvasAria}
              active={!isGameplayPaused}
              onReady={handleCanvasReady}
              onContextLost={handleContextLost}
            />
          )}
        </MiniFishingErrorBoundary>
      ) : null}

      {isReady && !isGalleryMode ? (
        <StageOneHud
          copy={copy}
          backHref={backHref}
          modalOpen={isDiaryVisible || isSettingsVisible || isLandscapePhone}
          diaryButtonRef={diaryButtonRef}
          settingsButtonRef={settingsButtonRef}
          onCast={handleCast}
          onPull={handlePull}
          onSelectBait={handleSelectBait}
          onOpenDiary={handleOpenDiary}
          onOpenSettings={handleOpenSettings}
        />
      ) : null}

      {isDiaryVisible ? (
        <DiaryPanel
          open={isDiaryVisible}
          locale={locale}
          copy={copy}
          records={diaryRecords}
          showSaveWarning={storageFallbackActive && !storageWarningShownOnce}
          onClose={handleCloseDiary}
        />
      ) : null}

      {isSettingsVisible ? (
        <SettingsPanel
          open={isSettingsVisible}
          copy={copy}
          qualitySetting={qualitySetting}
          soundEnabled={soundEnabled}
          onSelectQuality={handleSelectQuality}
          onToggleSound={handleToggleSound}
          onClose={handleCloseSettings}
        />
      ) : null}

      {isReady && !isGalleryMode && isLandscapePhone ? (
        <RotateOverlay message={copy.rotate} />
      ) : null}

      {isReady && !isGalleryMode && allowDebug && debugOverrides.showDebugHud ? (
        <DebugOverlay debugOverrides={debugOverrides} />
      ) : null}

      {!isReady && errorKind === null ? (
        <LoadingScreen copy={copy} progress={loadingProgress} backHref={backHref} />
      ) : null}

      {errorKind !== null ? (
        <ErrorScreen kind={errorKind} copy={copy} backHref={backHref} onRetry={handleRetry} />
      ) : null}
    </div>
  );
}
