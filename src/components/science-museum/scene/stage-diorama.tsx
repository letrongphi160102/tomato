'use client';

import * as React from 'react';
import { type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import type * as THREE from 'three';

import {
  clearStageModelCache,
  evictDistantStageModels,
  preloadStageModel,
  useMuseumGltf,
} from '@/lib/science-museum/assets/load-museum-gltf';
import {
  createDioramaAnimator,
  type DioramaAnimatorHandle,
} from '@/lib/science-museum/render/diorama-animator';
import {
  clearDualSlotOutgoing,
  createInitialDualSlotState,
  getIncomingSlotEntry,
  getOtherDualSlotIndex,
  getOutgoingSlotEntry,
  getProtectedModelPaths,
  isDualSlotColdLoading,
  markDualSlotFailed,
  markDualSlotReady,
  reconcileDualSlotStage,
  retryDualSlotIncoming,
  type DualSlotEntry,
  type DualSlotIndex,
  type DualSlotState,
} from '@/lib/science-museum/render/dual-slot-state';
import {
  applyOutgoingDissolve,
  applyStrataWeaveReveal,
  HANDOFF_OVERLAP_DELAY_SECONDS,
  OUTGOING_DISSOLVE_SECONDS,
  resolveStrataRevealPlan,
  STRATA_ACT3_WAKE_THRESHOLD,
  type OutgoingDissolveHandle,
  type StrataWeaveHandle,
} from '@/lib/science-museum/render/materialize-material';
import { preparePbrDioramaMaterials } from '@/lib/science-museum/render/pbr-diorama-material';
import {
  registerStageSceneRoot,
  resolveInteractiveNodeTarget,
  setBiomeRevealWeight,
  setCanvasCursor,
  setSceneBridgeHover,
  unregisterStageSceneRoot,
  type MuseumSceneBridge,
} from '@/lib/science-museum/render/scene-registry';
import { useMuseumStore } from '@/lib/science-museum/state/museum-store';
import type { StageDefinition } from '@/lib/science-museum/types';

export interface StageDioramaProps {
  readonly stage: StageDefinition;
  readonly stageIndex: number;
  readonly stages: readonly StageDefinition[];
  readonly isDesktop: boolean;
  readonly reducedMotion: boolean;
  readonly visible?: boolean;
  readonly modelRetryNonce?: number;
  readonly sceneBridge: MuseumSceneBridge;
  readonly onOpenDossier: () => void;
  readonly onOpenHotspot: (hotspotId: string) => void;
  readonly onCloseInspect: () => void;
  readonly onStrataWakeCue?: () => void;
  readonly onColdLoadingChange?: (loading: boolean) => void;
  readonly onModelErrorChange?: (failedStageId: string | null) => void;
}

const MAX_CLICK_POINTER_DELTA_PX = 6;
const MAX_FRAME_DELTA_SECONDS = 0.05;

interface RevealSession {
  readonly mode: 'shader' | 'reduced-fade';
  readonly stageId: string;
  readonly root: THREE.Object3D;
  readonly sweep: StrataWeaveHandle | null;
  elapsed: number;
  delayRemaining: number;
  readonly duration: number;
  wakeCueFired: boolean;
}

interface DissolveSession {
  readonly stageId: string;
  readonly root: THREE.Object3D;
  readonly handle: OutgoingDissolveHandle;
  elapsed: number;
  readonly duration: number;
}

interface SlotRuntime {
  root: THREE.Object3D | null;
  group: THREE.Group | null;
  stageId: string | null;
  animations: readonly THREE.AnimationClip[];
  animator: DioramaAnimatorHandle | null;
  pbrSignature: {
    readonly root: THREE.Object3D;
    readonly stageId: string;
    readonly envMapIntensity: number;
    readonly groundFallbackTint: string;
  } | null;
  restorePbr: (() => void) | null;
  reveal: RevealSession | null;
  dissolve: DissolveSession | null;
}

function createEmptySlotRuntime(): SlotRuntime {
  return {
    root: null,
    group: null,
    stageId: null,
    animations: [],
    animator: null,
    pbrSignature: null,
    restorePbr: null,
    reveal: null,
    dissolve: null,
  };
}

interface GltfStageModelProps {
  readonly slotIndex: DualSlotIndex;
  readonly modelPath: string;
  readonly stageId: string;
  readonly onSceneReady: (
    slotIndex: DualSlotIndex,
    stageId: string,
    root: THREE.Object3D,
    animations: readonly THREE.AnimationClip[],
  ) => () => void;
}

function GltfStageModel({ slotIndex, modelPath, stageId, onSceneReady }: GltfStageModelProps) {
  const gltf = useMuseumGltf(modelPath);

  React.useLayoutEffect(() => {
    return onSceneReady(slotIndex, stageId, gltf.scene, gltf.animations);
  }, [gltf.animations, gltf.scene, onSceneReady, slotIndex, stageId]);

  return <primitive object={gltf.scene} />;
}

interface SlotModelErrorBoundaryProps {
  readonly slotIndex: DualSlotIndex;
  readonly stageId: string;
  readonly onError: (slotIndex: DualSlotIndex, stageId: string) => void;
  readonly children: React.ReactNode;
}

interface SlotModelErrorBoundaryState {
  readonly hasError: boolean;
}

class SlotModelErrorBoundary extends React.Component<
  SlotModelErrorBoundaryProps,
  SlotModelErrorBoundaryState
> {
  public override state: SlotModelErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): SlotModelErrorBoundaryState {
    return { hasError: true };
  }

  public override componentDidCatch(): void {
    this.props.onError(this.props.slotIndex, this.props.stageId);
  }

  public override render(): React.ReactNode {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

/**
 * Dual-Slot Pre-Warmed Ping-Pong Diorama Orchestrator.
 *
 * - Eliminates `PlaceholderDiorama` flashes completely: keeps the outgoing exhibit mounted at its
 *   fixed JSX slot while the incoming exhibit decodes & warms shaders in the sibling slot.
 * - Runs Act 0 outgoing mineral-dust dissolve (`0.45s`) overlapping (`0.2s` stagger) with
 *   the 3-act **Strata-Weave** emergence (`3.2s`) on the incoming exhibit.
 * - Synchronizes `sceneBridge.biomeRevealWeight` (`0 -> 1`) during Act 3 and fires the crystalline
 *   Act 3 harmonic chime once at `progress >= 0.39`.
 * - Handles rapid wheel/arrow/timeline switches cleanly by unwinding both slots in strict LIFO order
 *   with zero GPU leaks, zero `setState` inside `useFrame`, and zero stuck `SLIDE_MATERIALIZING`.
 */
export function StageDiorama({
  stage,
  stageIndex,
  stages,
  isDesktop,
  reducedMotion,
  visible = true,
  modelRetryNonce = 0,
  sceneBridge,
  onOpenDossier,
  onOpenHotspot,
  onCloseInspect,
  onStrataWakeCue,
  onColdLoadingChange,
  onModelErrorChange,
}: StageDioramaProps) {
  const getThree = useThree((state) => state.get);
  const phase = useMuseumStore((state) => state.phase);

  const [dualSlotState, setDualSlotState] = React.useState<DualSlotState>(() =>
    createInitialDualSlotState(stage),
  );
  const [trackedStage, setTrackedStage] = React.useState(stage);
  const [trackedRetryNonce, setTrackedRetryNonce] = React.useState(modelRetryNonce);
  const [slotMountVersion, setSlotMountVersion] = React.useState(0);

  // React 19 render-phase state adjustment when `stage` or `modelRetryNonce` prop changes
  // (avoids cascading renders from `setState` inside effects).
  if (trackedStage !== stage) {
    setTrackedStage(stage);
    setDualSlotState((prev) => reconcileDualSlotStage(prev, stage));
  }

  if (trackedRetryNonce !== modelRetryNonce) {
    setTrackedRetryNonce(modelRetryNonce);
    setDualSlotState((prev) => retryDualSlotIncoming(prev));
  }

  const runtimesRef = React.useRef<[SlotRuntime, SlotRuntime]>([
    createEmptySlotRuntime(),
    createEmptySlotRuntime(),
  ]);
  const mountedRef = React.useRef(true);
  const pendingOutgoingClearRef = React.useRef<string | null>(null);
  const onStrataWakeCueRef = React.useRef(onStrataWakeCue);
  const incomingSlotRef = React.useRef<DualSlotIndex>(dualSlotState.incomingSlot);
  const reducedMotionRef = React.useRef(reducedMotion);
  const visibleRef = React.useRef(visible);
  const animElapsedRef = React.useRef(0);

  React.useEffect(() => {
    onStrataWakeCueRef.current = onStrataWakeCue;
  }, [onStrataWakeCue]);

  React.useEffect(() => {
    incomingSlotRef.current = dualSlotState.incomingSlot;
  }, [dualSlotState.incomingSlot]);

  React.useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  React.useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const validHotspotIds = React.useMemo(
    () => new Set(stage.hotspots.map((hotspot) => hotspot.id)),
    [stage.hotspots],
  );

  const unwindSlotEffects = React.useCallback(
    (slotIndex: DualSlotIndex) => {
      const rt = runtimesRef.current[slotIndex];

      if (rt.reveal) {
        rt.reveal.sweep?.dispose();
        rt.reveal = null;
      }

      if (rt.dissolve) {
        rt.dissolve.handle.dispose();
        rt.dissolve = null;
      }

      const canvas = getThree().gl.domElement;
      if (canvas && canvas.style.opacity !== '') {
        canvas.style.opacity = '';
      }
    },
    [getThree],
  );

  const unwindSlotAll = React.useCallback(
    (slotIndex: DualSlotIndex) => {
      // Strictly LIFO: dispose transient reveal/dissolve shaders BEFORE restoring PBR normalization.
      unwindSlotEffects(slotIndex);

      const rt = runtimesRef.current[slotIndex];
      if (rt.restorePbr) {
        const cleanup = rt.restorePbr;
        rt.restorePbr = null;
        rt.pbrSignature = null;
        cleanup();
      }
    },
    [unwindSlotEffects],
  );

  const scheduleOutgoingSlotClear = React.useCallback((expectedStageId: string) => {
    if (pendingOutgoingClearRef.current === expectedStageId) {
      return;
    }
    pendingOutgoingClearRef.current = expectedStageId;
    queueMicrotask(() => {
      if (pendingOutgoingClearRef.current === expectedStageId) {
        pendingOutgoingClearRef.current = null;
      }
      if (!mountedRef.current) {
        return;
      }
      setDualSlotState((prev) => clearDualSlotOutgoing(prev, expectedStageId));
    });
  }, []);

  // Preload adjacent n-1 / n+1 exhibits and evict distant models ONLY once no longer protected by either slot.
  const protectedModelPaths = React.useMemo(
    () => getProtectedModelPaths(dualSlotState),
    [dualSlotState],
  );

  React.useEffect(() => {
    const prevStage = stages[stageIndex - 1];
    const nextStage = stages[stageIndex + 1];

    preloadStageModel(prevStage?.modelPath ?? null);
    preloadStageModel(nextStage?.modelPath ?? null);
    evictDistantStageModels(stageIndex, stages, protectedModelPaths);
  }, [protectedModelPaths, stageIndex, stages]);

  // Report cold initial fetch state (only true when NO outgoing diorama exists behind an unready incoming slot).
  const isColdLoading = isDualSlotColdLoading(dualSlotState);
  React.useEffect(() => {
    onColdLoadingChange?.(isColdLoading);
  }, [isColdLoading, onColdLoadingChange]);

  // Report runtime model failure for the active incoming stage.
  const incomingEntry = getIncomingSlotEntry(dualSlotState);
  const outgoingEntry = getOutgoingSlotEntry(dualSlotState);
  const failedIncomingStageId =
    incomingEntry && (incomingEntry.failed || incomingEntry.stage.modelPath === null)
      ? incomingEntry.stage.id
      : null;

  React.useEffect(() => {
    onModelErrorChange?.(failedIncomingStageId);
  }, [failedIncomingStageId, onModelErrorChange]);

  // Clear hover state and cursor on stage, phase, or viewport mode change.
  React.useEffect(() => {
    const canvas = getThree().gl.domElement;
    setSceneBridgeHover(sceneBridge, false, null);
    setCanvasCursor(canvas, '');

    return () => {
      setSceneBridgeHover(sceneBridge, false, null);
      setCanvasCursor(canvas, '');
    };
  }, [getThree, isDesktop, phase, sceneBridge, stage.id]);

  // Dispose every animator, transient material / edge, and PBR clone on component unmount.
  React.useEffect(() => {
    const runtimes = runtimesRef.current;
    return () => {
      for (const slotIndex of [0, 1] as const) {
        const rt = runtimes[slotIndex];
        rt.animator?.dispose();
        rt.animator = null;
        rt.animations = [];
        unwindSlotAll(slotIndex);
      }
      setBiomeRevealWeight(sceneBridge, 1);
      onColdLoadingChange?.(false);
      onModelErrorChange?.(null);
    };
  }, [onColdLoadingChange, onModelErrorChange, sceneBridge, unwindSlotAll]);

  const handleSlotSceneReady = React.useCallback(
    (
      slotIndex: DualSlotIndex,
      stageId: string,
      root: THREE.Object3D,
      animations: readonly THREE.AnimationClip[],
    ) => {
      const rt = runtimesRef.current[slotIndex];
      rt.animator?.dispose();
      rt.animator = null;

      rt.root = root;
      rt.stageId = stageId;
      rt.animations = animations;

      const animator = createDioramaAnimator(root, animations, stageId);
      const initialWeight =
        useMuseumStore.getState().phase === 'SLIDE_MATERIALIZING'
          ? sceneBridge.biomeRevealWeight
          : 1;
      animator.setActivityWeight(initialWeight);
      rt.animator = animator;

      setDualSlotState((prev) => markDualSlotReady(prev, slotIndex, stageId));
      setSlotMountVersion((prev) => prev + 1);

      return () => {
        if (rt.root === root) {
          rt.animator?.dispose();
          rt.animator = null;
          rt.animations = [];
          unwindSlotAll(slotIndex);
          rt.root = null;
          rt.stageId = null;
        }
        unregisterStageSceneRoot(sceneBridge, root);
      };
    },
    [sceneBridge, unwindSlotAll],
  );

  const handleSlotModelError = React.useCallback((slotIndex: DualSlotIndex, stageId: string) => {
    setDualSlotState((prev) => {
      const failedEntry = prev.slots[slotIndex];
      if (failedEntry?.stage.id === stageId && failedEntry.stage.modelPath) {
        clearStageModelCache(failedEntry.stage.modelPath);
      }
      return markDualSlotFailed(prev, slotIndex, stageId);
    });
  }, []);

  // Synchronously reconcile PBR normalization, Outgoing Act 0 dissolve, and Incoming 3-Act Strata-Weave
  // before browser paint so zero un-shadered frames or placeholder shapes ever appear.
  React.useLayoutEffect(() => {
    const incomingIdx = dualSlotState.incomingSlot;
    const outgoingIdx = getOtherDualSlotIndex(incomingIdx);
    const incEntry = dualSlotState.slots[incomingIdx];
    const outEntry = dualSlotState.slots[outgoingIdx];
    const incRt = runtimesRef.current[incomingIdx];
    const outRt = runtimesRef.current[outgoingIdx];

    // Ensure outgoing slot has steady-state PBR ready while waiting or dissolving.
    if (outEntry && outEntry.ready && outRt.root && outRt.stageId === outEntry.stage.id) {
      const outTheme = outEntry.stage.cinematicTheme;
      const outPbrMatches =
        outRt.pbrSignature !== null &&
        outRt.pbrSignature.root === outRt.root &&
        outRt.pbrSignature.stageId === outEntry.stage.id &&
        outRt.pbrSignature.envMapIntensity === outTheme.envIntensity &&
        outRt.pbrSignature.groundFallbackTint === outTheme.groundFallbackTint;

      if (!outPbrMatches) {
        unwindSlotAll(outgoingIdx);
        outRt.restorePbr = preparePbrDioramaMaterials(outRt.root, {
          envMapIntensity: outTheme.envIntensity,
          groundFallbackTint: outTheme.groundFallbackTint,
        });
        outRt.pbrSignature = {
          root: outRt.root,
          stageId: outEntry.stage.id,
          envMapIntensity: outTheme.envIntensity,
          groundFallbackTint: outTheme.groundFallbackTint,
        };
      }

      // If outgoing slot was previously mid-reveal (rapid switch!), unwind its reveal back to PBR.
      if (outRt.reveal) {
        outRt.reveal.sweep?.dispose();
        outRt.reveal = null;
      }
      if (outRt.group) {
        outRt.group.visible = true;
      }
    }

    if (!incEntry || incEntry.stage.id !== stage.id) {
      return;
    }

    // Rare runtime GLB load failure or null modelPath: settle phase immediately so navigation never locks.
    if (incEntry.failed || incEntry.stage.modelPath === null) {
      unwindSlotEffects(incomingIdx);
      unwindSlotEffects(outgoingIdx);
      if (outEntry) {
        scheduleOutgoingSlotClear(outEntry.stage.id);
      }
      setBiomeRevealWeight(sceneBridge, 1);
      if (phase === 'SLIDE_MATERIALIZING') {
        useMuseumStore.getState().dispatch({ type: 'REVEAL_DONE' });
      }
      return;
    }

    // Incoming slot still fetching/decoding: keep outgoing slot calmly visible at 100% steady PBR.
    if (!incEntry.ready || !incRt.root || incRt.stageId !== stage.id) {
      return;
    }

    // Incoming slot is ready -> register interactive nodes on sceneBridge immediately.
    registerStageSceneRoot(sceneBridge, incRt.root, validHotspotIds, stage.id);

    const incTheme = stage.cinematicTheme;
    const incPbrMatches =
      incRt.pbrSignature !== null &&
      incRt.pbrSignature.root === incRt.root &&
      incRt.pbrSignature.stageId === stage.id &&
      incRt.pbrSignature.envMapIntensity === incTheme.envIntensity &&
      incRt.pbrSignature.groundFallbackTint === incTheme.groundFallbackTint;

    const startIncomingReveal = (preservedProgress: number) => {
      if (phase !== 'SLIDE_MATERIALIZING' || !incRt.root) {
        return;
      }

      const clampedProgress = Math.max(0, Math.min(0.98, preservedProgress));
      const revealPlan = resolveStrataRevealPlan(reducedMotion);

      // Reduced-motion branch: clear outgoing slot immediately and run a calm 0.35s fade
      // with zero shader material clones or temporary edge geometries.
      if (!revealPlan.usesShaderClones) {
        if (outEntry) {
          unwindSlotEffects(outgoingIdx);
          if (outRt.group) {
            outRt.group.visible = false;
          }
          scheduleOutgoingSlotClear(outEntry.stage.id);
        }
        setBiomeRevealWeight(sceneBridge, 1);
        if (incRt.group) {
          incRt.group.visible = true;
        }
        const canvas = getThree().gl.domElement;
        if (canvas) {
          canvas.style.opacity = String(clampedProgress);
        }
        incRt.reveal = {
          mode: revealPlan.mode,
          stageId: stage.id,
          root: incRt.root,
          sweep: null,
          elapsed: clampedProgress * revealPlan.durationSeconds,
          delayRemaining: 0,
          duration: revealPlan.durationSeconds,
          wakeCueFired: true,
        };
        return;
      }

      // Kick off Act 0 outgoing mineral-dust dissolve (0.45s) if an outgoing diorama is present.
      let hasOutgoingDissolve = false;
      if (outEntry && outEntry.ready && outRt.root && outRt.stageId === outEntry.stage.id) {
        if (!outRt.dissolve || outRt.dissolve.stageId !== outEntry.stage.id) {
          unwindSlotEffects(outgoingIdx);
          const dissolveHandle = applyOutgoingDissolve(outRt.root, {
            accentColor: outEntry.stage.cinematicTheme.accentHex,
            initialDissolve: 0,
          });
          if (dissolveHandle.materialCount > 0) {
            outRt.dissolve = {
              stageId: outEntry.stage.id,
              root: outRt.root,
              handle: dissolveHandle,
              elapsed: 0,
              duration: OUTGOING_DISSOLVE_SECONDS,
            };
            hasOutgoingDissolve = true;
          } else {
            dissolveHandle.dispose();
            if (outRt.group) {
              outRt.group.visible = false;
            }
            scheduleOutgoingSlotClear(outEntry.stage.id);
          }
        } else {
          hasOutgoingDissolve = true;
        }
      } else if (outEntry) {
        scheduleOutgoingSlotClear(outEntry.stage.id);
      }

      // Apply 3-Act Strata-Weave reveal onto incoming slot.
      const sweep = applyStrataWeaveReveal(incRt.root, {
        accentColor: incTheme.accentHex,
        initialReveal: clampedProgress,
      });

      if (sweep.materialCount === 0) {
        sweep.dispose();
        if (incRt.group) {
          incRt.group.visible = true;
        }
        setBiomeRevealWeight(sceneBridge, 1);
        useMuseumStore.getState().dispatch({ type: 'REVEAL_DONE' });
        return;
      }

      const overlapDelay =
        hasOutgoingDissolve && clampedProgress === 0 ? HANDOFF_OVERLAP_DELAY_SECONDS : 0;

      if (incRt.group) {
        incRt.group.visible = overlapDelay <= 0;
      }
      setBiomeRevealWeight(sceneBridge, sweep.getBiomeWakeWeight(clampedProgress));

      incRt.reveal = {
        mode: revealPlan.mode,
        stageId: stage.id,
        root: incRt.root,
        sweep,
        elapsed: clampedProgress * revealPlan.durationSeconds,
        delayRemaining: overlapDelay,
        duration: revealPlan.durationSeconds,
        wakeCueFired: clampedProgress >= STRATA_ACT3_WAKE_THRESHOLD,
      };
    };

    // If incoming slot was previously dissolving (e.g. rapid 01 -> 02 -> 01 bounce-back), unwind dissolve first.
    if (incRt.dissolve) {
      incRt.dissolve.handle.dispose();
      incRt.dissolve = null;
    }

    if (!incPbrMatches) {
      const priorReveal = incRt.reveal;
      const preservedProgress =
        priorReveal &&
        priorReveal.root === incRt.root &&
        priorReveal.stageId === stage.id &&
        phase === 'SLIDE_MATERIALIZING'
          ? priorReveal.elapsed / priorReveal.duration
          : 0;

      unwindSlotAll(incomingIdx);
      incRt.restorePbr = preparePbrDioramaMaterials(incRt.root, {
        envMapIntensity: incTheme.envIntensity,
        groundFallbackTint: incTheme.groundFallbackTint,
      });
      incRt.pbrSignature = {
        root: incRt.root,
        stageId: stage.id,
        envMapIntensity: incTheme.envIntensity,
        groundFallbackTint: incTheme.groundFallbackTint,
      };

      if (phase === 'SLIDE_MATERIALIZING') {
        startIncomingReveal(preservedProgress);
      } else {
        if (incRt.group) {
          incRt.group.visible = true;
        }
        setBiomeRevealWeight(sceneBridge, 1);
        if (outEntry && !outRt.dissolve) {
          scheduleOutgoingSlotClear(outEntry.stage.id);
        }
      }
      return;
    }

    // Steady-state PBR already matches -> reconcile reveal/dissolve state cleanly.
    if (phase !== 'SLIDE_MATERIALIZING') {
      unwindSlotEffects(incomingIdx);
      if (incRt.group) {
        incRt.group.visible = true;
      }
      setBiomeRevealWeight(sceneBridge, 1);
      if (outEntry && !outRt.dissolve) {
        scheduleOutgoingSlotClear(outEntry.stage.id);
      }
      return;
    }

    const existing = incRt.reveal;
    const desiredMode = resolveStrataRevealPlan(reducedMotion).mode;

    if (!existing || existing.root !== incRt.root || existing.stageId !== stage.id) {
      unwindSlotEffects(incomingIdx);
      startIncomingReveal(0);
      return;
    }

    if (existing.mode !== desiredMode) {
      const progressRatio = existing.elapsed / existing.duration;
      unwindSlotEffects(incomingIdx);
      startIncomingReveal(progressRatio);
      return;
    }

    if (existing.mode === 'shader' && existing.sweep) {
      existing.sweep.setAccentColor(incTheme.accentHex);
    }
  }, [
    dualSlotState,
    getThree,
    phase,
    reducedMotion,
    sceneBridge,
    scheduleOutgoingSlotClear,
    slotMountVersion,
    stage,
    unwindSlotAll,
    unwindSlotEffects,
    validHotspotIds,
  ]);

  // Frame-loop driver for Act 0 Outgoing Dissolve (0.45s), 3-Act Strata-Weave (3.2s),
  // and continuous DioramaAnimator life (embedded AnimationMixer + procedural idle motion)
  // purely via refs with ZERO React `setState` and ZERO heap allocations inside `useFrame`.
  useFrame((_, delta) => {
    const dt = Math.min(delta, MAX_FRAME_DELTA_SECONDS);
    const store = useMuseumStore.getState();
    const isReduced = store.reducedMotion || reducedMotionRef.current;

    // Step any active outgoing dissolve slot independently so it always finishes & disposes cleanly.
    for (const slotIndex of [0, 1] as const) {
      const rt = runtimesRef.current[slotIndex];
      const dissolve = rt.dissolve;
      if (!dissolve) {
        continue;
      }

      if (store.readingMode || isReduced) {
        dissolve.handle.dispose();
        rt.dissolve = null;
        if (rt.group) {
          rt.group.visible = false;
        }
        scheduleOutgoingSlotClear(dissolve.stageId);
        continue;
      }

      dissolve.elapsed += dt;
      const progress = Math.min(1, dissolve.elapsed / dissolve.duration);
      dissolve.handle.setDissolve(progress);

      if (progress >= 1) {
        dissolve.handle.dispose();
        rt.dissolve = null;
        if (rt.group) {
          rt.group.visible = false;
        }
        scheduleOutgoingSlotClear(dissolve.stageId);
      }
    }

    // Step active incoming reveal session (at most one slot holds an active reveal).
    let activeRevealSlot: DualSlotIndex | null = null;
    if (runtimesRef.current[0].reveal) {
      activeRevealSlot = 0;
    } else if (runtimesRef.current[1].reveal) {
      activeRevealSlot = 1;
    }

    if (activeRevealSlot !== null) {
      const rt = runtimesRef.current[activeRevealSlot];
      const session = rt.reveal;
      if (session) {
        if (store.phase !== 'SLIDE_MATERIALIZING' || store.readingMode) {
          unwindSlotEffects(activeRevealSlot);
          if (rt.group) {
            rt.group.visible = true;
          }
          setBiomeRevealWeight(sceneBridge, 1);
        } else if (session.delayRemaining > 0) {
          session.delayRemaining = Math.max(0, session.delayRemaining - dt);
          if (session.delayRemaining <= 0 && rt.group) {
            rt.group.visible = true;
          }
        } else {
          session.elapsed += dt;
          const progress = Math.min(1, session.elapsed / session.duration);

          if (session.mode === 'shader' && session.sweep) {
            session.sweep.setReveal(progress);
            setBiomeRevealWeight(sceneBridge, session.sweep.getBiomeWakeWeight(progress));

            if (!session.wakeCueFired && progress >= STRATA_ACT3_WAKE_THRESHOLD) {
              session.wakeCueFired = true;
              onStrataWakeCueRef.current?.();
            }

            if (progress >= 1) {
              // Restore untouched steady-state PBR materials & dispose 100% of temporary GPU resources immediately.
              unwindSlotEffects(activeRevealSlot);
              setBiomeRevealWeight(sceneBridge, 1);
              store.dispatch({ type: 'REVEAL_DONE' });
            }
          } else {
            const canvas = getThree().gl.domElement;
            if (canvas) {
              canvas.style.opacity = String(progress);
            }

            if (progress >= 1) {
              unwindSlotEffects(activeRevealSlot);
              setBiomeRevealWeight(sceneBridge, 1);
              store.dispatch({ type: 'REVEAL_DONE' });
            }
          }
        }
      }
    }

    // Step DioramaAnimator on mounted slots (synchronized with `sceneBridge.biomeRevealWeight`).
    if (!visibleRef.current || store.readingMode) {
      return;
    }

    if (!isReduced) {
      animElapsedRef.current += dt;
    }

    const activeIncomingIdx = incomingSlotRef.current;
    const incomingWeight =
      store.phase === 'SLIDE_MATERIALIZING' ? sceneBridge.biomeRevealWeight : 1;

    for (const slotIndex of [0, 1] as const) {
      const rt = runtimesRef.current[slotIndex];
      const animator = rt.animator;
      if (!animator) {
        continue;
      }

      if (slotIndex === activeIncomingIdx) {
        animator.setActivityWeight(incomingWeight);
        animator.update(dt, animElapsedRef.current, isReduced);
      } else {
        // Hold outgoing dissolving slot peacefully still while Act 0 dissolves it.
        animator.setActivityWeight(0);
        animator.update(dt, animElapsedRef.current, true);
      }
    }
  });

  const handlePointerMove = React.useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      if (!visible || !isDesktop) {
        return;
      }

      const canvas = getThree().gl.domElement;
      const currentPhase = useMuseumStore.getState().phase;
      const target = resolveInteractiveNodeTarget(event.object, validHotspotIds);

      if (currentPhase === 'SLIDE_BROWSING') {
        if (target?.kind === 'specimen') {
          event.stopPropagation();
          setSceneBridgeHover(sceneBridge, true, null);
          setCanvasCursor(canvas, 'pointer');
          return;
        }
        if (target?.kind === 'hotspot') {
          event.stopPropagation();
          setSceneBridgeHover(sceneBridge, false, target.hotspotId);
          setCanvasCursor(canvas, 'pointer');
          return;
        }
      } else if (currentPhase === 'HOTSPOT_INSPECT' && target?.kind === 'hotspot') {
        event.stopPropagation();
        setSceneBridgeHover(sceneBridge, false, target.hotspotId);
        setCanvasCursor(canvas, 'pointer');
        return;
      }

      setSceneBridgeHover(sceneBridge, false, null);
      setCanvasCursor(canvas, '');
    },
    [getThree, isDesktop, sceneBridge, validHotspotIds, visible],
  );

  const handlePointerOut = React.useCallback(() => {
    setSceneBridgeHover(sceneBridge, false, null);
    setCanvasCursor(getThree().gl.domElement, '');
  }, [getThree, sceneBridge]);

  const handleClick = React.useCallback(
    (event: ThreeEvent<MouseEvent>) => {
      if (!visible || event.delta > MAX_CLICK_POINTER_DELTA_PX) {
        return;
      }

      const currentPhase = useMuseumStore.getState().phase;
      const target = resolveInteractiveNodeTarget(event.object, validHotspotIds);

      if (target?.kind === 'hotspot') {
        if (currentPhase === 'SLIDE_BROWSING' || currentPhase === 'HOTSPOT_INSPECT') {
          event.stopPropagation();
          onOpenHotspot(target.hotspotId);
        }
        return;
      }

      if (target?.kind === 'specimen') {
        if (currentPhase === 'SLIDE_BROWSING') {
          event.stopPropagation();
          onOpenDossier();
        } else if (currentPhase === 'HOTSPOT_INSPECT') {
          event.stopPropagation();
          onCloseInspect();
        }
        return;
      }

      // Clicking non-interactive terrain/props while inspecting dismisses cleanly back to overview.
      if (currentPhase === 'HOTSPOT_INSPECT' || currentPhase === 'DOSSIER_INSPECT') {
        event.stopPropagation();
        onCloseInspect();
      }
    },
    [onCloseInspect, onOpenDossier, onOpenHotspot, validHotspotIds, visible],
  );

  const renderSlot = (slotIndex: DualSlotIndex, entry: DualSlotEntry | null) => {
    const isIncoming = dualSlotState.incomingSlot === slotIndex;
    const canInteract = isIncoming && outgoingEntry?.stage.id !== entry?.stage.id;

    return (
      <group
        key={`dual-slot-${slotIndex}`}
        ref={(node) => {
          runtimesRef.current[slotIndex].group = node;
        }}
        name={entry ? `stage_slot_${slotIndex}_${entry.stage.id}` : `stage_slot_${slotIndex}_empty`}
        onPointerMove={canInteract ? handlePointerMove : undefined}
        onPointerOut={canInteract ? handlePointerOut : undefined}
        onClick={canInteract ? handleClick : undefined}
      >
        {entry && entry.stage.modelPath !== null && !entry.failed ? (
          <SlotModelErrorBoundary
            key={`${entry.stage.id}:${entry.retryNonce}`}
            slotIndex={slotIndex}
            stageId={entry.stage.id}
            onError={handleSlotModelError}
          >
            <React.Suspense fallback={null}>
              <GltfStageModel
                slotIndex={slotIndex}
                modelPath={entry.stage.modelPath}
                stageId={entry.stage.id}
                onSceneReady={handleSlotSceneReady}
              />
            </React.Suspense>
          </SlotModelErrorBoundary>
        ) : null}
      </group>
    );
  };

  return (
    <group name={`stage_root_${stage.id}`} visible={visible}>
      {renderSlot(0, dualSlotState.slots[0])}
      {renderSlot(1, dualSlotState.slots[1])}
    </group>
  );
}
