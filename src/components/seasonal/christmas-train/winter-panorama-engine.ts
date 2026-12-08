/**
 * Hybrid High-FPS Canvas 2D Winter Panorama & 3-Depth Snowfall Engine.
 *
 * Performance principles:
 * - Pre-bakes all vector scenery (clouds, mountains, Christmas village, Ferris wheel,
 *   snow-dusted pines, aurora, sun/moon glow, and 3-depth snowflake sprites) ONCE per
 *   theme onto DPR-capped (<= 1.5x) offscreen canvases.
 * - Renders each animation frame via fast GPU-accelerated `drawImage()` blits (~1-2ms/frame)
 *   inside ONE unified `requestAnimationFrame` loop (zero giant DOM SVG re-rasterizations).
 * - Drives desktop 2.5D pointer parallax and portrait-mobile horizontal auto-pan directly on
 *   DOM element refs (0 React re-renders per second during animation).
 * - Smoothly crossfades Light <-> Dark mode over 400ms synchronized with CSS transitions.
 * - Safe to import and unit-test in Node/SSR/Vitest without DOM APIs.
 */

export type PanoramaTheme = 'light' | 'dark';

export interface PanoramaSnowflake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  phase: number;
  swayAmp: number;
  swayFreq: number;
  /** 0 = distant back snow (behind train), 1 = mid back snow (behind train), 2 = near foreground snow (in front of train). */
  depth: 0 | 1 | 2;
}

export interface PanoramaDomTargets {
  readonly trainPlaneEl: HTMLElement | null;
  readonly trainTrackEl: HTMLElement | null;
  readonly cloudPlaneEl: HTMLElement | null;
}

interface StarSpec {
  readonly nx: number;
  readonly ny: number;
  readonly r: number;
  readonly phase: number;
  readonly speed: number;
}

interface PineSpec {
  readonly x: number;
  readonly baseY: number;
  readonly scale: number;
  readonly tone: 0 | 1 | 2;
}

interface ThemeTileBundle {
  readonly cloudsTile: HTMLCanvasElement;
  readonly mountainsTile: HTMLCanvasElement;
  readonly villageTile: HTMLCanvasElement;
  readonly ferrisWheelSprite: HTMLCanvasElement;
  readonly pinesTile: HTMLCanvasElement;
  readonly auroraSprite: HTMLCanvasElement | null;
  readonly celestialSprite: HTMLCanvasElement;
  readonly snowSprites: readonly [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement];
}

const TILE_WIDTH = 1200;
const CLOUDS_TILE_H = 200;
const MOUNTAINS_TILE_H = 280;
const VILLAGE_TILE_H = 260;
const PINES_TILE_H = 240;
const FERRIS_SIZE = 136;
const FERRIS_HUB_X = 872;
const FERRIS_HUB_Y = 118;

const MAX_DPR = 1.5;
const MAX_DT_SECONDS = 0.05;
const THEME_TRANSITION_MS = 400;
const DEFAULT_SNOW_COUNT = 66;

const AUTO_PAN_PERIOD_SECONDS = 20;
const MOBILE_TRAIN_WIDTH_PERCENT = 225;
const MOBILE_MAX_SHIFT_PERCENT =
  ((MOBILE_TRAIN_WIDTH_PERCENT - 100) / MOBILE_TRAIN_WIDTH_PERCENT) * 100;

// Speeds in logical px/sec scrolling LEFT-TO-RIGHT (opposite the left-facing locomotive)
const SPEED_CLOUDS = 10;
const SPEED_MOUNTAINS = 13.5;
const SPEED_VILLAGE = 29;
const SPEED_PINES = 56;
const FERRIS_RAD_PER_SEC = (Math.PI * 2) / 28;

const NIGHT_STARS: readonly StarSpec[] = [
  { nx: 0.04, ny: 0.1, phase: 0.2, speed: 1.8, r: 1.7 },
  { nx: 0.09, ny: 0.21, phase: 1.4, speed: 1.4, r: 1.2 },
  { nx: 0.14, ny: 0.08, phase: 2.9, speed: 1.2, r: 2.0 },
  { nx: 0.19, ny: 0.18, phase: 0.6, speed: 2.0, r: 1.3 },
  { nx: 0.24, ny: 0.12, phase: 3.7, speed: 1.5, r: 1.6 },
  { nx: 0.29, ny: 0.25, phase: 2.1, speed: 1.3, r: 1.3 },
  { nx: 0.34, ny: 0.09, phase: 4.4, speed: 1.9, r: 1.9 },
  { nx: 0.39, ny: 0.2, phase: 1.1, speed: 1.5, r: 1.2 },
  { nx: 0.44, ny: 0.12, phase: 5.0, speed: 1.6, r: 1.7 },
  { nx: 0.49, ny: 0.24, phase: 0.8, speed: 2.1, r: 1.3 },
  { nx: 0.54, ny: 0.08, phase: 3.2, speed: 1.4, r: 2.1 },
  { nx: 0.59, ny: 0.19, phase: 2.4, speed: 1.3, r: 1.3 },
  { nx: 0.64, ny: 0.11, phase: 4.8, speed: 1.8, r: 1.7 },
  { nx: 0.69, ny: 0.23, phase: 1.7, speed: 1.5, r: 1.4 },
  { nx: 0.74, ny: 0.09, phase: 5.6, speed: 1.2, r: 2.0 },
  { nx: 0.79, ny: 0.18, phase: 0.3, speed: 1.9, r: 1.2 },
  { nx: 0.84, ny: 0.11, phase: 2.7, speed: 1.5, r: 1.6 },
  { nx: 0.89, ny: 0.24, phase: 4.1, speed: 1.3, r: 1.4 },
  { nx: 0.94, ny: 0.09, phase: 1.9, speed: 1.7, r: 1.8 },
  { nx: 0.97, ny: 0.2, phase: 3.5, speed: 1.4, r: 1.2 },
  { nx: 0.07, ny: 0.33, phase: 2.2, speed: 1.4, r: 1.1 },
  { nx: 0.22, ny: 0.35, phase: 4.9, speed: 1.7, r: 1.3 },
  { nx: 0.41, ny: 0.34, phase: 0.9, speed: 1.5, r: 1.2 },
  { nx: 0.61, ny: 0.32, phase: 3.1, speed: 1.3, r: 1.4 },
  { nx: 0.81, ny: 0.35, phase: 5.2, speed: 1.8, r: 1.2 },
  { nx: 0.92, ny: 0.31, phase: 1.5, speed: 1.4, r: 1.3 },
];

const PINE_TREES: readonly PineSpec[] = [
  { x: 34, baseY: 222, scale: 0.92, tone: 0 },
  { x: 96, baseY: 228, scale: 1.12, tone: 1 },
  { x: 164, baseY: 232, scale: 0.85, tone: 2 },
  { x: 238, baseY: 224, scale: 1.05, tone: 0 },
  { x: 306, baseY: 230, scale: 1.2, tone: 1 },
  { x: 374, baseY: 234, scale: 0.9, tone: 2 },
  { x: 446, baseY: 222, scale: 1.02, tone: 0 },
  { x: 522, baseY: 230, scale: 1.16, tone: 1 },
  { x: 598, baseY: 232, scale: 0.88, tone: 2 },
  { x: 672, baseY: 224, scale: 1.1, tone: 0 },
  { x: 742, baseY: 230, scale: 1.24, tone: 1 },
  { x: 814, baseY: 234, scale: 0.94, tone: 2 },
  { x: 892, baseY: 224, scale: 1.04, tone: 0 },
  { x: 962, baseY: 230, scale: 1.18, tone: 1 },
  { x: 1034, baseY: 234, scale: 0.9, tone: 2 },
  { x: 1106, baseY: 224, scale: 1.08, tone: 0 },
  { x: 1168, baseY: 228, scale: 0.96, tone: 1 },
];

export function computeParallaxOffset(
  elapsedSeconds: number,
  speedPxPerSec: number,
  tileWidth = TILE_WIDTH,
): number {
  if (!Number.isFinite(elapsedSeconds) || !Number.isFinite(speedPxPerSec) || tileWidth <= 0) {
    return 0;
  }
  const raw = (elapsedSeconds * speedPxPerSec) % tileWidth;
  return raw < 0 ? raw + tileWidth : raw;
}

function initSnowflake(
  target: PanoramaSnowflake,
  width: number,
  height: number,
  depth: 0 | 1 | 2,
  randomizeY: boolean,
): void {
  target.depth = depth;
  target.x = Math.random() * width;
  target.y = randomizeY ? Math.random() * height : -12 - Math.random() * 24;
  target.phase = Math.random() * Math.PI * 2;

  if (depth === 0) {
    target.radius = 1.4 + Math.random() * 1.0;
    target.vy = 16 + Math.random() * 11;
    target.vx = 7 + Math.random() * 6;
    target.alpha = 0.44 + Math.random() * 0.24;
    target.swayAmp = 6 + Math.random() * 7;
    target.swayFreq = 0.7 + Math.random() * 0.45;
  } else if (depth === 1) {
    target.radius = 2.3 + Math.random() * 1.4;
    target.vy = 28 + Math.random() * 16;
    target.vx = 13 + Math.random() * 9;
    target.alpha = 0.62 + Math.random() * 0.25;
    target.swayAmp = 9 + Math.random() * 11;
    target.swayFreq = 0.9 + Math.random() * 0.55;
  } else {
    target.radius = 3.8 + Math.random() * 2.0;
    target.vy = 42 + Math.random() * 22;
    target.vx = 20 + Math.random() * 12;
    target.alpha = 0.7 + Math.random() * 0.24;
    target.swayAmp = 13 + Math.random() * 14;
    target.swayFreq = 1.1 + Math.random() * 0.65;
  }
}

export function createPanoramaSnowPool(
  count: number,
  width: number,
  height: number,
): PanoramaSnowflake[] {
  const pool: PanoramaSnowflake[] = [];
  const safeCount = Math.max(1, Math.min(120, Math.floor(count)));
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);

  for (let i = 0; i < safeCount; i += 1) {
    // 40% far back, 32% mid back, 28% near foreground
    const ratio = i / safeCount;
    const depth: 0 | 1 | 2 = ratio < 0.4 ? 0 : ratio < 0.72 ? 1 : 2;
    const flake: PanoramaSnowflake = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 2,
      alpha: 0.7,
      phase: 0,
      swayAmp: 10,
      swayFreq: 1,
      depth,
    };
    initSnowflake(flake, safeW, safeH, depth, true);
    pool.push(flake);
  }

  return pool;
}

export function stepPanoramaSnowPool(
  pool: readonly PanoramaSnowflake[],
  dtSeconds: number,
  elapsedSeconds: number,
  width: number,
  height: number,
): void {
  const dt = Math.min(MAX_DT_SECONDS, Math.max(0, dtSeconds));
  if (dt <= 0 || width <= 0 || height <= 0) {
    return;
  }

  const margin = 16;
  for (let i = 0; i < pool.length; i += 1) {
    const p = pool[i];
    if (!p) {
      continue;
    }

    const drift = Math.sin(elapsedSeconds * p.swayFreq + p.phase) * p.swayAmp;
    p.x += (p.vx + drift) * dt;
    p.y += p.vy * dt;

    if (p.y > height + margin) {
      p.y = -margin;
      p.x = Math.random() * width;
    }
    if (p.x > width + margin) {
      p.x = -margin;
    } else if (p.x < -margin) {
      p.x = width + margin;
    }
  }
}

function createBakingCanvas(
  logicalWidth: number,
  logicalHeight: number,
  scale: number,
): { readonly canvas: HTMLCanvasElement; readonly ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(logicalWidth * scale));
  canvas.height = Math.max(1, Math.round(logicalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D context unavailable');
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  return { canvas, ctx };
}

function bakeSnowSprite(
  size: number,
  core: string,
  edge: string,
  softness: number,
): HTMLCanvasElement {
  const { canvas, ctx } = createBakingCanvas(size, size, 1);
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, half * 0.08, half, half, half);
  g.addColorStop(0, core);
  g.addColorStop(softness, core);
  g.addColorStop(1, edge);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

function bakeCloudsTile(scale: number): HTMLCanvasElement {
  const { canvas, ctx } = createBakingCanvas(TILE_WIDTH, CLOUDS_TILE_H, scale);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.64)';

  const drawCloud = (ox: number, oy: number, sx: number) => {
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(sx, sx);
    ctx.beginPath();
    ctx.moveTo(12, 34);
    ctx.bezierCurveTo(20, 16, 48, 12, 66, 24);
    ctx.bezierCurveTo(80, 8, 116, 10, 128, 28);
    ctx.bezierCurveTo(146, 26, 160, 38, 156, 50);
    ctx.lineTo(0, 50);
    ctx.bezierCurveTo(-6, 42, 0, 34, 12, 34);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawCloud(82, 54, 1.0);
  drawCloud(424, 24, 1.08);
  drawCloud(786, 72, 0.96);
  drawCloud(1024, 26, 1.0);

  return canvas;
}

function bakeMountainsTile(theme: PanoramaTheme, scale: number): HTMLCanvasElement {
  const { canvas, ctx } = createBakingCanvas(TILE_WIDTH, MOUNTAINS_TILE_H, scale);
  const farColor = theme === 'dark' ? '#13223d' : '#b8d3e8';
  const farSnow = theme === 'dark' ? '#466289' : '#eef7ff';
  const midColor = theme === 'dark' ? '#0f1c33' : '#9bbbd4';
  const midSnow = theme === 'dark' ? '#385175' : '#e5f2fc';

  // Farthest alpine ridge (seamless edge y=220 at x=0 and x=1200)
  ctx.fillStyle = farColor;
  ctx.beginPath();
  ctx.moveTo(0, 220);
  ctx.lineTo(110, 132);
  ctx.lineTo(210, 184);
  ctx.lineTo(335, 88);
  ctx.lineTo(465, 178);
  ctx.lineTo(585, 112);
  ctx.lineTo(715, 186);
  ctx.lineTo(855, 78);
  ctx.lineTo(990, 168);
  ctx.lineTo(1105, 118);
  ctx.lineTo(1200, 220);
  ctx.lineTo(1200, MOUNTAINS_TILE_H);
  ctx.lineTo(0, MOUNTAINS_TILE_H);
  ctx.closePath();
  ctx.fill();

  // Far snow caps
  const drawCap = (px: number, py: number, span: number, drop: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + span, py + drop);
    ctx.lineTo(px + span * 0.45, py + drop * 0.85);
    ctx.lineTo(px, py + drop * 1.24);
    ctx.lineTo(px - span * 0.45, py + drop * 0.85);
    ctx.lineTo(px - span, py + drop * 1.05);
    ctx.closePath();
    ctx.fill();
  };

  drawCap(110, 132, 34, 24, farSnow);
  drawCap(335, 88, 43, 34, farSnow);
  drawCap(585, 112, 35, 28, farSnow);
  drawCap(855, 78, 45, 36, farSnow);
  drawCap(1105, 118, 33, 26, farSnow);

  // Mid alpine ridge (seamless edge y=236 at x=0 and x=1200)
  ctx.fillStyle = midColor;
  ctx.beginPath();
  ctx.moveTo(0, 236);
  ctx.lineTo(82, 182);
  ctx.lineTo(195, 126);
  ctx.lineTo(305, 204);
  ctx.lineTo(435, 144);
  ctx.lineTo(550, 212);
  ctx.lineTo(685, 122);
  ctx.lineTo(808, 196);
  ctx.lineTo(945, 134);
  ctx.lineTo(1065, 206);
  ctx.lineTo(1155, 170);
  ctx.lineTo(1200, 236);
  ctx.lineTo(1200, MOUNTAINS_TILE_H);
  ctx.lineTo(0, MOUNTAINS_TILE_H);
  ctx.closePath();
  ctx.fill();

  drawCap(195, 126, 37, 30, midSnow);
  drawCap(435, 144, 33, 26, midSnow);
  drawCap(685, 122, 39, 32, midSnow);
  drawCap(945, 134, 35, 28, midSnow);

  return canvas;
}

function bakeFerrisWheelSprite(theme: PanoramaTheme, scale: number): HTMLCanvasElement {
  const { canvas, ctx } = createBakingCanvas(FERRIS_SIZE, FERRIS_SIZE, scale);
  const cx = FERRIS_SIZE / 2;
  const cy = FERRIS_SIZE / 2;
  const r = 52;
  const frameColor = theme === 'dark' ? '#2c4870' : '#6a8ca8';
  const cabinColor = theme === 'dark' ? '#3a5985' : '#89a8c0';
  const bulbColor = theme === 'dark' ? '#ffd97d' : '#fff2c2';
  const isDark = theme === 'dark';

  ctx.save();
  ctx.translate(cx, cy);

  ctx.strokeStyle = frameColor;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  for (let i = 0; i < 12; i += 1) {
    const angle = (i * Math.PI) / 6;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;

    ctx.strokeStyle = frameColor;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(x, y);
    ctx.stroke();

    ctx.fillStyle = cabinColor;
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fill();

    if (isDark) {
      const glow = ctx.createRadialGradient(x, y, 0.5, x, y, 10);
      glow.addColorStop(0, 'rgba(255, 224, 130, 0.92)');
      glow.addColorStop(1, 'rgba(255, 209, 102, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = bulbColor;
    ctx.globalAlpha = isDark ? 0.96 : 0.4;
    ctx.beginPath();
    ctx.arc(x, y, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = cabinColor;
  ctx.beginPath();
  ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  return canvas;
}

function bakeVillageTile(theme: PanoramaTheme, scale: number): HTMLCanvasElement {
  const { canvas, ctx } = createBakingCanvas(TILE_WIDTH, VILLAGE_TILE_H, scale);
  const isDark = theme === 'dark';

  const hillFar = isDark ? '#13233d' : '#cde2f2';
  const hillNear = isDark ? '#0f1d33' : '#b5d2e8';
  const wall = isDark ? '#112036' : '#799ab5';
  const wallAlt = isDark ? '#0d1a2e' : '#6c8ea9';
  const roof = isDark ? '#0a1526' : '#4e708d';
  const snow = isDark ? '#587296' : '#f4f9ff';
  const win = isDark ? '#ffd166' : '#d9ecf8';
  const ferrisFrame = isDark ? '#274063' : '#6a8ca8';
  const treeColor = isDark ? '#11263d' : '#7ca2b8';

  const drawGlow = (gx: number, gy: number, gr: number) => {
    if (!isDark) {
      return;
    }
    const g = ctx.createRadialGradient(gx, gy, 1, gx, gy, gr);
    g.addColorStop(0, 'rgba(255, 230, 153, 0.85)');
    g.addColorStop(0.55, 'rgba(255, 209, 102, 0.28)');
    g.addColorStop(1, 'rgba(255, 209, 102, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fill();
  };

  // Rolling far hill (seamless y=194 at x=0 and x=1200)
  ctx.fillStyle = hillFar;
  ctx.beginPath();
  ctx.moveTo(0, 194);
  ctx.quadraticCurveTo(150, 156, 300, 184);
  ctx.quadraticCurveTo(450, 212, 600, 176);
  ctx.quadraticCurveTo(750, 140, 900, 188);
  ctx.quadraticCurveTo(1050, 210, 1200, 194);
  ctx.lineTo(1200, VILLAGE_TILE_H);
  ctx.lineTo(0, VILLAGE_TILE_H);
  ctx.closePath();
  ctx.fill();

  // Ferris wheel A-frame support legs (wheel itself rotates separately)
  ctx.strokeStyle = ferrisFrame;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(846, 186);
  ctx.lineTo(FERRIS_HUB_X, FERRIS_HUB_Y);
  ctx.lineTo(898, 186);
  ctx.moveTo(855, 162);
  ctx.lineTo(889, 162);
  ctx.stroke();

  const drawCottage = (
    x: number,
    y: number,
    w: number,
    h: number,
    roofH: number,
    useAlt: boolean,
    rows: number,
  ) => {
    ctx.fillStyle = useAlt ? wallAlt : wall;
    ctx.fillRect(x, y, w, h);

    const overhang = 7;
    const peakX = x + w / 2;
    const peakY = y - roofH;

    ctx.fillStyle = roof;
    ctx.beginPath();
    ctx.moveTo(x - overhang, y + 2);
    ctx.lineTo(peakX, peakY);
    ctx.lineTo(x + w + overhang, y + 2);
    ctx.closePath();
    ctx.fill();

    // Thick snowy roof cap
    ctx.fillStyle = snow;
    ctx.beginPath();
    ctx.moveTo(x - overhang, y + 2);
    ctx.lineTo(peakX, peakY);
    ctx.lineTo(x + w + overhang, y + 2);
    ctx.quadraticCurveTo(x + w * 0.75, y - 4, peakX, y + 3);
    ctx.quadraticCurveTo(x + w * 0.25, y - 4, x - overhang, y + 2);
    ctx.closePath();
    ctx.fill();

    // Warm cottage windows
    const winW = 10;
    const winH = 12;
    const col1 = x + w * 0.24 - winW / 2;
    const col2 = x + w * 0.76 - winW / 2;
    for (let r = 0; r < rows; r += 1) {
      const wy = y + 11 + r * 18;
      drawGlow(peakX, wy + winH / 2, 26);
      ctx.fillStyle = win;
      ctx.fillRect(col1, wy, winW, winH);
      ctx.fillRect(col2, wy, winW, winH);
    }
  };

  // Left cottage cluster
  drawCottage(84, 140, 54, 52, 32, false, 1);
  drawCottage(150, 122, 46, 70, 32, true, 2);
  drawCottage(210, 146, 62, 46, 32, false, 1);

  // Center cluster + Clock Tower
  drawCottage(372, 138, 52, 54, 32, true, 1);

  // Christmas Clock Tower
  ctx.fillStyle = wall;
  ctx.fillRect(474, 96, 38, 96);
  ctx.fillStyle = roof;
  ctx.beginPath();
  ctx.moveTo(468, 98);
  ctx.lineTo(493, 48);
  ctx.lineTo(518, 98);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = snow;
  ctx.beginPath();
  ctx.moveTo(493, 48);
  ctx.lineTo(508, 78);
  ctx.quadraticCurveTo(499, 74, 493, 80);
  ctx.quadraticCurveTo(487, 74, 478, 78);
  ctx.closePath();
  ctx.fill();

  drawGlow(493, 118, 22);
  ctx.fillStyle = win;
  ctx.strokeStyle = roof;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(493, 118, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#26354d';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(493, 118);
  ctx.lineTo(493, 112);
  ctx.moveTo(493, 118);
  ctx.lineTo(498, 119);
  ctx.stroke();

  ctx.fillStyle = win;
  ctx.beginPath();
  ctx.arc(493, 148, 6, Math.PI, 0);
  ctx.lineTo(499, 158);
  ctx.lineTo(487, 158);
  ctx.closePath();
  ctx.fill();

  drawCottage(528, 134, 58, 58, 34, false, 1);

  // Village Christmas Tree with Golden Star
  ctx.fillStyle = treeColor;
  ctx.beginPath();
  ctx.moveTo(622, 124);
  ctx.lineTo(604, 162);
  ctx.lineTo(640, 162);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(622, 144);
  ctx.lineTo(600, 186);
  ctx.lineTo(644, 186);
  ctx.closePath();
  ctx.fill();
  drawGlow(622, 121, 14);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(622, 121, 4, 0, Math.PI * 2);
  ctx.fill();

  // Right cottage cluster
  drawCottage(972, 136, 54, 56, 32, true, 1);
  drawCottage(1044, 148, 58, 46, 32, false, 1);

  // Foreground snowy town slope (seamless y=206 at x=0 and x=1200)
  ctx.fillStyle = hillNear;
  ctx.beginPath();
  ctx.moveTo(0, 206);
  ctx.quadraticCurveTo(210, 186, 420, 198);
  ctx.quadraticCurveTo(630, 210, 840, 192);
  ctx.quadraticCurveTo(1020, 184, 1200, 206);
  ctx.lineTo(1200, VILLAGE_TILE_H);
  ctx.lineTo(0, VILLAGE_TILE_H);
  ctx.closePath();
  ctx.fill();

  return canvas;
}

function bakePinesTile(theme: PanoramaTheme, scale: number): HTMLCanvasElement {
  const { canvas, ctx } = createBakingCanvas(TILE_WIDTH, PINES_TILE_H, scale);
  const isDark = theme === 'dark';
  const tones = isDark ? ['#11263d', '#0d1f33', '#0a192a'] : ['#7ca2b8', '#6189a0', '#4a738b'];
  const snowColor = isDark ? '#506c91' : '#eff7ff';
  const floorColor = isDark ? '#33445c' : '#e8f2fb';

  for (const tree of PINE_TREES) {
    ctx.save();
    ctx.translate(tree.x, tree.baseY);
    ctx.scale(tree.scale, tree.scale);

    ctx.fillStyle = tones[tree.tone] ?? tones[0] ?? '#6189a0';
    ctx.beginPath();
    ctx.moveTo(0, -116);
    ctx.lineTo(-22, -72);
    ctx.lineTo(-10, -74);
    ctx.lineTo(-32, -36);
    ctx.lineTo(-16, -38);
    ctx.lineTo(-42, 0);
    ctx.lineTo(42, 0);
    ctx.lineTo(16, -38);
    ctx.lineTo(32, -36);
    ctx.lineTo(10, -74);
    ctx.lineTo(22, -72);
    ctx.closePath();
    ctx.fill();

    // Snow-dusted pine bough tips
    ctx.fillStyle = snowColor;
    ctx.beginPath();
    ctx.moveTo(0, -116);
    ctx.lineTo(-13, -90);
    ctx.quadraticCurveTo(-6, -86, 0, -92);
    ctx.quadraticCurveTo(6, -86, 13, -90);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.moveTo(-15, -72);
    ctx.lineTo(-25, -54);
    ctx.quadraticCurveTo(-16, -51, -8, -56);
    ctx.quadraticCurveTo(0, -50, 8, -56);
    ctx.quadraticCurveTo(16, -51, 25, -54);
    ctx.lineTo(15, -72);
    ctx.quadraticCurveTo(6, -66, 0, -70);
    ctx.quadraticCurveTo(-6, -66, -15, -72);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(-24, -36);
    ctx.lineTo(-34, -18);
    ctx.quadraticCurveTo(-22, -14, -12, -20);
    ctx.quadraticCurveTo(0, -13, 12, -20);
    ctx.quadraticCurveTo(22, -14, 34, -18);
    ctx.lineTo(24, -36);
    ctx.quadraticCurveTo(12, -29, 0, -33);
    ctx.quadraticCurveTo(-12, -29, -24, -36);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  ctx.fillStyle = floorColor;
  ctx.fillRect(0, 214, TILE_WIDTH, 30);

  return canvas;
}

function bakeAuroraSprite(scale: number): HTMLCanvasElement {
  const w = 1280;
  const h = 240;
  const { canvas, ctx } = createBakingCanvas(w, h, scale);

  const gradA = ctx.createLinearGradient(0, 24, 0, 218);
  gradA.addColorStop(0, 'rgba(52, 211, 153, 0)');
  gradA.addColorStop(0.32, 'rgba(52, 211, 153, 0.22)');
  gradA.addColorStop(0.58, 'rgba(56, 189, 248, 0.18)');
  gradA.addColorStop(1, 'rgba(129, 140, 248, 0)');
  ctx.fillStyle = gradA;
  ctx.beginPath();
  ctx.moveTo(0, 84);
  ctx.quadraticCurveTo(320, 14, 640, 78);
  ctx.quadraticCurveTo(960, 134, w, 64);
  ctx.lineTo(w, 206);
  ctx.quadraticCurveTo(960, 146, 640, 198);
  ctx.quadraticCurveTo(320, 156, 0, 212);
  ctx.closePath();
  ctx.fill();

  const gradB = ctx.createLinearGradient(0, 0, 0, 180);
  gradB.addColorStop(0, 'rgba(96, 165, 250, 0)');
  gradB.addColorStop(0.42, 'rgba(45, 212, 191, 0.16)');
  gradB.addColorStop(0.7, 'rgba(167, 139, 250, 0.14)');
  gradB.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = gradB;
  ctx.beginPath();
  ctx.moveTo(0, 44);
  ctx.quadraticCurveTo(360, 108, 720, 34);
  ctx.quadraticCurveTo(1040, 84, w, 48);
  ctx.lineTo(w, 164);
  ctx.quadraticCurveTo(960, 124, 640, 156);
  ctx.quadraticCurveTo(320, 120, 0, 152);
  ctx.closePath();
  ctx.fill();

  return canvas;
}

function bakeCelestialSprite(theme: PanoramaTheme, scale: number): HTMLCanvasElement {
  const size = 240;
  const { canvas, ctx } = createBakingCanvas(size, size, scale);
  const c = size / 2;

  if (theme === 'light') {
    const sunHalo = ctx.createRadialGradient(c, c, 8, c, c, 114);
    sunHalo.addColorStop(0, 'rgba(255, 254, 244, 0.96)');
    sunHalo.addColorStop(0.28, 'rgba(255, 243, 196, 0.54)');
    sunHalo.addColorStop(1, 'rgba(216, 238, 255, 0)');
    ctx.fillStyle = sunHalo;
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = 'rgba(255, 253, 245, 0.94)';
    ctx.beginPath();
    ctx.arc(c, c, 24, 0, Math.PI * 2);
    ctx.fill();
    return canvas;
  }

  // Dark Mode — Crescent Moon + Soft Atmospheric Halo
  const moonHalo = ctx.createRadialGradient(c, c, 8, c, c, 86);
  moonHalo.addColorStop(0, 'rgba(255, 248, 220, 0.44)');
  moonHalo.addColorStop(0.55, 'rgba(147, 197, 253, 0.14)');
  moonHalo.addColorStop(1, 'rgba(10, 17, 40, 0)');
  ctx.fillStyle = moonHalo;
  ctx.fillRect(0, 0, size, size);

  // Crisp crescent cutout via offscreen destination-out on a mini temp canvas
  const moonTemp = createBakingCanvas(72, 72, scale);
  moonTemp.ctx.fillStyle = '#fff7d6';
  moonTemp.ctx.beginPath();
  moonTemp.ctx.arc(36, 36, 25, 0, Math.PI * 2);
  moonTemp.ctx.fill();
  moonTemp.ctx.globalCompositeOperation = 'destination-out';
  moonTemp.ctx.beginPath();
  moonTemp.ctx.arc(47, 29, 21, 0, Math.PI * 2);
  moonTemp.ctx.fill();

  ctx.drawImage(moonTemp.canvas, c - 36, c - 36, 72, 72);
  return canvas;
}

function buildThemeBundle(theme: PanoramaTheme, bakeScale: number): ThemeTileBundle {
  const isDark = theme === 'dark';
  return {
    cloudsTile: bakeCloudsTile(bakeScale),
    mountainsTile: bakeMountainsTile(theme, bakeScale),
    villageTile: bakeVillageTile(theme, bakeScale),
    ferrisWheelSprite: bakeFerrisWheelSprite(theme, bakeScale),
    pinesTile: bakePinesTile(theme, bakeScale),
    auroraSprite: isDark ? bakeAuroraSprite(bakeScale) : null,
    celestialSprite: bakeCelestialSprite(theme, bakeScale),
    snowSprites: isDark
      ? [
          bakeSnowSprite(16, 'rgba(226, 238, 255, 0.92)', 'rgba(226, 238, 255, 0)', 0.42),
          bakeSnowSprite(24, 'rgba(241, 247, 255, 0.95)', 'rgba(226, 238, 255, 0)', 0.36),
          bakeSnowSprite(32, 'rgba(255, 255, 255, 0.92)', 'rgba(203, 224, 255, 0)', 0.24),
        ]
      : [
          bakeSnowSprite(16, 'rgba(255, 255, 255, 0.92)', 'rgba(186, 214, 242, 0)', 0.48),
          bakeSnowSprite(24, 'rgba(255, 255, 255, 0.96)', 'rgba(176, 208, 238, 0)', 0.42),
          bakeSnowSprite(32, 'rgba(255, 255, 255, 0.95)', 'rgba(164, 200, 234, 0)', 0.3),
        ],
  };
}

function drawTiledStrip(
  ctx: CanvasRenderingContext2D,
  tile: HTMLCanvasElement,
  viewWidth: number,
  topY: number,
  tileLogicalWidth: number,
  tileLogicalHeight: number,
  scrollOffsetPx: number,
  pointerOffsetX: number,
): void {
  const startX = ((scrollOffsetPx + pointerOffsetX) % tileLogicalWidth) - tileLogicalWidth;
  for (let x = startX; x < viewWidth + tileLogicalWidth; x += tileLogicalWidth) {
    ctx.drawImage(tile, x, topY, tileLogicalWidth, tileLogicalHeight);
  }
}

export class WinterPanoramaEngine {
  private readonly bgCanvas: HTMLCanvasElement;
  private readonly bgCtx: CanvasRenderingContext2D | null;
  private readonly fgCanvas: HTMLCanvasElement;
  private readonly fgCtx: CanvasRenderingContext2D | null;
  private domTargets: PanoramaDomTargets = {
    trainPlaneEl: null,
    trainTrackEl: null,
    cloudPlaneEl: null,
  };

  private width = 0;
  private height = 0;
  private dpr = 1;
  private isCompactViewport = false;
  private reducedMotion = false;
  private running = false;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedSeconds = 0;

  private activeTheme: PanoramaTheme;
  private prevTheme: PanoramaTheme | null = null;
  private themeTransitionStartMs = 0;
  private bundles: Partial<Record<PanoramaTheme, ThemeTileBundle>> = {};
  private snowPool: PanoramaSnowflake[] = [];

  // Direct-DOM 2.5D pointer parallax (zero React re-renders)
  private pointerTargetX = 0;
  private pointerTargetY = 0;
  private pointerCurrentX = 0;
  private pointerCurrentY = 0;

  // Direct-DOM portrait-mobile horizontal auto-pan & swipe state (zero React re-renders)
  private mobilePan = 0;
  private mobilePhase = 0;
  private mobileDragging = false;
  private mobileResumeAtMs = 0;

  constructor(
    bgCanvas: HTMLCanvasElement,
    fgCanvas: HTMLCanvasElement,
    initialTheme: PanoramaTheme,
    snowCount = DEFAULT_SNOW_COUNT,
  ) {
    this.bgCanvas = bgCanvas;
    this.bgCtx = bgCanvas.getContext('2d', { alpha: false });
    this.fgCanvas = fgCanvas;
    this.fgCtx = fgCanvas.getContext('2d', { alpha: true });
    this.activeTheme = initialTheme;
    this.snowPool = createPanoramaSnowPool(snowCount, 1280, 720);
  }

  setDomTargets(targets: PanoramaDomTargets): void {
    this.domTargets = targets;
    this.applyDomTransforms();
  }

  private getOrBakeBundle(theme: PanoramaTheme): ThemeTileBundle | null {
    if (typeof document === 'undefined') {
      return null;
    }
    const existing = this.bundles[theme];
    if (existing) {
      return existing;
    }
    try {
      const bundle = buildThemeBundle(theme, Math.max(1, this.dpr));
      this.bundles[theme] = bundle;
      return bundle;
    } catch {
      return null;
    }
  }

  resize(logicalWidth: number, logicalHeight: number, rawDpr = 1, compact = false): void {
    const nextW = Math.max(1, Math.round(logicalWidth));
    const nextH = Math.max(1, Math.round(logicalHeight));
    const nextDpr = Math.min(MAX_DPR, Math.max(1, rawDpr));

    const prevW = this.width;
    const prevH = this.height;
    const dprChanged = Math.abs(nextDpr - this.dpr) > 0.05;

    this.width = nextW;
    this.height = nextH;
    this.dpr = nextDpr;
    this.isCompactViewport = compact;

    const pixelW = Math.round(nextW * nextDpr);
    const pixelH = Math.round(nextH * nextDpr);
    this.bgCanvas.width = pixelW;
    this.bgCanvas.height = pixelH;
    this.fgCanvas.width = pixelW;
    this.fgCanvas.height = pixelH;

    if (dprChanged) {
      this.bundles = {};
    }

    if (prevW > 0 && prevH > 0) {
      const sx = nextW / prevW;
      const sy = nextH / prevH;
      for (const flake of this.snowPool) {
        flake.x *= sx;
        flake.y *= sy;
      }
    } else {
      for (const flake of this.snowPool) {
        flake.x = Math.random() * nextW;
        flake.y = Math.random() * nextH;
      }
    }

    if (!compact) {
      this.mobilePan = 0;
    }

    this.applyDomTransforms();
    this.renderFrame(typeof performance !== 'undefined' ? performance.now() : 0);
  }

  setTheme(nextTheme: PanoramaTheme): void {
    if (this.activeTheme === nextTheme) {
      return;
    }
    this.prevTheme = this.activeTheme;
    this.activeTheme = nextTheme;
    this.themeTransitionStartMs = typeof performance !== 'undefined' ? performance.now() : 0;
    this.getOrBakeBundle(nextTheme);
    this.renderFrame(this.themeTransitionStartMs);
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      this.pointerTargetX = 0;
      this.pointerTargetY = 0;
      this.pointerCurrentX = 0;
      this.pointerCurrentY = 0;
      this.applyDomTransforms();
      this.pause();
      this.renderFrame(typeof performance !== 'undefined' ? performance.now() : 0);
    }
  }

  setPointerTarget(normX: number, normY: number): void {
    if (this.reducedMotion || this.isCompactViewport) {
      return;
    }
    this.pointerTargetX = Math.max(-1, Math.min(1, normX));
    this.pointerTargetY = Math.max(-1, Math.min(1, normY));
  }

  resetPointer(): void {
    this.pointerTargetX = 0;
    this.pointerTargetY = 0;
  }

  getMobilePan(): number {
    return this.mobilePan;
  }

  setMobileDragState(dragging: boolean, resumeDelayMs = 0): void {
    this.mobileDragging = dragging;
    if (!dragging && resumeDelayMs > 0 && typeof performance !== 'undefined') {
      this.mobileResumeAtMs = performance.now() + resumeDelayMs;
    }
  }

  setMobilePanDirect(nextPan: number): void {
    const clamped = Math.min(1, Math.max(0, nextPan));
    this.mobilePan = clamped;
    this.mobilePhase = Math.acos(Math.min(1, Math.max(-1, 1 - clamped * 2)));
    this.applyDomTransforms();
  }

  start(): void {
    if (this.running || this.reducedMotion || typeof window === 'undefined') {
      return;
    }
    this.running = true;
    this.lastTimestamp = 0;
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  pause(): void {
    this.running = false;
    if (this.rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.lastTimestamp = 0;
  }

  renderStaticSnapshot(): void {
    this.pause();
    this.applyDomTransforms();
    this.renderFrame(typeof performance !== 'undefined' ? performance.now() : 0);
  }

  destroy(): void {
    this.pause();
    this.bundles = {};
    this.snowPool = [];
    this.domTargets = { trainPlaneEl: null, trainTrackEl: null, cloudPlaneEl: null };
  }

  private readonly tick = (timestamp: number): void => {
    if (!this.running) {
      return;
    }
    if (this.lastTimestamp === 0) {
      this.lastTimestamp = timestamp;
    }
    const dt = Math.min(MAX_DT_SECONDS, Math.max(0, (timestamp - this.lastTimestamp) / 1000));
    this.lastTimestamp = timestamp;
    this.elapsedSeconds += dt;

    // 1. Advance 3-depth snow pool
    stepPanoramaSnowPool(this.snowPool, dt, this.elapsedSeconds, this.width, this.height);

    // 2. Smooth desktop 2.5D pointer damping (zero React re-renders)
    let domDirty = false;
    if (!this.isCompactViewport && !this.reducedMotion) {
      const dx = this.pointerTargetX - this.pointerCurrentX;
      const dy = this.pointerTargetY - this.pointerCurrentY;
      if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) {
        const lerp = 1 - Math.exp(-8 * dt);
        this.pointerCurrentX += dx * lerp;
        this.pointerCurrentY += dy * lerp;
        domDirty = true;
      }
    }

    // 3. Smooth portrait-mobile horizontal auto-pan (zero React re-renders)
    if (this.isCompactViewport && !this.reducedMotion && !this.mobileDragging) {
      if (timestamp >= this.mobileResumeAtMs) {
        this.mobilePhase += (dt * Math.PI * 2) / AUTO_PAN_PERIOD_SECONDS;
        this.mobilePan = (1 - Math.cos(this.mobilePhase)) * 0.5;
        domDirty = true;
      }
    }

    if (domDirty) {
      this.applyDomTransforms();
    }

    this.renderFrame(timestamp);

    if (this.running && typeof window !== 'undefined') {
      this.rafId = window.requestAnimationFrame(this.tick);
    }
  };

  private applyDomTransforms(): void {
    const px = this.reducedMotion || this.isCompactViewport ? 0 : this.pointerCurrentX;
    const py = this.reducedMotion || this.isCompactViewport ? 0 : this.pointerCurrentY;

    const { trainPlaneEl, trainTrackEl, cloudPlaneEl } = this.domTargets;
    if (trainPlaneEl) {
      trainPlaneEl.style.transform = `translate3d(${(px * 5).toFixed(2)}px, ${(py * 2).toFixed(2)}px, 0)`;
    }
    if (cloudPlaneEl) {
      cloudPlaneEl.style.transform = `translate3d(${(px * 13).toFixed(2)}px, ${(py * 4.5).toFixed(2)}px, 0)`;
    }
    if (trainTrackEl) {
      if (this.isCompactViewport) {
        const shift = -(this.mobilePan * MOBILE_MAX_SHIFT_PERCENT);
        trainTrackEl.style.width = `${MOBILE_TRAIN_WIDTH_PERCENT}%`;
        trainTrackEl.style.transform = `translate3d(${shift.toFixed(3)}%, 0, 0)`;
      } else {
        trainTrackEl.style.width = '';
        trainTrackEl.style.transform = '';
      }
    }
  }

  private drawPanoramaPass(
    ctx: CanvasRenderingContext2D,
    theme: PanoramaTheme,
    bundle: ThemeTileBundle,
    px: number,
    py: number,
  ): void {
    const w = this.width;
    const h = this.height;
    const isDark = theme === 'dark';

    // 1. Sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    if (isDark) {
      sky.addColorStop(0, '#070d20');
      sky.addColorStop(0.5, '#101c39');
      sky.addColorStop(0.84, '#1b2c4e');
      sky.addColorStop(1, '#141d31');
    } else {
      sky.addColorStop(0, '#c7e5ff');
      sky.addColorStop(0.5, '#e0f1ff');
      sky.addColorStop(0.84, '#f4faff');
      sky.addColorStop(1, '#f4f6fa');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // 2. Celestial sky elements (Winter Sun + Clouds in Light Mode / Stars + Aurora + Crescent Moon in Dark Mode)
    if (!isDark) {
      const sunX = Math.max(88, w * 0.24) + px * -5;
      const sunY = Math.max(76, h * 0.18) + py * -3;
      ctx.drawImage(bundle.celestialSprite, sunX - 120, sunY - 120, 240, 240);

      const cloudScroll = computeParallaxOffset(this.elapsedSeconds, SPEED_CLOUDS, TILE_WIDTH);
      drawTiledStrip(
        ctx,
        bundle.cloudsTile,
        w,
        Math.max(8, h * 0.02) + py * -2.5,
        TILE_WIDTH,
        CLOUDS_TILE_H,
        cloudScroll,
        px * -4,
      );
    } else {
      // Feathered Northern Lights aurora gently undulating
      if (bundle.auroraSprite) {
        const auroraWaveX = Math.sin(this.elapsedSeconds * 0.42) * 26 + px * -6;
        const auroraWaveY = Math.sin(this.elapsedSeconds * 0.31) * 5 + py * -3;
        ctx.drawImage(
          bundle.auroraSprite,
          -40 + auroraWaveX,
          Math.max(12, h * 0.04) + auroraWaveY,
          w + 80,
          Math.min(260, h * 0.4),
        );
      }

      // Twinkling starfield
      ctx.fillStyle = '#f8fafc';
      for (const star of NIGHT_STARS) {
        const twinkle =
          0.4 + 0.6 * (0.5 + 0.5 * Math.sin(this.elapsedSeconds * star.speed + star.phase));
        ctx.globalAlpha = twinkle;
        ctx.beginPath();
        ctx.arc(star.nx * w + px * -4, star.ny * h + py * -2, star.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Crescent Moon clear of the top-right corner music icon
      const moonX = Math.min(w - 110, Math.max(w * 0.68, w - 260)) + px * -5;
      const moonY = Math.max(78, h * 0.17) + py * -3;
      ctx.drawImage(bundle.celestialSprite, moonX - 120, moonY - 120, 240, 240);
    }

    // Anchor horizons relative to the bottom cloud band & centered train height so village & mountains frame the train cleanly
    const cloudHeight = this.isCompactViewport ? 168 : w < 768 ? 196 : 214;
    const trainBaselineY = h - cloudHeight;

    // 3. Parallax 0.1x — Snow-Capped Alpine Mountains
    const mtnScroll = computeParallaxOffset(this.elapsedSeconds, SPEED_MOUNTAINS, TILE_WIDTH);
    const mtnTopY = Math.max(h * 0.16, trainBaselineY - MOUNTAINS_TILE_H + 34) + py * -4;
    drawTiledStrip(
      ctx,
      bundle.mountainsTile,
      w,
      mtnTopY,
      TILE_WIDTH,
      MOUNTAINS_TILE_H,
      mtnScroll,
      px * -8,
    );

    // 4. Parallax 0.25x — Christmas Village + Rotating Ferris Wheel
    const villageScroll = computeParallaxOffset(this.elapsedSeconds, SPEED_VILLAGE, TILE_WIDTH);
    const villageTopY = Math.max(h * 0.24, trainBaselineY - VILLAGE_TILE_H + 86) + py * -6;
    drawTiledStrip(
      ctx,
      bundle.villageTile,
      w,
      villageTopY,
      TILE_WIDTH,
      VILLAGE_TILE_H,
      villageScroll,
      px * -14,
    );

    // Stamp rotating Ferris wheel cleanly on top of each visible village tile's A-frame hub
    const wheelAngle = this.reducedMotion ? 0 : this.elapsedSeconds * FERRIS_RAD_PER_SEC;
    const villageStartX = ((villageScroll + px * -14) % TILE_WIDTH) - TILE_WIDTH;
    for (let tx = villageStartX; tx < w + TILE_WIDTH; tx += TILE_WIDTH) {
      const hubX = tx + FERRIS_HUB_X;
      if (hubX < -FERRIS_SIZE || hubX > w + FERRIS_SIZE) {
        continue;
      }
      const hubY = villageTopY + FERRIS_HUB_Y;
      ctx.save();
      ctx.translate(hubX, hubY);
      ctx.rotate(wheelAngle);
      ctx.drawImage(
        bundle.ferrisWheelSprite,
        -FERRIS_SIZE / 2,
        -FERRIS_SIZE / 2,
        FERRIS_SIZE,
        FERRIS_SIZE,
      );
      ctx.restore();
    }

    // 5. Parallax 0.5x — Layered Snow-Dusted Pine Forest
    const pineScroll = computeParallaxOffset(this.elapsedSeconds, SPEED_PINES, TILE_WIDTH);
    const pineTopY = trainBaselineY - PINES_TILE_H + 148 + py * -7;
    drawTiledStrip(
      ctx,
      bundle.pinesTile,
      w,
      pineTopY,
      TILE_WIDTH,
      PINES_TILE_H,
      pineScroll,
      px * -20,
    );
  }

  private drawSnowDepths(
    ctx: CanvasRenderingContext2D,
    sprites: readonly [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement],
    minDepth: 0 | 2,
    maxDepth: 1 | 2,
  ): void {
    const fadeStartY = this.height * 0.82;
    const fadeRange = Math.max(1, this.height * 0.14);

    for (let i = 0; i < this.snowPool.length; i += 1) {
      const p = this.snowPool[i];
      if (!p || p.depth < minDepth || p.depth > maxDepth) {
        continue;
      }

      let alpha = p.alpha;
      if (p.y > fadeStartY) {
        const fadeT = Math.min(1, (p.y - fadeStartY) / fadeRange);
        alpha *= 1 - fadeT;
      }
      if (alpha <= 0.01) {
        continue;
      }

      const sprite = sprites[p.depth];
      const diameter = p.radius * 2.55;
      ctx.globalAlpha = alpha;
      ctx.drawImage(sprite, p.x - diameter / 2, p.y - diameter / 2, diameter, diameter);
    }
    ctx.globalAlpha = 1;
  }

  private renderFrame(nowMs: number): void {
    const bgCtx = this.bgCtx;
    const fgCtx = this.fgCtx;
    if (!bgCtx || !fgCtx || this.width <= 0 || this.height <= 0) {
      return;
    }

    const activeBundle = this.getOrBakeBundle(this.activeTheme);
    if (!activeBundle) {
      return;
    }

    const px = this.reducedMotion || this.isCompactViewport ? 0 : this.pointerCurrentX;
    const py = this.reducedMotion || this.isCompactViewport ? 0 : this.pointerCurrentY;

    bgCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Smooth 400ms Light <-> Dark crossfade synchronized with CSS transitions
    let transitionAlpha = 1;
    if (this.prevTheme && this.prevTheme !== this.activeTheme) {
      const progress = Math.min(
        1,
        Math.max(0, (nowMs - this.themeTransitionStartMs) / THEME_TRANSITION_MS),
      );
      if (progress >= 1 || this.reducedMotion) {
        this.prevTheme = null;
      } else {
        // Ease-out cubic blend
        transitionAlpha = 1 - Math.pow(1 - progress, 3);
        const prevBundle = this.getOrBakeBundle(this.prevTheme);
        if (prevBundle) {
          this.drawPanoramaPass(bgCtx, this.prevTheme, prevBundle, px, py);
        }
      }
    }

    if (transitionAlpha < 1) {
      bgCtx.globalAlpha = transitionAlpha;
      this.drawPanoramaPass(bgCtx, this.activeTheme, activeBundle, px, py);
      bgCtx.globalAlpha = 1;
    } else {
      this.drawPanoramaPass(bgCtx, this.activeTheme, activeBundle, px, py);
    }

    // Far & mid falling snow behind the train (3D atmospheric depth)
    this.drawSnowDepths(bgCtx, activeBundle.snowSprites, 0, 1);

    // Sparse near-foreground bokeh snow gliding in front of the train
    fgCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    fgCtx.clearRect(0, 0, this.width, this.height);
    this.drawSnowDepths(fgCtx, activeBundle.snowSprites, 2, 2);
  }
}
