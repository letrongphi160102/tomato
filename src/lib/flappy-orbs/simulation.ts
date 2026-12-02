/**
 * Pure IEEE-754 elementary-arithmetic deterministic 120Hz physics & replay engine for Flappy Orbs.
 * Shared verbatim between the browser PixiJS loop and the Node.js server verification endpoint.
 * Zero allocations inside `stepSimulationTick`, zero transcendental math in physics/collision.
 */

export const WORLD_HEIGHT = 640;
export const GROUND_HEIGHT = 76;
export const PLAYABLE_TOP_Y = 0;
export const PLAYABLE_BOTTOM_Y = WORLD_HEIGHT - GROUND_HEIGHT; // 564

export const ORB_X = 160;
export const ORB_START_Y = 282;
export const ORB_RADIUS = 16;
export const STAR_RADIUS = 16;

export const SIM_TICK_HZ = 120;
export const FIXED_DT = 1 / SIM_TICK_HZ;

export const GRAVITY = 1320;
export const FLAP_VELOCITY = -395;
export const MAX_FALL_VELOCITY = 540;

export const OBSTACLE_WIDTH = 66;
export const OBSTACLE_SPACING = 268;
export const FIRST_OBSTACLE_X = 540;
export const OBSTACLE_SPAWN_TRIGGER_X = 2000;
export const OBSTACLE_DESPAWN_X = -120;
export const OBSTACLE_POOL_SIZE = 12;

export const BASE_SCROLL_SPEED = 175;
export const MAX_SCROLL_SPEED = 245;
export const BASE_GAP_HEIGHT = 164;
export const MIN_GAP_HEIGHT = 132;
export const DIFFICULTY_RAMP_OBSTACLES = 50;

export const GAP_MARGIN_Y = 92;
export const MAX_GAP_DELTA_Y = 165;

export const STAR_SPAWN_CHANCE = 0.35;
export const STAR_IN_GAP_CHANCE = 0.6;
export const STAR_IN_GAP_OFFSET_RATIO = 0.24;
export const STAR_MID_SPAN_MARGIN_Y = 115;
export const STAR_MID_SPAN_DELTA_Y = 140;

export const MIN_FLAP_INTERVAL_TICKS = 6;
export const INPUT_BUFFER_TICKS = 8;
export const MAX_FLAP_DELTAS = 15_000;
export const MAX_SIM_TICKS = 360_000;
export const MAX_SEED = 2_147_483_647;

const ORB_RADIUS_SQ = ORB_RADIUS * ORB_RADIUS;
const STAR_COLLECT_DIST_SQ = (ORB_RADIUS + STAR_RADIUS) * (ORB_RADIUS + STAR_RADIUS);

export interface ObstacleSlot {
  active: boolean;
  index: number;
  x: number;
  width: number;
  gapY: number;
  gapHeight: number;
  gapTop: number;
  gapBottom: number;
  passed: boolean;
}

export interface StarSlot {
  active: boolean;
  obstacleIndex: number;
  x: number;
  y: number;
  collected: boolean;
}

export interface MutableTickStepEvents {
  flapped: boolean;
  passedObstacle: boolean;
  collectedStar: boolean;
  collided: boolean;
}

export type TickStepEvents = Readonly<MutableTickStepEvents>;

export interface FlappyOrbsSimulationState {
  seed: number;
  prngState: number;
  tick: number;
  orbY: number;
  prevOrbY: number;
  orbVy: number;
  obstaclesPassed: number;
  starsCollected: number;
  score: number;
  distanceTraveled: number;
  collided: boolean;
  nextObstacleIndex: number;
  lastGapY: number;
  rightmostObstacleX: number;
  readonly obstacles: ObstacleSlot[];
  readonly stars: StarSlot[];
}

export interface ReplayRunInput {
  readonly seed: number;
  readonly flapDeltas: readonly number[];
  readonly finalTick: number;
}

export interface ReplayRunResult {
  readonly valid: boolean;
  readonly reason?: string;
  readonly obstaclesPassed: number;
  readonly starsCollected: number;
  readonly score: number;
  readonly crashTick: number;
  readonly durationMs: number;
  readonly endedByCollision: boolean;
}

export function computeScrollSpeed(obstaclesPassed: number): number {
  const clamped =
    obstaclesPassed <= 0
      ? 0
      : obstaclesPassed >= DIFFICULTY_RAMP_OBSTACLES
        ? DIFFICULTY_RAMP_OBSTACLES
        : obstaclesPassed;
  const t = clamped / DIFFICULTY_RAMP_OBSTACLES;
  return BASE_SCROLL_SPEED + (MAX_SCROLL_SPEED - BASE_SCROLL_SPEED) * t;
}

export function computeObstacleGapHeight(obstacleIndex: number): number {
  const clamped =
    obstacleIndex <= 0
      ? 0
      : obstacleIndex >= DIFFICULTY_RAMP_OBSTACLES
        ? DIFFICULTY_RAMP_OBSTACLES
        : obstacleIndex;
  const t = clamped / DIFFICULTY_RAMP_OBSTACLES;
  return BASE_GAP_HEIGHT - (BASE_GAP_HEIGHT - MIN_GAP_HEIGHT) * t;
}

function nextPrngFloat(state: FlappyOrbsSimulationState): number {
  let t = (state.prngState = (state.prngState + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function findInactiveObstacleSlot(obstacles: ObstacleSlot[]): ObstacleSlot | null {
  for (let i = 0; i < obstacles.length; i += 1) {
    const slot = obstacles[i]!;
    if (!slot.active) {
      return slot;
    }
  }
  return null;
}

function findInactiveStarSlot(stars: StarSlot[]): StarSlot | null {
  for (let i = 0; i < stars.length; i += 1) {
    const slot = stars[i]!;
    if (!slot.active) {
      return slot;
    }
  }
  return null;
}

function spawnNextObstacle(state: FlappyOrbsSimulationState, spawnX: number): void {
  const obsSlot = findInactiveObstacleSlot(state.obstacles);
  if (!obsSlot) {
    return;
  }

  const index = state.nextObstacleIndex;
  state.nextObstacleIndex = index + 1;

  const gapHeight = computeObstacleGapHeight(index);
  const halfGap = gapHeight * 0.5;
  const minGapY = GAP_MARGIN_Y + halfGap;
  const maxGapY = PLAYABLE_BOTTOM_Y - GAP_MARGIN_Y - halfGap;

  let rangeMin = minGapY;
  let rangeMax = maxGapY;
  if (index > 0) {
    const prevMin = state.lastGapY - MAX_GAP_DELTA_Y;
    const prevMax = state.lastGapY + MAX_GAP_DELTA_Y;
    if (prevMin > rangeMin) {
      rangeMin = prevMin;
    }
    if (prevMax < rangeMax) {
      rangeMax = prevMax;
    }
    if (rangeMin > rangeMax) {
      rangeMin = minGapY;
      rangeMax = maxGapY;
    }
  }

  const gapRoll = nextPrngFloat(state);
  const gapY = rangeMin + (rangeMax - rangeMin) * gapRoll;
  state.lastGapY = gapY;

  obsSlot.active = true;
  obsSlot.index = index;
  obsSlot.x = spawnX;
  obsSlot.width = OBSTACLE_WIDTH;
  obsSlot.gapY = gapY;
  obsSlot.gapHeight = gapHeight;
  obsSlot.gapTop = gapY - halfGap;
  obsSlot.gapBottom = gapY + halfGap;
  obsSlot.passed = false;

  state.rightmostObstacleX = spawnX;

  if (index >= 1) {
    const starRoll = nextPrngFloat(state);
    if (starRoll < STAR_SPAWN_CHANCE) {
      const placementRoll = nextPrngFloat(state);
      const offsetRoll = nextPrngFloat(state);
      const starSlot = findInactiveStarSlot(state.stars);
      if (starSlot) {
        starSlot.active = true;
        starSlot.obstacleIndex = index;
        starSlot.collected = false;

        if (placementRoll < STAR_IN_GAP_CHANCE) {
          const dir = offsetRoll < 0.5 ? -1 : 1;
          starSlot.x = spawnX + OBSTACLE_WIDTH * 0.5;
          starSlot.y = gapY + dir * (gapHeight * STAR_IN_GAP_OFFSET_RATIO);
        } else {
          const starMinY = Math.max(STAR_MID_SPAN_MARGIN_Y, gapY - STAR_MID_SPAN_DELTA_Y);
          const starMaxY = Math.min(
            PLAYABLE_BOTTOM_Y - STAR_MID_SPAN_MARGIN_Y,
            gapY + STAR_MID_SPAN_DELTA_Y,
          );
          starSlot.x = spawnX + OBSTACLE_WIDTH * 0.5 + OBSTACLE_SPACING * 0.5;
          starSlot.y = starMinY + (starMaxY - starMinY) * offsetRoll;
        }
      }
    }
  }
}

function populateLookaheadObstacles(state: FlappyOrbsSimulationState): void {
  if (state.nextObstacleIndex === 0) {
    spawnNextObstacle(state, FIRST_OBSTACLE_X);
  }
  while (state.rightmostObstacleX <= OBSTACLE_SPAWN_TRIGGER_X) {
    spawnNextObstacle(state, state.rightmostObstacleX + OBSTACLE_SPACING);
  }
}

function circleIntersectsRect(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): boolean {
  const closestX = cx < rx ? rx : cx > rx + rw ? rx + rw : cx;
  const closestY = cy < ry ? ry : cy > ry + rh ? ry + rh : cy;
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < ORB_RADIUS_SQ;
}

export function createSimulationState(seed: number): FlappyOrbsSimulationState {
  const obstacles: ObstacleSlot[] = [];
  const stars: StarSlot[] = [];
  for (let i = 0; i < OBSTACLE_POOL_SIZE; i += 1) {
    obstacles.push({
      active: false,
      index: 0,
      x: 0,
      width: OBSTACLE_WIDTH,
      gapY: ORB_START_Y,
      gapHeight: BASE_GAP_HEIGHT,
      gapTop: 0,
      gapBottom: 0,
      passed: false,
    });
    stars.push({
      active: false,
      obstacleIndex: 0,
      x: 0,
      y: 0,
      collected: false,
    });
  }

  const state: FlappyOrbsSimulationState = {
    seed: 1,
    prngState: 1,
    tick: 0,
    orbY: ORB_START_Y,
    prevOrbY: ORB_START_Y,
    orbVy: 0,
    obstaclesPassed: 0,
    starsCollected: 0,
    score: 0,
    distanceTraveled: 0,
    collided: false,
    nextObstacleIndex: 0,
    lastGapY: ORB_START_Y,
    rightmostObstacleX: FIRST_OBSTACLE_X,
    obstacles,
    stars,
  };

  resetSimulationState(state, seed);
  return state;
}

export function resetSimulationState(state: FlappyOrbsSimulationState, seed: number): void {
  const normalizedSeed = seed | 0;
  state.seed = normalizedSeed;
  state.prngState = normalizedSeed;
  state.tick = 0;
  state.orbY = ORB_START_Y;
  state.prevOrbY = ORB_START_Y;
  state.orbVy = 0;
  state.obstaclesPassed = 0;
  state.starsCollected = 0;
  state.score = 0;
  state.distanceTraveled = 0;
  state.collided = false;
  state.nextObstacleIndex = 0;
  state.lastGapY = ORB_START_Y;
  state.rightmostObstacleX = FIRST_OBSTACLE_X;

  for (let i = 0; i < state.obstacles.length; i += 1) {
    const obs = state.obstacles[i]!;
    obs.active = false;
    obs.passed = false;
  }
  for (let i = 0; i < state.stars.length; i += 1) {
    const star = state.stars[i]!;
    star.active = false;
    star.collected = false;
  }

  populateLookaheadObstacles(state);
}

export function stepSimulationTick(
  state: FlappyOrbsSimulationState,
  flapThisTick: boolean,
  outEvents?: MutableTickStepEvents,
): void {
  if (outEvents) {
    outEvents.flapped = false;
    outEvents.passedObstacle = false;
    outEvents.collectedStar = false;
    outEvents.collided = false;
  }

  if (state.collided) {
    return;
  }

  if (flapThisTick) {
    state.orbVy = FLAP_VELOCITY;
    if (outEvents) {
      outEvents.flapped = true;
    }
  }

  state.prevOrbY = state.orbY;
  const nextVy = state.orbVy + GRAVITY * FIXED_DT;
  state.orbVy = nextVy > MAX_FALL_VELOCITY ? MAX_FALL_VELOCITY : nextVy;
  state.orbY = state.orbY + state.orbVy * FIXED_DT;

  // Soft ceiling clamp: prevents flying out of frame without punishing top taps.
  const minOrbY = PLAYABLE_TOP_Y + ORB_RADIUS;
  if (state.orbY < minOrbY) {
    state.orbY = minOrbY;
    if (state.orbVy < 0) {
      state.orbVy = 0;
    }
  }

  const speed = computeScrollSpeed(state.obstaclesPassed);
  const dx = speed * FIXED_DT;
  state.distanceTraveled = state.distanceTraveled + dx;

  let rightmost = -1_000_000;
  let hasActiveObstacle = false;

  for (let i = 0; i < state.obstacles.length; i += 1) {
    const obs = state.obstacles[i]!;
    if (!obs.active) {
      continue;
    }
    obs.x = obs.x - dx;

    if (!obs.passed && obs.x + obs.width < ORB_X) {
      obs.passed = true;
      state.obstaclesPassed += 1;
      state.score += 1;
      if (outEvents) {
        outEvents.passedObstacle = true;
      }
    }

    if (obs.x + obs.width < OBSTACLE_DESPAWN_X) {
      obs.active = false;
      continue;
    }

    if (!hasActiveObstacle || obs.x > rightmost) {
      rightmost = obs.x;
      hasActiveObstacle = true;
    }
  }

  if (hasActiveObstacle) {
    state.rightmostObstacleX = rightmost;
  }

  for (let i = 0; i < state.stars.length; i += 1) {
    const star = state.stars[i]!;
    if (!star.active) {
      continue;
    }
    star.x = star.x - dx;

    if (!star.collected) {
      const sdx = ORB_X - star.x;
      const sdy = state.orbY - star.y;
      if (sdx * sdx + sdy * sdy <= STAR_COLLECT_DIST_SQ) {
        star.collected = true;
        state.starsCollected += 1;
        state.score += 1;
        if (outEvents) {
          outEvents.collectedStar = true;
        }
      }
    }

    if (star.x + STAR_RADIUS < OBSTACLE_DESPAWN_X) {
      star.active = false;
    }
  }

  populateLookaheadObstacles(state);

  // Floor collision check
  let hit = state.orbY + ORB_RADIUS >= PLAYABLE_BOTTOM_Y;
  if (hit) {
    state.orbY = PLAYABLE_BOTTOM_Y - ORB_RADIUS;
  }

  // Obstacle circle-vs-AABB collision check
  if (!hit) {
    for (let i = 0; i < state.obstacles.length; i += 1) {
      const obs = state.obstacles[i]!;
      if (!obs.active) {
        continue;
      }
      if (obs.x - ORB_RADIUS > ORB_X || obs.x + obs.width + ORB_RADIUS < ORB_X) {
        continue;
      }
      if (
        circleIntersectsRect(ORB_X, state.orbY, obs.x, PLAYABLE_TOP_Y, obs.width, obs.gapTop) ||
        circleIntersectsRect(
          ORB_X,
          state.orbY,
          obs.x,
          obs.gapBottom,
          obs.width,
          PLAYABLE_BOTTOM_Y - obs.gapBottom,
        )
      ) {
        hit = true;
        break;
      }
    }
  }

  state.tick += 1;

  if (hit) {
    state.collided = true;
    if (outEvents) {
      outEvents.collided = true;
    }
  }
}

export function replayFlappyOrbsRun(input: ReplayRunInput): ReplayRunResult {
  const invalid = (reason: string): ReplayRunResult => ({
    valid: false,
    reason,
    obstaclesPassed: 0,
    starsCollected: 0,
    score: 0,
    crashTick: 0,
    durationMs: 0,
    endedByCollision: false,
  });

  if (!Number.isInteger(input.seed) || input.seed < 1 || input.seed > MAX_SEED) {
    return invalid('INVALID_SEED');
  }
  if (
    !Number.isInteger(input.finalTick) ||
    input.finalTick < 1 ||
    input.finalTick > MAX_SIM_TICKS
  ) {
    return invalid('INVALID_FINAL_TICK');
  }
  if (!Array.isArray(input.flapDeltas) || input.flapDeltas.length > MAX_FLAP_DELTAS) {
    return invalid('INVALID_FLAP_DELTAS_LENGTH');
  }

  let cumulativeFlapTick = 0;
  for (let i = 0; i < input.flapDeltas.length; i += 1) {
    const delta = input.flapDeltas[i]!;
    if (!Number.isInteger(delta) || delta < MIN_FLAP_INTERVAL_TICKS || delta > MAX_SIM_TICKS) {
      return invalid('INVALID_FLAP_DELTA_VALUE');
    }
    cumulativeFlapTick += delta;
    if (cumulativeFlapTick >= input.finalTick) {
      return invalid('FLAP_EXCEEDS_FINAL_TICK');
    }
  }

  const state = createSimulationState(input.seed);
  let nextFlapIdx = 0;
  let nextFlapAtTick = input.flapDeltas.length > 0 ? input.flapDeltas[0]! : -1;

  while (!state.collided && state.tick < input.finalTick) {
    let flapNow = false;
    if (state.tick === 0) {
      flapNow = true;
    } else if (nextFlapIdx < input.flapDeltas.length && state.tick === nextFlapAtTick) {
      flapNow = true;
      nextFlapIdx += 1;
      if (nextFlapIdx < input.flapDeltas.length) {
        nextFlapAtTick += input.flapDeltas[nextFlapIdx]!;
      }
    }
    stepSimulationTick(state, flapNow);
  }

  if (!state.collided) {
    return invalid('RUN_DID_NOT_END_IN_COLLISION');
  }
  if (state.tick !== input.finalTick) {
    return invalid('CRASH_TICK_MISMATCH');
  }
  if (nextFlapIdx !== input.flapDeltas.length) {
    return invalid('UNCONSUMED_FLAPS');
  }

  return {
    valid: true,
    obstaclesPassed: state.obstaclesPassed,
    starsCollected: state.starsCollected,
    score: state.score,
    crashTick: state.tick,
    durationMs: Math.round((state.tick / SIM_TICK_HZ) * 1000),
    endedByCollision: true,
  };
}
