import { computeStagePose, DEFAULT_DESKTOP_FOV } from '@/lib/science-museum/camera/camera-fit';
import type { CameraPose, StageDefinition, Vec3 } from '@/lib/science-museum/types';

export type TunerSlotId =
  | 'desktopIdle'
  | 'desktopInspect'
  | 'mobileIdle'
  | 'mobileInspect'
  | `hotspot:${string}`
  | `hotspotMobile:${string}`;

export interface TunerSlotOption {
  readonly id: TunerSlotId;
  readonly label: string;
}

export type TunerSlotOverrides = Partial<Record<TunerSlotId, CameraPose>>;

export const HOTSPOT_SLOT_PREFIX = 'hotspot:';
export const HOTSPOT_MOBILE_SLOT_PREFIX = 'hotspotMobile:';

/**
 * Checks whether the `?tune=1` query parameter is explicitly enabled.
 */
export function isCameraTunerQueryEnabled(search: string): boolean {
  if (!search) {
    return false;
  }
  const params = new URLSearchParams(search);
  return params.get('tune') === '1';
}

/**
 * Rounds coordinates cleanly and normalizes `-0` to `0` so copied `stages.ts` snippets stay crisp.
 */
export function roundCoord(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function normalizeRoundedPose(pose: CameraPose, fallbackFov = DEFAULT_DESKTOP_FOV): CameraPose {
  return {
    position: [
      roundCoord(pose.position[0]),
      roundCoord(pose.position[1]),
      roundCoord(pose.position[2]),
    ],
    target: [roundCoord(pose.target[0]), roundCoord(pose.target[1]), roundCoord(pose.target[2])],
    fov: roundCoord(pose.fov ?? fallbackFov, 1),
  };
}

/**
 * Enumerates all tunable camera slots for a given `StageDefinition`:
 * `desktopIdle`, `desktopInspect`, `mobileIdle`, `mobileInspect`, plus Desktop and Mobile
 * focus slots for every declared hotspot.
 */
export function listStageTunerSlots(stage: StageDefinition): readonly TunerSlotOption[] {
  const slots: TunerSlotOption[] = [
    { id: 'desktopIdle', label: 'Desktop Idle' },
    { id: 'desktopInspect', label: 'Desktop Inspect (Dossier)' },
    { id: 'mobileIdle', label: 'Mobile Portrait Idle' },
    { id: 'mobileInspect', label: 'Mobile Portrait Inspect' },
  ];

  for (const hotspot of stage.hotspots) {
    slots.push({
      id: `${HOTSPOT_SLOT_PREFIX}${hotspot.id}`,
      label: `Hotspot: ${hotspot.id} (Desktop)`,
    });
    slots.push({
      id: `${HOTSPOT_MOBILE_SLOT_PREFIX}${hotspot.id}`,
      label: `Hotspot: ${hotspot.id} (Mobile)`,
    });
  }

  return slots;
}

/**
 * Resolves the active `CameraPose` for a tuner slot:
 * 1. In-session user override (if edited in the tuner),
 * 2. Explicit pose defined in `stages.ts`,
 * 3. Responsive `computeStagePose(...)` fallback (e.g. when a mobile override is not yet set).
 */
export function resolveSlotPose(
  stage: StageDefinition,
  slotId: TunerSlotId,
  overrides?: TunerSlotOverrides,
): CameraPose {
  const edited = overrides?.[slotId];
  if (edited) {
    return normalizeRoundedPose(edited);
  }

  if (slotId === 'desktopIdle') {
    return normalizeRoundedPose(stage.camera.desktopIdle);
  }
  if (slotId === 'desktopInspect') {
    return normalizeRoundedPose(stage.camera.desktopInspect);
  }
  if (slotId === 'mobileIdle') {
    return normalizeRoundedPose(
      stage.camera.mobileIdle ??
        computeStagePose(stage, { kind: 'mobile', orientation: 'portrait' }, 'idle'),
    );
  }
  if (slotId === 'mobileInspect') {
    return normalizeRoundedPose(
      stage.camera.mobileInspect ??
        computeStagePose(stage, { kind: 'mobile', orientation: 'portrait' }, 'inspect'),
    );
  }
  if (slotId.startsWith(HOTSPOT_SLOT_PREFIX)) {
    const hotspotId = slotId.slice(HOTSPOT_SLOT_PREFIX.length);
    const matched = stage.hotspots.find((hotspot) => hotspot.id === hotspotId);
    if (matched) {
      return normalizeRoundedPose(matched.focusCamera);
    }
  }
  if (slotId.startsWith(HOTSPOT_MOBILE_SLOT_PREFIX)) {
    const hotspotId = slotId.slice(HOTSPOT_MOBILE_SLOT_PREFIX.length);
    const matched = stage.hotspots.find((hotspot) => hotspot.id === hotspotId);
    if (matched) {
      return normalizeRoundedPose(
        matched.focusCameraMobile ??
          computeStagePose(
            stage,
            { kind: 'mobile', orientation: 'portrait' },
            'hotspot',
            hotspotId,
          ),
      );
    }
  }

  return normalizeRoundedPose(stage.camera.desktopIdle);
}

function formatVec3(vec: Vec3): string {
  return `[${roundCoord(vec[0])}, ${roundCoord(vec[1])}, ${roundCoord(vec[2])}]`;
}

function formatPoseInline(pose: CameraPose): string {
  const fovPart = pose.fov !== undefined ? `, fov: ${roundCoord(pose.fov, 1)}` : '';
  return `{ position: ${formatVec3(pose.position)}, target: ${formatVec3(pose.target)}${fovPart} }`;
}

/**
 * Formats a clean, Prettier-friendly TypeScript snippet for a single stage's `camera` and
 * `hotspots` blocks, ready to paste directly into `src/lib/science-museum/exhibits/human/stages.ts`.
 */
export function formatStageCameraSnippet(
  stage: StageDefinition,
  overrides: TunerSlotOverrides = {},
): string {
  const desktopIdle = resolveSlotPose(stage, 'desktopIdle', overrides);
  const desktopInspect = resolveSlotPose(stage, 'desktopInspect', overrides);
  const mobileIdle = overrides.mobileIdle ?? stage.camera.mobileIdle;
  const mobileInspect = overrides.mobileInspect ?? stage.camera.mobileInspect;

  const cameraLines = [
    `// ${stage.id}`,
    'camera: {',
    `  desktopIdle: ${formatPoseInline(desktopIdle)},`,
    `  desktopInspect: ${formatPoseInline(desktopInspect)},`,
  ];

  if (mobileIdle) {
    cameraLines.push(`  mobileIdle: ${formatPoseInline(normalizeRoundedPose(mobileIdle))},`);
  }
  if (mobileInspect) {
    cameraLines.push(`  mobileInspect: ${formatPoseInline(normalizeRoundedPose(mobileInspect))},`);
  }
  cameraLines.push('},');

  const hotspotLines = ['hotspots: ['];
  for (const hotspot of stage.hotspots) {
    const desktopKey: TunerSlotId = `${HOTSPOT_SLOT_PREFIX}${hotspot.id}`;
    const mobileKey: TunerSlotId = `${HOTSPOT_MOBILE_SLOT_PREFIX}${hotspot.id}`;
    const focusCamera = resolveSlotPose(stage, desktopKey, overrides);
    const focusCameraMobile = overrides[mobileKey] ?? hotspot.focusCameraMobile;

    hotspotLines.push('  {');
    hotspotLines.push(`    id: '${hotspot.id}',`);
    hotspotLines.push(`    category: '${hotspot.category}',`);
    hotspotLines.push(`    focusCamera: ${formatPoseInline(focusCamera)},`);
    if (focusCameraMobile) {
      hotspotLines.push(
        `    focusCameraMobile: ${formatPoseInline(normalizeRoundedPose(focusCameraMobile))},`,
      );
    }
    hotspotLines.push('  },');
  }
  hotspotLines.push('],');

  return [...cameraLines, ...hotspotLines].join('\n');
}
