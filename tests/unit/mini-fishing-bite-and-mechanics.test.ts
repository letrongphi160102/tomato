import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { FishingAudioManager } from '@/games/mini-fishing/audio/audioManager';
import { BALANCE } from '@/games/mini-fishing/config/balance';
import {
  computeBiteChancePerSecond,
  computeHookedRodBend,
  rollBiteWindowS,
  rollPlaceholderCatch,
} from '@/games/mini-fishing/core/bite';
import { parseMiniFishingDebugParams } from '@/games/mini-fishing/core/debugGate';
import { createSeededRng } from '@/games/mini-fishing/core/rng';
import {
  createInitialFishingState,
  isIdleHudVisible,
  isPullButtonVisible,
  resolveHudMode,
  stepFishingFrame,
  stepFishingState,
} from '@/games/mini-fishing/core/stateMachine';
import type { FishingCoreState, FishingEffect } from '@/games/mini-fishing/core/types';
import { ScreenWakeLockController } from '@/games/mini-fishing/core/wakeLock';
import { useFishingStore } from '@/games/mini-fishing/store/fishingStore';
import { PullButton } from '@/games/mini-fishing/ui/PullButton';

function advanceToWaiting(bait: 'trun_dat' | 'cam' | 'tep' | 'bap' = 'trun_dat'): FishingCoreState {
  let state = createInitialFishingState(bait);
  state = stepFishingState(state, { type: 'CAST' }).state;
  for (let i = 0; i < 6; i += 1) {
    state = stepFishingState(state, { type: 'TICK', dtS: 0.25 }).state;
  }
  expect(state.phase).toBe('WAITING');
  return state;
}

describe('Mini Fishing Stage 2 — Seeded RNG, Bite Probability & Full Fishing State Machine', () => {
  it('sinh chuỗi số ngẫu nhiên Mulberry32 tất định theo seed trong [0, 1) (GP-13)', () => {
    const rngA = createSeededRng(42);
    const rngB = createSeededRng(42);
    const rngOther = createSeededRng(99);

    const seqA = Array.from({ length: 20 }, () => rngA());
    const seqB = Array.from({ length: 20 }, () => rngB());
    const seqOther = Array.from({ length: 20 }, () => rngOther());

    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqOther);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('tính đúng xác suất cắn 0.5%/giây, tôn trọng debugBiteChance và không có pity timer (GP-11, GP-12)', () => {
    expect(
      computeBiteChancePerSecond({
        bait: 'trun_dat',
        period: 'day',
        locationId: 'ho_que',
      }),
    ).toBeCloseTo(BALANCE.baseBiteChance, 8);

    expect(
      computeBiteChancePerSecond({
        bait: 'trun_dat',
        period: 'day',
        locationId: 'ho_que',
        debugBiteChance: 0.5,
      }),
    ).toBe(0.5);

    expect(
      computeBiteChancePerSecond({
        bait: 'trun_dat',
        period: 'day',
        locationId: 'ho_que',
        debugBiteChance: 2.5,
      }),
    ).toBe(1);

    // GP-12: Even after 1,000 consecutive 1s checks with an unlucky RNG (always >= baseBiteChance),
    // there must be ZERO pity timer forcing a bite.
    let state = advanceToWaiting();
    const unluckyRng = () => 0.5;
    for (let sec = 0; sec < 1000; sec += 1) {
      for (let q = 0; q < 4; q += 1) {
        const res = stepFishingState(state, { type: 'TICK', dtS: 0.25 }, { rng: unluckyRng });
        state = res.state;
        expect(state.phase).toBe('WAITING');
      }
    }
    expect(state.phaseElapsedS).toBeCloseTo(1000, 4);

    // Empirical rate check across 10,000 1s checks with seeded RNG must stay centered near 0.5% (~50 bites)
    const rng = createSeededRng(20261231);
    let bites = 0;
    for (let i = 0; i < 10_000; i += 1) {
      const p = computeBiteChancePerSecond({
        bait: 'trun_dat',
        period: 'day',
        locationId: 'ho_que',
      });
      if (rng() < p) {
        bites += 1;
      }
    }
    expect(bites).toBeGreaterThanOrEqual(25);
    expect(bites).toBeLessThanOrEqual(85);
  });

  it('tích lũy tick kiểm tra 1 giây độc lập hoàn toàn với FPS: 60fps vs 15fps cho kết quả giống hệt (GP-10)', () => {
    const runAtFps = (fps: number, seconds: number) => {
      let state = advanceToWaiting();
      const rng = createSeededRng(1337);
      const dt = 1 / fps;
      const steps = fps * seconds;
      let biteAtStep = -1;

      for (let i = 0; i < steps; i += 1) {
        const res = stepFishingState(
          state,
          { type: 'TICK', dtS: dt },
          { rng, debugBiteChance: 0.2 },
        );
        state = res.state;
        if (state.phase === 'BITING') {
          biteAtStep = i + 1;
          break;
        }
      }

      return {
        phase: state.phase,
        biteSecond: biteAtStep / fps,
        biteWindowS: state.biteWindowS,
        activeCatch: state.activeCatch,
      };
    };

    const at60 = runAtFps(60, 30);
    const at15 = runAtFps(15, 30);

    expect(at60.phase).toBe('BITING');
    expect(at15.phase).toBe('BITING');
    expect(at60.biteSecond).toBeCloseTo(at15.biteSecond, 5);
    expect(at60.biteWindowS).toBeCloseTo(at15.biteWindowS, 8);
    expect(at60.activeCatch).toEqual(at15.activeCatch);
  });

  it('sinh cửa sổ cắn đều trong [4, 6] giây và cá tạm nặng làm cần cong mạnh hơn (B12)', () => {
    const rng = createSeededRng(7);
    for (let i = 0; i < 100; i += 1) {
      const w = rollBiteWindowS(rng);
      expect(w).toBeGreaterThanOrEqual(BALANCE.biteWindowS[0]);
      expect(w).toBeLessThanOrEqual(BALANCE.biteWindowS[1]);
    }

    const lightCatch = rollPlaceholderCatch(() => 0.05);
    const heavyCatch = rollPlaceholderCatch(() => 0.98);
    expect(heavyCatch.weightG).toBeGreaterThan(lightCatch.weightG);
    expect(computeHookedRodBend(heavyCatch.weightNorm)).toBeGreaterThan(
      computeHookedRodBend(lightCatch.weightNorm),
    );
    expect(computeHookedRodBend(0)).toBeGreaterThanOrEqual(0.4);
    expect(computeHookedRodBend(1)).toBeLessThanOrEqual(0.9);
  });

  it('chạy đủ vòng đời WAITING -> BITING -> HOOKED (4.5s) -> SHOWING (3s, có catchId) -> IDLE và chống bấm lặp (GP-03)', () => {
    let state = advanceToWaiting('tep');
    const rng = createSeededRng(100);

    // Force deterministic bite on first 1s check using debugBiteChance = 1
    let biteEffects: readonly FishingEffect[] = [];
    for (let q = 0; q < 4; q += 1) {
      const step = stepFishingState(
        state,
        { type: 'TICK', dtS: 0.25 },
        { rng, debugBiteChance: 1 },
      );
      state = step.state;
      biteEffects = step.effects;
    }
    expect(state.phase).toBe('BITING');
    expect(state.biteWindowS).toBeGreaterThanOrEqual(4);
    expect(state.biteWindowS).toBeLessThanOrEqual(6);
    expect(state.activeCatch).not.toBeNull();
    expect(biteEffects.some((e) => e.type === 'bite_started')).toBe(true);
    // GP-01 / GP-02: Pull button stays visible identically in WAITING & BITING
    expect(isPullButtonVisible(state.phase)).toBe(true);
    expect(isIdleHudVisible(state.phase)).toBe(false);

    // PULL inside bite window -> HOOKED
    const hookStep = stepFishingState(state, { type: 'PULL' });
    state = hookStep.state;
    expect(state.phase).toBe('HOOKED');
    expect(hookStep.effects.some((e) => e.type === 'fish_hooked')).toBe(true);
    expect(isPullButtonVisible(state.phase)).toBe(false);

    // GP-03: Repeated PULL & CAST while HOOKED are ignored
    expect(stepFishingState(state, { type: 'PULL' }).state).toBe(state);
    expect(stepFishingState(state, { type: 'CAST' }).state).toBe(state);

    // Advance `BALANCE.timingS.reel` (4.5s) -> SHOWING with idempotent catchId emitted once
    const reelTicks = Math.round(BALANCE.timingS.reel / 0.25);
    let surfacedCount = 0;
    let surfacedCatchId: string | null = null;
    for (let i = 0; i < reelTicks; i += 1) {
      const step = stepFishingState(
        state,
        { type: 'TICK', dtS: 0.25 },
        { createCatchId: () => 'catch-uuid-001' },
      );
      state = step.state;
      for (const eff of step.effects) {
        if (eff.type === 'fish_surfaced') {
          surfacedCount += 1;
          surfacedCatchId = eff.catchId;
        }
      }
    }
    expect(state.phase).toBe('SHOWING');
    expect(surfacedCount).toBe(1);
    expect(surfacedCatchId).toBe('catch-uuid-001');
    expect(state.catchId).toBe('catch-uuid-001');

    // GP-03: Repeated PULL while SHOWING is ignored
    expect(stepFishingState(state, { type: 'PULL' }).state).toBe(state);

    // Advance 3.0s -> IDLE
    let completed = false;
    for (let i = 0; i < 12; i += 1) {
      const step = stepFishingState(state, { type: 'TICK', dtS: 0.25 });
      state = step.state;
      if (step.effects.some((e) => e.type === 'show_completed')) {
        completed = true;
      }
    }
    expect(state.phase).toBe('IDLE');
    expect(completed).toBe(true);
    expect(state.activeCatch).toBeNull();
    expect(state.catchId).toBeNull();
    expect(state.selectedBait).toBe('tep');
  });

  it('ưu tiên input PULL trước timer hết giờ cửa sổ cắn trong cùng một frame (GP-04)', () => {
    let state = advanceToWaiting();
    // Deterministic 4.0s bite window (rng returns 0)
    const fixedZeroRng = () => 0;
    for (let q = 0; q < 4; q += 1) {
      state = stepFishingState(
        state,
        { type: 'TICK', dtS: 0.25 },
        { rng: fixedZeroRng, debugBiteChance: 1 },
      ).state;
    }
    expect(state.phase).toBe('BITING');
    expect(state.biteWindowS).toBe(BALANCE.biteWindowS[0]);

    // Advance to 3.95s (0.05s left in the 4.0s window)
    for (let i = 0; i < 15; i += 1) {
      state = stepFishingState(state, { type: 'TICK', dtS: 0.25 }).state;
    }
    state = stepFishingState(state, { type: 'TICK', dtS: 0.2 }).state;
    expect(state.phase).toBe('BITING');
    expect(state.phaseElapsedS).toBeCloseTo(3.95, 5);

    // Same frame receives both PULL and dt = 0.1s (which would otherwise expire 3.95 + 0.1 >= 4.0).
    // GP-04 mandates PULL wins!
    const sameFrame = stepFishingFrame(state, [{ type: 'PULL' }], 0.1);
    expect(sameFrame.state.phase).toBe('HOOKED');
    expect(sameFrame.effects.some((e) => e.type === 'fish_hooked')).toBe(true);
    expect(sameFrame.effects.some((e) => e.type === 'fish_escaped')).toBe(false);
  });

  it('hết cửa sổ cắn thì cá thoát về WAITING, bật nảy phao 0.5s, giữ nguyên mồi và tiếp tục chờ (Q5)', () => {
    let state = advanceToWaiting('bap');
    const fixedZeroRng = () => 0;
    for (let q = 0; q < 4; q += 1) {
      state = stepFishingState(
        state,
        { type: 'TICK', dtS: 0.25 },
        { rng: fixedZeroRng, debugBiteChance: 1 },
      ).state;
    }
    expect(state.phase).toBe('BITING');
    expect(state.biteWindowS).toBe(4);

    // Let 4.0s pass with no PULL -> fish escapes back to WAITING
    let escaped = false;
    for (let i = 0; i < 16; i += 1) {
      const step = stepFishingState(state, { type: 'TICK', dtS: 0.25 });
      state = step.state;
      if (step.effects.some((e) => e.type === 'fish_escaped')) {
        escaped = true;
      }
    }

    expect(escaped).toBe(true);
    expect(state.phase).toBe('WAITING');
    expect(state.activeCatch).toBeNull();
    expect(state.biteWindowS).toBe(0);
    expect(state.biteCheckAccumS).toBe(0);
    expect(state.escapeBounceElapsedS).toBe(0);
    expect(state.selectedBait).toBe('bap'); // Q5: bait is NOT lost

    // Escape bounce animates for 0.5s then clears to null
    state = stepFishingState(state, { type: 'TICK', dtS: 0.25 }, { rng: () => 0.9 }).state;
    expect(state.escapeBounceElapsedS).toBeCloseTo(0.25, 5);
    state = stepFishingState(state, { type: 'TICK', dtS: 0.25 }, { rng: () => 0.9 }).state;
    expect(state.escapeBounceElapsedS).toBeNull();
  });

  it('đóng băng hoàn toàn cửa sổ cắn khi SET_PAUSED=true (B1) và chặn DEBUG_FORCE_BITE khi production (B9)', () => {
    let state = advanceToWaiting();

    // B9: DEBUG_FORCE_BITE must be strictly ignored when allowDebugActions is false/omitted
    const blockedDebug = stepFishingState(state, { type: 'DEBUG_FORCE_BITE' });
    expect(blockedDebug.state).toBe(state);
    expect(blockedDebug.effects).toEqual([]);

    // Allowed in dev/preview when allowDebugActions=true
    const forced = stepFishingState(
      state,
      { type: 'DEBUG_FORCE_BITE' },
      { allowDebugActions: true, rng: createSeededRng(5) },
    );
    state = forced.state;
    expect(state.phase).toBe('BITING');

    // Pause mid-bite and simulate 20 seconds passing -> window must remain completely frozen (B1)
    state = stepFishingState(state, { type: 'SET_PAUSED', paused: true }).state;
    const elapsedBeforePause = state.phaseElapsedS;
    for (let i = 0; i < 80; i += 1) {
      state = stepFishingState(state, { type: 'TICK', dtS: 0.25 }).state;
    }
    expect(state.phase).toBe('BITING');
    expect(state.phaseElapsedS).toBe(elapsedBeforePause);

    // PULL while paused must also be ignored
    expect(stepFishingState(state, { type: 'PULL' }).state).toBe(state);

    // Resume -> PULL succeeds immediately
    state = stepFishingState(state, { type: 'SET_PAUSED', paused: false }).state;
    const resumedPull = stepFishingState(state, { type: 'PULL' });
    expect(resumedPull.state.phase).toBe('HOOKED');
  });

  it('store khóa cứng debug overrides khi allowDebug=false và kích đủ chuỗi hiệu ứng ở dev/preview (B9)', () => {
    const store = useFishingStore.getState();
    store.reset();

    // Production gate: parseMiniFishingDebugParams(..., false) + configureDebug({ allowDebug: false })
    const prodOverrides = parseMiniFishingDebugParams(
      '?mf_bite=1&mf_seed=42&mf_species=ca_chep&mf_debug=1',
      false,
    );
    store.configureDebug({
      allowDebug: false,
      biteChance: prodOverrides.biteChance,
      seed: prodOverrides.seed,
      speciesId: prodOverrides.speciesId,
    });

    store.cast();
    for (let i = 0; i < 6; i += 1) {
      store.tick(0.25);
    }
    expect(useFishingStore.getState().phase).toBe('WAITING');

    // debugForceBite must be a strict no-op when allowDebug=false
    expect(store.debugForceBite()).toEqual([]);
    expect(useFishingStore.getState().phase).toBe('WAITING');

    // Now enable dev/preview debug and verify full effect listener stream
    const observedEffects: string[] = [];
    store.reset();
    store.configureDebug({
      allowDebug: true,
      biteChance: 1,
      seed: 42,
      speciesId: 'ca_chep',
    });
    store.setEffectListener((effects) => {
      for (const eff of effects) {
        observedEffects.push(eff.type);
      }
    });

    store.cast();
    for (let i = 0; i < 6; i += 1) {
      store.tick(0.25);
    }
    // 1 second of waiting with biteChance=1 triggers bite
    for (let i = 0; i < 4; i += 1) {
      store.tick(0.25);
    }
    expect(useFishingStore.getState().phase).toBe('BITING');
    expect(useFishingStore.getState().runtime.core.activeCatch?.speciesId).toBe('ca_chep');

    store.pull();
    expect(useFishingStore.getState().phase).toBe('HOOKED');

    // 4.5s reel + 3.0s show
    const totalTicks = Math.round((BALANCE.timingS.reel + BALANCE.timingS.show) / 0.25);
    for (let i = 0; i < totalTicks; i += 1) {
      store.tick(0.25);
    }
    expect(useFishingStore.getState().phase).toBe('IDLE');
    expect(observedEffects).toEqual([
      'cast_started',
      'float_landed',
      'bite_started',
      'fish_hooked',
      'fish_surfaced',
      'show_completed',
    ]);

    store.setEffectListener(null);
    store.reset();
  });

  it('AudioManager và ScreenWakeLockController bỏ qua êm khi môi trường không hỗ trợ Web Audio / Wake Lock (B2, C1)', () => {
    const audio = new FishingAudioManager();
    const wakeLock = new ScreenWakeLockController();

    expect(() => {
      audio.unlock();
      audio.playSfx('bite');
      audio.handleEffects([
        { type: 'cast_started' },
        { type: 'float_landed' },
        { type: 'fish_escaped' },
      ]);
      audio.setPaused(true);
      audio.setEnabled(false);
      audio.setPeriod('day', 3);
      audio.dispose();
    }).not.toThrow();

    expect(() => {
      wakeLock.handleEffects([{ type: 'cast_started' }]);
      wakeLock.handleVisibilityChange(false);
      wakeLock.handleVisibilityChange(true);
      wakeLock.handleEffects([{ type: 'show_completed' }]);
      wakeLock.dispose();
    }).not.toThrow();
  });

  it('HUD và nút KÉO CẦN bất biến 100% giữa WAITING và BITING (0 re-render selector), không có popup kết quả ở HOOKED/SHOWING (R2, R3, R4, GP-02)', () => {
    // 1. Pure HUD mode selector collapses WAITING and BITING to the exact same scalar `'pull'`
    expect(resolveHudMode('IDLE')).toBe('idle');
    expect(resolveHudMode('CASTING')).toBe('none');
    expect(resolveHudMode('WAITING')).toBe('pull');
    expect(resolveHudMode('BITING')).toBe('pull');
    expect(resolveHudMode('HOOKED')).toBe('none');
    expect(resolveHudMode('SHOWING')).toBe('none');
    expect(resolveHudMode('RETRIEVING')).toBe('none');

    // 2. Verify StageOneHud subscribes strictly to `resolveHudMode(state.phase)` and never branches on BITING
    const hudSource = readFileSync(
      join(process.cwd(), 'src/games/mini-fishing/ui/StageOneHud.tsx'),
      'utf8',
    );
    expect(hudSource).toContain('useFishingStore((state) => resolveHudMode(state.phase))');
    expect(hudSource).not.toContain('navigator.vibrate');

    // 3. Verify PullButton renders a clean accessible <button> with zero phase-dependent props (TK-32, GP-02)
    const pullHtml = renderToStaticMarkup(
      React.createElement(PullButton, { label: 'KÉO CẦN', onPull: () => undefined }),
    );
    expect(pullHtml).toContain('<button');
    expect(pullHtml).toContain('type="button"');
    expect(pullHtml).toContain('data-mf-action="pull"');
    expect(pullHtml).toContain('KÉO CẦN');

    // 4. Verify live store transitions WAITING -> BITING -> WAITING emit ZERO hudMode changes
    const store = useFishingStore.getState();
    store.reset();
    store.configureDebug({ allowDebug: true, biteChance: 0, seed: 42, speciesId: null });

    const modeTransitions: string[] = [];
    let lastMode = resolveHudMode(useFishingStore.getState().phase);
    const unsub = useFishingStore.subscribe((next) => {
      const nextMode = resolveHudMode(next.phase);
      if (nextMode !== lastMode) {
        modeTransitions.push(`${lastMode}->${nextMode}`);
        lastMode = nextMode;
      }
    });

    store.cast(); // idle -> none
    for (let i = 0; i < 6; i += 1) {
      store.tick(0.25); // none -> pull (WAITING)
    }
    expect(useFishingStore.getState().phase).toBe('WAITING');

    const countBeforeBite = modeTransitions.length;
    store.debugForceBite(); // WAITING -> BITING: MUST emit 0 hudMode changes!
    expect(useFishingStore.getState().phase).toBe('BITING');
    expect(modeTransitions.length).toBe(countBeforeBite);

    // Let fish escape back to WAITING -> STILL 0 hudMode changes!
    for (let i = 0; i < 28; i += 1) {
      store.tick(0.25);
    }
    expect(useFishingStore.getState().phase).toBe('WAITING');
    expect(modeTransitions.length).toBe(countBeforeBite);

    // Bite again -> pull -> HOOKED -> SHOWING -> IDLE
    store.debugForceBite();
    store.pull(); // pull -> none (HOOKED)
    const reelTicks = Math.round(BALANCE.timingS.reel / 0.25);
    for (let i = 0; i < reelTicks; i += 1) {
      store.tick(0.25); // HOOKED -> SHOWING (still none, R4)
    }
    expect(useFishingStore.getState().phase).toBe('SHOWING');
    const showTicks = Math.round(BALANCE.timingS.show / 0.25);
    for (let i = 0; i < showTicks; i += 1) {
      store.tick(0.25); // SHOWING -> IDLE (none -> idle)
    }
    expect(useFishingStore.getState().phase).toBe('IDLE');
    expect(modeTransitions).toEqual(['idle->none', 'none->pull', 'pull->none', 'none->idle']);

    unsub();
    store.reset();
  });
});
