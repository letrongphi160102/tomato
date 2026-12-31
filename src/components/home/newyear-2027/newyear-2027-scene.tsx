'use client';

import * as React from 'react';
import { RotateCcw, Sparkles, Volume2, VolumeX } from 'lucide-react';

import { useT } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';

import { registerNewYearAudioTeardown } from './audio-registry';
import { NEW_YEAR_2027_TARGET_UTC_MS } from './config';
import { DESKTOP_COORDS, MOBILE_COORDS, getSceneCoords, type SceneVariant } from './coords';
import { computeCountdownParts, type CountdownParts } from './countdown';
import { computeImageRect, type RenderedImageRect } from './layout-math';
import { NEW_YEAR_2027_LQIP } from './lqip';
import { NewYearAudioEngine } from './newyear-audio-engine';
import { NewYearCanvasEngine } from './newyear-canvas-engine';

import './newyear-2027.css';

const IS_DEV_MODE = process.env.NODE_ENV !== 'production';
const MOBILE_MEDIA_QUERY = '(max-width: 767px), (orientation: portrait)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const DEV_TEST_COUNTDOWN_MS = 10_000;
const ASSET_READY_FALLBACK_MS = 1_200;

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

/** Session-wide cache of already decoded image URLs so repeat mounts reveal in 1 frame. */
const decodedAssetUrls = new Set<string>();

function decodeImageAsset(url: string): Promise<void> {
  if (typeof window === 'undefined' || decodedAssetUrls.has(url)) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const img = new window.Image();
    img.decoding = 'sync';
    const done = (ok: boolean) => {
      if (ok) decodedAssetUrls.add(url);
      resolve();
    };
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img
          .decode()
          .then(() => done(true))
          .catch(() => done(true));
      } else {
        done(true);
      }
    };
    img.onerror = () => done(false);
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
      if (typeof img.decode === 'function') {
        img
          .decode()
          .then(() => done(true))
          .catch(() => done(true));
      } else {
        done(true);
      }
    }
  });
}

export function NewYear2027Scene() {
  const t = useT();

  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const backdropImgRef = React.useRef<HTMLImageElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const audioRef = React.useRef<NewYearAudioEngine | null>(null);
  const canvasEngineRef = React.useRef<NewYearCanvasEngine | null>(null);
  const lastTickedFinalSecRef = React.useRef<number | null>(null);

  const [variant, setVariant] = React.useState<SceneVariant>('desktop');
  const [variantResolved, setVariantResolved] = React.useState(false);
  const [reducedMotion, setReducedMotion] = React.useState(false);
  const [readyAssetKey, setReadyAssetKey] = React.useState<string | null>(null);
  const [renderedRect, setRenderedRect] = React.useState<RenderedImageRect>({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
    scale: 1,
  });
  const [countdown, setCountdown] = React.useState<CountdownParts | null>(null);
  const [devTestTargetMs, setDevTestTargetMs] = React.useState<number | null>(null);
  const [soundEnabled, setSoundEnabled] = React.useState(false);

  const coords = React.useMemo(() => getSceneCoords(variant), [variant]);
  const isDevTestActive = IS_DEV_MODE && devTestTargetMs !== null;
  const effectiveTargetMs = isDevTestActive ? devTestTargetMs : NEW_YEAR_2027_TARGET_UTC_MS;
  const isCelebrating = countdown?.isMidnight ?? false;
  const finalCountdownSec = countdown?.finalCountdownSec ?? null;
  const displayedCountdown = countdown;

  const requiredAssetUrls = React.useMemo(() => {
    const backdropUrl = reducedMotion ? coords.fullWebpSrc : coords.baseWebpSrc;
    const spriteUrls = reducedMotion ? [] : coords.sprites.map((sprite) => sprite.src);
    return [backdropUrl, ...spriteUrls];
  }, [coords, reducedMotion]);
  const activeAssetKey = `${variant}:${reducedMotion ? 'reduced' : 'full'}`;
  const assetsReady =
    variantResolved &&
    (readyAssetKey === activeAssetKey ||
      requiredAssetUrls.every((url) => decodedAssetUrls.has(url)));

  // 1. Resolve desktop vs mobile variant & reduced-motion BEFORE first client paint (prevents Desktop flash on Mobile)
  useIsomorphicLayoutEffect(() => {
    const mobileMq = window.matchMedia(MOBILE_MEDIA_QUERY);
    const reducedMq = window.matchMedia(REDUCED_MOTION_QUERY);

    const syncMedia = () => {
      setVariant(mobileMq.matches ? 'mobile' : 'desktop');
      setReducedMotion(reducedMq.matches);
      setVariantResolved(true);
    };

    syncMedia();
    mobileMq.addEventListener('change', syncMedia);
    reducedMq.addEventListener('change', syncMedia);
    return () => {
      mobileMq.removeEventListener('change', syncMedia);
      reducedMq.removeEventListener('change', syncMedia);
    };
  }, []);

  // 2. Atomic asset decode gate: wait for active backdrop + all active sprites to finish decode() before revealing scene layers
  React.useEffect(() => {
    if (!variantResolved || assetsReady) return;

    let cancelled = false;
    const markReady = () => {
      if (!cancelled) {
        setReadyAssetKey(activeAssetKey);
      }
    };

    const fallbackTimer = window.setTimeout(markReady, ASSET_READY_FALLBACK_MS);

    const backdropEl = backdropImgRef.current;
    const domBackdropReady = backdropEl
      ? new Promise<void>((resolve) => {
          const finish = () => {
            if (typeof backdropEl.decode === 'function') {
              backdropEl
                .decode()
                .then(() => resolve())
                .catch(() => resolve());
            } else {
              resolve();
            }
          };
          if (backdropEl.complete && backdropEl.naturalWidth > 0) {
            finish();
            return;
          }
          const onDone = () => {
            backdropEl.removeEventListener('load', onDone);
            backdropEl.removeEventListener('error', onDone);
            finish();
          };
          backdropEl.addEventListener('load', onDone, { once: true });
          backdropEl.addEventListener('error', onDone, { once: true });
        })
      : Promise.resolve();

    void Promise.all([
      domBackdropReady,
      ...requiredAssetUrls.map((url) => decodeImageAsset(url)),
    ]).then(() => {
      window.clearTimeout(fallbackTimer);
      markReady();
    });

    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
    };
  }, [variantResolved, assetsReady, activeAssetKey, requiredAssetUrls]);

  // 3. Real-time GMT+7 countdown clock (or unified Dev 10s simulation) locked to exact 1s boundaries
  React.useEffect(() => {
    let timeoutId: number | null = null;
    let active = true;

    const tick = () => {
      if (!active) return;
      const nowMs = Date.now();
      const parts = computeCountdownParts(nowMs, effectiveTargetMs);
      setCountdown(parts);
      if (!parts.isMidnight) {
        const msUntilNextSecond = ((parts.remainingMs - 1) % 1000) + 1;
        timeoutId = window.setTimeout(tick, Math.max(25, msUntilNextSecond + 12));
      }
    };

    tick();
    return () => {
      active = false;
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [effectiveTargetMs]);

  // 4. Measure actual `object-cover` image rect via layout effect + ResizeObserver so overlays stay pixel-locked
  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const measure = () => {
      const box = container.getBoundingClientRect();
      const nextRect = computeImageRect(
        box.width,
        box.height,
        coords.naturalWidth,
        coords.naturalHeight,
        coords.fitMode,
        coords.anchorX,
        coords.anchorY,
      );
      setRenderedRect(nextRect);
      canvasEngineRef.current?.updateLayout(coords, nextRect, box.width, box.height);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    window.addEventListener('orientationchange', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('orientationchange', measure);
    };
  }, [coords]);

  // 5. Lifecycle for Audio Engine + Canvas 2D Engine + Logout Cleanup Registration
  React.useEffect(() => {
    const audio = new NewYearAudioEngine();
    audioRef.current = audio;
    registerNewYearAudioTeardown(() => {
      audio.mute();
      setSoundEnabled(false);
    });

    const canvas = canvasRef.current;
    const container = containerRef.current;
    let engine: NewYearCanvasEngine | null = null;

    if (canvas && container) {
      const box = container.getBoundingClientRect();
      const initialCoords = getSceneCoords(
        window.matchMedia(MOBILE_MEDIA_QUERY).matches ? 'mobile' : 'desktop',
      );
      const initialRect = computeImageRect(
        box.width,
        box.height,
        initialCoords.naturalWidth,
        initialCoords.naturalHeight,
        initialCoords.fitMode,
        initialCoords.anchorX,
        initialCoords.anchorY,
      );
      engine = new NewYearCanvasEngine(canvas, initialCoords, initialRect, {
        onRocketLaunch: (pan) => {
          audioRef.current?.playRocketLaunch(pan);
        },
        onFireworkBurst: (style, intensity, pan) => {
          audioRef.current?.playFireworkBurst(style, intensity, pan);
        },
      });
      engine.updateLayout(initialCoords, initialRect, box.width, box.height);
      engine.setReducedMotion(window.matchMedia(REDUCED_MOTION_QUERY).matches);
      engine.start();
      canvasEngineRef.current = engine;
    }

    return () => {
      registerNewYearAudioTeardown(null);
      engine?.stop();
      canvasEngineRef.current = null;
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  // 6. Sync celebration state, final-10s chimes, & reduced-motion into Canvas & Audio engines
  React.useEffect(() => {
    canvasEngineRef.current?.setCelebrating(isCelebrating);
    audioRef.current?.setCelebrating(isCelebrating);
  }, [isCelebrating]);

  React.useEffect(() => {
    audioRef.current?.setFinalCountdownActive(finalCountdownSec !== null);
    if (finalCountdownSec === null) {
      lastTickedFinalSecRef.current = null;
      return;
    }
    if (lastTickedFinalSecRef.current !== finalCountdownSec) {
      lastTickedFinalSecRef.current = finalCountdownSec;
      audioRef.current?.playCountdownTick(finalCountdownSec);
    }
  }, [finalCountdownSec]);

  React.useEffect(() => {
    canvasEngineRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);

  // Unlock & toggle audio directly inside user click gesture (Safari iOS / Chrome Android compliant)
  const handleToggleSound = React.useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    const playing = await audio.toggleMute();
    setSoundEnabled(playing);
  }, []);

  // Interactive sky tap/click to launch extra fireworks during celebration
  const handleSceneClick = React.useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (!isCelebrating || reducedMotion) return;
      if ((event.target as HTMLElement | null)?.closest('button, a')) return;
      canvasEngineRef.current?.launchAtPoint(event.clientX, event.clientY);
    },
    [isCelebrating, reducedMotion],
  );

  // Fluid font size derived strictly from `renderedRect.width` so digits never overflow brackets
  const digitFontPx = React.useMemo(() => {
    if (renderedRect.width <= 0) return 0;
    return Math.max(13, Math.min(82, renderedRect.width * coords.digitFontWidthRatio));
  }, [renderedRect.width, coords.digitFontWidthRatio]);

  const slotValues: readonly string[] = displayedCountdown
    ? [
        displayedCountdown.daysStr,
        displayedCountdown.hoursStr,
        displayedCountdown.minsStr,
        displayedCountdown.secsStr,
      ]
    : ['', '', '', ''];

  const sceneReady = variantResolved && assetsReady && renderedRect.width > 0;
  const mobileBackdropSrc = reducedMotion ? MOBILE_COORDS.fullWebpSrc : MOBILE_COORDS.baseWebpSrc;
  const desktopBackdropSrc = reducedMotion
    ? DESKTOP_COORDS.fullWebpSrc
    : DESKTOP_COORDS.baseWebpSrc;

  return (
    <section
      ref={containerRef}
      data-seasonal-scene="newyear-2027"
      data-scene-ready={sceneReady ? 'true' : 'false'}
      aria-label={t('common.newYear2027.sceneAria')}
      onClick={handleSceneClick}
      className={cn(
        'fixed inset-0 z-10 h-[100dvh] w-full select-none overflow-hidden bg-[#101833] touch-manipulation',
        isCelebrating && !reducedMotion ? 'cursor-pointer' : null,
      )}
    >
      {/* Layer 0: Instant zero-network inline blurred LQIP (< 1KB) matched responsively from SSR frame 0 */}
      <picture
        data-scene-lqip="true"
        className="pointer-events-none absolute inset-0 block h-full w-full overflow-hidden"
      >
        <source media={MOBILE_MEDIA_QUERY} srcSet={NEW_YEAR_2027_LQIP.mobile} type="image/webp" />
        <img
          src={NEW_YEAR_2027_LQIP.desktop}
          alt=""
          aria-hidden="true"
          draggable={false}
          decoding="sync"
          className="ny27-lqip-img h-full w-full object-cover blur-lg scale-105"
        />
      </picture>

      {/* Unified Atomic Stage: backdrop + sprites + countdown digits + Canvas micro-FX reveal together once decoded */}
      <div
        className={cn(
          'ny27-scene-stage pointer-events-none absolute inset-0 transition-opacity duration-[240ms] ease-out',
          sceneReady ? 'ny27-scene-stage--ready opacity-100' : 'opacity-0',
        )}
      >
        {/* Layer 1: Responsive 2.5D pixel-art backdrop (native media query prevents wrong-variant fetch on SSR/refresh) */}
        <picture className="pointer-events-none absolute inset-0 block h-full w-full">
          <source media={MOBILE_MEDIA_QUERY} srcSet={mobileBackdropSrc} type="image/webp" />
          <source srcSet={desktopBackdropSrc} type="image/webp" />
          <img
            ref={backdropImgRef}
            src={DESKTOP_COORDS.fallbackPngSrc}
            alt=""
            aria-hidden="true"
            draggable={false}
            decoding="sync"
            fetchPriority="high"
            className="ny27-backdrop-img h-full w-full object-cover"
          />
        </picture>

        {/* Layer 2: QA-verified hybrid cutout pixel-art sprites + synced sparkler pulses locked to renderedRect */}
        {variantResolved && !reducedMotion && renderedRect.width > 0 ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute overflow-hidden"
            style={{
              left: `${renderedRect.left}px`,
              top: `${renderedRect.top}px`,
              width: `${renderedRect.width}px`,
              height: `${renderedRect.height}px`,
            }}
          >
            {coords.sprites.map((sprite) => (
              <div
                key={`${variant}-${sprite.id}`}
                className={cn(
                  'ny27-sprite pointer-events-none absolute select-none',
                  `ny27-sprite--${sprite.motion}`,
                )}
                style={{
                  left: `${sprite.xPct}%`,
                  top: `${sprite.yPct}%`,
                  width: `${sprite.wPct}%`,
                  height: `${sprite.hPct}%`,
                  transformOrigin: sprite.origin,
                  animationDuration: `${sprite.durationSec}s`,
                  animationDelay: `${sprite.delaySec}s`,
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={sprite.src}
                  alt=""
                  draggable={false}
                  decoding="sync"
                  className="block h-full w-full"
                />
                {sprite.attachedSparklers?.map((sp, spIdx) => (
                  <span
                    key={`${sprite.id}-sp-${spIdx}`}
                    className="ny27-attached-sparkler"
                    style={{
                      left: `${sp.x}%`,
                      top: `${sp.y}%`,
                      animationDelay: `${-spIdx * 0.21}s`,
                    }}
                  />
                ))}
              </div>
            ))}
          </div>
        ) : null}

        {/* Layer 3: Real-time GMT+7 Countdown Digits aligned inside the 4 painted `[   ]` slots */}
        {variantResolved && renderedRect.width > 0 ? (
          <div
            role="timer"
            aria-live="off"
            aria-label={t('common.newYear2027.countdownAria')}
            className="pointer-events-none absolute"
            style={{
              left: `${renderedRect.left}px`,
              top: `${renderedRect.top}px`,
              width: `${renderedRect.width}px`,
              height: `${renderedRect.height}px`,
            }}
          >
            {coords.slots.map((slot, index) => {
              const value = slotValues[index] ?? '';
              return (
                <div
                  key={slot.key}
                  className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center overflow-hidden"
                  style={{
                    left: `${slot.cxPct}%`,
                    top: `${slot.cyPct}%`,
                    width: `${slot.wPct}%`,
                    height: `${slot.hPct}%`,
                  }}
                >
                  {value ? (
                    <span
                      key={`${slot.key}-${value}`}
                      className="ny27-digit ny27-digit-pop font-display font-bold"
                      style={{ fontSize: `${digitFontPx}px` }}
                    >
                      {value}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}

        {/* Layer 4: Unified 60fps HTML5 Canvas 2D (sparklers, marquee, stars, dense sky fireworks) */}
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
      </div>

      {/* Layer 4.5: Transparent Fullscreen Final-10-Second Countdown Popup (auto-dismisses at 00:00:00) */}
      {finalCountdownSec !== null ? (
        <div
          role="status"
          aria-live="assertive"
          aria-atomic="true"
          aria-label={t('common.newYear2027.finalCountdownAria')}
          data-final-countdown={String(finalCountdownSec)}
          className="pointer-events-none fixed inset-0 z-25 flex items-center justify-center overflow-hidden"
        >
          <div key={finalCountdownSec} className="relative flex items-center justify-center">
            <span
              className={cn(
                'ny27-final10-number font-display',
                finalCountdownSec <= 3 ? 'ny27-final10-number--climax' : null,
              )}
            >
              {finalCountdownSec}
            </span>
          </div>
        </div>
      ) : null}

      {/* Layer 5: Floating Top-Right Audio Toggle (cleanly below AppTopBar [Avatar][MENU]) */}
      <div className="fixed right-3 top-[calc(4.35rem+env(safe-area-inset-top))] z-30 sm:right-5 md:right-6">
        <button
          type="button"
          onClick={() => {
            void handleToggleSound();
          }}
          aria-pressed={soundEnabled}
          aria-label={
            soundEnabled
              ? t('common.newYear2027.muteAudioAria')
              : t('common.newYear2027.unmuteAudioAria')
          }
          title={
            soundEnabled
              ? t('common.newYear2027.muteAudioAria')
              : t('common.newYear2027.unmuteAudioAria')
          }
          className={cn(
            'hud-pill inline-flex size-11 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            soundEnabled ? 'hud-pill-active' : null,
          )}
        >
          {soundEnabled ? (
            <Volume2 className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <VolumeX className="size-4.5" strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Layer 6: Dev-Only Unified 10s -> Fireworks Test Toggle (strictly absent in production builds) */}
      {IS_DEV_MODE ? (
        <div className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-16 z-30 sm:left-16 md:bottom-5 md:left-16">
          <button
            type="button"
            data-dev-newyear-test="true"
            onClick={() =>
              setDevTestTargetMs((prev) =>
                prev === null ? Date.now() + DEV_TEST_COUNTDOWN_MS : null,
              )
            }
            aria-pressed={isDevTestActive}
            className={cn(
              'hud-pill inline-flex h-11 cursor-pointer items-center gap-2 rounded-full px-3.5 font-display text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-[13px]',
              isDevTestActive ? 'hud-pill-active' : null,
            )}
          >
            {isDevTestActive ? (
              <RotateCcw className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Sparkles className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>
              {isDevTestActive
                ? t('common.newYear2027.devResetCountdown')
                : t('common.newYear2027.devTestMidnight')}
            </span>
          </button>
        </div>
      ) : null}
    </section>
  );
}
