'use client';

import * as React from 'react';

import {
  formatStageCameraSnippet,
  HOTSPOT_MOBILE_SLOT_PREFIX,
  HOTSPOT_SLOT_PREFIX,
  listStageTunerSlots,
  resolveSlotPose,
  roundCoord,
  type TunerSlotId,
  type TunerSlotOverrides,
} from '@/lib/science-museum/dev/camera-tuner-helpers';
import {
  clearDevTunerCameraOverride,
  setDevTunerCameraOverride,
  type MuseumSceneBridge,
} from '@/lib/science-museum/render/scene-registry';
import { useMuseumStore } from '@/lib/science-museum/state/museum-store';
import type { CameraPose, StageDefinition } from '@/lib/science-museum/types';

export interface CameraTunerPanelProps {
  readonly sceneBridge: MuseumSceneBridge;
  readonly bloomOverride: boolean | null;
  readonly hideHud: boolean;
  readonly onChangeBloomOverride: (value: boolean | null) => void;
  readonly onChangeHideHud: (hidden: boolean) => void;
}

interface LevaPanelComponentProps {
  readonly store?: unknown;
  readonly fill?: boolean;
  readonly flat?: boolean;
  readonly collapsed?: boolean;
  readonly hideCopyButton?: boolean;
  readonly titleBar?:
    | boolean
    | {
        readonly title?: React.ReactNode;
        readonly drag?: boolean;
        readonly filter?: boolean;
      };
  readonly theme?: Record<string, Record<string, string>>;
}

interface LoadedLevaModule {
  readonly LevaPanel: React.ComponentType<LevaPanelComponentProps>;
  readonly useCreateStore: () => unknown;
  readonly useControls: (
    folderNameOrSchema: string | Record<string, unknown> | (() => Record<string, unknown>),
    schemaOrSettings?: Record<string, unknown> | (() => Record<string, unknown>),
    settingsOrDeps?: Record<string, unknown> | readonly unknown[],
    deps?: readonly unknown[],
  ) => unknown;
  readonly button: (onClick: () => void) => unknown;
}

interface LevaOnChangeContext {
  readonly initial?: boolean;
  readonly fromPanel?: boolean;
}

function isUserPanelChange(context?: LevaOnChangeContext): boolean {
  return context?.initial !== true && context?.fromPanel !== false;
}

interface PoseControlValues {
  readonly posX: number;
  readonly posY: number;
  readonly posZ: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
  readonly fov: number;
}

const POSTER_CAPTURE_WIDTH = 1600;
const POSTER_CAPTURE_HEIGHT = 900;

const ARCHIVAL_LEVA_THEME: Record<string, Record<string, string>> = {
  colors: {
    elevation1: '#171c19',
    elevation2: '#1f2521',
    elevation3: '#2a322d',
    accent1: '#b86b35',
    accent2: '#d9a05b',
    accent3: '#e5b271',
    highlight1: '#edeae2',
    highlight2: '#c5cac6',
    highlight3: '#edeae2',
    vivid1: '#e07a5f',
    folderWidgetColor: '#d9a05b',
    folderTextColor: '#edeae2',
  },
  radii: {
    xs: '4px',
    sm: '6px',
    lg: '12px',
  },
  fontSizes: {
    root: '11px',
  },
  sizes: {
    rootWidth: '336px',
    controlWidth: '182px',
    numberInputMinWidth: '58px',
  },
};

function triggerBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1500);
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea selection copy.
    }
  }

  if (typeof document === 'undefined') {
    return false;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}

interface LevaTunerControlsProps {
  readonly leva: LoadedLevaModule;
  readonly sceneBridge: MuseumSceneBridge;
  readonly bloomOverride: boolean | null;
  readonly hideHud: boolean;
  readonly onChangeBloomOverride: (value: boolean | null) => void;
  readonly onChangeHideHud: (hidden: boolean) => void;
}

function LevaTunerControls({
  leva,
  sceneBridge,
  bloomOverride,
  hideHud,
  onChangeBloomOverride,
  onChangeHideHud,
}: LevaTunerControlsProps) {
  const stages = useMuseumStore((state) => state.stages);
  const stageIndex = useMuseumStore((state) => state.stageIndex);
  const phase = useMuseumStore((state) => state.phase);

  const activeStage: StageDefinition | undefined = stages[stageIndex] ?? stages[0];
  const stageId = activeStage?.id ?? '';

  const store = leva.useCreateStore();
  const [slotSelection, setSlotSelection] = React.useState<{
    readonly stageId: string;
    readonly slotId: TunerSlotId;
  }>({ stageId, slotId: 'desktopIdle' });
  const activeSlotId: TunerSlotId =
    slotSelection.stageId === stageId ? slotSelection.slotId : 'desktopIdle';
  const [overrideActive, setOverrideActive] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [resetRevision, setResetRevision] = React.useState(0);

  const overridesByStageRef = React.useRef<Record<string, TunerSlotOverrides>>({});
  const isSyncingPoseRef = React.useRef(false);
  const activeStageRef = React.useRef<StageDefinition | undefined>(activeStage);
  const activeSlotRef = React.useRef<TunerSlotId>(activeSlotId);
  const overrideActiveRef = React.useRef(overrideActive);

  React.useEffect(() => {
    activeStageRef.current = activeStage;
  }, [activeStage]);

  React.useEffect(() => {
    activeSlotRef.current = activeSlotId;
  }, [activeSlotId]);

  React.useEffect(() => {
    overrideActiveRef.current = overrideActive;
  }, [overrideActive]);

  const showTransientStatus = React.useCallback((message: string) => {
    setStatusMessage(message);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === message ? null : prev));
    }, 3200);
  }, []);

  const stageOptions = React.useMemo(() => {
    const map: Record<string, string> = {};
    for (const stage of stages) {
      map[`${stage.indexLabel} — ${stage.id}`] = stage.id;
    }
    return map;
  }, [stages]);

  const slotOptions = React.useMemo(() => {
    const map: Record<string, TunerSlotId> = {};
    if (!activeStage) {
      map['Desktop Idle'] = 'desktopIdle';
      return map;
    }
    for (const slot of listStageTunerSlots(activeStage)) {
      map[slot.label] = slot.id;
    }
    return map;
  }, [activeStage]);

  const jumpToStageFromAnyPhase = React.useCallback((nextIdx: number) => {
    const storeState = useMuseumStore.getState();
    if (nextIdx < 0 || nextIdx >= storeState.stages.length) {
      return;
    }

    if (storeState.phase === 'INTRO_IDLE') {
      storeState.dispatch({ type: 'RESUME', stageIndex: nextIdx });
      storeState.dispatch({ type: 'REVEAL_DONE' });
      return;
    }

    if (storeState.phase === 'INTRO_FLYTHROUGH') {
      storeState.dispatch({ type: 'SKIP_INTRO' });
      storeState.dispatch({ type: 'REVEAL_DONE' });
      if (nextIdx !== 0) {
        storeState.dispatch({ type: 'GO_TO', stageIndex: nextIdx });
        storeState.dispatch({ type: 'REVEAL_DONE' });
      }
      return;
    }

    if (storeState.phase === 'OUTRO') {
      storeState.dispatch({ type: 'GO_TO', stageIndex: nextIdx });
      storeState.dispatch({ type: 'REVEAL_DONE' });
      return;
    }

    if (storeState.phase === 'DOSSIER_INSPECT' || storeState.phase === 'HOTSPOT_INSPECT') {
      storeState.dispatch({ type: 'CLOSE' });
    } else if (storeState.phase === 'SLIDE_MATERIALIZING') {
      storeState.dispatch({ type: 'REVEAL_DONE' });
    }

    if (nextIdx !== useMuseumStore.getState().stageIndex) {
      storeState.dispatch({ type: 'GO_TO', stageIndex: nextIdx });
    }
  }, []);

  // Folder 1: Stage & Mode selection
  const [, setStageControls] = leva.useControls(
    'Stage & Mode',
    () => ({
      stage: {
        label: 'Stage',
        value: stageId,
        options: stageOptions,
        onChange: (nextStageId: string, _path: string, context?: LevaOnChangeContext) => {
          if (!isUserPanelChange(context)) {
            return;
          }
          const storeState = useMuseumStore.getState();
          const nextIdx = storeState.stages.findIndex((item) => item.id === nextStageId);
          if (nextIdx < 0) {
            return;
          }
          if (
            nextIdx !== storeState.stageIndex ||
            storeState.phase === 'INTRO_IDLE' ||
            storeState.phase === 'INTRO_FLYTHROUGH' ||
            storeState.phase === 'OUTRO'
          ) {
            jumpToStageFromAnyPhase(nextIdx);
          }
        },
      },
      slot: {
        label: 'Pose Slot',
        value: activeSlotId,
        options: slotOptions,
        onChange: (nextSlot: TunerSlotId, _path: string, context?: LevaOnChangeContext) => {
          if (!isUserPanelChange(context)) {
            return;
          }
          const prevSlot = activeSlotRef.current;
          setSlotSelection({ stageId: activeStageRef.current?.id ?? stageId, slotId: nextSlot });
          if (nextSlot !== prevSlot) {
            setOverrideActive(true);
          }
        },
      },
      overrideCamera: {
        label: 'Override Camera',
        value: overrideActive,
        onChange: (enabled: boolean, _path: string, context?: LevaOnChangeContext) => {
          if (!isUserPanelChange(context)) {
            return;
          }
          setOverrideActive(enabled);
          if (!enabled) {
            clearDevTunerCameraOverride(sceneBridge);
          }
        },
      },
      'Preview Slot Overlay': leva.button(() => {
        const state = useMuseumStore.getState();
        const slot = activeSlotRef.current;

        if (state.phase === 'INTRO_IDLE') {
          state.dispatch({ type: 'RESUME', stageIndex: state.stageIndex });
          state.dispatch({ type: 'REVEAL_DONE' });
        } else if (state.phase === 'INTRO_FLYTHROUGH') {
          state.dispatch({ type: 'SKIP_INTRO' });
          state.dispatch({ type: 'REVEAL_DONE' });
        } else if (state.phase === 'OUTRO') {
          state.dispatch({ type: 'GO_TO', stageIndex: state.stageIndex });
          state.dispatch({ type: 'REVEAL_DONE' });
        } else if (state.phase === 'SLIDE_MATERIALIZING') {
          state.dispatch({ type: 'REVEAL_DONE' });
        }

        if (slot === 'desktopInspect' || slot === 'mobileInspect') {
          if (useMuseumStore.getState().phase === 'HOTSPOT_INSPECT') {
            state.dispatch({ type: 'CLOSE' });
          }
          state.dispatch({ type: 'OPEN_DOSSIER' });
          return;
        }

        if (slot.startsWith(HOTSPOT_SLOT_PREFIX) || slot.startsWith(HOTSPOT_MOBILE_SLOT_PREFIX)) {
          const hotspotId = slot.startsWith(HOTSPOT_MOBILE_SLOT_PREFIX)
            ? slot.slice(HOTSPOT_MOBILE_SLOT_PREFIX.length)
            : slot.slice(HOTSPOT_SLOT_PREFIX.length);
          if (useMuseumStore.getState().phase === 'DOSSIER_INSPECT') {
            state.dispatch({ type: 'CLOSE' });
          }
          state.dispatch({ type: 'OPEN_HOTSPOT', hotspotId });
          return;
        }

        if (
          useMuseumStore.getState().phase === 'DOSSIER_INSPECT' ||
          useMuseumStore.getState().phase === 'HOTSPOT_INSPECT'
        ) {
          state.dispatch({ type: 'CLOSE' });
        }
      }),
    }),
    { store },
    [stageId, stageOptions, slotOptions, jumpToStageFromAnyPhase],
  ) as [Record<string, unknown>, (values: Record<string, unknown>) => void];

  React.useEffect(() => {
    setStageControls({ stage: stageId, slot: activeSlotId, overrideCamera: overrideActive });
  }, [activeSlotId, overrideActive, setStageControls, stageId]);

  const initialPose = React.useMemo<CameraPose>(() => {
    if (!activeStage) {
      return { position: [0, 1.2, 3.6], target: [0, 0.5, 0], fov: 40 };
    }
    return resolveSlotPose(activeStage, activeSlotId);
  }, [activeSlotId, activeStage]);

  const markPoseEdited = React.useCallback(
    (_value: number, _path: string, context?: LevaOnChangeContext) => {
      if (!isUserPanelChange(context)) {
        return;
      }
      if (!isSyncingPoseRef.current && !overrideActiveRef.current) {
        setOverrideActive(true);
      }
    },
    [],
  );

  // Folder 2: Live Camera Pose sliders
  const [poseValues, setPoseControls] = leva.useControls(
    'Camera Pose',
    () => ({
      posX: {
        label: 'Pos X',
        value: initialPose.position[0],
        min: -6,
        max: 6,
        step: 0.01,
        transient: false,
        onChange: markPoseEdited,
      },
      posY: {
        label: 'Pos Y',
        value: initialPose.position[1],
        min: -1,
        max: 6,
        step: 0.01,
        transient: false,
        onChange: markPoseEdited,
      },
      posZ: {
        label: 'Pos Z',
        value: initialPose.position[2],
        min: -6,
        max: 8,
        step: 0.01,
        transient: false,
        onChange: markPoseEdited,
      },
      targetX: {
        label: 'Target X',
        value: initialPose.target[0],
        min: -3,
        max: 3,
        step: 0.01,
        transient: false,
        onChange: markPoseEdited,
      },
      targetY: {
        label: 'Target Y',
        value: initialPose.target[1],
        min: -1.5,
        max: 3,
        step: 0.01,
        transient: false,
        onChange: markPoseEdited,
      },
      targetZ: {
        label: 'Target Z',
        value: initialPose.target[2],
        min: -3,
        max: 3,
        step: 0.01,
        transient: false,
        onChange: markPoseEdited,
      },
      fov: {
        label: 'FOV',
        value: initialPose.fov ?? 40,
        min: 20,
        max: 70,
        step: 1,
        transient: false,
        onChange: markPoseEdited,
      },
    }),
    { store },
    [markPoseEdited],
  ) as [PoseControlValues, (values: Partial<PoseControlValues>) => void];

  // Sync sliders cleanly whenever active stage, slot, or reset revision changes.
  React.useEffect(() => {
    if (!activeStage) {
      return;
    }
    const pose = resolveSlotPose(
      activeStage,
      activeSlotId,
      overridesByStageRef.current[activeStage.id],
    );
    isSyncingPoseRef.current = true;
    setPoseControls({
      posX: pose.position[0],
      posY: pose.position[1],
      posZ: pose.position[2],
      targetX: pose.target[0],
      targetY: pose.target[1],
      targetZ: pose.target[2],
      fov: pose.fov ?? 40,
    });

    if (overrideActiveRef.current) {
      setDevTunerCameraOverride(sceneBridge, pose.position, pose.target, pose.fov ?? 40);
    }

    const frameId = window.requestAnimationFrame(() => {
      isSyncingPoseRef.current = false;
    });
    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [activeSlotId, activeStage, resetRevision, sceneBridge, setPoseControls]);

  // Push slider edits into the mutable scene bridge & persist in-memory per stage/slot.
  React.useEffect(() => {
    const stage = activeStageRef.current;
    if (!stage) {
      return;
    }

    const nextPose: CameraPose = {
      position: [
        roundCoord(poseValues.posX),
        roundCoord(poseValues.posY),
        roundCoord(poseValues.posZ),
      ],
      target: [
        roundCoord(poseValues.targetX),
        roundCoord(poseValues.targetY),
        roundCoord(poseValues.targetZ),
      ],
      fov: roundCoord(poseValues.fov, 1),
    };

    if (overrideActive) {
      setDevTunerCameraOverride(
        sceneBridge,
        nextPose.position,
        nextPose.target,
        nextPose.fov ?? 40,
      );
    } else {
      clearDevTunerCameraOverride(sceneBridge);
    }

    if (!isSyncingPoseRef.current) {
      const existing = overridesByStageRef.current[stage.id] ?? {};
      overridesByStageRef.current[stage.id] = {
        ...existing,
        [activeSlotRef.current]: nextPose,
      };
    }
  }, [
    overrideActive,
    poseValues.fov,
    poseValues.posX,
    poseValues.posY,
    poseValues.posZ,
    poseValues.targetX,
    poseValues.targetY,
    poseValues.targetZ,
    sceneBridge,
  ]);

  // Folder 3: Appearance & Preview toggles
  const [, setAppearanceControls] = leva.useControls(
    'Appearance',
    () => ({
      selectiveBloom: {
        label: 'Selective Bloom',
        value: bloomOverride ?? true,
        onChange: (enabled: boolean, _path: string, context?: LevaOnChangeContext) => {
          if (!isUserPanelChange(context)) {
            return;
          }
          onChangeBloomOverride(enabled);
        },
      },
      hideHud: {
        label: 'Hide HUD Overlays',
        value: hideHud,
        onChange: (hidden: boolean, _path: string, context?: LevaOnChangeContext) => {
          if (!isUserPanelChange(context)) {
            return;
          }
          onChangeHideHud(hidden);
        },
      },
    }),
    { store },
    [stageId],
  ) as [Record<string, unknown>, (values: Record<string, unknown>) => void];

  React.useEffect(() => {
    setAppearanceControls({
      selectiveBloom: bloomOverride ?? true,
      hideHud,
    });
  }, [bloomOverride, hideHud, setAppearanceControls]);

  // Folder 4: Export & Capture actions
  leva.useControls(
    'Export & Poster',
    () => ({
      'Reset Active Slot': leva.button(() => {
        const stage = activeStageRef.current;
        if (!stage) {
          return;
        }
        const stageOverrides = overridesByStageRef.current[stage.id];
        if (stageOverrides) {
          const nextOverrides: TunerSlotOverrides = { ...stageOverrides };
          delete nextOverrides[activeSlotRef.current];
          overridesByStageRef.current[stage.id] = nextOverrides;
        }
        setResetRevision((prev) => prev + 1);
        showTransientStatus(`Reset ${activeSlotRef.current} to stages.ts baseline.`);
      }),
      'Copy Stage Camera JSON': leva.button(() => {
        const stage = activeStageRef.current;
        if (!stage) {
          return;
        }
        const snippet = formatStageCameraSnippet(stage, overridesByStageRef.current[stage.id]);
        void copyTextToClipboard(snippet).then((copied) => {
          if (copied) {
            showTransientStatus(`Copied ${stage.id} snippet to clipboard.`);
          } else {
            showTransientStatus('Clipboard permission blocked — copy from prompt fallback.');
          }
        });
      }),
      'Capture Poster (1600x900)': leva.button(() => {
        const stage = activeStageRef.current;
        const capture = sceneBridge.devTuner.capturePoster;
        if (!stage || !capture) {
          showTransientStatus('3D canvas is not ready for poster capture.');
          return;
        }
        const backgroundHex = stage.cinematicTheme.skyHorizon;

        showTransientStatus(`Capturing ${stage.id} (1600×900)...`);
        void capture({
          width: POSTER_CAPTURE_WIDTH,
          height: POSTER_CAPTURE_HEIGHT,
          backgroundHex,
        })
          .then((blob) => {
            const filename = `${stage.id}-raw.png`;
            triggerBlobDownload(blob, filename);
            showTransientStatus(
              `Saved ${filename} (${Math.round(blob.size / 1024)} KB). Run npm run museum:prepare-poster.`,
            );
          })
          .catch(() => {
            showTransientStatus('Poster capture failed on the active WebGL surface.');
          });
      }),
    }),
    { store },
    [sceneBridge, showTransientStatus],
  );

  // Release override cleanly on unmount.
  React.useEffect(() => {
    return () => {
      clearDevTunerCameraOverride(sceneBridge);
      onChangeBloomOverride(null);
      onChangeHideHud(false);
    };
  }, [onChangeBloomOverride, onChangeHideHud, sceneBridge]);

  const isIntroOrOutro =
    phase === 'INTRO_IDLE' || phase === 'INTRO_FLYTHROUGH' || phase === 'OUTRO';

  return (
    <aside
      aria-label="Development camera tuner"
      data-museum-scrollable="true"
      className="pointer-events-auto fixed top-20 left-4 z-[70] flex max-h-[calc(100dvh-6rem)] w-[336px] flex-col gap-2 overflow-y-auto overscroll-contain rounded-xl"
    >
      {isIntroOrOutro ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-[#d9a05b]/40 bg-[#171c19]/95 px-3 py-2 font-mono text-[11px] text-[#edeae2] shadow-lg backdrop-blur-md">
          <span>In {phase}</span>
          <button
            type="button"
            onClick={() => {
              jumpToStageFromAnyPhase(stageIndex);
            }}
            className="rounded-md bg-[#d9a05b] px-2.5 py-1 font-semibold text-[#101311] hover:bg-[#e5b271]"
          >
            Jump to Stage
          </button>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-white/10 shadow-2xl">
        <leva.LevaPanel
          store={store}
          fill
          flat
          collapsed={false}
          hideCopyButton
          theme={ARCHIVAL_LEVA_THEME}
          titleBar={{ title: 'Museum Camera Tuner (DEV)', drag: false, filter: false }}
        />
      </div>

      {statusMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-[#d9a05b]/40 bg-[#171c19]/95 px-3 py-2 font-mono text-[11px] leading-snug text-[#edeae2] shadow-lg backdrop-blur-md"
        >
          {statusMessage}
        </div>
      ) : null}
    </aside>
  );
}

/**
 * Strictly development-only camera tuning and `1600×900` poster capture workbench.
 * Dynamically loads `leva` inside `useEffect` behind `process.env.NODE_ENV === 'development'`
 * so production builds contain zero `leva` or tuner chunks.
 */
export function CameraTunerPanel(props: CameraTunerPanelProps) {
  const [levaModule, setLevaModule] = React.useState<LoadedLevaModule | null>(null);

  React.useEffect(() => {
    if (process.env.NODE_ENV === 'development') {
      let cancelled = false;
      void import('leva').then((loaded) => {
        if (!cancelled) {
          setLevaModule(loaded as unknown as LoadedLevaModule);
        }
      });

      return () => {
        cancelled = true;
      };
    }

    return undefined;
  }, []);

  if (process.env.NODE_ENV === 'development' && levaModule) {
    return <LevaTunerControls leva={levaModule} {...props} />;
  }

  return null;
}
