import { describe, expect, it } from 'vitest';

import {
  DEFAULT_FLAPPY_ORBS_MAP,
  DEFAULT_FLAPPY_ORBS_SKIN,
  FLAPPY_ORBS_MAPS,
  FLAPPY_ORBS_PREFS_STORAGE_KEY,
  FLAPPY_ORBS_SKINS,
  isFlappyOrbsMapId,
  isFlappyOrbsSkinId,
  readFlappyOrbsPrefs,
  writeFlappyOrbsPrefs,
} from '@/lib/flappy-orbs/catalog';
import { WeightedShuffleDeck } from '@/lib/flappy-orbs/parallax-deck';
import {
  BASE_GAP_HEIGHT,
  BASE_SCROLL_SPEED,
  DIFFICULTY_RAMP_OBSTACLES,
  MAX_FLAP_DELTAS,
  MAX_GAP_DELTA_Y,
  MAX_SCROLL_SPEED,
  MAX_SEED,
  MIN_FLAP_INTERVAL_TICKS,
  MIN_GAP_HEIGHT,
  OBSTACLE_POOL_SIZE,
  OBSTACLE_SPAWN_TRIGGER_X,
  ORB_RADIUS,
  ORB_X,
  PLAYABLE_BOTTOM_Y,
  PLAYABLE_TOP_Y,
  SIM_TICK_HZ,
  computeObstacleGapHeight,
  computeScrollSpeed,
  createSimulationState,
  replayFlappyOrbsRun,
  resetSimulationState,
  stepSimulationTick,
  type MutableTickStepEvents,
} from '@/lib/flappy-orbs/simulation';

function makeEmptyEvents(): MutableTickStepEvents {
  return {
    flapped: false,
    passedObstacle: false,
    collectedStar: false,
    collided: false,
  };
}

describe('Flappy Orbs Catalog & Preferences', () => {
  it('exposes exactly 11 maps and 10 orb skins with strict type guards', () => {
    expect(FLAPPY_ORBS_MAPS).toHaveLength(11);
    expect(new Set(FLAPPY_ORBS_MAPS).size).toBe(11);
    expect(FLAPPY_ORBS_MAPS).toEqual([
      'city',
      'ocean',
      'beach',
      'forest',
      'mountain',
      'desert',
      'snowy_valley',
      'countryside',
      'meadow',
      'flower_field',
      'christmas',
    ]);

    expect(FLAPPY_ORBS_SKINS).toHaveLength(10);
    expect(new Set(FLAPPY_ORBS_SKINS).size).toBe(10);
    expect(FLAPPY_ORBS_SKINS).toEqual([
      'rainbow_prism',
      'magma_core',
      'aqua_droplet',
      'cosmic_void',
      'neon_pulse',
      'frost_crystal',
      'solar_flare',
      'emerald_spirit',
      'sakura_pearl',
      'holiday_ornament',
    ]);

    expect(isFlappyOrbsMapId('snowy_valley')).toBe(true);
    expect(isFlappyOrbsMapId('volcano')).toBe(false);
    expect(isFlappyOrbsMapId(null)).toBe(false);

    expect(isFlappyOrbsSkinId('rainbow_prism')).toBe(true);
    expect(isFlappyOrbsSkinId('laser_cat')).toBe(false);
    expect(isFlappyOrbsSkinId(42)).toBe(false);
  });

  it('reads and writes preferences safely while sanitizing malformed storage data', () => {
    const store = new Map<string, string>();
    const storageLike = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };

    expect(readFlappyOrbsPrefs(storageLike)).toEqual({
      mapId: DEFAULT_FLAPPY_ORBS_MAP,
      skinId: DEFAULT_FLAPPY_ORBS_SKIN,
      muted: false,
    });

    store.set(FLAPPY_ORBS_PREFS_STORAGE_KEY, '{"mapId":"invalid","skinId":123,"muted":"yes"}');
    expect(readFlappyOrbsPrefs(storageLike)).toEqual({
      mapId: DEFAULT_FLAPPY_ORBS_MAP,
      skinId: DEFAULT_FLAPPY_ORBS_SKIN,
      muted: false,
    });

    store.set(FLAPPY_ORBS_PREFS_STORAGE_KEY, '{not-json');
    expect(readFlappyOrbsPrefs(storageLike)).toEqual({
      mapId: DEFAULT_FLAPPY_ORBS_MAP,
      skinId: DEFAULT_FLAPPY_ORBS_SKIN,
      muted: false,
    });

    writeFlappyOrbsPrefs(
      { mapId: 'christmas', skinId: 'holiday_ornament', muted: true },
      storageLike,
    );
    expect(readFlappyOrbsPrefs(storageLike)).toEqual({
      mapId: 'christmas',
      skinId: 'holiday_ornament',
      muted: true,
    });
  });
});

describe('Flappy Orbs Deterministic 120Hz Simulation & Server Replay', () => {
  it('handles zero-flap tick-0 crash (flapDeltas: []) cleanly with bit-exact replay', () => {
    const seed = 42_1337;
    const state = createSimulationState(seed);
    const events = makeEmptyEvents();

    // Tick 0 applies the initial launch flap
    stepSimulationTick(state, true, events);
    expect(events.flapped).toBe(true);
    expect(events.collided).toBe(false);

    while (!state.collided && state.tick < 500) {
      stepSimulationTick(state, false, events);
    }

    expect(state.collided).toBe(true);
    expect(state.score).toBe(0);
    expect(state.obstaclesPassed).toBe(0);
    expect(state.starsCollected).toBe(0);
    expect(state.tick).toBeGreaterThan(80);
    expect(state.tick).toBeLessThan(200);

    const replayed = replayFlappyOrbsRun({
      seed,
      flapDeltas: [],
      finalTick: state.tick,
    });
    expect(replayed.valid).toBe(true);
    expect(replayed.endedByCollision).toBe(true);
    expect(replayed.crashTick).toBe(state.tick);
    expect(replayed.score).toBe(0);
    expect(replayed.obstaclesPassed).toBe(0);
    expect(replayed.starsCollected).toBe(0);
    expect(replayed.durationMs).toBe(Math.round((state.tick / SIM_TICK_HZ) * 1000));
  });

  it('enforces progressive speed/gap curves capped at 50 and ultrawide spawn geometry', () => {
    expect(OBSTACLE_SPAWN_TRIGGER_X).toBe(2000);
    expect(OBSTACLE_POOL_SIZE).toBeGreaterThanOrEqual(12);
    expect(DIFFICULTY_RAMP_OBSTACLES).toBe(50);

    expect(computeScrollSpeed(0)).toBe(BASE_SCROLL_SPEED);
    expect(computeScrollSpeed(50)).toBe(MAX_SCROLL_SPEED);
    expect(computeScrollSpeed(120)).toBe(MAX_SCROLL_SPEED);

    expect(computeObstacleGapHeight(0)).toBe(BASE_GAP_HEIGHT);
    expect(computeObstacleGapHeight(50)).toBe(MIN_GAP_HEIGHT);
    expect(computeObstacleGapHeight(120)).toBe(MIN_GAP_HEIGHT);
  });

  it('soft-clamps ceiling without dying and crashes immediately on ground contact', () => {
    const state = createSimulationState(999);
    const events = makeEmptyEvents();

    // Flap rapidly for 96 ticks (~0.80s) to hit and clamp cleanly against the top ceiling well before obstacle #0 arrives
    let reachedCeiling = false;
    stepSimulationTick(state, true, events);
    for (let i = 1; i <= 96; i += 1) {
      const shouldFlap = i % MIN_FLAP_INTERVAL_TICKS === 0;
      stepSimulationTick(state, shouldFlap, events);
      if (state.orbY === PLAYABLE_TOP_Y + ORB_RADIUS) {
        reachedCeiling = true;
      }
      if (state.collided) {
        break;
      }
    }

    expect(state.collided).toBe(false);
    expect(reachedCeiling).toBe(true);
    expect(state.orbY).toBeGreaterThanOrEqual(PLAYABLE_TOP_Y + ORB_RADIUS);

    // Stop flapping so the orb falls unimpeded into the floor before obstacle #0 reaches ORB_X (~2.06s)
    while (!state.collided && state.tick < 600) {
      stepSimulationTick(state, false, events);
    }
    expect(state.collided).toBe(true);
    expect(state.orbY + ORB_RADIUS).toBeGreaterThanOrEqual(PLAYABLE_BOTTOM_Y);
  });

  it('flies 55+ obstacles deterministically with a test-only bot, collects stars, and replays bit-exact', () => {
    const seed = 777_888;
    const state = createSimulationState(seed);
    const events = makeEmptyEvents();

    const flapDeltas: number[] = [];
    let lastFlapTick = 0;
    const observedGapCenters = new Map<number, number>();

    // Tick 0: launch flap
    stepSimulationTick(state, true, events);

    // Fly through >= 55 obstacles using a deterministic autopilot, then let the orb crash cleanly
    while (!state.collided && state.tick < 25_000) {
      for (const obs of state.obstacles) {
        if (obs.active && !observedGapCenters.has(obs.index)) {
          observedGapCenters.set(obs.index, obs.gapY);
        }
      }

      let wantFlap = false;
      if (state.obstaclesPassed < 55) {
        // Find nearest upcoming obstacle ahead of orb's left edge
        let nextObs = null;
        let minDist = Infinity;
        for (const obs of state.obstacles) {
          if (!obs.active) continue;
          const rightEdge = obs.x + obs.width;
          if (rightEdge >= ORB_X - ORB_RADIUS && obs.x < minDist) {
            minDist = obs.x;
            nextObs = obs;
          }
        }

        let targetY = nextObs ? nextObs.gapY : 280;
        // Aim toward an upcoming collectible star only when safely clear of pipe walls
        for (const star of state.stars) {
          if (!star.active || star.collected) continue;
          if (star.x >= ORB_X && star.x <= ORB_X + 115) {
            const insidePipeX =
              nextObs !== null &&
              star.x >= nextObs.x - 12 &&
              star.x <= nextObs.x + nextObs.width + 12;
            if (!insidePipeX) {
              targetY = star.y;
            } else if (nextObs && Math.abs(star.y - nextObs.gapY) <= nextObs.gapHeight * 0.25) {
              targetY = star.y;
            }
            break;
          }
        }

        // Flap when orb drops ~24 units below target so a 59-unit jump stays safely centered in the gap
        const flapThreshold = nextObs
          ? Math.min(targetY + 26, nextObs.gapBottom - ORB_RADIUS - 14)
          : targetY + 24;
        const maxSafeCeiling = nextObs ? nextObs.gapTop + ORB_RADIUS + 62 : 90;
        const canFlap = state.tick - lastFlapTick >= MIN_FLAP_INTERVAL_TICKS;
        if (canFlap && state.orbY > flapThreshold && state.orbY > maxSafeCeiling) {
          wantFlap = true;
        }
      }

      if (wantFlap) {
        flapDeltas.push(state.tick - lastFlapTick);
        lastFlapTick = state.tick;
      }

      stepSimulationTick(state, wantFlap, events);
    }

    expect(state.collided).toBe(true);
    expect(state.obstaclesPassed).toBeGreaterThanOrEqual(55);
    expect(state.starsCollected).toBeGreaterThanOrEqual(1);
    expect(state.score).toBe(state.obstaclesPassed + state.starsCollected);

    // Verify consecutive obstacle gap delta bound
    const indices = Array.from(observedGapCenters.keys()).sort((a, b) => a - b);
    for (let i = 1; i < indices.length; i += 1) {
      const prev = observedGapCenters.get(indices[i - 1]!)!;
      const curr = observedGapCenters.get(indices[i]!)!;
      expect(Math.abs(curr - prev)).toBeLessThanOrEqual(MAX_GAP_DELTA_Y + 0.0001);
    }

    // Replaying with the exact recorded inputs MUST produce bit-exact identical output
    const replay = replayFlappyOrbsRun({
      seed,
      flapDeltas,
      finalTick: state.tick,
    });
    expect(replay.valid).toBe(true);
    expect(replay.endedByCollision).toBe(true);
    expect(replay.crashTick).toBe(state.tick);
    expect(replay.obstaclesPassed).toBe(state.obstaclesPassed);
    expect(replay.starsCollected).toBe(state.starsCollected);
    expect(replay.score).toBe(state.score);

    // Resetting the same state buffer produces identical behavior without re-allocating pools
    const initialObstaclesRef = state.obstacles;
    resetSimulationState(state, seed);
    expect(state.obstacles).toBe(initialObstaclesRef);
    expect(state.tick).toBe(0);
    expect(state.score).toBe(0);
  });

  it('rejects forged, non-colliding, sub-debounce, or malformed replay payloads', () => {
    const seed = 123_456;
    const validZeroFlap = createSimulationState(seed);
    stepSimulationTick(validZeroFlap, true);
    while (!validZeroFlap.collided) {
      stepSimulationTick(validZeroFlap, false);
    }
    const crashTick = validZeroFlap.tick;

    // Non-colliding mid-air finalTick
    expect(replayFlappyOrbsRun({ seed, flapDeltas: [], finalTick: crashTick - 10 }).valid).toBe(
      false,
    );

    // Over-extended finalTick past collision
    expect(replayFlappyOrbsRun({ seed, flapDeltas: [], finalTick: crashTick + 5 }).valid).toBe(
      false,
    );

    // Sub-debounce flap delta (< MIN_FLAP_INTERVAL_TICKS)
    expect(
      replayFlappyOrbsRun({ seed, flapDeltas: [MIN_FLAP_INTERVAL_TICKS - 1], finalTick: crashTick })
        .valid,
    ).toBe(false);

    // Negative / non-integer flap delta
    expect(replayFlappyOrbsRun({ seed, flapDeltas: [-5], finalTick: crashTick }).valid).toBe(false);
    expect(replayFlappyOrbsRun({ seed, flapDeltas: [12.5], finalTick: crashTick }).valid).toBe(
      false,
    );

    // Exceeds MAX_FLAP_DELTAS
    const tooMany = new Array<number>(MAX_FLAP_DELTAS + 1).fill(MIN_FLAP_INTERVAL_TICKS);
    expect(replayFlappyOrbsRun({ seed, flapDeltas: tooMany, finalTick: crashTick }).valid).toBe(
      false,
    );

    // Invalid seeds
    expect(replayFlappyOrbsRun({ seed: 0, flapDeltas: [], finalTick: crashTick }).valid).toBe(
      false,
    );
    expect(
      replayFlappyOrbsRun({ seed: MAX_SEED + 1, flapDeltas: [], finalTick: crashTick }).valid,
    ).toBe(false);
  });
});

describe('WeightedShuffleDeck', () => {
  it('never repeats the same scenic cluster back-to-back across 200 draws', () => {
    const items = [
      { id: 'a', weight: 3 },
      { id: 'b', weight: 2 },
      { id: 'c', weight: 2 },
      { id: 'd', weight: 1 },
      { id: 'e', weight: 1 },
      { id: 'f', weight: 2 },
      { id: 'g', weight: 1 },
      { id: 'h', weight: 2 },
    ];
    const deck = new WeightedShuffleDeck(items, 98_765);
    let prev: string | null = null;
    const seen = new Set<string>();

    for (let i = 0; i < 200; i += 1) {
      const drawn = deck.next();
      expect(drawn.id).not.toBe(prev);
      seen.add(drawn.id);
      prev = drawn.id;
    }

    expect(seen.size).toBe(items.length);
  });
});
