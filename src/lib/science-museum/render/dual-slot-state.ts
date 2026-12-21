import type { StageDefinition } from '@/lib/science-museum/types';

export type DualSlotIndex = 0 | 1;

export interface DualSlotEntry {
  readonly stage: StageDefinition;
  readonly ready: boolean;
  readonly failed: boolean;
  readonly retryNonce: number;
}

export interface DualSlotState {
  readonly slots: readonly [DualSlotEntry | null, DualSlotEntry | null];
  readonly incomingSlot: DualSlotIndex;
}

export function getOtherDualSlotIndex(index: DualSlotIndex): DualSlotIndex {
  return index === 0 ? 1 : 0;
}

export function createInitialDualSlotState(stage: StageDefinition): DualSlotState {
  return {
    slots: [
      {
        stage,
        ready: false,
        failed: false,
        retryNonce: 0,
      },
      null,
    ],
    incomingSlot: 0,
  };
}

function withSlotPair(
  slot0: DualSlotEntry | null,
  slot1: DualSlotEntry | null,
  incomingSlot: DualSlotIndex,
): DualSlotState {
  return {
    slots: [slot0, slot1],
    incomingSlot,
  };
}

function setSlotAt(
  slots: readonly [DualSlotEntry | null, DualSlotEntry | null],
  index: DualSlotIndex,
  entry: DualSlotEntry | null,
): readonly [DualSlotEntry | null, DualSlotEntry | null] {
  return index === 0 ? [entry, slots[1]] : [slots[0], entry];
}

/**
 * Transitions the ping-pong Dual-Slot state when `nextStage` becomes the target exhibit:
 * - Preserves an already-ready outgoing stage at its EXACT JSX slot index (zero unmount/remount flash).
 * - Guarantees the same `stage.id` is NEVER mounted in both slots simultaneously (e.g. rapid `01 -> 02 -> 01`
 *   bounce-back reclaims `01`'s existing slot immediately and drops `02`).
 * - Under rapid multi-hop switches (`01 -> 02 -> 03` while `02` is still loading), keeps `01` mounted
 *   as the calm outgoing backdrop and replaces only the unready incoming slot with `03`.
 */
export function reconcileDualSlotStage(
  state: DualSlotState,
  nextStage: StageDefinition,
): DualSlotState {
  const incIdx = state.incomingSlot;
  const outIdx = getOtherDualSlotIndex(incIdx);
  const inc = state.slots[incIdx];
  const out = state.slots[outIdx];

  if (inc && inc.stage.id === nextStage.id) {
    if (inc.stage === nextStage) {
      return state;
    }
    const updated = setSlotAt(state.slots, incIdx, { ...inc, stage: nextStage });
    return withSlotPair(updated[0], updated[1], incIdx);
  }

  // Rapid bounce-back (`01 -> 02 -> 01`) while `01` is still mounted in the outgoing slot:
  // Reclaim `outIdx` as the active incoming slot and unmount `incIdx` so the same Three.js scene
  // object is never attached to two `<primitive>` nodes at once.
  if (out && out.stage.id === nextStage.id) {
    const reclaimed: DualSlotEntry = {
      stage: nextStage,
      ready: out.ready,
      failed: false,
      retryNonce: out.retryNonce,
    };
    return outIdx === 0 ? withSlotPair(reclaimed, null, 0) : withSlotPair(null, reclaimed, 1);
  }

  const freshIncoming: DualSlotEntry = {
    stage: nextStage,
    ready: false,
    failed: false,
    retryNonce: 0,
  };

  // Current incoming slot is visually ready -> freeze it in place as the outgoing slot,
  // and mount the new incoming stage into the opposite slot.
  if (inc && inc.ready && !inc.failed) {
    const nextSlots = setSlotAt(state.slots, outIdx, freshIncoming);
    return withSlotPair(nextSlots[0], nextSlots[1], outIdx);
  }

  // Current incoming slot was not ready yet (rapid spam or cold switch) -> keep any ready
  // outgoing slot untouched on screen, and swap only the incoming slot cleanly.
  const preservedOutgoing = out && out.ready && !out.failed ? out : null;
  const nextSlot0 = incIdx === 0 ? freshIncoming : preservedOutgoing;
  const nextSlot1 = incIdx === 1 ? freshIncoming : preservedOutgoing;
  return withSlotPair(nextSlot0, nextSlot1, incIdx);
}

export function markDualSlotReady(
  state: DualSlotState,
  slotIndex: DualSlotIndex,
  stageId: string,
): DualSlotState {
  const entry = state.slots[slotIndex];
  if (!entry || entry.stage.id !== stageId || (entry.ready && !entry.failed)) {
    return state;
  }
  const updated = setSlotAt(state.slots, slotIndex, {
    ...entry,
    ready: true,
    failed: false,
  });
  return withSlotPair(updated[0], updated[1], state.incomingSlot);
}

export function markDualSlotFailed(
  state: DualSlotState,
  slotIndex: DualSlotIndex,
  stageId: string,
): DualSlotState {
  const entry = state.slots[slotIndex];
  if (!entry || entry.stage.id !== stageId || (entry.failed && !entry.ready)) {
    return state;
  }
  const updated = setSlotAt(state.slots, slotIndex, {
    ...entry,
    ready: false,
    failed: true,
  });
  return withSlotPair(updated[0], updated[1], state.incomingSlot);
}

export function clearDualSlotOutgoing(
  state: DualSlotState,
  expectedStageId?: string,
): DualSlotState {
  const outIdx = getOtherDualSlotIndex(state.incomingSlot);
  const out = state.slots[outIdx];
  if (!out) {
    return state;
  }
  if (expectedStageId !== undefined && out.stage.id !== expectedStageId) {
    return state;
  }
  const updated = setSlotAt(state.slots, outIdx, null);
  return withSlotPair(updated[0], updated[1], state.incomingSlot);
}

export function retryDualSlotIncoming(state: DualSlotState): DualSlotState {
  const incIdx = state.incomingSlot;
  const inc = state.slots[incIdx];
  if (!inc) {
    return state;
  }
  const updated = setSlotAt(state.slots, incIdx, {
    ...inc,
    ready: false,
    failed: false,
    retryNonce: inc.retryNonce + 1,
  });
  return withSlotPair(updated[0], updated[1], incIdx);
}

export function getIncomingSlotEntry(state: DualSlotState): DualSlotEntry | null {
  return state.slots[state.incomingSlot];
}

export function getOutgoingSlotEntry(state: DualSlotState): DualSlotEntry | null {
  return state.slots[getOtherDualSlotIndex(state.incomingSlot)];
}

/**
 * Returns `true` strictly during a cold initial load when the incoming stage is still
 * fetching/decoding AND there is no live outgoing diorama visible behind it.
 */
export function isDualSlotColdLoading(state: DualSlotState): boolean {
  const inc = getIncomingSlotEntry(state);
  const out = getOutgoingSlotEntry(state);
  if (!inc || inc.stage.modelPath === null || inc.ready || inc.failed) {
    return false;
  }
  return !out || !out.ready || out.failed;
}

/**
 * Returns every mounted slot `modelPath` so `evictDistantStageModels` never disposes a GLB
 * while it is still visibly dissolving in the outgoing slot (e.g. jumping directly from 01 -> 07).
 */
export function getProtectedModelPaths(state: DualSlotState): ReadonlySet<string> {
  const protectedPaths = new Set<string>();
  for (const entry of state.slots) {
    if (entry && entry.stage.modelPath !== null) {
      protectedPaths.add(entry.stage.modelPath);
    }
  }
  return protectedPaths;
}
