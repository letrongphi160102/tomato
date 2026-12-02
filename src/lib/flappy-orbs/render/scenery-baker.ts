import type { BiomeManifest } from '@/lib/flappy-orbs/biomes';
import {
  drawGroundStrip,
  drawObstacleAccent,
  drawObstacleBody,
  drawObstacleCap,
  drawScenicPiece,
} from '@/lib/flappy-orbs/render/biome-art';
import { Texture } from '@/lib/flappy-orbs/render/pixi-runtime';

export interface BakedScenicPiece {
  readonly id: string;
  readonly layer: 'far' | 'mid';
  readonly weight: number;
  readonly logicalWidth: number;
  readonly logicalHeight: number;
  readonly texture: Texture;
}

export interface BakedBiomeTextures {
  readonly farPieces: readonly BakedScenicPiece[];
  readonly midPieces: readonly BakedScenicPiece[];
  readonly obstacleBody: Texture;
  readonly obstacleTopCap: Texture;
  readonly obstacleBottomCap: Texture;
  readonly obstacleAccent: Texture;
  readonly groundTile: Texture;
  readonly starTexture: Texture;
  readonly haloTexture: Texture;
  readonly godRayTexture: Texture;
  readonly particleDotTexture: Texture;
}

function createBakingCanvas(
  logicalWidth: number,
  logicalHeight: number,
  scale: number,
): { readonly canvas: HTMLCanvasElement; readonly ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.ceil(logicalWidth * scale));
  canvas.height = Math.max(2, Math.ceil(logicalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize 2D baking context.');
  }
  ctx.scale(scale, scale);
  return { canvas, ctx };
}

function canvasToTexture(canvas: HTMLCanvasElement, label: string): Texture {
  const texture = Texture.from(canvas, true);
  texture.label = label;
  return texture;
}

function bakeObstacleTextures(
  biome: BiomeManifest,
  scale: number,
): {
  readonly obstacleBody: Texture;
  readonly obstacleTopCap: Texture;
  readonly obstacleBottomCap: Texture;
  readonly obstacleAccent: Texture;
} {
  const bodyW = 66;
  const bodyH = 128;
  const { canvas: bodyCanvas, ctx: bCtx } = createBakingCanvas(bodyW, bodyH, scale);
  drawObstacleBody(bCtx, bodyW, bodyH, biome);

  const capW = 78;
  const capH = 34;
  const { canvas: topCapCanvas, ctx: tCtx } = createBakingCanvas(capW, capH, scale);
  drawObstacleCap(tCtx, capW, capH, biome, 'top');

  const { canvas: botCapCanvas, ctx: botCtx } = createBakingCanvas(capW, capH, scale);
  drawObstacleCap(botCtx, capW, capH, biome, 'bottom');

  const { canvas: accentCanvas, ctx: aCtx } = createBakingCanvas(capW, capH, scale);
  drawObstacleAccent(aCtx, capW, capH, biome);

  return {
    obstacleBody: canvasToTexture(bodyCanvas, `flappy_${biome.id}_obs_body`),
    obstacleTopCap: canvasToTexture(topCapCanvas, `flappy_${biome.id}_obs_top_cap`),
    obstacleBottomCap: canvasToTexture(botCapCanvas, `flappy_${biome.id}_obs_bot_cap`),
    obstacleAccent: canvasToTexture(accentCanvas, `flappy_${biome.id}_obs_accent`),
  };
}

function bakeGroundTexture(biome: BiomeManifest, scale: number): Texture {
  const w = 256;
  const h = 80;
  const { canvas, ctx } = createBakingCanvas(w, h, scale);
  drawGroundStrip(ctx, w, h, biome);
  return canvasToTexture(canvas, `flappy_${biome.id}_ground`);
}

function bakeStarTexture(scale: number): Texture {
  const size = 64;
  const { canvas, ctx } = createBakingCanvas(size, size, scale);
  const cx = size * 0.5;
  const cy = size * 0.5;

  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 28);
  glow.addColorStop(0, 'rgba(255, 251, 204, 0.95)');
  glow.addColorStop(0.45, 'rgba(250, 204, 21, 0.55)');
  glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 28, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  const spikes = 5;
  const outerR = 19;
  const innerR = 8.5;
  for (let i = 0; i < spikes * 2; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / spikes - Math.PI * 0.5;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();

  const starGrad = ctx.createLinearGradient(cx - 16, cy - 16, cx + 16, cy + 16);
  starGrad.addColorStop(0, '#fffbeb');
  starGrad.addColorStop(0.5, '#facc15');
  starGrad.addColorStop(1, '#f59e0b');
  ctx.fillStyle = starGrad;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  return canvasToTexture(canvas, 'flappy_star');
}

function bakeRadialGlowTexture(size: number, label: string, scale: number): Texture {
  const { canvas, ctx } = createBakingCanvas(size, size, scale);
  const c = size * 0.5;
  // Reach zero strictly inside c * 0.92 so bilinear filtering never bleeds square edge artifacts
  const grad = ctx.createRadialGradient(c, c, 0, c, c, c * 0.92);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.52)');
  grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.12)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvasToTexture(canvas, label);
}

function bakeGodRayTexture(scale: number): Texture {
  const w = 160;
  const h = 512;
  const { canvas, ctx } = createBakingCanvas(w, h, scale);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
  grad.addColorStop(0.6, 'rgba(255, 255, 255, 0.16)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(w * 0.34, 0);
  ctx.lineTo(w * 0.66, 0);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  return canvasToTexture(canvas, 'flappy_god_ray');
}

export function bakeBiomeTextures(biome: BiomeManifest, dpr: number): BakedBiomeTextures {
  const bakeScale = Math.max(1, Math.min(2, dpr));
  const farPieces: BakedScenicPiece[] = [];
  const midPieces: BakedScenicPiece[] = [];

  for (const piece of biome.scenicPieces) {
    const { canvas, ctx } = createBakingCanvas(piece.width, piece.height, bakeScale);
    drawScenicPiece(ctx, piece, biome);
    const baked: BakedScenicPiece = {
      id: piece.id,
      layer: piece.layer,
      weight: piece.weight,
      logicalWidth: piece.width,
      logicalHeight: piece.height,
      texture: canvasToTexture(canvas, `flappy_${biome.id}_${piece.id}`),
    };
    if (piece.layer === 'far') {
      farPieces.push(baked);
    } else {
      midPieces.push(baked);
    }
  }

  const { obstacleBody, obstacleTopCap, obstacleBottomCap, obstacleAccent } = bakeObstacleTextures(
    biome,
    bakeScale,
  );
  const groundTile = bakeGroundTexture(biome, bakeScale);
  const starTexture = bakeStarTexture(bakeScale);
  const haloTexture = bakeRadialGlowTexture(128, `flappy_${biome.id}_halo`, bakeScale);
  const godRayTexture = bakeGodRayTexture(bakeScale);
  const particleDotTexture = bakeRadialGlowTexture(32, `flappy_${biome.id}_dot`, bakeScale);

  return {
    farPieces,
    midPieces,
    obstacleBody,
    obstacleTopCap,
    obstacleBottomCap,
    obstacleAccent,
    groundTile,
    starTexture,
    haloTexture,
    godRayTexture,
    particleDotTexture,
  };
}

/**
 * Explicitly frees every GPU TextureSource allocated for a biome so repeated map switching
 * across all 11 maps never accumulates WebGL VRAM on desktop or mobile Safari.
 */
export function disposeBakedBiomeTextures(bundle: BakedBiomeTextures | null | undefined): void {
  if (!bundle) {
    return;
  }
  for (const piece of bundle.farPieces) {
    if (!piece.texture.destroyed) {
      piece.texture.destroy(true);
    }
  }
  for (const piece of bundle.midPieces) {
    if (!piece.texture.destroyed) {
      piece.texture.destroy(true);
    }
  }
  const sharedTextures = [
    bundle.obstacleBody,
    bundle.obstacleTopCap,
    bundle.obstacleBottomCap,
    bundle.obstacleAccent,
    bundle.groundTile,
    bundle.starTexture,
    bundle.haloTexture,
    bundle.godRayTexture,
    bundle.particleDotTexture,
  ];
  for (const tex of sharedTextures) {
    if (!tex.destroyed) {
      tex.destroy(true);
    }
  }
}
