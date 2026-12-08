'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ArrowLeft,
  Award,
  Loader2,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Star,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';

import {
  FlappyOrbsLeaderboardSheet,
  FlappyOrbsMapSheet,
  FlappyOrbsSkinSheet,
} from '@/components/games/flappy-orbs/flappy-orbs-sheets';
import { Button } from '@/components/ui/button';
import { authFetch } from '@/lib/auth-client';
import { SKIN_MANIFESTS } from '@/lib/flappy-orbs/biomes';
import {
  DEFAULT_FLAPPY_ORBS_MAP,
  DEFAULT_FLAPPY_ORBS_SKIN,
  readFlappyOrbsPrefs,
  writeFlappyOrbsPrefs,
  type FlappyOrbsMapId,
  type FlappyOrbsSkinId,
} from '@/lib/flappy-orbs/catalog';
import type {
  FlappyOrbsEngine,
  FlappyOrbsHudSnapshot,
  FlappyOrbsPhase,
  FlappyOrbsRunFinishedPayload,
} from '@/lib/flappy-orbs/render/engine';
import {
  canTriggerGameOverRestart,
  shouldApplyFinishResponse,
  shouldIgnoreGameKeyboardTarget,
  type KeyboardTargetLike,
} from '@/lib/flappy-orbs/run-lifecycle';
import { MAX_SEED } from '@/lib/flappy-orbs/simulation';
import { translateApiError } from '@/lib/i18n/error-translator';
import { useI18n } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';
import type {
  FinishFlappyOrbsRunResult,
  FlappyOrbsLeaderboardResult,
  FlappyOrbsPersonalRecordResult,
  StartFlappyOrbsRunResult,
} from '@/modules/games';

const FlappyOrbsCanvas = dynamic(
  () => import('@/components/games/flappy-orbs/flappy-orbs-canvas').then((m) => m.FlappyOrbsCanvas),
  { ssr: false },
);

const CLIENT_IDLE_RUN_REFRESH_MS = 60 * 60 * 1000;

interface ActiveRankedRun {
  readonly runPublicId: string;
  readonly seed: number;
  readonly issuedAtMs: number;
}

interface PendingFailedSubmission {
  readonly runPublicId: string;
  readonly mapId: FlappyOrbsMapId;
  readonly skinId: FlappyOrbsSkinId;
  readonly flapDeltas: readonly number[];
  readonly finalTick: number;
}

type ActiveSheet = 'maps' | 'skins' | 'leaderboard' | null;

function generateLocalPracticeSeed(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return (arr[0]! % MAX_SEED) + 1;
  }
  return Math.max(1, Math.floor(Math.random() * MAX_SEED));
}

export function FlappyOrbsGameView() {
  const { messages, t } = useI18n();
  const messagesRef = React.useRef(messages);
  React.useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const stageContainerRef = React.useRef<HTMLDivElement | null>(null);
  const engineRef = React.useRef<FlappyOrbsEngine | null>(null);

  const [mapId, setMapId] = React.useState<FlappyOrbsMapId>(DEFAULT_FLAPPY_ORBS_MAP);
  const [skinId, setSkinId] = React.useState<FlappyOrbsSkinId>(DEFAULT_FLAPPY_ORBS_SKIN);
  const [muted, setMuted] = React.useState(false);
  const [prefsHydrated, setPrefsHydrated] = React.useState(false);

  const [phase, setPhase] = React.useState<FlappyOrbsPhase>('ready');
  const [hud, setHud] = React.useState<FlappyOrbsHudSnapshot>({
    score: 0,
    obstaclesPassed: 0,
    starsCollected: 0,
  });
  const [isPracticeRun, setIsPracticeRun] = React.useState(false);
  const [webglUnavailable, setWebglUnavailable] = React.useState(false);
  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const [activeSheet, setActiveSheet] = React.useState<ActiveSheet>(null);

  const [personalBestScore, setPersonalBestScore] = React.useState<number | null>(null);
  const [currentRank, setCurrentRank] = React.useState<number | null>(null);
  const [submittingScore, setSubmittingScore] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [lastFinishResult, setLastFinishResult] = React.useState<FinishFlappyOrbsRunResult | null>(
    null,
  );
  const [pendingFailedSubmission, setPendingFailedSubmission] =
    React.useState<PendingFailedSubmission | null>(null);

  const [leaderboard, setLeaderboard] = React.useState<FlappyOrbsLeaderboardResult | null>(null);
  const [leaderboardLoading, setLeaderboardLoading] = React.useState(false);
  const [leaderboardError, setLeaderboardError] = React.useState<string | null>(null);

  const [initialSeed] = React.useState<number>(() => generateLocalPracticeSeed());

  const activeRankedRunRef = React.useRef<ActiveRankedRun | null>(null);
  const inFlightRunRef = React.useRef<ActiveRankedRun | null>(null);
  const fetchingStartRunRef = React.useRef(false);
  const submittingScoreRef = React.useRef(false);
  const runSessionSeqRef = React.useRef(0);
  const gameOverAtMsRef = React.useRef(0);
  const mountedRef = React.useRef(true);
  const phaseRef = React.useRef<FlappyOrbsPhase>('ready');
  const mapIdRef = React.useRef<FlappyOrbsMapId>(DEFAULT_FLAPPY_ORBS_MAP);
  const skinIdRef = React.useRef<FlappyOrbsSkinId>(DEFAULT_FLAPPY_ORBS_SKIN);

  React.useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  React.useEffect(() => {
    mapIdRef.current = mapId;
  }, [mapId]);
  React.useEffect(() => {
    skinIdRef.current = skinId;
  }, [skinId]);

  React.useEffect(() => {
    mountedRef.current = true;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const saved = readFlappyOrbsPrefs();
      setMapId(saved.mapId);
      setSkinId(saved.skinId);
      setMuted(saved.muted);
      setPrefsHydrated(true);
    });
    return () => {
      active = false;
      mountedRef.current = false;
    };
  }, []);

  React.useEffect(() => {
    if (!prefsHydrated) return;
    writeFlappyOrbsPrefs({ mapId, skinId, muted });
  }, [mapId, skinId, muted, prefsHydrated]);

  const fetchFreshRankedRun = React.useCallback(async (force = false) => {
    if (fetchingStartRunRef.current && !force) {
      return;
    }
    // Never issue POST /runs while POST /finish is still settling, to avoid abandoning an unverified run.
    if (submittingScoreRef.current) {
      return;
    }
    const requestSeq = runSessionSeqRef.current + 1;
    runSessionSeqRef.current = requestSeq;
    fetchingStartRunRef.current = true;
    try {
      const response = await authFetch('/api/v1/games/flappy-orbs/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mapId: mapIdRef.current,
          skinId: skinIdRef.current,
        }),
      });
      if (!mountedRef.current || !response.ok) {
        return;
      }
      if (runSessionSeqRef.current !== requestSeq) {
        return;
      }
      const data = (await response.json()) as StartFlappyOrbsRunResult;
      const fresh: ActiveRankedRun = {
        runPublicId: data.runPublicId,
        seed: data.seed,
        issuedAtMs: Date.now(),
      };
      activeRankedRunRef.current = fresh;
      if (phaseRef.current === 'ready') {
        setIsPracticeRun(false);
      }
    } catch {
      // Remain cleanly in Practice Mode fallback until next reconnect attempt.
    } finally {
      fetchingStartRunRef.current = false;
    }
  }, []);

  const fetchPersonalRecord = React.useCallback(async () => {
    try {
      const response = await authFetch('/api/v1/games/flappy-orbs/records');
      if (!mountedRef.current || !response.ok) return;
      const data = (await response.json()) as FlappyOrbsPersonalRecordResult;
      if (data.record) {
        setPersonalBestScore(data.record.bestScore);
        setCurrentRank(data.record.rank);
      }
    } catch {
      // Non-blocking personal record fetch.
    }
  }, []);

  const fetchLeaderboard = React.useCallback(async () => {
    setLeaderboardLoading(true);
    setLeaderboardError(null);
    try {
      const response = await authFetch('/api/v1/games/flappy-orbs/leaderboard?limit=50');
      if (!mountedRef.current) return;
      if (!response.ok) {
        setLeaderboardError(messagesRef.current.games.flappyOrbs.leaderboardError);
        return;
      }
      const data = (await response.json()) as FlappyOrbsLeaderboardResult;
      setLeaderboard(data);
      if (data.myBestScore !== null) {
        setPersonalBestScore((prev) =>
          prev === null ? data.myBestScore : Math.max(prev, data.myBestScore!),
        );
      }
      if (data.myRank !== null) {
        setCurrentRank(data.myRank);
      }
    } catch {
      if (mountedRef.current) {
        setLeaderboardError(messagesRef.current.games.flappyOrbs.leaderboardError);
      }
    } finally {
      if (mountedRef.current) {
        setLeaderboardLoading(false);
      }
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      await Promise.resolve();
      if (!active) return;
      await Promise.all([fetchPersonalRecord(), fetchFreshRankedRun(true)]);
    };
    void bootstrap();
    return () => {
      active = false;
    };
  }, [fetchPersonalRecord, fetchFreshRankedRun]);

  // Proactively refresh any idle ready run older than 60 minutes when returning to the tab.
  React.useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        return;
      }
      if (phaseRef.current !== 'ready') {
        return;
      }
      const current = activeRankedRunRef.current;
      if (!current || Date.now() - current.issuedAtMs >= CLIENT_IDLE_RUN_REFRESH_MS) {
        void fetchFreshRankedRun(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [fetchFreshRankedRun]);

  React.useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      engineRef.current?.resize();
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const submitRankedFinish = React.useCallback(
    async (submission: PendingFailedSubmission) => {
      const requestSeq = runSessionSeqRef.current;
      submittingScoreRef.current = true;
      setSubmittingScore(true);
      setSaveError(null);
      try {
        const response = await authFetch(
          `/api/v1/games/flappy-orbs/runs/${encodeURIComponent(submission.runPublicId)}/finish`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mapId: submission.mapId,
              skinId: submission.skinId,
              flapDeltas: submission.flapDeltas,
              finalTick: submission.finalTick,
            }),
          },
        );
        if (!mountedRef.current) return;

        const decision = shouldApplyFinishResponse({
          requestSeq,
          currentSeq: runSessionSeqRef.current,
          currentPhase: phaseRef.current,
        });

        if (!response.ok) {
          if (!decision.applyUiResult) {
            return;
          }
          let errCode: string | undefined;
          let errMsg: string | undefined;
          try {
            const body = (await response.json()) as {
              readonly error?: { readonly code?: string; readonly message?: string };
            };
            errCode = body?.error?.code;
            errMsg = body?.error?.message;
          } catch {
            // Keep generic message.
          }

          if (response.status === 409) {
            // Stale (>2h) or already-finished run: cannot retry this token, refresh a fresh ranked run.
            setPendingFailedSubmission(null);
            setSaveError(
              translateApiError(
                { code: errCode, message: errMsg, fallbackKey: 'games.flappyOrbs.saveScoreFailed' },
                messagesRef.current,
              ),
            );
            submittingScoreRef.current = false;
            setSubmittingScore(false);
            void fetchFreshRankedRun(true);
            return;
          }

          setPendingFailedSubmission(submission);
          setSaveError(
            translateApiError(
              { code: errCode, message: errMsg, fallbackKey: 'games.flappyOrbs.saveScoreFailed' },
              messagesRef.current,
            ),
          );
          return;
        }

        const result = (await response.json()) as FinishFlappyOrbsRunResult;
        setPersonalBestScore(result.personalBestScore);
        setCurrentRank(result.rank);

        if (decision.armNextRun) {
          // Arm the atomically pre-minted nextRun for instant 0ms Play Again.
          activeRankedRunRef.current = {
            runPublicId: result.nextRun.runPublicId,
            seed: result.nextRun.seed,
            issuedAtMs: Date.now(),
          };
        }

        if (decision.applyUiResult) {
          setPendingFailedSubmission(null);
          setSaveError(null);
          setLastFinishResult(result);
          if (result.isNewPersonalBest) {
            engineRef.current?.playNewBestFanfare();
          }
        }
      } catch {
        if (mountedRef.current && runSessionSeqRef.current === requestSeq) {
          setPendingFailedSubmission(submission);
          setSaveError(messagesRef.current.games.flappyOrbs.saveScoreFailed);
        }
      } finally {
        if (mountedRef.current) {
          submittingScoreRef.current = false;
          setSubmittingScore(false);
        }
      }
    },
    [fetchFreshRankedRun],
  );

  const handleBeforeFirstFlap = React.useCallback((): { readonly seed: number } => {
    runSessionSeqRef.current += 1;
    const candidate = activeRankedRunRef.current;
    const isFresh =
      candidate !== null && Date.now() - candidate.issuedAtMs < CLIENT_IDLE_RUN_REFRESH_MS;

    setLastFinishResult(null);
    setSaveError(null);
    setPendingFailedSubmission(null);

    if (isFresh && candidate) {
      activeRankedRunRef.current = null;
      inFlightRunRef.current = candidate;
      setIsPracticeRun(false);
      return { seed: candidate.seed };
    }

    // Fall back gracefully to local Practice Mode and refresh ranked seed in the background.
    activeRankedRunRef.current = null;
    inFlightRunRef.current = null;
    setIsPracticeRun(true);
    void fetchFreshRankedRun(true);
    return { seed: generateLocalPracticeSeed() };
  }, [fetchFreshRankedRun]);

  const handlePhaseChange = React.useCallback((nextPhase: FlappyOrbsPhase) => {
    setPhase(nextPhase);
    if (nextPhase === 'game_over') {
      gameOverAtMsRef.current = Date.now();
    }
    if (nextPhase === 'playing' || nextPhase === 'paused') {
      setActiveSheet(null);
    }
  }, []);

  const handleRunFinished = React.useCallback(
    (payload: FlappyOrbsRunFinishedPayload) => {
      const activeRun = inFlightRunRef.current;
      inFlightRunRef.current = null;

      if (!activeRun) {
        // Practice Mode run: skip /finish and silently prepare a ranked seed for next run.
        if (!activeRankedRunRef.current) {
          void fetchFreshRankedRun(false);
        }
        return;
      }

      void submitRankedFinish({
        runPublicId: activeRun.runPublicId,
        mapId: payload.mapId,
        skinId: payload.skinId,
        flapDeltas: payload.flapDeltas,
        finalTick: payload.finalTick,
      });
    },
    [fetchFreshRankedRun, submitRankedFinish],
  );

  const handlePlayAgain = React.useCallback(() => {
    if (submittingScoreRef.current) {
      return;
    }
    runSessionSeqRef.current += 1;
    setLastFinishResult(null);
    setSaveError(null);
    setPendingFailedSubmission(null);
    setActiveSheet(null);

    const readyRun = activeRankedRunRef.current;
    const isFresh =
      readyRun !== null && Date.now() - readyRun.issuedAtMs < CLIENT_IDLE_RUN_REFRESH_MS;

    if (isFresh && readyRun) {
      setIsPracticeRun(false);
      engineRef.current?.prepareRun(readyRun.seed);
    } else {
      const localSeed = generateLocalPracticeSeed();
      setIsPracticeRun(true);
      engineRef.current?.prepareRun(localSeed);
      void fetchFreshRankedRun(true);
    }
  }, [fetchFreshRankedRun]);

  const handleResumeFromPause = React.useCallback(() => {
    engineRef.current?.resume();
    engineRef.current?.triggerFlap();
  }, []);

  const handleToggleFullscreen = React.useCallback(() => {
    const el = stageContainerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else if (typeof el.requestFullscreen === 'function') {
      void el.requestFullscreen().catch(() => undefined);
    }
  }, []);

  const handleOpenLeaderboard = React.useCallback(() => {
    setActiveSheet('leaderboard');
    void fetchLeaderboard();
  }, [fetchLeaderboard]);

  // Global keyboard controls (disabled while any floating sheet is open or focus is on an interactive control)
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (activeSheet !== null || webglUnavailable) {
        return;
      }

      if (shouldIgnoreGameKeyboardTarget(event.target as KeyboardTargetLike | null)) {
        return;
      }

      if (event.code === 'Space' || event.code === 'ArrowUp' || event.code === 'KeyW') {
        event.preventDefault();
        if (event.repeat) return;

        if (phaseRef.current === 'ready' || phaseRef.current === 'playing') {
          engineRef.current?.triggerFlap();
        } else if (phaseRef.current === 'paused') {
          handleResumeFromPause();
        } else if (
          canTriggerGameOverRestart({
            phase: phaseRef.current,
            submittingScore: submittingScoreRef.current,
            nowMs: Date.now(),
            gameOverAtMs: gameOverAtMsRef.current,
          })
        ) {
          handlePlayAgain();
        }
        return;
      }

      if (event.code === 'Enter' && phaseRef.current === 'game_over') {
        event.preventDefault();
        if (
          canTriggerGameOverRestart({
            phase: phaseRef.current,
            submittingScore: submittingScoreRef.current,
            nowMs: Date.now(),
            gameOverAtMs: gameOverAtMsRef.current,
          })
        ) {
          handlePlayAgain();
        }
        return;
      }

      if (event.code === 'KeyP' || event.code === 'Escape') {
        if (phaseRef.current === 'playing') {
          event.preventDefault();
          engineRef.current?.pause();
        } else if (phaseRef.current === 'paused') {
          event.preventDefault();
          handleResumeFromPause();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSheet, webglUnavailable, handlePlayAgain, handleResumeFromPause]);

  const isIdle = phase === 'ready' || phase === 'game_over';
  const activeMapLabel = messages.games.flappyOrbs.maps[mapId];
  const activeSkinLabel = messages.games.flappyOrbs.skins[skinId];
  const activeSkinSwatch = SKIN_MANIFESTS[skinId].swatchGradient;

  return (
    <div
      ref={stageContainerRef}
      className={cn(
        'relative min-h-0 w-full overflow-hidden bg-slate-950 select-none',
        isFullscreen
          ? 'h-dvh w-screen rounded-none border-0'
          : 'h-[calc(100dvh-9.75rem-env(safe-area-inset-bottom))] rounded-2xl border border-border/75 shadow-md md:h-[calc(100dvh-7.25rem)]',
      )}
    >
      {/* Live PixiJS WebGL2 Stage or Jargon-Free Fallback */}
      {webglUnavailable ? (
        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-slate-900 to-slate-950 p-6 text-center text-white">
          <div className="max-w-md rounded-2xl border border-white/15 bg-white/10 p-6 backdrop-blur-md">
            <h1 className="text-xl font-bold">{t('games.flappyOrbs.graphicsUnavailableTitle')}</h1>
            <p className="mt-2 text-sm text-white/80">
              {t('games.flappyOrbs.graphicsUnavailableDescription')}
            </p>
            <div className="mt-5">
              <Link
                href="/games"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>{t('games.flappyOrbs.backToGames')}</span>
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <FlappyOrbsCanvas
          engineRef={engineRef}
          mapId={mapId}
          skinId={skinId}
          muted={muted}
          initialSeed={initialSeed}
          ariaLabel={t('games.flappyOrbs.stageAria')}
          onPhaseChange={handlePhaseChange}
          onHudChange={setHud}
          onRunFinished={handleRunFinished}
          onWebglUnavailable={() => setWebglUnavailable(true)}
          onBeforeFirstFlap={handleBeforeFirstFlap}
        />
      )}

      {/* Floating Glassmorphic Top HUD (never steals pointer taps outside buttons) */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3 sm:p-4">
        {/* Left: Back + Idle-Only Map & Skin Pickers */}
        <div className="pointer-events-auto flex min-w-0 items-center gap-1.5 sm:gap-2">
          <Link
            href="/games"
            aria-label={t('games.flappyOrbs.backToGames')}
            className="inline-flex size-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-white/20 bg-slate-950/55 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-slate-900/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 sm:w-auto sm:px-3"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{t('games.flappyOrbs.backToGames')}</span>
          </Link>

          {isIdle && !webglUnavailable ? (
            <>
              <button
                type="button"
                onClick={() => setActiveSheet('maps')}
                aria-label={`${t('games.flappyOrbs.mapButtonLabel')}: ${activeMapLabel}`}
                className="inline-flex h-9 min-w-0 items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/55 px-2.5 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-slate-900/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 sm:px-3"
              >
                <MapIcon className="size-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                <span className="max-w-[5.25rem] truncate sm:max-w-32">{activeMapLabel}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSheet('skins')}
                aria-label={`${t('games.flappyOrbs.skinButtonLabel')}: ${activeSkinLabel}`}
                className="inline-flex size-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-white/20 bg-slate-950/55 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-slate-900/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 sm:w-auto sm:px-3"
              >
                <span
                  className="size-3.5 shrink-0 rounded-full ring-1 ring-white/50"
                  style={{ background: activeSkinSwatch }}
                  aria-hidden="true"
                />
                <span className="hidden max-w-28 truncate sm:inline">{activeSkinLabel}</span>
              </button>
            </>
          ) : null}
        </div>

        {/* Center: Live Score + Stars + Practice Badge */}
        <div className="flex flex-col items-center">
          {phase !== 'ready' ? (
            <div className="flex items-center gap-2 rounded-full border border-white/20 bg-slate-950/50 px-4 py-1 text-white shadow-lg backdrop-blur-md">
              <span className="font-mono text-2xl font-extrabold tabular-nums tracking-tight sm:text-3xl">
                {hud.score}
              </span>
              {hud.starsCollected > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/25 px-2 py-0.5 text-xs font-bold text-amber-200">
                  <Star className="size-3 fill-amber-300 text-amber-300" aria-hidden="true" />
                  <span className="font-mono tabular-nums">{hud.starsCollected}</span>
                </span>
              ) : null}
            </div>
          ) : null}

          {isPracticeRun ? (
            <span className="mt-1.5 rounded-full border border-amber-300/40 bg-amber-500/25 px-2.5 py-0.5 text-[11px] font-semibold text-amber-100 backdrop-blur-md">
              {t('games.flappyOrbs.practiceBadge')}
            </span>
          ) : null}
        </div>

        {/* Right: Personal Best, Leaderboard, Audio, Pause, Fullscreen */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
          {personalBestScore !== null && personalBestScore > 0 ? (
            <span className="hidden h-9 items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/55 px-3 text-xs font-semibold text-white backdrop-blur-md sm:inline-flex">
              <Award className="size-3.5 text-amber-300" aria-hidden="true" />
              <span className="text-white/75">{t('games.flappyOrbs.bestLabel')}:</span>
              <span className="font-mono font-bold tabular-nums">{personalBestScore}</span>
            </span>
          ) : null}

          {isIdle ? (
            <button
              type="button"
              onClick={handleOpenLeaderboard}
              aria-label={t('games.flappyOrbs.leaderboardButtonLabel')}
              className="inline-flex size-9 items-center justify-center gap-1.5 rounded-full border border-white/20 bg-slate-950/55 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-slate-900/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 md:w-auto md:px-3"
            >
              <Trophy className="size-3.5 text-amber-300" aria-hidden="true" />
              <span className="hidden md:inline">
                {t('games.flappyOrbs.leaderboardButtonLabel')}
              </span>
            </button>
          ) : null}

          {phase === 'playing' ? (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                engineRef.current?.pause();
              }}
              aria-label={t('games.flappyOrbs.pauseAria')}
              className="inline-flex size-9 items-center justify-center rounded-full border border-white/20 bg-slate-950/55 text-white backdrop-blur-md transition-colors hover:bg-slate-900/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              <Pause className="size-4" aria-hidden="true" />
            </button>
          ) : null}

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setMuted((prev) => !prev);
            }}
            aria-label={
              muted ? t('games.flappyOrbs.soundOffAria') : t('games.flappyOrbs.soundOnAria')
            }
            className="inline-flex size-9 items-center justify-center rounded-full border border-white/20 bg-slate-950/55 text-white backdrop-blur-md transition-colors hover:bg-slate-900/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            {muted ? (
              <VolumeX className="size-4 text-white/70" aria-hidden="true" />
            ) : (
              <Volume2 className="size-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              handleToggleFullscreen();
            }}
            aria-label={
              isFullscreen
                ? t('games.flappyOrbs.fullscreenExitAria')
                : t('games.flappyOrbs.fullscreenEnterAria')
            }
            className="inline-flex size-9 items-center justify-center rounded-full border border-white/20 bg-slate-950/55 text-white backdrop-blur-md transition-colors hover:bg-slate-900/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            {isFullscreen ? (
              <Minimize2 className="size-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Ready State Overlay (non-blocking center prompt so taps anywhere launch immediately) */}
      {phase === 'ready' && !webglUnavailable && activeSheet === null ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-between px-4 pt-20 pb-8 text-center">
          <div className="max-w-md rounded-2xl border border-white/20 bg-slate-950/45 px-5 py-3.5 text-white shadow-xl backdrop-blur-md">
            <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
              {t('games.flappyOrbs.title')}
            </h1>
            <p className="mt-1 text-xs text-white/90 sm:text-sm">
              {t('games.flappyOrbs.readyHint')}
            </p>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setActiveSheet('maps')}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-white/25 bg-slate-950/60 px-4 text-xs font-semibold text-white shadow-lg backdrop-blur-md transition-colors hover:bg-slate-900/80 sm:text-sm"
            >
              <MapIcon className="size-4 text-sky-300" aria-hidden="true" />
              <span>{t('games.flappyOrbs.mapButtonLabel')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSheet('skins')}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-white/25 bg-slate-950/60 px-4 text-xs font-semibold text-white shadow-lg backdrop-blur-md transition-colors hover:bg-slate-900/80 sm:text-sm"
            >
              <Sparkles className="size-4 text-pink-300" aria-hidden="true" />
              <span>{t('games.flappyOrbs.skinButtonLabel')}</span>
            </button>

            <button
              type="button"
              onClick={handleOpenLeaderboard}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-white/25 bg-slate-950/60 px-4 text-xs font-semibold text-white shadow-lg backdrop-blur-md transition-colors hover:bg-slate-900/80 sm:text-sm"
            >
              <Trophy className="size-4 text-amber-300" aria-hidden="true" />
              <span>{t('games.flappyOrbs.leaderboardButtonLabel')}</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Paused Overlay */}
      {phase === 'paused' && !webglUnavailable ? (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-white/20 bg-slate-900/90 p-6 text-center text-white shadow-2xl backdrop-blur-md">
            <h2 className="text-xl font-bold">{t('games.flappyOrbs.pausedTitle')}</h2>
            <p className="mt-1.5 text-sm text-white/80">
              {t('games.flappyOrbs.pausedDescription')}
            </p>
            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              <Button
                type="button"
                onClick={handleResumeFromPause}
                className="flex-1 gap-2 rounded-xl"
              >
                <Play className="size-4 fill-current" aria-hidden="true" />
                <span>{t('games.flappyOrbs.resumeButton')}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handlePlayAgain}
                className="flex-1 gap-2 rounded-xl border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                <span>{t('games.flappyOrbs.restartButton')}</span>
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Game Over Overlay */}
      {phase === 'game_over' && !webglUnavailable && activeSheet === null ? (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-white/20 bg-slate-900/92 p-5 text-white shadow-2xl backdrop-blur-md sm:p-6">
            <div className="text-center">
              {lastFinishResult?.isNewPersonalBest ? (
                <span className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-xs font-bold text-amber-300 ring-1 ring-amber-400/40">
                  <Sparkles className="size-3.5" aria-hidden="true" />
                  {t('games.flappyOrbs.newPersonalBest')}
                </span>
              ) : null}
              <h2 className="text-xl font-extrabold">{t('games.flappyOrbs.gameOverTitle')}</h2>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-center">
                <p className="text-[11px] font-medium text-white/70">
                  {t('games.flappyOrbs.scoreLabel')}
                </p>
                <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums">
                  {lastFinishResult?.score ?? hud.score}
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-center">
                <p className="text-[11px] font-medium text-white/70">
                  {t('games.flappyOrbs.obstaclesLabel')}
                </p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-sky-300">
                  {lastFinishResult?.obstaclesPassed ?? hud.obstaclesPassed}
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-center">
                <p className="text-[11px] font-medium text-white/70">
                  {t('games.flappyOrbs.starsLabel')}
                </p>
                <p className="mt-1 flex items-center justify-center gap-1 font-mono text-xl font-bold tabular-nums text-amber-300">
                  <Star className="size-4 fill-current" aria-hidden="true" />
                  {lastFinishResult?.starsCollected ?? hud.starsCollected}
                </p>
              </div>
            </div>

            {/* Best score & global rank status */}
            <div className="mt-3.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-center text-xs sm:text-sm">
              {isPracticeRun ? (
                <p className="text-amber-200">{t('games.flappyOrbs.practiceNotice')}</p>
              ) : submittingScore ? (
                <p className="flex items-center justify-center gap-2 text-white/80">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  <span>{t('games.flappyOrbs.savingScore')}</span>
                </p>
              ) : saveError ? (
                <div role="alert" className="space-y-2">
                  <p className="text-rose-300">{saveError}</p>
                  {pendingFailedSubmission ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void submitRankedFinish(pendingFailedSubmission)}
                      className="h-8 border-white/25 bg-white/10 text-xs text-white hover:bg-white/20 hover:text-white"
                    >
                      {t('games.flappyOrbs.saveScoreRetry')}
                    </Button>
                  ) : null}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-white/90">
                  <span>
                    {t('games.flappyOrbs.bestLabel')}:{' '}
                    <strong className="font-mono tabular-nums text-amber-300">
                      {personalBestScore ?? hud.score}
                    </strong>
                  </span>
                  {currentRank !== null ? (
                    <span>
                      {t('games.flappyOrbs.currentRankPrefix')}{' '}
                      <strong className="text-sky-300">#{currentRank}</strong>
                    </span>
                  ) : null}
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-col gap-2.5">
              <Button
                type="button"
                disabled={submittingScore}
                onClick={handlePlayAgain}
                className="h-11 w-full gap-2 rounded-xl text-sm font-bold"
              >
                {submittingScore ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RotateCcw className="size-4" aria-hidden="true" />
                )}
                <span>
                  {submittingScore
                    ? t('games.flappyOrbs.savingScore')
                    : t('games.flappyOrbs.playAgainButton')}
                </span>
              </Button>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveSheet('maps')}
                  aria-label={t('games.flappyOrbs.mapButtonLabel')}
                  title={t('games.flappyOrbs.mapButtonLabel')}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 sm:h-9"
                >
                  <MapIcon className="size-4 text-sky-300 sm:size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{t('games.flappyOrbs.mapButtonLabel')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSheet('skins')}
                  aria-label={t('games.flappyOrbs.skinButtonLabel')}
                  title={t('games.flappyOrbs.skinButtonLabel')}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 sm:h-9"
                >
                  <Sparkles className="size-4 text-pink-300 sm:size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{t('games.flappyOrbs.skinButtonLabel')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenLeaderboard}
                  aria-label={t('games.flappyOrbs.leaderboardButtonLabel')}
                  title={t('games.flappyOrbs.leaderboardButtonLabel')}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 sm:h-9"
                >
                  <Trophy className="size-4 text-amber-300 sm:size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">
                    {t('games.flappyOrbs.leaderboardButtonLabel')}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Floating Overlay Sheets (z-50) */}
      <FlappyOrbsMapSheet
        open={activeSheet === 'maps'}
        selectedMapId={mapId}
        onSelect={setMapId}
        onClose={() => setActiveSheet(null)}
      />

      <FlappyOrbsSkinSheet
        open={activeSheet === 'skins'}
        selectedSkinId={skinId}
        onSelect={setSkinId}
        onClose={() => setActiveSheet(null)}
      />

      <FlappyOrbsLeaderboardSheet
        open={activeSheet === 'leaderboard'}
        loading={leaderboardLoading}
        error={leaderboardError}
        leaderboard={leaderboard}
        onRetry={() => void fetchLeaderboard()}
        onClose={() => setActiveSheet(null)}
      />
    </div>
  );
}
