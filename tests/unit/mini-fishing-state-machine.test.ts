import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { BALANCE } from '@/games/mini-fishing/config/balance';
import { downgradeQualityTier, QUALITY_PRESETS } from '@/games/mini-fishing/config/quality';
import {
  CAMERA_LAYOUT,
  computeCameraRigConfig,
  computeHorizonScreenYPercent,
  computeRodCameraAnchors,
  projectWorldPointToScreenPercent,
} from '@/games/mini-fishing/core/cameraProjection';
import {
  clampFrameDeltaS,
  createInitialFishingState,
  getPhaseProgress,
  isIdleHudVisible,
  isPullButtonVisible,
  stepFishingState,
} from '@/games/mini-fishing/core/stateMachine';
import { sampleWaterWaveHeight, sampleWaterWaveTilt } from '@/games/mini-fishing/core/waterWaves';
import { evaluateRodBlankPoint } from '@/games/mini-fishing/scene/procedural/rodGeometry';
import { useFishingStore } from '@/games/mini-fishing/store/fishingStore';

describe('Mini Fishing Stage 1 — Pure State Machine, Camera Projection, Rod Bend & Quality', () => {
  it('chạy đúng vòng đời IDLE -> CASTING (1.5s) -> WAITING -> RETRIEVING (1.2s) -> IDLE', () => {
    let state = createInitialFishingState();
    expect(state.phase).toBe('IDLE');
    expect(isIdleHudVisible(state.phase)).toBe(true);
    expect(isPullButtonVisible(state.phase)).toBe(false);

    // 1. IDLE -> CASTING
    const castStep = stepFishingState(state, { type: 'CAST' });
    state = castStep.state;
    expect(state.phase).toBe('CASTING');
    expect(castStep.effects).toEqual([{ type: 'cast_started' }]);
    expect(isIdleHudVisible(state.phase)).toBe(false);
    expect(isPullButtonVisible(state.phase)).toBe(false);

    // Duplicate CAST and premature PULL during CASTING must be ignored (GP-03).
    expect(stepFishingState(state, { type: 'CAST' }).state).toBe(state);
    expect(stepFishingState(state, { type: 'PULL' }).state).toBe(state);

    // Advance in 0.25s steps up to 1.5s -> WAITING
    for (let i = 0; i < 5; i += 1) {
      const tick = stepFishingState(state, { type: 'TICK', dtS: 0.25 });
      state = tick.state;
      expect(state.phase).toBe('CASTING');
      expect(tick.effects).toEqual([]);
    }
    expect(getPhaseProgress(state)).toBeCloseTo(1.25 / BALANCE.timingS.cast, 5);

    const landTick = stepFishingState(state, { type: 'TICK', dtS: 0.25 });
    state = landTick.state;
    expect(state.phase).toBe('WAITING');
    expect(state.phaseElapsedS).toBe(0);
    expect(landTick.effects).toEqual([{ type: 'float_landed' }]);
    expect(isPullButtonVisible(state.phase)).toBe(true);
    expect(isIdleHudVisible(state.phase)).toBe(false);

    // 2. WAITING -> RETRIEVING on PULL
    const pullStep = stepFishingState(state, { type: 'PULL' });
    state = pullStep.state;
    expect(state.phase).toBe('RETRIEVING');
    expect(pullStep.effects).toEqual([{ type: 'retrieve_started' }]);
    expect(isPullButtonVisible(state.phase)).toBe(false);

    // Duplicate PULL while RETRIEVING is ignored (GP-03).
    expect(stepFishingState(state, { type: 'PULL' }).state).toBe(state);

    // Advance 1.2s -> IDLE
    for (let i = 0; i < 5; i += 1) {
      const tick = stepFishingState(state, { type: 'TICK', dtS: 0.2 });
      state = tick.state;
      expect(state.phase).toBe('RETRIEVING');
    }
    const doneTick = stepFishingState(state, { type: 'TICK', dtS: 0.2 });
    state = doneTick.state;
    expect(state.phase).toBe('IDLE');
    expect(doneTick.effects).toEqual([{ type: 'retrieve_completed' }]);
    expect(isIdleHudVisible(state.phase)).toBe(true);
  });

  it('giới hạn delta mỗi frame <= 0.25s khi lag dài, tạm dừng không tích lũy thời gian và chỉ đổi mồi ở IDLE', () => {
    expect(clampFrameDeltaS(5)).toBe(0.25);
    expect(clampFrameDeltaS(-1)).toBe(0);
    expect(clampFrameDeltaS(Number.NaN)).toBe(0);

    let state = createInitialFishingState('trun_dat');
    state = stepFishingState(state, { type: 'SELECT_BAIT', bait: 'bap' }).state;
    expect(state.selectedBait).toBe('bap');

    // Start casting, then simulate a 10s lag spike: must clamp to 0.25s (stays in CASTING).
    state = stepFishingState(state, { type: 'CAST' }).state;
    state = stepFishingState(state, { type: 'TICK', dtS: 10 }).state;
    expect(state.phase).toBe('CASTING');
    expect(state.phaseElapsedS).toBe(0.25);

    // Bait change outside IDLE is ignored (GP-30).
    expect(stepFishingState(state, { type: 'SELECT_BAIT', bait: 'tep' }).state.selectedBait).toBe(
      'bap',
    );

    // Pausing freezes elapsed time and blocks input.
    state = stepFishingState(state, { type: 'SET_PAUSED', paused: true }).state;
    state = stepFishingState(state, { type: 'TICK', dtS: 0.2 }).state;
    expect(state.phaseElapsedS).toBe(0.25);
  });

  it('đạt mục tiêu chiếu màn hình AV-01..AV-05 với cần câu & máy câu trên cả 390x844, 360x800 và 1440x900', () => {
    const viewports = [
      { name: '390x844', w: 390, h: 844 },
      { name: '360x800', w: 360, h: 800 },
      { name: '1440x900', w: 1440, h: 900 },
    ] as const;

    for (const vp of viewports) {
      const cam = computeCameraRigConfig(vp.w, vp.h);

      // AV-01: Horizon & far shoreline sit between 33% and 42% from the top edge.
      const horizonY = computeHorizonScreenYPercent(cam);
      const farShore = projectWorldPointToScreenPercent(CAMERA_LAYOUT.farShoreWorld, cam);
      expect(horizonY, `${vp.name} horizonY`).toBeGreaterThanOrEqual(33);
      expect(horizonY, `${vp.name} horizonY`).toBeLessThanOrEqual(42);
      expect(farShore.yPercent, `${vp.name} farShoreY`).toBeGreaterThanOrEqual(33);
      expect(farShore.yPercent, `${vp.name} farShoreY`).toBeLessThanOrEqual(42);

      // AV-02: Float sits between 58% and 68% from top, horizontally centered (~50%).
      const floatScreen = projectWorldPointToScreenPercent(CAMERA_LAYOUT.floatTargetWorld, cam);
      expect(floatScreen.yPercent, `${vp.name} floatY`).toBeGreaterThanOrEqual(58);
      expect(floatScreen.yPercent, `${vp.name} floatY`).toBeLessThanOrEqual(68);
      expect(floatScreen.xPercent, `${vp.name} floatX`).toBeGreaterThanOrEqual(48);
      expect(floatScreen.xPercent, `${vp.name} floatX`).toBeLessThanOrEqual(52);

      // AV-03 & AV-05: Rod butt enters cleanly from bottom-right, reel sits in lower-right quadrant,
      // and rod tip reaches diagonally forward-left toward upper center (collinear rest axis).
      const anchors = computeRodCameraAnchors(cam);
      expect(anchors.rodButtAnchor.x, `${vp.name} butt right of reel`).toBeGreaterThan(
        anchors.reelMount.x,
      );
      expect(anchors.rodButtAnchor.y, `${vp.name} butt lower than reel`).toBeLessThan(
        anchors.reelMount.y,
      );
      expect(anchors.rodTipRest.x, `${vp.name} rodTip left of reel`).toBeLessThan(
        anchors.reelMount.x,
      );
      expect(anchors.rodTipRest.y, `${vp.name} rodTip higher than reel`).toBeGreaterThan(
        anchors.reelMount.y,
      );
      expect(anchors.rodTipRest.z, `${vp.name} rodTip forward of reel`).toBeLessThan(
        anchors.reelMount.z,
      );
    }
  });

  it('uốn cong cần phi tuyến càng gần ngọn càng cong, sóng nước dịu và hạ mức đồ họa tôn trọng trạng thái BITING (TK-21)', () => {
    const mid = new THREE.Vector3();
    const tip = new THREE.Vector3();
    evaluateRodBlankPoint(0.5, 1.5, 0.8, mid);
    evaluateRodBlankPoint(1.0, 1.5, 0.8, tip);

    // Nonlinear s^2.3 bend: tip deflects more than 4x as much as midpoint
    expect(Math.abs(tip.z)).toBeGreaterThan(Math.abs(mid.z) * 4);
    expect(tip.z).toBeLessThan(0);

    // Calm water surface wave stays within +/- 2.5 cm
    for (let t = 0; t < 10; t += 0.7) {
      const h = sampleWaterWaveHeight(0, -4, t);
      const tilt = sampleWaterWaveTilt(0, -4, t);
      expect(Math.abs(h)).toBeLessThanOrEqual(0.025);
      expect(Math.abs(tilt.tiltX)).toBeLessThanOrEqual(0.18);
      expect(Math.abs(tilt.tiltZ)).toBeLessThanOrEqual(0.18);
    }

    // Quality tier presets & safe auto-downgrade (TK-21)
    expect(QUALITY_PRESETS.high.reflectionMode).toBe('planar');
    expect(QUALITY_PRESETS.medium.reflectionMode).toBe('baked');
    expect(QUALITY_PRESETS.low.reflectionMode).toBe('gradient');
    expect(downgradeQualityTier('high')).toBe('medium');
    expect(downgradeQualityTier('medium')).toBe('low');
    expect(downgradeQualityTier('low')).toBe('low');

    const store = useFishingStore.getState();
    store.reset();
    store.setQualityTier('high', false);
    store.downgradeQualityForPerformance();
    expect(useFishingStore.getState().qualityTier).toBe('medium');

    // Never auto-downgrade when explicitly locked
    store.setQualityTier('high', true);
    store.downgradeQualityForPerformance();
    expect(useFishingStore.getState().qualityTier).toBe('high');

    // Never auto-downgrade during BITING (TK-21)
    store.setQualityTier('high', false);
    useFishingStore.getState().runtime.core = {
      ...useFishingStore.getState().runtime.core,
      phase: 'BITING',
    };
    store.downgradeQualityForPerformance();
    expect(useFishingStore.getState().qualityTier).toBe('high');
    store.reset();
  });
});
