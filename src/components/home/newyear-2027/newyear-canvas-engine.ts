import type { FireworkSoundStyle } from './newyear-audio-engine';
import type { SceneLayoutCoords } from './coords';
import { pctToPoint, type RenderedImageRect } from './layout-math';

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  hue: number;
  sat: number;
  light: number;
  gravity: number;
  drag: number;
}

interface EmberParticle {
  xPct: number;
  yPct: number;
  speedY: number;
  phase: number;
  swayAmp: number;
  size: number;
  alpha: number;
}

interface FireworkRocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  style: FireworkSoundStyle;
  palette: readonly string[];
  trail: { x: number; y: number }[];
  scale: number;
}

interface FireworkSpark {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  color: string;
  size: number;
  gravity: number;
  drag: number;
  strobe: boolean;
  willow: boolean;
}

interface FlashHalo {
  x: number;
  y: number;
  radius: number;
  color: string;
  age: number;
  life: number;
}

export interface CanvasAudioHooks {
  readonly onRocketLaunch?: (pan: number) => void;
  readonly onFireworkBurst?: (style: FireworkSoundStyle, intensity: number, pan: number) => void;
}

const FIREWORK_PALETTES: readonly (readonly string[])[] = [
  ['#FFE89E', '#FFBD59', '#FFF8DC'], // Warm festival champagne gold
  ['#FF6B6B', '#FFD166', '#FFF1C9'], // Tomato coral & gold
  ['#72EFDD', '#FFE599', '#FFFFFF'], // Mint-aqua & warm cream
  ['#FF8FA3', '#FFE082', '#FFF5E1'], // Blossom pink & honey gold
  ['#A0C4FF', '#FFD670', '#F8FAFC'], // Starlight ice-blue & gold
  ['#FF9F1C', '#FFBF69', '#FFE8B6'], // Golden amber willow
];

const SHELL_STYLES: readonly FireworkSoundStyle[] = ['chrysanthemum', 'willow', 'peony', 'crackle'];

/**
 * Unified 60fps HTML5 Canvas 2D renderer for the New Year 2027 homepage:
 * - Always renders cozy pixel-art micro-FX anchored to `renderedRect`:
 *   handheld sparkler orbits & glints on stationary characters, chasing marquee bulbs on
 *   Countdown & `2027`, breathing lantern/star/wishing-tree halos, twinkling stars,
 *   and rising golden embers.
 * - During midnight celebration (or Dev Test mode), launches choreographed multi-shell
 *   physics sky fireworks with click/tap-to-launch support and audio callbacks.
 * - Caps DPR <= 2, scales particle density smoothly on mobile, and pauses on tab hide.
 */
export class NewYearCanvasEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly hooks: CanvasAudioHooks;

  private coords: SceneLayoutCoords;
  private rect: RenderedImageRect;
  private viewW = 0;
  private viewH = 0;
  private dpr = 1;
  private isMobile = false;

  private celebrating = false;
  private celebrationStartSec = 0;
  private nextAutoRocketSec = 0;
  private reducedMotion = false;

  private rafId: number | null = null;
  private lastTimeMs = 0;
  private elapsedSec = 0;
  private sparklerSpawnCarry = 0;

  private readonly sparklerSparks: SparkParticle[] = [];
  private readonly embers: EmberParticle[] = [];
  private readonly rockets: FireworkRocket[] = [];
  private readonly fwSparks: FireworkSpark[] = [];
  private readonly flashes: FlashHalo[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    coords: SceneLayoutCoords,
    rect: RenderedImageRect,
    hooks: CanvasAudioHooks = {},
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.coords = coords;
    this.rect = rect;
    this.hooks = hooks;
    this.isMobile = coords.variant === 'mobile';
    this.seedEmbers();
  }

  public updateLayout(
    coords: SceneLayoutCoords,
    rect: RenderedImageRect,
    viewW: number,
    viewH: number,
  ): void {
    const variantChanged = this.coords.variant !== coords.variant;
    this.coords = coords;
    this.rect = rect;
    this.viewW = Math.max(1, Math.round(viewW));
    this.viewH = Math.max(1, Math.round(viewH));
    this.isMobile = coords.variant === 'mobile';
    this.dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);

    const targetW = Math.round(this.viewW * this.dpr);
    const targetH = Math.round(this.viewH * this.dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    if (variantChanged) {
      this.sparklerSparks.length = 0;
      this.rockets.length = 0;
      this.fwSparks.length = 0;
      this.seedEmbers();
    }
  }

  public setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced && this.ctx) {
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.ctx.clearRect(0, 0, this.viewW, this.viewH);
    }
  }

  public setCelebrating(celebrating: boolean): void {
    if (this.celebrating === celebrating) return;
    this.celebrating = celebrating;
    if (celebrating) {
      this.celebrationStartSec = this.elapsedSec;
      this.nextAutoRocketSec = this.elapsedSec + 0.08;
      // Launch an immediate opening trio so the midnight / Test transition feels vivid!
      if (!this.reducedMotion && this.rect.width > 0) {
        this.spawnRandomSkyRocket(true);
        window.setTimeout(() => {
          if (this.celebrating && !this.reducedMotion) {
            this.spawnRandomSkyRocket(true);
          }
        }, 220);
        window.setTimeout(() => {
          if (this.celebrating && !this.reducedMotion) {
            this.spawnRandomSkyRocket(true);
          }
        }, 460);
      }
    } else {
      this.rockets.length = 0;
      this.fwSparks.length = 0;
      this.flashes.length = 0;
    }
  }

  /**
   * Interactive celebration gesture: launches a sky firework targeting the tapped/clicked sky point.
   */
  public launchAtPoint(clientX: number, clientY: number): void {
    if (!this.celebrating || this.reducedMotion || this.rect.width <= 0) return;
    const clampedX = Math.max(this.viewW * 0.06, Math.min(this.viewW * 0.94, clientX));
    const clampedY = Math.max(this.viewH * 0.07, Math.min(this.viewH * 0.52, clientY));
    const launchStartY = Math.min(
      this.viewH * 0.82,
      Math.max(
        clampedY + this.viewH * 0.24,
        pctToPoint(this.rect, 50, this.coords.fireworkSky.launchY).y,
      ),
    );
    const startX = clampedX + (Math.random() - 0.5) * this.viewW * 0.08;
    const style = SHELL_STYLES[Math.floor(Math.random() * SHELL_STYLES.length)] ?? 'chrysanthemum';
    const palette =
      FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)] ??
      FIREWORK_PALETTES[0]!;
    this.createRocket(startX, launchStartY, clampedX, clampedY, style, palette, 1.08);
  }

  public start(): void {
    if (this.rafId !== null || typeof window === 'undefined') return;
    this.lastTimeMs = performance.now();
    const tick = (nowMs: number) => {
      this.rafId = window.requestAnimationFrame(tick);
      if (document.hidden || this.reducedMotion || this.rect.width <= 0) {
        this.lastTimeMs = nowMs;
        return;
      }
      const rawDt = (nowMs - this.lastTimeMs) / 1000;
      this.lastTimeMs = nowMs;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      this.elapsedSec += dt;
      this.step(dt);
      this.render();
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public stop(): void {
    if (this.rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private seedEmbers(): void {
    this.embers.length = 0;
    const count = this.isMobile ? 16 : 26;
    const z = this.coords.emberZone;
    for (let i = 0; i < count; i++) {
      this.embers.push({
        xPct: z.xMin + Math.random() * (z.xMax - z.xMin),
        yPct: z.yEnd + Math.random() * (z.yStart - z.yEnd),
        speedY: 1.4 + Math.random() * 2.2,
        phase: Math.random() * Math.PI * 2,
        swayAmp: 0.45 + Math.random() * 0.9,
        size: 1.4 + Math.random() * 1.6,
        alpha: 0.35 + Math.random() * 0.5,
      });
    }
  }

  private step(dt: number): void {
    const scale = this.rect.scale;
    const budget = this.isMobile ? 0.65 : 1.0;

    // 1. Spawn handheld sparkler glitter around stationary characters' sparkler tips
    if (this.coords.sparklers.length > 0) {
      const sparklerRate = 20 * budget;
      this.sparklerSpawnCarry += sparklerRate * dt;
      while (this.sparklerSpawnCarry >= 1) {
        this.sparklerSpawnCarry -= 1;
        const tip =
          this.coords.sparklers[Math.floor(Math.random() * this.coords.sparklers.length)]!;
        const p = pctToPoint(this.rect, tip.x, tip.y);
        const angle = Math.random() * Math.PI * 2;
        const spd = (22 + Math.random() * 40) * Math.max(0.55, scale);
        this.sparklerSparks.push({
          x: p.x,
          y: p.y,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd - 8 * scale,
          age: 0,
          life: 0.18 + Math.random() * 0.24,
          size: (1.1 + Math.random() * 1.2) * Math.max(0.65, scale * 1.35),
          hue: 42 + Math.random() * 14,
          sat: 100,
          light: 78 + Math.random() * 18,
          gravity: 95 * scale,
          drag: 0.95,
        });
      }
    }

    const maxSmallSparks = this.isMobile ? 80 : 120;
    if (this.sparklerSparks.length > maxSmallSparks) {
      this.sparklerSparks.splice(0, this.sparklerSparks.length - maxSmallSparks);
    }
    for (let i = this.sparklerSparks.length - 1; i >= 0; i--) {
      const sp = this.sparklerSparks[i]!;
      sp.age += dt;
      if (sp.age >= sp.life) {
        this.sparklerSparks.splice(i, 1);
        continue;
      }
      sp.vx *= sp.drag;
      sp.vy = sp.vy * sp.drag + sp.gravity * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
    }

    // 2. Update gentle floating embers/fireflies
    const z = this.coords.emberZone;
    for (const e of this.embers) {
      e.yPct -= e.speedY * dt;
      if (e.yPct < z.yEnd) {
        e.yPct = z.yStart;
        e.xPct = z.xMin + Math.random() * (z.xMax - z.xMin);
      }
    }

    // 3. Choreographed Midnight Sky Fireworks (+20% higher density)
    if (this.celebrating && this.elapsedSec >= this.nextAutoRocketSec) {
      const sinceStart = this.elapsedSec - this.celebrationStartSec;
      const inOpeningCrescendo = sinceStart < 15;
      this.spawnRandomSkyRocket(inOpeningCrescendo);
      // +20% spawn frequency vs baseline (gap scaled by 1 / 1.2)
      const baseGap = inOpeningCrescendo
        ? this.isMobile
          ? 0.48
          : 0.35
        : this.isMobile
          ? 1.2
          : 0.87;
      this.nextAutoRocketSec = this.elapsedSec + baseGap * (0.72 + Math.random() * 0.62);
    }

    // Update sky rockets
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i]!;
      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 10) r.trail.shift();

      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.vy += 170 * Math.max(0.65, this.viewH / 900) * dt;

      if (r.y <= r.targetY || r.vy >= -25) {
        this.detonateRocket(r);
        this.rockets.splice(i, 1);
      }
    }

    // Update sky firework explosion sparks (+20% spark pool budget)
    const maxFwSparks = this.isMobile ? 510 : 990;
    if (this.fwSparks.length > maxFwSparks) {
      this.fwSparks.splice(0, this.fwSparks.length - maxFwSparks);
    }
    for (let i = this.fwSparks.length - 1; i >= 0; i--) {
      const p = this.fwSparks[i]!;
      p.age += dt;
      if (p.age >= p.life) {
        this.fwSparks.splice(i, 1);
        continue;
      }
      p.prevX = p.x;
      p.prevY = p.y;
      const damp = Math.pow(p.drag, dt * 60);
      p.vx *= damp;
      p.vy = p.vy * damp + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    // Update burst sky flashes
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]!;
      f.age += dt;
      if (f.age >= f.life) {
        this.flashes.splice(i, 1);
      }
    }
  }

  private spawnRandomSkyRocket(highEnergy: boolean): void {
    const sky = this.coords.fireworkSky;
    const zone = sky.xZones[Math.floor(Math.random() * sky.xZones.length)]!;
    const targetXPct = zone[0] + Math.random() * (zone[1] - zone[0]);
    const targetYPct = sky.yMin + Math.random() * (sky.yMax - sky.yMin);
    const targetPt = pctToPoint(this.rect, targetXPct, targetYPct);
    // Keep target comfortably inside the visible viewport (accounting for cover crop & header)
    const clampedX = Math.max(this.viewW * 0.08, Math.min(this.viewW * 0.92, targetPt.x));
    const clampedY = Math.max(this.viewH * 0.09, Math.min(this.viewH * 0.44, targetPt.y));

    const launchPt = pctToPoint(this.rect, targetXPct, sky.launchY);
    const startX = clampedX + (Math.random() - 0.5) * this.viewW * 0.07;
    const startY = Math.min(this.viewH * 0.85, Math.max(clampedY + this.viewH * 0.24, launchPt.y));

    const style = SHELL_STYLES[Math.floor(Math.random() * SHELL_STYLES.length)] ?? 'chrysanthemum';
    const palette =
      FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)] ??
      FIREWORK_PALETTES[0]!;
    this.createRocket(startX, startY, clampedX, clampedY, style, palette, highEnergy ? 1.05 : 0.92);
  }

  private createRocket(
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    style: FireworkSoundStyle,
    palette: readonly string[],
    burstScale: number,
  ): void {
    const flightSec = 0.58 + Math.random() * 0.28;
    const g = 170 * Math.max(0.65, this.viewH / 900);
    const vx = (targetX - startX) / flightSec;
    const vy = (targetY - startY - 0.5 * g * flightSec * flightSec) / flightSec;

    this.rockets.push({
      x: startX,
      y: startY,
      vx,
      vy,
      targetY,
      style,
      palette,
      trail: [],
      scale: burstScale,
    });

    const pan = (targetX / Math.max(1, this.viewW)) * 2 - 1;
    this.hooks.onRocketLaunch?.(pan);
  }

  private detonateRocket(r: FireworkRocket): void {
    const minDim = Math.min(this.viewW, this.viewH);
    const radiusScale = (minDim / 900) * (this.isMobile ? 1.15 : 1.0) * r.scale;
    const baseCount = this.isMobile ? 48 : 78;
    const mainColor = r.palette[0] ?? '#FFE89E';
    const accentColor = r.palette[1] ?? '#FFBD59';
    const tipColor = r.palette[2] ?? '#FFFFFF';

    this.flashes.push({
      x: r.x,
      y: r.y,
      radius: 130 * radiusScale,
      color: mainColor,
      age: 0,
      life: 0.34,
    });

    if (r.style === 'peony') {
      // Double-ring concentric burst: crisp outer ring + warm bright inner ring
      const outerN = Math.round(baseCount * 0.72);
      const innerN = Math.round(baseCount * 0.44);
      for (let i = 0; i < outerN; i++) {
        const angle = (i / outerN) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
        const speed = (175 + Math.random() * 55) * radiusScale;
        this.fwSparks.push({
          x: r.x,
          y: r.y,
          prevX: r.x,
          prevY: r.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          age: 0,
          life: 1.05 + Math.random() * 0.45,
          color: i % 3 === 0 ? tipColor : mainColor,
          size: 2.3 * Math.max(0.75, radiusScale),
          gravity: 115 * radiusScale,
          drag: 0.962,
          strobe: false,
          willow: false,
        });
      }
      for (let i = 0; i < innerN; i++) {
        const angle = (i / innerN) * Math.PI * 2 + Math.random() * 0.14;
        const speed = (90 + Math.random() * 35) * radiusScale;
        this.fwSparks.push({
          x: r.x,
          y: r.y,
          prevX: r.x,
          prevY: r.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          age: 0,
          life: 0.85 + Math.random() * 0.35,
          color: accentColor,
          size: 2.0 * Math.max(0.75, radiusScale),
          gravity: 105 * radiusScale,
          drag: 0.958,
          strobe: true,
          willow: false,
        });
      }
    } else if (r.style === 'willow') {
      // Graceful long-drooping golden willow trails
      const n = Math.round(baseCount * 0.85);
      for (let i = 0; i < n; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (75 + Math.random() * 145) * radiusScale;
        this.fwSparks.push({
          x: r.x,
          y: r.y,
          prevX: r.x,
          prevY: r.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 22 * radiusScale,
          age: 0,
          life: 1.7 + Math.random() * 0.75,
          color: i % 4 === 0 ? '#FFF6D6' : '#FFD166',
          size: 2.1 * Math.max(0.75, radiusScale),
          gravity: 145 * radiusScale,
          drag: 0.952,
          strobe: i % 3 === 0,
          willow: true,
        });
      }
    } else if (r.style === 'crackle') {
      // Glittering multi-layer strobe crackle burst
      const n = Math.round(baseCount * 0.95);
      for (let i = 0; i < n; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (65 + Math.random() * 185) * radiusScale;
        this.fwSparks.push({
          x: r.x,
          y: r.y,
          prevX: r.x,
          prevY: r.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          age: 0,
          life: 1.15 + Math.random() * 0.6,
          color: i % 2 === 0 ? mainColor : accentColor,
          size: 2.2 * Math.max(0.75, radiusScale),
          gravity: 118 * radiusScale,
          drag: 0.956,
          strobe: true,
          willow: false,
        });
      }
    } else {
      // Classic dense spherical Chrysanthemum
      for (let i = 0; i < baseCount; i++) {
        const angle = (i / baseCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
        const ringFactor = 0.55 + Math.random() * 0.55;
        const speed = 195 * ringFactor * radiusScale;
        this.fwSparks.push({
          x: r.x,
          y: r.y,
          prevX: r.x,
          prevY: r.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          age: 0,
          life: 1.1 + Math.random() * 0.45,
          color: i % 5 === 0 ? tipColor : i % 2 === 0 ? mainColor : accentColor,
          size: 2.4 * Math.max(0.75, radiusScale),
          gravity: 120 * radiusScale,
          drag: 0.96,
          strobe: false,
          willow: false,
        });
      }
    }

    const pan = (r.x / Math.max(1, this.viewW)) * 2 - 1;
    this.hooks.onFireworkBurst?.(r.style, r.scale, pan);
  }

  private render(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.viewW, this.viewH);

    const t = this.elapsedSec;
    const scale = this.rect.scale;

    // 1. Twinkling Night Sky Stars
    this.renderSkyStars(ctx, t, scale);

    // 2. Midnight Sky Fireworks (rendered behind foreground warm ambient blooms)
    if (this.celebrating || this.fwSparks.length > 0 || this.rockets.length > 0) {
      this.renderSkyFireworks(ctx, t);
    }

    // 3. Ambient Warm Lantern, Star-String, Marquee, 2027 & Wishing-Tree Lighting
    this.renderAmbientLights(ctx, t, scale);

    // 4. Stationary Handheld Sparklers
    this.renderHandheldSparklers(ctx, t, scale);

    // 5. Floating Embers / Fireflies
    this.renderEmbers(ctx, t, scale);
  }

  private renderSkyStars(ctx: CanvasRenderingContext2D, t: number, scale: number): void {
    ctx.save();
    for (let i = 0; i < this.coords.skyStars.length; i++) {
      const s = this.coords.skyStars[i]!;
      const pt = pctToPoint(this.rect, s.x, s.y);
      const pulse =
        0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(t * (1.8 + (i % 4) * 0.45) + i * 1.7), 2);
      const arm = (3.4 + (i % 3) * 1.4) * Math.max(0.55, scale * 1.15) * (0.75 + pulse * 0.45);
      ctx.globalAlpha = 0.25 + pulse * 0.65;
      ctx.fillStyle = '#FFF3C4';
      // Crisp pixel-style 4-point cross twinkle
      ctx.fillRect(pt.x - arm, pt.y - 0.8, arm * 2, 1.6);
      ctx.fillRect(pt.x - 0.8, pt.y - arm, 1.6, arm * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(pt.x - 1.2, pt.y - 1.2, 2.4, 2.4);
    }
    ctx.restore();
  }

  private renderAmbientLights(ctx: CanvasRenderingContext2D, t: number, scale: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Warm breathing lantern halos
    for (let i = 0; i < this.coords.lanternGlows.length; i++) {
      const lg = this.coords.lanternGlows[i]!;
      const pt = pctToPoint(this.rect, lg.x, lg.y);
      const pulse = 0.5 + 0.5 * Math.sin(t * (1.6 + (i % 3) * 0.35) + i * 0.9);
      const r = (lg.rPct / 100) * this.rect.width * (0.94 + pulse * 0.14);
      const grad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, r);
      grad.addColorStop(0, `rgba(255, 198, 92, ${(0.11 + pulse * 0.08).toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(255, 128, 48, ${(0.05 + pulse * 0.04).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 110, 30, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Star string warm sparkle shimmer
    for (let i = 0; i < this.coords.starStrings.length; i++) {
      const st = this.coords.starStrings[i]!;
      const pt = pctToPoint(this.rect, st.x, st.y);
      const twinkle = Math.pow(0.5 + 0.5 * Math.sin(t * 2.4 + i * 1.15), 2);
      const r = 13 * Math.max(0.55, scale * 1.35) * (0.8 + twinkle * 0.35);
      const grad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, r);
      grad.addColorStop(0, `rgba(255, 240, 155, ${(0.16 + twinkle * 0.2).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 210, 90, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Chasing marquee bulbs around the Countdown sign border
    const m = this.coords.marqueeSign;
    const totalPerimeterBulbs = m.countX * 2 + m.countY * 2;
    const chaseSpeed = this.celebrating ? 16 : 6.5;
    const bulbR = 8.5 * Math.max(0.5, scale * 1.25);

    const drawMarqueeBulb = (xPct: number, yPct: number, idx: number) => {
      const wave = 0.5 + 0.5 * Math.sin((idx / totalPerimeterBulbs) * Math.PI * 8 - t * chaseSpeed);
      if (wave < 0.35) return;
      const intensity = (wave - 0.35) / 0.65;
      const pt = pctToPoint(this.rect, xPct, yPct);
      const grad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, bulbR);
      grad.addColorStop(0, `rgba(255, 248, 200, ${(intensity * 0.45).toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(255, 205, 95, ${(intensity * 0.18).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 190, 70, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, bulbR, 0, Math.PI * 2);
      ctx.fill();
    };

    let bIdx = 0;
    for (let i = 0; i < m.countX; i++) {
      drawMarqueeBulb(m.x0 + ((m.x1 - m.x0) * i) / m.countX, m.y0, bIdx++);
    }
    for (let i = 0; i < m.countY; i++) {
      drawMarqueeBulb(m.x1, m.y0 + ((m.y1 - m.y0) * i) / m.countY, bIdx++);
    }
    for (let i = 0; i < m.countX; i++) {
      drawMarqueeBulb(m.x1 - ((m.x1 - m.x0) * i) / m.countX, m.y1, bIdx++);
    }
    for (let i = 0; i < m.countY; i++) {
      drawMarqueeBulb(m.x0, m.y1 - ((m.y1 - m.y0) * i) / m.countY, bIdx++);
    }

    // Centerpiece `2027` marquee ripple shimmer
    for (let i = 0; i < this.coords.year2027Lights.length; i++) {
      const yl = this.coords.year2027Lights[i]!;
      const pt = pctToPoint(this.rect, yl.x, yl.y);
      const pulse = 0.5 + 0.5 * Math.sin(t * (this.celebrating ? 5.2 : 2.5) - i * 0.65);
      const r = 24 * Math.max(0.55, scale * 1.4) * (0.85 + pulse * 0.3);
      const grad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, r);
      grad.addColorStop(0, `rgba(255, 240, 165, ${(0.08 + pulse * 0.14).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 190, 60, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wishing tree fairy lights & gentle swaying warm glint over red wish ribbons
    for (let i = 0; i < this.coords.wishingLights.length; i++) {
      const wl = this.coords.wishingLights[i]!;
      const pt = pctToPoint(this.rect, wl.x, wl.y);
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.3 + i * 1.3);
      const r = 14 * Math.max(0.5, scale * 1.3);
      const grad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, r);
      grad.addColorStop(0, `rgba(255, 232, 140, ${(0.12 + pulse * 0.18).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 180, 70, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < this.coords.wishingRibbons.length; i++) {
      const wr = this.coords.wishingRibbons[i]!;
      const swayX = Math.sin(t * 2.1 + i * 1.1) * 2.2 * Math.max(0.5, scale);
      const pt = pctToPoint(this.rect, wr.x, wr.y);
      ctx.fillStyle = `rgba(255, 175, 110, ${(0.12 + 0.08 * Math.sin(t * 2.8 + i)).toFixed(3)})`;
      ctx.fillRect(pt.x + swayX - 1.5, pt.y - 3, 3, 6);
    }

    ctx.restore();
  }

  private renderHandheldSparklers(ctx: CanvasRenderingContext2D, t: number, scale: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Handheld sparkler micro-orbiting glowing cores (stationary baked characters only)
    for (let i = 0; i < this.coords.sparklers.length; i++) {
      const tip = this.coords.sparklers[i]!;
      const pt = pctToPoint(this.rect, tip.x, tip.y);
      const ox = Math.cos(t * (3.1 + i * 0.35) + i * 1.4) * 2.0 * Math.max(0.55, scale * 1.2);
      const oy = Math.sin(t * (2.6 + i * 0.42) + i * 1.4) * 1.6 * Math.max(0.55, scale * 1.2);
      const f = 0.72 + 0.28 * Math.sin(t * 23 + i * 3.1);
      const coreR = 13 * Math.max(0.55, scale * 1.3) * f;
      const g = ctx.createRadialGradient(pt.x + ox, pt.y + oy, 0, pt.x + ox, pt.y + oy, coreR);
      g.addColorStop(0, `rgba(255, 254, 232, ${(0.58 * f).toFixed(3)})`);
      g.addColorStop(0.35, `rgba(255, 218, 108, ${(0.25 * f).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 175, 50, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pt.x + ox, pt.y + oy, coreR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp pixel-gold sparkler glitter
    for (const sp of this.sparklerSparks) {
      const progress = sp.age / sp.life;
      const alpha = Math.max(0, 1 - progress * progress);
      const sz = Math.max(1.2, sp.size * (1 - progress * 0.45));

      ctx.strokeStyle = `hsla(${sp.hue}, ${sp.sat}%, ${sp.light}%, ${(alpha * 0.82).toFixed(3)})`;
      ctx.lineWidth = sz * 0.75;
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y);
      ctx.lineTo(sp.x - sp.vx * 0.022, sp.y - sp.vy * 0.022);
      ctx.stroke();

      ctx.fillStyle = `hsla(${sp.hue + 6}, 100%, ${Math.min(98, sp.light + 14)}%, ${alpha.toFixed(3)})`;
      ctx.fillRect(sp.x - sz * 0.5, sp.y - sz * 0.5, sz, sz);
    }

    ctx.restore();
  }

  private renderEmbers(ctx: CanvasRenderingContext2D, t: number, scale: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const z = this.coords.emberZone;
    const span = Math.max(1, z.yStart - z.yEnd);
    for (const e of this.embers) {
      const norm = (z.yStart - e.yPct) / span;
      const fade = Math.sin(Math.max(0, Math.min(1, norm)) * Math.PI);
      const xPct = e.xPct + Math.sin(t * 1.1 + e.phase) * e.swayAmp;
      const pt = pctToPoint(this.rect, xPct, e.yPct);
      const sz = e.size * Math.max(0.75, scale * 1.25);
      ctx.fillStyle = `rgba(255, 224, 130, ${(e.alpha * fade).toFixed(3)})`;
      ctx.fillRect(pt.x - sz * 0.5, pt.y - sz * 0.5, sz, sz);
    }
    ctx.restore();
  }

  private renderSkyFireworks(ctx: CanvasRenderingContext2D, t: number): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Sky glow flashes at burst apexes
    for (const f of this.flashes) {
      const p = f.age / f.life;
      const a = 0.28 * (1 - p) * (1 - p);
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.radius * (0.7 + p * 0.5));
      g.addColorStop(0, f.color);
      g.addColorStop(1, 'rgba(255, 220, 150, 0)');
      ctx.globalAlpha = a;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius * (0.7 + p * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }

    // Rising launch rockets with bright streaks
    for (const r of this.rockets) {
      if (r.trail.length >= 2) {
        for (let i = 1; i < r.trail.length; i++) {
          const prev = r.trail[i - 1]!;
          const cur = r.trail[i]!;
          ctx.globalAlpha = (i / r.trail.length) * 0.85;
          ctx.strokeStyle = '#FFE4A3';
          ctx.lineWidth = (i / r.trail.length) * 2.4;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(cur.x, cur.y);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(r.x, r.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Explosion sparks with luminous tails
    for (const p of this.fwSparks) {
      const progress = p.age / p.life;
      let alpha = Math.max(0, 1 - Math.pow(progress, p.willow ? 1.55 : 1.85));
      if (p.strobe && progress > 0.35) {
        alpha *= Math.sin(t * 48 + p.x * 0.3 + p.y * 0.2) > -0.1 ? 1 : 0.15;
      }
      if (alpha <= 0.02) continue;

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(1.1, p.size * (1 - progress * 0.45));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.prevX, p.prevY);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();

      // Bright incandescent head
      ctx.globalAlpha = Math.min(1, alpha * 1.15);
      ctx.fillStyle = progress < 0.22 ? '#FFFFFF' : p.color;
      const headSize = Math.max(1.3, p.size * (1 - progress * 0.4));
      ctx.fillRect(p.x - headSize * 0.5, p.y - headSize * 0.5, headSize, headSize);
    }

    ctx.restore();
  }
}
