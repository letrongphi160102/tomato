import { BIOME_MANIFESTS, type RgbTuple } from '@/lib/flappy-orbs/biomes';
import type { FlappyOrbsMapId } from '@/lib/flappy-orbs/catalog';
import {
  drawGroundStrip,
  drawObstacleAccent,
  drawObstacleBody,
  drawObstacleCap,
  drawScenicPiece,
} from '@/lib/flappy-orbs/render/biome-art';

const PREVIEW_W = 260;
const PREVIEW_H = 120;
const PREVIEW_SCALE = 2;

const previewCache = new Map<FlappyOrbsMapId, string>();

function rgbToCss(rgb: RgbTuple, alpha = 1): string {
  const r = Math.max(0, Math.min(255, Math.round(rgb[0] * 255)));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1] * 255)));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2] * 255)));
  return alpha >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Generates and caches a crisp 2x scene-accurate miniature panorama for a Flappy Orbs map
 * directly from its upgraded biome palette, layered scenery, ground strip, and themed obstacle.
 */
export function getMapPreviewDataUrl(mapId: FlappyOrbsMapId): string | null {
  if (typeof document === 'undefined') {
    return null;
  }

  const cached = previewCache.get(mapId);
  if (cached) {
    return cached;
  }

  const biome = BIOME_MANIFESTS[mapId];
  const canvas = document.createElement('canvas');
  canvas.width = PREVIEW_W * PREVIEW_SCALE;
  canvas.height = PREVIEW_H * PREVIEW_SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }
  ctx.scale(PREVIEW_SCALE, PREVIEW_SCALE);

  const groundHeight = 20;
  const horizonY = PREVIEW_H - groundHeight;

  // Choose the most iconic lighting moment per map
  const palette =
    mapId === 'christmas'
      ? biome.skyCycle.night
      : mapId === 'desert'
        ? biome.skyCycle.sunset
        : biome.skyCycle.day;

  // 1. Sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
  skyGrad.addColorStop(0, rgbToCss(palette.zenith));
  skyGrad.addColorStop(1, rgbToCss(palette.horizon));
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);

  // 2. Stars & Aurora for snowy / holiday maps
  if (palette.starIntensity > 0.25) {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 24; i += 1) {
      const sx = ((i * 53 + mapId.length * 17) % (PREVIEW_W - 12)) + 6;
      const sy = ((i * 29 + mapId.length * 11) % Math.floor(horizonY * 0.6)) + 5;
      ctx.globalAlpha = 0.35 + (i % 4) * 0.16;
      ctx.beginPath();
      ctx.arc(sx, sy, i % 3 === 0 ? 1.3 : 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  if (biome.auroraStrength > 0) {
    const aurGrad = ctx.createLinearGradient(20, 8, 210, 42);
    aurGrad.addColorStop(0, 'rgba(52, 211, 153, 0)');
    aurGrad.addColorStop(0.35, `rgba(52, 211, 153, ${0.32 * biome.auroraStrength})`);
    aurGrad.addColorStop(0.68, `rgba(56, 189, 248, ${0.28 * biome.auroraStrength})`);
    aurGrad.addColorStop(1, 'rgba(167, 139, 250, 0)');
    ctx.fillStyle = aurGrad;
    ctx.beginPath();
    ctx.moveTo(12, 32);
    ctx.bezierCurveTo(80, 6, 150, 44, 244, 14);
    ctx.lineTo(244, 34);
    ctx.bezierCurveTo(150, 62, 80, 26, 12, 48);
    ctx.closePath();
    ctx.fill();
  }

  // 3. Sun / Moon disc & soft halo
  const sunX = mapId === 'christmas' ? PREVIEW_W * 0.78 : PREVIEW_W * 0.76;
  const sunY = mapId === 'desert' ? horizonY * 0.44 : horizonY * 0.26;
  const sunHalo = ctx.createRadialGradient(sunX, sunY, 3, sunX, sunY, 28);
  sunHalo.addColorStop(0, rgbToCss(palette.sunColor, 0.95));
  sunHalo.addColorStop(0.35, rgbToCss(palette.sunColor, 0.35));
  sunHalo.addColorStop(1, rgbToCss(palette.sunColor, 0));
  ctx.fillStyle = sunHalo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 28, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = rgbToCss(palette.sunColor);
  ctx.beginPath();
  ctx.arc(sunX, sunY, 8.5, 0, Math.PI * 2);
  ctx.fill();

  // Soft stylized clouds
  ctx.fillStyle = rgbToCss(palette.cloudRim, palette.starIntensity > 0.5 ? 0.18 : 0.48);
  const clouds = [
    { x: 42, y: 24, r: 11 },
    { x: 54, y: 22, r: 14 },
    { x: 68, y: 25, r: 10 },
    { x: 138, y: 18, r: 9 },
    { x: 150, y: 16, r: 12 },
    { x: 162, y: 19, r: 8 },
  ];
  for (const c of clouds) {
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Layered Far & Mid Scenic Pieces scaled cleanly onto preview horizon
  const farPieces = biome.scenicPieces.filter((p) => p.layer === 'far');
  const midPieces = biome.scenicPieces.filter((p) => p.layer === 'mid');
  const scenicScale = 0.34;

  ctx.save();
  ctx.globalAlpha = 0.74;
  let farX = -10;
  for (let i = 0; i < Math.min(3, farPieces.length); i += 1) {
    const piece = farPieces[i]!;
    const drawW = piece.width * scenicScale;
    const drawH = piece.height * scenicScale;
    ctx.save();
    ctx.translate(farX, horizonY - drawH + 2);
    ctx.scale(scenicScale, scenicScale);
    drawScenicPiece(ctx, piece, biome);
    ctx.restore();
    farX += drawW * 0.78;
  }
  ctx.restore();

  let midX = -4;
  for (let i = 0; i < Math.min(4, midPieces.length); i += 1) {
    const piece = midPieces[i]!;
    const drawW = piece.width * scenicScale;
    const drawH = piece.height * scenicScale;
    ctx.save();
    ctx.translate(midX, horizonY - drawH + 2);
    ctx.scale(scenicScale, scenicScale);
    drawScenicPiece(ctx, piece, biome);
    ctx.restore();
    midX += drawW * 0.86;
  }

  // 5. Miniature themed obstacle pair on the right showcasing this map's bespoke obstacle art
  const obsScale = 0.34;
  const obsX = PREVIEW_W - 44;
  const obsBodyW = 66 * obsScale;
  const obsCapW = 78 * obsScale;
  const obsCapH = 34 * obsScale;
  const gapTop = 34;
  const gapBottom = 74;

  // Top obstacle
  ctx.save();
  ctx.translate(obsX, 0);
  ctx.scale(obsScale, Math.max(0.05, (gapTop - obsCapH) / 128));
  drawObstacleBody(ctx, 66, 128, biome);
  ctx.restore();

  ctx.save();
  ctx.translate(obsX - (obsCapW - obsBodyW) * 0.5, gapTop - obsCapH);
  ctx.scale(obsScale, obsScale);
  drawObstacleCap(ctx, 78, 34, biome, 'top');
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.65;
  drawObstacleAccent(ctx, 78, 34, biome);
  ctx.restore();

  // Bottom obstacle
  ctx.save();
  ctx.translate(obsX, gapBottom + obsCapH);
  ctx.scale(obsScale, Math.max(0.05, (horizonY - (gapBottom + obsCapH) + 2) / 128));
  drawObstacleBody(ctx, 66, 128, biome);
  ctx.restore();

  ctx.save();
  ctx.translate(obsX - (obsCapW - obsBodyW) * 0.5, gapBottom);
  ctx.scale(obsScale, obsScale);
  drawObstacleCap(ctx, 78, 34, biome, 'bottom');
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.65;
  drawObstacleAccent(ctx, 78, 34, biome);
  ctx.restore();

  // 6. Ground / Ocean strip anchored cleanly at the bottom
  ctx.save();
  ctx.translate(0, horizonY);
  ctx.scale(PREVIEW_W / 256, groundHeight / 80);
  drawGroundStrip(ctx, 256, 80, biome);
  ctx.restore();

  const dataUrl = canvas.toDataURL('image/png');
  previewCache.set(mapId, dataUrl);
  return dataUrl;
}
