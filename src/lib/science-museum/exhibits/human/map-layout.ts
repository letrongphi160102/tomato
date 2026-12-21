import type {
  EvolutionMapNodeDefinition,
  MapLane,
  RelatedBranchDefinition,
} from '@/lib/science-museum/types';

export const DEFAULT_MAX_YEARS_AGO = 508_000_000;
export const DEFAULT_MIN_YEARS_AGO = 10;

export const MAP_VIEWBOX_WIDTH = 600;
export const MAP_TRUNK_X = 48;
export const MAP_BRANCH_LANE_X = 336;
export const MAP_SISTER_BRANCH_LANE_X = 368;
export const MAP_TOP_PADDING = 52;
export const MAP_BOTTOM_PADDING = 64;
export const MAP_BASE_CONTENT_HEIGHT = 860;
export const MAP_MIN_MAIN_GAP = 76;
export const MAP_MIN_BRANCH_GAP = 76;

export interface EvolutionTreeLayoutOptions {
  readonly viewBoxWidth?: number;
  readonly trunkX?: number;
  readonly branchLaneX?: number;
  readonly sisterBranchLaneX?: number;
  readonly topPadding?: number;
  readonly bottomPadding?: number;
  readonly baseContentHeight?: number;
  readonly minMainGap?: number;
  readonly minBranchGap?: number;
  readonly maxYearsAgo?: number;
  readonly minYearsAgo?: number;
}

export interface PositionedExhibitNode {
  readonly stageId: string;
  readonly stageIndex: number;
  readonly lane: MapLane;
  readonly yearsAgo: number;
  readonly logPosition: number;
  readonly x: number;
  readonly y: number;
  readonly parentStageId: string | null;
  readonly parentX: number | null;
  readonly parentY: number | null;
  readonly connectorPath: string | null;
}

export interface PositionedBranchNode {
  readonly id: string;
  readonly branchesFromStageId: string;
  readonly yearsAgoStart: number;
  readonly yearsAgoEnd: number;
  readonly logStart: number;
  readonly logEnd: number;
  readonly logPosition: number;
  readonly x: number;
  readonly y: number;
  readonly parentX: number;
  readonly parentY: number;
  readonly connectorPath: string;
  readonly stubPath: string;
  readonly isNestedBranch: boolean;
}

export interface EvolutionTreeLayout {
  readonly viewBoxWidth: number;
  readonly viewBoxHeight: number;
  readonly trunkX: number;
  readonly branchLaneX: number;
  readonly trunkPath: string;
  readonly exhibitNodes: readonly PositionedExhibitNode[];
  readonly branchNodes: readonly PositionedBranchNode[];
}

/**
 * Pure logarithmic timeline projection mapping `yearsAgo` onto `[0, 1]`, where `0` corresponds
 * to `maxYearsAgo` (508M years ago, Cambrian) and `1` corresponds to `minYearsAgo` (10 years ago / today).
 *
 * Strictly monotonically increasing as `yearsAgo` decreases within `[minYearsAgo, maxYearsAgo]`,
 * and guaranteed to return a finite number in `[0, 1]` for all edge inputs (`0`, negative,
 * `> maxYearsAgo`, `NaN`, or `±Infinity`).
 */
export function computeLogTimelinePosition(
  yearsAgo: number,
  maxYearsAgo = DEFAULT_MAX_YEARS_AGO,
  minYearsAgo = DEFAULT_MIN_YEARS_AGO,
): number {
  const safeMin = Number.isFinite(minYearsAgo) && minYearsAgo > 0 ? minYearsAgo : 10;
  const safeMax =
    Number.isFinite(maxYearsAgo) && maxYearsAgo > safeMin ? maxYearsAgo : safeMin * 10;

  if (Number.isNaN(yearsAgo)) {
    return 1;
  }
  if (yearsAgo === Number.POSITIVE_INFINITY || yearsAgo >= safeMax) {
    return 0;
  }
  if (yearsAgo === Number.NEGATIVE_INFINITY || yearsAgo <= safeMin) {
    return 1;
  }

  const logMax = Math.log10(safeMax);
  const logMin = Math.log10(safeMin);
  const span = logMax - logMin;
  if (span <= 0 || !Number.isFinite(span)) {
    return 0;
  }

  const normalized = (logMax - Math.log10(yearsAgo)) / span;
  if (!Number.isFinite(normalized)) {
    return 0;
  }
  return Math.max(0, Math.min(1, normalized));
}

function roundCoord(value: number): number {
  return Math.round(value * 10) / 10;
}

function buildBranchBezierPath(
  parentX: number,
  parentY: number,
  targetX: number,
  targetY: number,
): string {
  const px = roundCoord(parentX);
  const py = roundCoord(parentY);
  const tx = roundCoord(targetX);
  const ty = roundCoord(targetY);
  const dx = tx - px;
  const dy = ty - py;

  if (Math.abs(dx) < 40) {
    // Sister-branch descent curving gracefully outward before settling into target
    const c1x = roundCoord(px + 34);
    const c1y = roundCoord(py + Math.max(18, dy * 0.35));
    const c2x = roundCoord(tx - 18);
    const c2y = roundCoord(ty - Math.max(16, dy * 0.25));
    return `M ${px} ${py} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tx} ${ty}`;
  }

  const c1x = roundCoord(px + dx * 0.56);
  const c1y = roundCoord(py + dy * 0.08);
  const c2x = roundCoord(tx - dx * 0.42);
  const c2y = roundCoord(ty - dy * 0.14);
  return `M ${px} ${py} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tx} ${ty}`;
}

function buildTerminalStubPath(x: number, y: number): string {
  const rx = roundCoord(x);
  const ry = roundCoord(y);
  const endY = roundCoord(y + 24);
  return `M ${rx} ${ry} L ${rx} ${endY}`;
}

interface RightLaneItem {
  readonly kind: 'exhibit' | 'branch';
  readonly key: string;
  readonly stageIndex: number;
  readonly parentStageId: string;
  readonly desiredY: number;
  readonly isNested: boolean;
  readonly sortOrder: number;
  y: number;
}

/**
 * Computes collision-free vertical phylogenetic tree coordinates for the 11 exhibits and
 * 5 related hominin branches, preserving strict chronological log-scale pacing while relaxing
 * dense clusters (`01/02`, `04/05/06`) so every node and Bezier branch connector reads cleanly.
 */
export function buildEvolutionTreeLayout(
  nodes: readonly EvolutionMapNodeDefinition[],
  branches: readonly RelatedBranchDefinition[],
  options: EvolutionTreeLayoutOptions = {},
): EvolutionTreeLayout {
  const viewBoxWidth = options.viewBoxWidth ?? MAP_VIEWBOX_WIDTH;
  const trunkX = options.trunkX ?? MAP_TRUNK_X;
  const branchLaneX = options.branchLaneX ?? MAP_BRANCH_LANE_X;
  const sisterBranchLaneX = options.sisterBranchLaneX ?? MAP_SISTER_BRANCH_LANE_X;
  const topPadding = options.topPadding ?? MAP_TOP_PADDING;
  const bottomPadding = options.bottomPadding ?? MAP_BOTTOM_PADDING;
  const baseContentHeight = options.baseContentHeight ?? MAP_BASE_CONTENT_HEIGHT;
  const minMainGap = options.minMainGap ?? MAP_MIN_MAIN_GAP;
  const minBranchGap = options.minBranchGap ?? MAP_MIN_BRANCH_GAP;
  const maxYearsAgo = options.maxYearsAgo ?? DEFAULT_MAX_YEARS_AGO;
  const minYearsAgo = options.minYearsAgo ?? DEFAULT_MIN_YEARS_AGO;

  // 1. Place all main-lane exhibits along `trunkX` with minimum vertical separation.
  const mainYByStageId = new Map<string, number>();
  const mainIndices: number[] = [];
  const logByStageId = new Map<string, number>();

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i]!;
    const logPos = computeLogTimelinePosition(node.yearsAgo, maxYearsAgo, minYearsAgo);
    logByStageId.set(node.stageId, logPos);
    if (node.lane === 'main') {
      mainIndices.push(i);
    }
  }

  let prevMainY = Number.NEGATIVE_INFINITY;
  for (const idx of mainIndices) {
    const node = nodes[idx]!;
    const logPos = logByStageId.get(node.stageId) ?? 0;
    const rawY = topPadding + logPos * baseContentHeight;
    const y =
      prevMainY === Number.NEGATIVE_INFINITY ? rawY : Math.max(rawY, prevMainY + minMainGap);
    mainYByStageId.set(node.stageId, y);
    prevMainY = y;
  }

  // 2. Identify branch-lane exhibits (e.g., `stage-07-neanderthal`) and their nearest preceding main parent.
  const branchExhibitParentByStageId = new Map<string, string>();
  const branchExhibitSet = new Set<string>();
  let lastMainStageId: string | null = null;
  for (const node of nodes) {
    if (node.lane === 'main') {
      lastMainStageId = node.stageId;
    } else {
      branchExhibitSet.add(node.stageId);
      if (lastMainStageId !== null) {
        branchExhibitParentByStageId.set(node.stageId, lastMainStageId);
      }
    }
  }

  // 3. Collect all right-lane occupants (branch-lane exhibits + related branches) and relax vertical spacing.
  const rightItems: RightLaneItem[] = [];

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i]!;
    if (node.lane !== 'branch') {
      continue;
    }
    const parentStageId = branchExhibitParentByStageId.get(node.stageId) ?? nodes[0]?.stageId ?? '';
    const parentY = mainYByStageId.get(parentStageId) ?? topPadding;
    const logPos = logByStageId.get(node.stageId) ?? 0.5;
    const desiredY = Math.max(parentY + 32, topPadding + logPos * baseContentHeight);

    rightItems.push({
      kind: 'exhibit',
      key: node.stageId,
      stageIndex: i,
      parentStageId,
      desiredY,
      isNested: false,
      sortOrder: logPos,
      y: desiredY,
    });
  }

  for (let i = 0; i < branches.length; i += 1) {
    const branch = branches[i]!;
    const logStart = computeLogTimelinePosition(branch.yearsAgoStart, maxYearsAgo, minYearsAgo);
    const logEnd = computeLogTimelinePosition(branch.yearsAgoEnd, maxYearsAgo, minYearsAgo);
    const logMid = (logStart + logEnd) / 2;
    const isNested = branchExhibitSet.has(branch.branchesFromStageId);

    const parentMainY = mainYByStageId.get(branch.branchesFromStageId);
    const parentAnchorY = parentMainY ?? topPadding + logStart * baseContentHeight;
    // Nested sister branches (like Denisovans branching from Neanderthals) sort right beneath their parent exhibit.
    const parentLog = logByStageId.get(branch.branchesFromStageId) ?? logMid;
    const sortOrder = isNested ? parentLog + 0.015 : logMid;
    const desiredY = Math.max(parentAnchorY + 28, topPadding + sortOrder * baseContentHeight);

    rightItems.push({
      kind: 'branch',
      key: branch.id,
      stageIndex: i,
      parentStageId: branch.branchesFromStageId,
      desiredY,
      isNested,
      sortOrder,
      y: desiredY,
    });
  }

  rightItems.sort((a, b) => a.sortOrder - b.sortOrder || a.stageIndex - b.stageIndex);

  let prevBranchY = Number.NEGATIVE_INFINITY;
  const resolvedRightY = new Map<string, number>();

  for (const item of rightItems) {
    const parentResolvedY =
      mainYByStageId.get(item.parentStageId) ??
      resolvedRightY.get(item.parentStageId) ??
      topPadding;
    const floorY = Math.max(item.desiredY, parentResolvedY + 24);
    const y =
      prevBranchY === Number.NEGATIVE_INFINITY
        ? floorY
        : Math.max(floorY, prevBranchY + minBranchGap);
    item.y = y;
    resolvedRightY.set(item.key, y);
    prevBranchY = y;
  }

  // 4. Assemble positioned exhibit nodes.
  const exhibitNodes: PositionedExhibitNode[] = [];
  const exhibitById = new Map<string, PositionedExhibitNode>();

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i]!;
    const logPosition = logByStageId.get(node.stageId) ?? 0;

    if (node.lane === 'main') {
      const y = roundCoord(mainYByStageId.get(node.stageId) ?? topPadding);
      const positioned: PositionedExhibitNode = {
        stageId: node.stageId,
        stageIndex: i,
        lane: 'main',
        yearsAgo: node.yearsAgo,
        logPosition,
        x: trunkX,
        y,
        parentStageId: null,
        parentX: null,
        parentY: null,
        connectorPath: null,
      };
      exhibitNodes.push(positioned);
      exhibitById.set(node.stageId, positioned);
    } else {
      const parentStageId = branchExhibitParentByStageId.get(node.stageId) ?? null;
      const parentY =
        parentStageId !== null ? roundCoord(mainYByStageId.get(parentStageId) ?? topPadding) : null;
      const parentX = parentStageId !== null ? trunkX : null;
      const y = roundCoord(resolvedRightY.get(node.stageId) ?? topPadding);
      const connectorPath =
        parentX !== null && parentY !== null
          ? buildBranchBezierPath(parentX, parentY, branchLaneX, y)
          : null;

      const positioned: PositionedExhibitNode = {
        stageId: node.stageId,
        stageIndex: i,
        lane: 'branch',
        yearsAgo: node.yearsAgo,
        logPosition,
        x: branchLaneX,
        y,
        parentStageId,
        parentX,
        parentY,
        connectorPath,
      };
      exhibitNodes.push(positioned);
      exhibitById.set(node.stageId, positioned);
    }
  }

  // 5. Assemble positioned related branch nodes anchored to their resolved parent exhibit node.
  const branchNodes: PositionedBranchNode[] = [];
  for (const branch of branches) {
    const parent = exhibitById.get(branch.branchesFromStageId) ?? exhibitNodes[0];
    if (!parent) {
      continue;
    }

    const logStart = computeLogTimelinePosition(branch.yearsAgoStart, maxYearsAgo, minYearsAgo);
    const logEnd = computeLogTimelinePosition(branch.yearsAgoEnd, maxYearsAgo, minYearsAgo);
    const logPosition = (logStart + logEnd) / 2;
    const isNestedBranch = parent.lane === 'branch';
    const x = isNestedBranch ? sisterBranchLaneX : branchLaneX;
    const y = roundCoord(resolvedRightY.get(branch.id) ?? parent.y + minBranchGap);

    branchNodes.push({
      id: branch.id,
      branchesFromStageId: branch.branchesFromStageId,
      yearsAgoStart: branch.yearsAgoStart,
      yearsAgoEnd: branch.yearsAgoEnd,
      logStart,
      logEnd,
      logPosition,
      x,
      y,
      parentX: parent.x,
      parentY: parent.y,
      connectorPath: buildBranchBezierPath(parent.x, parent.y, x, y),
      stubPath: buildTerminalStubPath(x, y),
      isNestedBranch,
    });
  }

  const mainNodes = exhibitNodes.filter((n) => n.lane === 'main');
  const firstMain = mainNodes[0];
  const lastMain = mainNodes[mainNodes.length - 1];
  const trunkPath =
    firstMain && lastMain
      ? `M ${roundCoord(trunkX)} ${roundCoord(firstMain.y)} L ${roundCoord(trunkX)} ${roundCoord(lastMain.y)}`
      : '';

  const maxY = Math.max(
    baseContentHeight,
    ...exhibitNodes.map((n) => n.y),
    ...branchNodes.map((b) => b.y + 28),
  );
  const viewBoxHeight = Math.ceil(maxY + bottomPadding);

  return {
    viewBoxWidth,
    viewBoxHeight,
    trunkX,
    branchLaneX,
    trunkPath,
    exhibitNodes,
    branchNodes,
  };
}
