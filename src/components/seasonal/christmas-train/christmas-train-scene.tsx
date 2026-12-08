'use client';

import * as React from 'react';
import { Volume2, VolumeX } from 'lucide-react';

import { useDisplayPreferences } from '@/components/settings/display-preferences-context';
import { ChristmasMusicBox } from '@/components/seasonal/christmas-train/christmas-music-box';
import {
  ChristmasTrainLayer,
  type CarriageId,
} from '@/components/seasonal/christmas-train/christmas-train-layer';
import { ForegroundCloudLayer } from '@/components/seasonal/christmas-train/foreground-cloud-layer';
import { getChristmasSceneLabels } from '@/components/seasonal/christmas-train/i18n';
import { WinterPanoramaEngine } from '@/components/seasonal/christmas-train/winter-panorama-engine';
import { useLocale } from '@/lib/i18n/locale-context';

import './christmas-train.css';

const COMPACT_BREAKPOINT_PX = 640;
const MOBILE_TRAIN_WIDTH_PERCENT = 225;
const AUTO_PAN_RESUME_DELAY_MS = 3500;
const DRAG_THRESHOLD_PX = 10;
const CARRIAGE_BOOST_MS = 1800;

const MemoChristmasTrainLayer = React.memo(ChristmasTrainLayer);
const MemoForegroundCloudLayer = React.memo(ForegroundCloudLayer);

export function ChristmasTrainScene() {
  const { locale } = useLocale();
  const { resolvedTheme } = useDisplayPreferences();
  const labels = React.useMemo(() => getChristmasSceneLabels(locale), [locale]);

  const stageRef = React.useRef<HTMLElement | null>(null);
  const bgCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const fgCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const trainPlaneRef = React.useRef<HTMLDivElement | null>(null);
  const trainTrackRef = React.useRef<HTMLDivElement | null>(null);
  const cloudPlaneRef = React.useRef<HTMLDivElement | null>(null);

  const engineRef = React.useRef<WinterPanoramaEngine | null>(null);
  const musicBoxRef = React.useRef<ChristmasMusicBox | null>(null);
  const boostTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const isCompactRef = React.useRef(false);
  const mobileDragActiveRef = React.useRef(false);
  const mobileDragMovedRef = React.useRef(false);
  const mobileDragStartXRef = React.useRef(0);
  const mobileDragStartYRef = React.useRef(0);
  const mobileDragStartPanRef = React.useRef(0);

  const [isInView, setIsInView] = React.useState(true);
  const [isTabVisible, setIsTabVisible] = React.useState(true);
  const [prefersReducedMotion, setPrefersReducedMotion] = React.useState(false);

  const [boostedCarriage, setBoostedCarriage] = React.useState<CarriageId | null>(null);
  const [boostNonce, setBoostNonce] = React.useState(0);
  const [soundEnabled, setSoundEnabled] = React.useState(false);

  const isPaused = !isInView || !isTabVisible;

  // 1. Respect prefers-reduced-motion media query
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPrefersReducedMotion(mql.matches);
    sync();
    mql.addEventListener('change', sync);
    return () => mql.removeEventListener('change', sync);
  }, []);

  // 2. Automatic offscreen + hidden-tab pause (zero idle CPU/GPU drain)
  React.useEffect(() => {
    if (typeof document === 'undefined') {
      return;
    }
    const handleVisibility = () => setIsTabVisible(!document.hidden);
    handleVisibility();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  React.useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsInView(entry.isIntersecting);
        }
      },
      { threshold: 0.05 },
    );
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  // 3. Initialize unified offscreen-baked Canvas 2D panorama + direct-DOM transform engine
  React.useEffect(() => {
    const stage = stageRef.current;
    const bgCanvas = bgCanvasRef.current;
    const fgCanvas = fgCanvasRef.current;
    if (!stage || !bgCanvas || !fgCanvas) {
      return;
    }

    const engine = new WinterPanoramaEngine(bgCanvas, fgCanvas, resolvedTheme);
    engine.setDomTargets({
      trainPlaneEl: trainPlaneRef.current,
      trainTrackEl: trainTrackRef.current,
      cloudPlaneEl: cloudPlaneRef.current,
    });
    engineRef.current = engine;

    const measureAndResize = () => {
      const rect = stage.getBoundingClientRect();
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      const compact = rect.width > 0 && rect.width < COMPACT_BREAKPOINT_PX;
      isCompactRef.current = compact;
      engine.resize(rect.width, rect.height, dpr, compact);
    };

    measureAndResize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(measureAndResize);
      resizeObserver.observe(stage);
    } else if (typeof window !== 'undefined') {
      window.addEventListener('resize', measureAndResize);
    }

    return () => {
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else if (typeof window !== 'undefined') {
        window.removeEventListener('resize', measureAndResize);
      }
      engine.destroy();
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
    };
    // Theme updates flow smoothly through `setTheme()` below without re-allocating the snow pool.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    engineRef.current?.setTheme(resolvedTheme);
  }, [resolvedTheme]);

  React.useEffect(() => {
    const engine = engineRef.current;
    if (!engine) {
      return;
    }
    engine.setReducedMotion(prefersReducedMotion);
    if (prefersReducedMotion) {
      engine.renderStaticSnapshot();
    } else if (isPaused) {
      engine.pause();
    } else {
      engine.start();
    }
  }, [isPaused, prefersReducedMotion]);

  // 4. Manage zero-asset procedural Web Audio Christmas Music-Box lifecycle
  React.useEffect(() => {
    const box = new ChristmasMusicBox();
    musicBoxRef.current = box;
    return () => {
      box.destroy();
      if (musicBoxRef.current === box) {
        musicBoxRef.current = null;
      }
    };
  }, []);

  React.useEffect(() => {
    musicBoxRef.current?.setPaused(isPaused);
  }, [isPaused]);

  React.useEffect(() => {
    return () => {
      if (boostTimerRef.current !== null) {
        clearTimeout(boostTimerRef.current);
      }
    };
  }, []);

  // 5. Zero-re-render pointer handlers delegating directly to WinterPanoramaEngine
  const handleStagePointerDown = React.useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (!isCompactRef.current) {
      return;
    }
    mobileDragActiveRef.current = true;
    mobileDragMovedRef.current = false;
    mobileDragStartXRef.current = event.clientX;
    mobileDragStartYRef.current = event.clientY;
    mobileDragStartPanRef.current = engineRef.current?.getMobilePan() ?? 0;
    engineRef.current?.setMobileDragState(true);
  }, []);

  const handleStagePointerMove = React.useCallback((event: React.PointerEvent<HTMLElement>) => {
    const stage = stageRef.current;
    const engine = engineRef.current;
    if (!stage || !engine) {
      return;
    }

    if (isCompactRef.current && mobileDragActiveRef.current) {
      const deltaX = event.clientX - mobileDragStartXRef.current;
      const deltaY = event.clientY - mobileDragStartYRef.current;
      if (!mobileDragMovedRef.current) {
        if (Math.abs(deltaX) < DRAG_THRESHOLD_PX || Math.abs(deltaY) > Math.abs(deltaX)) {
          return;
        }
        mobileDragMovedRef.current = true;
      }
      const stageWidth = Math.max(1, stage.clientWidth);
      const travelPx = stageWidth * ((MOBILE_TRAIN_WIDTH_PERCENT - 100) / 100);
      const nextPan = mobileDragStartPanRef.current - deltaX / Math.max(1, travelPx);
      engine.setMobilePanDirect(nextPan);
      return;
    }

    if (event.pointerType !== 'mouse' || isCompactRef.current) {
      return;
    }
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const normX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    const normY = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    engine.setPointerTarget(normX, normY);
  }, []);

  const finishMobileDrag = React.useCallback(() => {
    if (!mobileDragActiveRef.current) {
      return;
    }
    mobileDragActiveRef.current = false;
    engineRef.current?.setMobileDragState(
      false,
      mobileDragMovedRef.current ? AUTO_PAN_RESUME_DELAY_MS : 0,
    );
  }, []);

  const handleStagePointerLeave = React.useCallback(() => {
    finishMobileDrag();
    if (!isCompactRef.current) {
      engineRef.current?.resetPointer();
    }
  }, [finishMobileDrag]);

  const handleInteractCarriage = React.useCallback((carriageId: CarriageId) => {
    if (mobileDragMovedRef.current) {
      return;
    }
    setBoostedCarriage(carriageId);
    setBoostNonce((prev) => prev + 1);
    if (boostTimerRef.current !== null) {
      clearTimeout(boostTimerRef.current);
    }
    boostTimerRef.current = setTimeout(() => {
      setBoostedCarriage(null);
      boostTimerRef.current = null;
    }, CARRIAGE_BOOST_MS);
  }, []);

  const handleToggleSound = React.useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      musicBoxRef.current?.setEnabled(next);
      return next;
    });
  }, []);

  return (
    <section
      ref={stageRef}
      aria-label={labels.sceneAria}
      data-seasonal-scene="christmas-train"
      data-paused={isPaused ? 'true' : 'false'}
      data-reduced-motion={prefersReducedMotion ? 'true' : 'false'}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={finishMobileDrag}
      onPointerCancel={finishMobileDrag}
      onPointerLeave={handleStagePointerLeave}
      className="ct-stage fixed top-14 right-0 left-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 flex touch-pan-y flex-col justify-end select-none md:left-[72px] md:bottom-0"
    >
      {/* Plane 1 — Unified Offscreen-Baked Canvas 2D Winter Panorama + Back-Depth Snowfall */}
      <canvas
        ref={bgCanvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 h-full w-full"
      />

      {/* Plane 2 — Zero-Repaint Interactive 4-Carriage Christmas Train Hero */}
      <div
        ref={trainPlaneRef}
        className="relative z-20 mb-[64px] w-full overflow-hidden will-change-transform sm:mb-[78px] sm:px-6 md:mb-[86px] md:px-10"
      >
        <div className="mx-auto w-full max-w-[1180px]">
          <div ref={trainTrackRef} data-train-track="true" className="will-change-transform">
            <MemoChristmasTrainLayer
              labels={labels}
              boostedCarriage={boostedCarriage}
              boostNonce={boostNonce}
              onInteractCarriage={handleInteractCarriage}
            />
          </div>
        </div>
      </div>

      {/* Plane 3 — Foreground Cloud Band Fading Softly into --surface-canvas Behind "Tin nhắn" */}
      <MemoForegroundCloudLayer containerRef={cloudPlaneRef} />

      {/* Plane 3 Atmosphere — Sparse Near-Foreground Snowflakes Gliding in Front of the Train */}
      <canvas
        ref={fgCanvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[32] h-full w-full"
      />

      {/* Compact Icon-Only Christmas Music Toggle (44x44px touch target, muted by default) */}
      <button
        type="button"
        aria-label={soundEnabled ? labels.soundOnAria : labels.soundOffAria}
        aria-pressed={soundEnabled}
        title={soundEnabled ? labels.soundOnAria : labels.soundOffAria}
        onClick={handleToggleSound}
        onPointerDown={(event) => event.stopPropagation()}
        className="absolute top-4 right-4 z-40 inline-flex size-11 items-center justify-center rounded-full border border-white/60 bg-white/80 text-slate-700 shadow-sm backdrop-blur-md transition-[background-color,border-color,color,transform] duration-150 hover:bg-white/95 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-white/15 dark:bg-slate-900/72 dark:text-amber-100 dark:hover:bg-slate-900/90 sm:top-5 sm:right-5"
      >
        {soundEnabled ? (
          <Volume2 className="size-5" aria-hidden="true" />
        ) : (
          <VolumeX className="size-5" aria-hidden="true" />
        )}
        {soundEnabled ? (
          <span
            aria-hidden="true"
            className="absolute top-2 right-2 size-2 rounded-full bg-primary shadow-[0_0_6px_rgba(239,68,68,0.8)]"
          />
        ) : null}
      </button>
    </section>
  );
}
