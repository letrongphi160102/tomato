'use client';

import * as React from 'react';

import { BALANCE } from '@/games/mini-fishing/config/balance';
import type { PeriodId } from '@/games/mini-fishing/config/palettes';
import type { QualityTier } from '@/games/mini-fishing/config/quality';
import { getSpeciesById } from '@/games/mini-fishing/config/species';
import { computeBiteChancePerSecond } from '@/games/mini-fishing/core/bite';
import type { MiniFishingDebugOverrides } from '@/games/mini-fishing/core/debugGate';
import type { FishingPhase } from '@/games/mini-fishing/core/types';
import { useFishingStore } from '@/games/mini-fishing/store/fishingStore';

export interface DebugOverlayProps {
  readonly debugOverrides: MiniFishingDebugOverrides;
}

interface DebugSnapshot {
  readonly phase: FishingPhase;
  readonly period: PeriodId;
  readonly timeLabel: string;
  readonly transitionPct: number;
  readonly paused: boolean;
  readonly qualityTier: QualityTier;
  readonly soundEnabled: boolean;
  readonly fps: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly biteAccumS: number;
  readonly biteWindowS: number;
  readonly phaseElapsedS: number;
  readonly rodBend: number;
  readonly effectiveChancePct: number;
  readonly catchSummary: string;
}

function formatClockLabel(minutesOfDay: number): string {
  const total = Math.floor(((minutesOfDay % 1440) + 1440) % 1440);
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function readSnapshot(debugOverrides: MiniFishingDebugOverrides): DebugSnapshot {
  const store = useFishingStore.getState();
  const runtime = store.runtime;
  const core = runtime.core;
  const atm = runtime.atmosphere;
  const chance = computeBiteChancePerSecond({
    bait: core.selectedBait,
    period: atm.period,
    locationId: core.locationId,
    debugBiteChance: debugOverrides.biteChance,
  });
  const activeCatch = core.activeCatch;
  const speciesLabel = activeCatch
    ? (getSpeciesById(activeCatch.speciesId)?.name.vi ?? activeCatch.speciesId)
    : null;

  return {
    phase: core.phase,
    period: atm.period,
    timeLabel: formatClockLabel(runtime.minutesOfDay),
    transitionPct: Math.round(atm.transitionProgress * 100),
    paused: core.paused,
    qualityTier: store.qualityTier,
    soundEnabled: store.soundEnabled,
    fps: runtime.debugMetrics.fps,
    drawCalls: runtime.debugMetrics.drawCalls,
    triangles: runtime.debugMetrics.triangles,
    biteAccumS: core.biteCheckAccumS,
    biteWindowS: core.biteWindowS,
    phaseElapsedS: core.phaseElapsedS,
    rodBend: runtime.rodBend,
    effectiveChancePct: chance * 100,
    catchSummary: activeCatch
      ? `${speciesLabel} (${activeCatch.weightG}g · ${Math.round(activeCatch.lengthCm)}cm)`
      : '—',
  };
}

/**
 * Dev & Vercel Preview-only telemetry HUD (`B9`, `05` Section 7: `mf_debug=1`).
 * Strictly unmounted when `allowDebug === false` (Production). Never writes to end-user i18n.
 */
export function DebugOverlay({ debugOverrides }: DebugOverlayProps) {
  const [snap, setSnap] = React.useState<DebugSnapshot>(() => readSnapshot(debugOverrides));

  React.useEffect(() => {
    const id = window.setInterval(() => {
      setSnap(readSnapshot(debugOverrides));
    }, 150);
    return () => window.clearInterval(id);
  }, [debugOverrides]);

  const handleForceBite = () => {
    useFishingStore.getState().debugForceBite();
    setSnap(readSnapshot(debugOverrides));
  };

  const handleToggleSound = () => {
    const current = useFishingStore.getState().soundEnabled;
    useFishingStore.getState().setSoundEnabled(!current);
    setSnap(readSnapshot(debugOverrides));
  };

  return (
    <aside
      data-mf-debug-overlay="true"
      aria-label="Debug telemetry"
      className="mf-safe-top pointer-events-auto absolute right-3 top-16 z-30 w-56 rounded-xl border border-white/20 bg-[#0b1d28]/82 p-2.5 font-mono text-[11px] leading-snug text-[#e8f4f8] shadow-lg backdrop-blur-md"
    >
      <div className="mb-1.5 flex items-center justify-between border-b border-white/15 pb-1 text-[10px] font-bold tracking-wider text-[#d9b26f]">
        <span>MF DEBUG</span>
        <span>{snap.qualityTier.toUpperCase()}</span>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
        <dt className="text-white/60">Phase</dt>
        <dd className="text-right font-semibold">
          {snap.phase}
          {snap.paused ? ' (PAUSED)' : ''}
        </dd>

        <dt className="text-white/60">Period</dt>
        <dd className="text-right">
          {snap.period} {snap.timeLabel} ({snap.transitionPct}%)
        </dd>

        <dt className="text-white/60">FPS / DC</dt>
        <dd className="text-right">
          {snap.fps} / {snap.drawCalls} ({Math.round(snap.triangles / 1000)}k)
        </dd>

        <dt className="text-white/60">Tick 1s</dt>
        <dd className="text-right">
          {snap.biteAccumS.toFixed(2)}s / {BALANCE.biteCheckIntervalS}s (
          {snap.effectiveChancePct.toFixed(1)}%)
        </dd>

        <dt className="text-white/60">Window</dt>
        <dd className="text-right">
          {snap.phase === 'BITING'
            ? `${snap.phaseElapsedS.toFixed(2)}s / ${snap.biteWindowS.toFixed(2)}s`
            : '—'}
        </dd>

        <dt className="text-white/60">RodBend</dt>
        <dd className="text-right">{snap.rodBend.toFixed(2)}</dd>

        <dt className="text-white/60">Catch</dt>
        <dd className="truncate text-right" title={snap.catchSummary}>
          {snap.catchSummary}
        </dd>
      </dl>

      <div className="mt-2 flex items-center gap-1.5">
        <button
          type="button"
          data-mf-debug-bite="true"
          disabled={snap.phase !== 'WAITING' || snap.paused}
          onClick={handleForceBite}
          className="flex-1 rounded-md bg-[#d9b26f] px-2 py-1 text-[10px] font-bold text-[#16394a] transition hover:bg-[#e3be7e] disabled:cursor-not-allowed disabled:opacity-40"
        >
          Bite Now
        </button>

        <button
          type="button"
          data-mf-debug-mute="true"
          onClick={handleToggleSound}
          className="rounded-md border border-white/25 bg-white/10 px-2 py-1 text-[10px] font-semibold text-white transition hover:bg-white/20"
        >
          {snap.soundEnabled ? 'Mute' : 'Unmute'}
        </button>
      </div>
    </aside>
  );
}
