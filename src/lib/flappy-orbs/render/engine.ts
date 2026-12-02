import { FlappyOrbsAudioSynth } from '@/lib/flappy-orbs/audio';
import { BIOME_MANIFESTS, SKIN_MANIFESTS, type BiomeManifest } from '@/lib/flappy-orbs/biomes';
import {
  DEFAULT_FLAPPY_ORBS_MAP,
  DEFAULT_FLAPPY_ORBS_SKIN,
  type FlappyOrbsMapId,
  type FlappyOrbsSkinId,
} from '@/lib/flappy-orbs/catalog';
import { WeightedShuffleDeck } from '@/lib/flappy-orbs/parallax-deck';
import { createOrbShaderMesh, type OrbShaderHandle } from '@/lib/flappy-orbs/render/orb-shader';
import {
  ZeroGcParticlePool,
  createRibbonTrail,
  type RibbonTrailHandle,
} from '@/lib/flappy-orbs/render/particles';
import { Application, Container, Sprite } from '@/lib/flappy-orbs/render/pixi-runtime';
import {
  bakeBiomeTextures,
  disposeBakedBiomeTextures,
  type BakedBiomeTextures,
  type BakedScenicPiece,
} from '@/lib/flappy-orbs/render/scenery-baker';
import { createSkyLayer, type SkyLayerHandle } from '@/lib/flappy-orbs/render/sky-shader';
import { createWaterLayer, type WaterLayerHandle } from '@/lib/flappy-orbs/render/water-shader';
import {
  FIXED_DT,
  GROUND_HEIGHT,
  INPUT_BUFFER_TICKS,
  MIN_FLAP_INTERVAL_TICKS,
  OBSTACLE_POOL_SIZE,
  OBSTACLE_WIDTH,
  ORB_RADIUS,
  ORB_START_Y,
  ORB_X,
  PLAYABLE_BOTTOM_Y,
  SIM_TICK_HZ,
  WORLD_HEIGHT,
  createSimulationState,
  resetSimulationState,
  stepSimulationTick,
  type FlappyOrbsSimulationState,
  type MutableTickStepEvents,
} from '@/lib/flappy-orbs/simulation';

export type FlappyOrbsPhase = 'ready' | 'playing' | 'paused' | 'game_over';

export interface FlappyOrbsHudSnapshot {
  readonly score: number;
  readonly obstaclesPassed: number;
  readonly starsCollected: number;
}

export interface FlappyOrbsRunFinishedPayload {
  readonly seed: number;
  readonly mapId: FlappyOrbsMapId;
  readonly skinId: FlappyOrbsSkinId;
  readonly score: number;
  readonly obstaclesPassed: number;
  readonly starsCollected: number;
  readonly flapDeltas: readonly number[];
  readonly finalTick: number;
  readonly durationMs: number;
}

export interface FlappyOrbsEngineCallbacks {
  readonly onPhaseChange: (phase: FlappyOrbsPhase) => void;
  readonly onHudChange: (hud: FlappyOrbsHudSnapshot) => void;
  readonly onRunFinished: (payload: FlappyOrbsRunFinishedPayload) => void;
  readonly onWebglUnavailable: () => void;
  readonly onBeforeFirstFlap?: () => { readonly seed: number } | void;
}

export interface FlappyOrbsEngineOptions {
  readonly initialMapId?: FlappyOrbsMapId;
  readonly initialSkinId?: FlappyOrbsSkinId;
  readonly initialMuted?: boolean;
  readonly initialSeed?: number;
  readonly callbacks: FlappyOrbsEngineCallbacks;
}

interface ParallaxSpriteItem {
  readonly sprite: Sprite;
  logicalWidth: number;
}

interface ObstacleVisualSlot {
  readonly topBody: Sprite;
  readonly topCap: Sprite;
  readonly bottomBody: Sprite;
  readonly bottomCap: Sprite;
  readonly topAccent: Sprite;
  readonly bottomAccent: Sprite;
}

interface StarVisualSlot {
  readonly halo: Sprite;
  readonly star: Sprite;
}

const FAR_POOL_COUNT = 10;
const MID_POOL_COUNT = 10;
const GROUND_TILE_WIDTH = 256;
const GROUND_POOL_COUNT = 14;
const CAP_HEIGHT = 34;
const CAP_WIDTH = 78;
const ORB_VISUAL_RADIUS = 19.5;
const FRAME_SAMPLE_COUNT = 120;

function rgbTupleToTint(r: number, g: number, b: number): number {
  const ri = Math.max(0, Math.min(255, Math.round(r * 255)));
  const gi = Math.max(0, Math.min(255, Math.round(g * 255)));
  const bi = Math.max(0, Math.min(255, Math.round(b * 255)));
  return (ri << 16) | (gi << 8) | bi;
}

export class FlappyOrbsEngine {
  private readonly callbacks: FlappyOrbsEngineCallbacks;
  private readonly audio: FlappyOrbsAudioSynth;
  private readonly simState: FlappyOrbsSimulationState;
  private readonly stepEvents: MutableTickStepEvents = {
    flapped: false,
    passedObstacle: false,
    collectedStar: false,
    collided: false,
  };

  private app: Application | null = null;
  private hostEl: HTMLElement | null = null;
  private worldContainer: Container | null = null;
  private farContainer: Container | null = null;
  private midContainer: Container | null = null;
  private godRayContainer: Container | null = null;
  private obstacleContainer: Container | null = null;
  private obstacleAccentContainer: Container | null = null;
  private starHaloContainer: Container | null = null;
  private starBodyContainer: Container | null = null;
  private groundContainer: Container | null = null;

  private skyLayer: SkyLayerHandle | null = null;
  private waterLayer: WaterLayerHandle | null = null;
  private orbShader: OrbShaderHandle | null = null;
  private orbHalo: Sprite | null = null;
  private ribbonTrail: RibbonTrailHandle | null = null;
  private particlePool: ZeroGcParticlePool | null = null;

  private bakedTextures: BakedBiomeTextures | null = null;
  private farDeck: WeightedShuffleDeck<BakedScenicPiece> | null = null;
  private midDeck: WeightedShuffleDeck<BakedScenicPiece> | null = null;
  private farPool: ParallaxSpriteItem[] = [];
  private midPool: ParallaxSpriteItem[] = [];
  private godRaySprites: Sprite[] = [];
  private obstacleVisuals: ObstacleVisualSlot[] = [];
  private starVisuals: StarVisualSlot[] = [];
  private groundSprites: Sprite[] = [];

  private mapId: FlappyOrbsMapId;
  private skinId: FlappyOrbsSkinId;
  private activeSeed: number;
  private phase: FlappyOrbsPhase = 'ready';

  private viewWidth = 800;
  private viewHeight = 600;
  private worldScale = 1;
  private visibleWorldWidth = 853;
  private cameraOffsetX = 0;
  private cappedDpr = 1;

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private accumulator = 0;
  private elapsedSec = 0;
  private orbIdleTimeSec = 0;
  private ambientTimer = 0;
  private squashValue = 0;
  private nearMissGlow = 0;
  private shakeTime = 0;
  private groundScrollX = 0;
  private cycleDistance = 0;

  private bufferedFlapTicks = 0;
  private lastFlapTick = 0;
  private readonly flapDeltas: number[] = [];

  private lastReportedScore = -1;
  private lastReportedObstacles = -1;
  private lastReportedStars = -1;

  private readonly frameSamples = new Float32Array(FRAME_SAMPLE_COUNT);
  private frameSampleIdx = 0;
  private frameSampleCount = 0;
  private qualityScale = 1;

  private destroyed = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(options: FlappyOrbsEngineOptions) {
    this.callbacks = options.callbacks;
    this.mapId = options.initialMapId ?? DEFAULT_FLAPPY_ORBS_MAP;
    this.skinId = options.initialSkinId ?? DEFAULT_FLAPPY_ORBS_SKIN;
    this.activeSeed = options.initialSeed ?? 1337;
    this.simState = createSimulationState(this.activeSeed);
    this.audio = new FlappyOrbsAudioSynth();
    this.audio.setMuted(Boolean(options.initialMuted));
    this.audio.setBiomeAmbience(this.mapId);
  }

  async init(hostElement: HTMLElement): Promise<boolean> {
    if (this.destroyed) {
      return false;
    }
    this.hostEl = hostElement;

    const rect = hostElement.getBoundingClientRect();
    this.viewWidth = Math.max(240, Math.round(rect.width || hostElement.clientWidth || 800));
    this.viewHeight = Math.max(240, Math.round(rect.height || hostElement.clientHeight || 600));

    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const isCoarsePointer =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    this.cappedDpr = Math.min(rawDpr, isCoarsePointer ? 1.5 : 2);

    const app = new Application();
    try {
      await app.init({
        width: this.viewWidth,
        height: this.viewHeight,
        preference: 'webgl',
        antialias: true,
        resolution: this.cappedDpr,
        autoDensity: true,
        powerPreference: 'high-performance',
        backgroundAlpha: 1,
        backgroundColor: 0x0f172a,
        autoStart: false,
      });
    } catch {
      this.callbacks.onWebglUnavailable();
      return false;
    }

    if (this.destroyed) {
      app.destroy(
        { removeView: true },
        { children: true, texture: true, textureSource: true, context: true },
      );
      return false;
    }

    this.app = app;
    const canvas = app.canvas;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    canvas.style.userSelect = 'none';
    hostElement.appendChild(canvas);

    this.buildSceneGraph();
    this.updateViewportMetrics();
    this.bindEvents();
    this.prepareRun(this.activeSeed);

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.onFrame);
    return true;
  }

  private buildSceneGraph(): void {
    const app = this.app;
    if (!app) return;

    const biome = BIOME_MANIFESTS[this.mapId];
    const skin = SKIN_MANIFESTS[this.skinId];
    this.bakedTextures = bakeBiomeTextures(biome, this.cappedDpr);

    // Layer 1: Full-screen procedural sky shader
    this.skyLayer = createSkyLayer(this.viewWidth, this.viewHeight, biome);
    app.stage.addChild(this.skyLayer.mesh);

    // World container scaled to fixed logical WORLD_HEIGHT = 640
    const world = new Container();
    this.worldContainer = world;
    app.stage.addChild(world);

    // Layer 2: Distant & Midground Deck-Shuffle Parallax
    this.farContainer = new Container();
    this.midContainer = new Container();
    world.addChild(this.farContainer);
    world.addChild(this.midContainer);

    // Layer 3: God Rays, Obstacles, Stars, Ground
    this.godRayContainer = new Container();
    world.addChild(this.godRayContainer);
    for (let i = 0; i < 3; i += 1) {
      const ray = new Sprite(this.bakedTextures.godRayTexture);
      ray.anchor.set(0.5, 0);
      ray.blendMode = 'add';
      ray.rotation = -0.26 + i * 0.08;
      this.godRaySprites.push(ray);
      this.godRayContainer.addChild(ray);
    }

    this.obstacleContainer = new Container();
    this.obstacleAccentContainer = new Container();
    world.addChild(this.obstacleContainer);
    world.addChild(this.obstacleAccentContainer);
    for (let i = 0; i < OBSTACLE_POOL_SIZE; i += 1) {
      const topBody = new Sprite(this.bakedTextures.obstacleBody);
      const topCap = new Sprite(this.bakedTextures.obstacleTopCap);
      const bottomBody = new Sprite(this.bakedTextures.obstacleBody);
      const bottomCap = new Sprite(this.bakedTextures.obstacleBottomCap);
      const topAccent = new Sprite(this.bakedTextures.obstacleAccent);
      const bottomAccent = new Sprite(this.bakedTextures.obstacleAccent);
      topBody.visible = false;
      topCap.visible = false;
      bottomBody.visible = false;
      bottomCap.visible = false;
      topAccent.visible = false;
      topAccent.blendMode = 'add';
      bottomAccent.visible = false;
      bottomAccent.blendMode = 'add';
      this.obstacleContainer.addChild(topBody, topCap, bottomBody, bottomCap);
      // All additive obstacle animations share one container so they batch into 1 WebGL draw call total.
      this.obstacleAccentContainer.addChild(topAccent, bottomAccent);
      this.obstacleVisuals.push({
        topBody,
        topCap,
        bottomBody,
        bottomCap,
        topAccent,
        bottomAccent,
      });
    }

    this.starHaloContainer = new Container();
    this.starBodyContainer = new Container();
    world.addChild(this.starHaloContainer);
    world.addChild(this.starBodyContainer);
    for (let i = 0; i < OBSTACLE_POOL_SIZE; i += 1) {
      const halo = new Sprite(this.bakedTextures.haloTexture);
      halo.anchor.set(0.5);
      halo.blendMode = 'add';
      halo.tint = 0xfde047;
      halo.visible = false;

      const star = new Sprite(this.bakedTextures.starTexture);
      star.anchor.set(0.5);
      star.visible = false;

      // Keep all additive halos in a separate container before normal star sprites so WebGL batches them into 2 draw calls total.
      this.starHaloContainer.addChild(halo);
      this.starBodyContainer.addChild(star);
      this.starVisuals.push({ halo, star });
    }

    // Layer 4: Ribbon Trail, Orb Fake-Bloom Halo, SDF Orb Mesh, Zero-GC Particles
    this.ribbonTrail = createRibbonTrail(skin);
    world.addChild(this.ribbonTrail.mesh);

    this.orbHalo = new Sprite(this.bakedTextures.haloTexture);
    this.orbHalo.anchor.set(0.5);
    this.orbHalo.blendMode = 'add';
    this.orbHalo.alpha = 0.52;
    this.orbHalo.scale.set(0.66);
    this.orbHalo.tint = rgbTupleToTint(skin.glowRgb[0], skin.glowRgb[1], skin.glowRgb[2]);
    world.addChild(this.orbHalo);

    this.orbShader = createOrbShaderMesh(ORB_VISUAL_RADIUS, skin);
    world.addChild(this.orbShader.mesh);

    // Ground strip (drawn above pillar bases)
    this.groundContainer = new Container();
    world.addChild(this.groundContainer);
    for (let i = 0; i < GROUND_POOL_COUNT; i += 1) {
      const tile = new Sprite(this.bakedTextures.groundTile);
      tile.y = PLAYABLE_BOTTOM_Y;
      tile.width = GROUND_TILE_WIDTH + 1;
      tile.height = GROUND_HEIGHT + 4;
      this.groundSprites.push(tile);
      this.groundContainer.addChild(tile);
    }

    // Screen-space lightweight reflective water strip for Ocean / Beach
    this.waterLayer = createWaterLayer(
      this.viewWidth,
      Math.round(GROUND_HEIGHT * this.worldScale),
      this.viewHeight,
    );
    app.stage.addChild(this.waterLayer.mesh);

    // Foreground particle & ambient life pool
    this.particlePool = new ZeroGcParticlePool(this.bakedTextures.particleDotTexture);
    world.addChild(this.particlePool.container);

    // Pre-allocate parallax sprite slots
    for (let i = 0; i < FAR_POOL_COUNT; i += 1) {
      const sp = new Sprite();
      sp.anchor.set(0, 1);
      this.farContainer.addChild(sp);
      this.farPool.push({ sprite: sp, logicalWidth: 160 });
    }
    for (let i = 0; i < MID_POOL_COUNT; i += 1) {
      const sp = new Sprite();
      sp.anchor.set(0, 1);
      this.midContainer.addChild(sp);
      this.midPool.push({ sprite: sp, logicalWidth: 160 });
    }

    this.applyBiomeVisuals(biome);
  }

  private applyBiomeVisuals(biome: BiomeManifest): void {
    const bundle = this.bakedTextures;
    if (!bundle) return;

    this.farDeck = new WeightedShuffleDeck(bundle.farPieces, 10_007 + biome.id.length * 31);
    this.midDeck = new WeightedShuffleDeck(bundle.midPieces, 20_011 + biome.id.length * 47);

    let farX = -80;
    for (let i = 0; i < this.farPool.length; i += 1) {
      const item = this.farPool[i]!;
      const piece = this.farDeck.next();
      const scale = 0.88 + (i % 3) * 0.1;
      item.sprite.texture = piece.texture;
      item.sprite.width = piece.logicalWidth * scale;
      item.sprite.height = piece.logicalHeight * scale;
      item.sprite.x = farX;
      item.sprite.y = PLAYABLE_BOTTOM_Y + 8;
      item.sprite.alpha = 0.72;
      item.logicalWidth = piece.logicalWidth * scale;
      farX += item.logicalWidth * 0.82;
    }

    let midX = -60;
    for (let i = 0; i < this.midPool.length; i += 1) {
      const item = this.midPool[i]!;
      const piece = this.midDeck.next();
      const scale = 0.86 + ((i + 1) % 3) * 0.11;
      item.sprite.texture = piece.texture;
      item.sprite.width = piece.logicalWidth * scale;
      item.sprite.height = piece.logicalHeight * scale;
      item.sprite.x = midX;
      item.sprite.y = PLAYABLE_BOTTOM_Y + 6;
      item.sprite.alpha = 0.94;
      item.logicalWidth = piece.logicalWidth * scale;
      midX += item.logicalWidth * 0.88;
    }

    for (let i = 0; i < this.obstacleVisuals.length; i += 1) {
      const slot = this.obstacleVisuals[i]!;
      slot.topBody.texture = bundle.obstacleBody;
      slot.topCap.texture = bundle.obstacleTopCap;
      slot.bottomBody.texture = bundle.obstacleBody;
      slot.bottomCap.texture = bundle.obstacleBottomCap;
      slot.topAccent.texture = bundle.obstacleAccent;
      slot.bottomAccent.texture = bundle.obstacleAccent;
    }

    for (let i = 0; i < this.starVisuals.length; i += 1) {
      const slot = this.starVisuals[i]!;
      slot.star.texture = bundle.starTexture;
      slot.halo.texture = bundle.haloTexture;
    }

    for (let i = 0; i < this.groundSprites.length; i += 1) {
      this.groundSprites[i]!.texture = bundle.groundTile;
    }

    if (this.orbHalo) {
      this.orbHalo.texture = bundle.haloTexture;
    }
    this.particlePool?.setTexture(bundle.particleDotTexture);

    const showGodRays = biome.godRayColorHex !== null && biome.godRayAlpha > 0;
    for (let i = 0; i < this.godRaySprites.length; i += 1) {
      const ray = this.godRaySprites[i]!;
      ray.texture = bundle.godRayTexture;
      ray.visible = showGodRays;
      if (biome.godRayColorHex !== null) {
        ray.tint = biome.godRayColorHex;
        ray.alpha = biome.godRayAlpha;
      }
      ray.x = 220 + i * 320;
      ray.y = -30;
    }

    this.waterLayer?.setVisible(biome.hasWaterReflection && this.qualityScale > 0.6);
  }

  private bindEvents(): void {
    const canvas = this.app?.canvas;
    if (canvas) {
      canvas.addEventListener('pointerdown', this.handlePointerDown, { passive: false });
      canvas.addEventListener('webglcontextlost', this.handleContextLost);
      canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    }
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('blur', this.handleWindowBlur);

    if (this.hostEl && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.resize();
      });
      this.resizeObserver.observe(this.hostEl);
    }
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 && event.pointerType === 'mouse') {
      return;
    }
    event.preventDefault();
    this.triggerFlap();
  };

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden) {
      if (this.phase === 'playing') {
        this.pause();
      }
      this.audio.setAmbienceActive(false);
    } else if (this.phase === 'playing') {
      this.audio.setAmbienceActive(true);
    }
  };

  private readonly handleWindowBlur = (): void => {
    if (this.phase === 'playing') {
      this.pause();
    }
  };

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    if (this.phase === 'playing') {
      this.pause();
    }
  };

  private readonly handleContextRestored = (): void => {
    if (this.destroyed || !this.app) return;
    const oldBundle = this.bakedTextures;
    const biome = BIOME_MANIFESTS[this.mapId];
    this.bakedTextures = bakeBiomeTextures(biome, this.cappedDpr);
    this.applyBiomeVisuals(biome);
    disposeBakedBiomeTextures(oldBundle);
  };

  resize(): void {
    if (this.destroyed || !this.app || !this.hostEl) {
      return;
    }
    const rect = this.hostEl.getBoundingClientRect();
    const nextW = Math.max(240, Math.round(rect.width || this.hostEl.clientWidth || 800));
    const nextH = Math.max(240, Math.round(rect.height || this.hostEl.clientHeight || 600));
    if (nextW === this.viewWidth && nextH === this.viewHeight) {
      return;
    }
    this.viewWidth = nextW;
    this.viewHeight = nextH;
    this.app.renderer.resize(nextW, nextH);
    this.updateViewportMetrics();
  }

  private updateViewportMetrics(): void {
    this.worldScale = this.viewHeight / WORLD_HEIGHT;
    this.visibleWorldWidth = this.viewWidth / Math.max(0.01, this.worldScale);
    const desiredOrbScreenX = Math.min(ORB_X, this.visibleWorldWidth * 0.28);
    this.cameraOffsetX = Math.max(0, ORB_X - desiredOrbScreenX);

    if (this.worldContainer) {
      this.worldContainer.scale.set(this.worldScale);
      this.worldContainer.x = -this.cameraOffsetX * this.worldScale;
      this.worldContainer.y = 0;
    }

    this.skyLayer?.resize(this.viewWidth, this.viewHeight);
    this.waterLayer?.resize(
      this.viewWidth,
      Math.max(24, Math.round(GROUND_HEIGHT * this.worldScale)),
      this.viewHeight,
    );
  }

  prepareRun(seed: number): void {
    this.activeSeed = seed;
    resetSimulationState(this.simState, seed);
    this.accumulator = 0;
    this.elapsedSec = 0;
    this.orbIdleTimeSec = 0;
    this.bufferedFlapTicks = 0;
    this.lastFlapTick = 0;
    this.flapDeltas.length = 0;
    this.squashValue = 0;
    this.nearMissGlow = 0;
    this.shakeTime = 0;
    this.groundScrollX = 0;
    this.cycleDistance = 0;

    this.particlePool?.clear();
    if (this.ribbonTrail) {
      this.ribbonTrail.reset(ORB_X, ORB_START_Y);
      this.ribbonTrail.mesh.visible = false;
    }
    this.setPhase('ready');
    this.emitHudIfChanged(true);
    this.syncWorldVisuals(0);
  }

  setMap(nextMapId: FlappyOrbsMapId): void {
    if (nextMapId === this.mapId) {
      return;
    }
    // Strictly idle-only switching prevents mid-flight GPU texture rebuilds and keeps leaderboard attribution authentic.
    if (this.phase === 'playing' || this.phase === 'paused') {
      return;
    }
    this.mapId = nextMapId;
    const biome = BIOME_MANIFESTS[nextMapId];
    this.audio.setBiomeAmbience(nextMapId);

    if (this.app) {
      const previousBundle = this.bakedTextures;
      this.bakedTextures = bakeBiomeTextures(biome, this.cappedDpr);
      this.applyBiomeVisuals(biome);
      disposeBakedBiomeTextures(previousBundle);
      this.particlePool?.clear();
    }
  }

  setSkin(nextSkinId: FlappyOrbsSkinId): void {
    if (nextSkinId === this.skinId) {
      return;
    }
    if (this.phase === 'playing' || this.phase === 'paused') {
      return;
    }
    this.skinId = nextSkinId;
    const skin = SKIN_MANIFESTS[nextSkinId];
    this.orbShader?.setSkin(skin);
    this.ribbonTrail?.setSkin(skin);
    if (this.orbHalo) {
      this.orbHalo.tint = rgbTupleToTint(skin.glowRgb[0], skin.glowRgb[1], skin.glowRgb[2]);
    }
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  playNewBestFanfare(): void {
    this.audio.playNewBest();
  }

  triggerFlap(): void {
    if (this.destroyed) {
      return;
    }
    this.audio.unlock();

    if (this.phase === 'ready') {
      const override = this.callbacks.onBeforeFirstFlap?.();
      if (override && Number.isInteger(override.seed) && override.seed >= 1) {
        this.activeSeed = override.seed;
      }
      resetSimulationState(this.simState, this.activeSeed);
      this.flapDeltas.length = 0;
      this.lastFlapTick = 0;
      this.bufferedFlapTicks = 0;
      this.accumulator = 0;
      if (this.ribbonTrail) {
        this.ribbonTrail.reset(ORB_X, ORB_START_Y);
        this.ribbonTrail.mesh.visible = true;
      }

      // Tick 0 launch flap executed immediately via shared deterministic simulation
      stepSimulationTick(this.simState, true, this.stepEvents);
      this.onFlapExecuted();
      this.setPhase('playing');
      this.audio.setAmbienceActive(true);
      this.emitHudIfChanged(true);
      return;
    }

    if (this.phase === 'playing') {
      this.bufferedFlapTicks = INPUT_BUFFER_TICKS;
    }
  }

  pause(): void {
    if (this.phase !== 'playing') {
      return;
    }
    this.setPhase('paused');
    this.audio.setAmbienceActive(false);
  }

  resume(): void {
    if (this.phase !== 'paused') {
      return;
    }
    this.lastFrameMs = performance.now();
    this.accumulator = 0;
    this.setPhase('playing');
    this.audio.setAmbienceActive(true);
  }

  private setPhase(next: FlappyOrbsPhase): void {
    if (this.phase === next) {
      return;
    }
    this.phase = next;
    this.callbacks.onPhaseChange(next);
  }

  private emitHudIfChanged(force = false): void {
    const s = this.simState;
    if (
      force ||
      s.score !== this.lastReportedScore ||
      s.obstaclesPassed !== this.lastReportedObstacles ||
      s.starsCollected !== this.lastReportedStars
    ) {
      this.lastReportedScore = s.score;
      this.lastReportedObstacles = s.obstaclesPassed;
      this.lastReportedStars = s.starsCollected;
      this.callbacks.onHudChange({
        score: s.score,
        obstaclesPassed: s.obstaclesPassed,
        starsCollected: s.starsCollected,
      });
    }
  }

  private onFlapExecuted(): void {
    this.squashValue = 1.0;
    this.audio.playFlap();
    this.particlePool?.emitFlapBurst(
      ORB_X,
      this.simState.orbY,
      SKIN_MANIFESTS[this.skinId],
      this.qualityScale,
    );
  }

  private recordFrameTime(deltaMs: number): void {
    this.frameSamples[this.frameSampleIdx] = deltaMs;
    this.frameSampleIdx = (this.frameSampleIdx + 1) % FRAME_SAMPLE_COUNT;
    if (this.frameSampleCount < FRAME_SAMPLE_COUNT) {
      this.frameSampleCount += 1;
    }

    if (this.frameSampleCount === FRAME_SAMPLE_COUNT && this.frameSampleIdx === 0) {
      let sum = 0;
      for (let i = 0; i < FRAME_SAMPLE_COUNT; i += 1) {
        sum += this.frameSamples[i]!;
      }
      const avgMs = sum / FRAME_SAMPLE_COUNT;
      if (avgMs > 22 && this.qualityScale > 0.5) {
        this.qualityScale = 0.5;
        this.waterLayer?.setVisible(false);
      } else if (avgMs < 14 && this.qualityScale < 1) {
        this.qualityScale = 1;
        this.waterLayer?.setVisible(BIOME_MANIFESTS[this.mapId].hasWaterReflection);
      }
    }
  }

  private readonly onFrame = (nowMs: number): void => {
    if (this.destroyed || !this.app) {
      return;
    }

    const rawDeltaMs = Math.max(0, nowMs - this.lastFrameMs);
    this.lastFrameMs = nowMs;
    this.recordFrameTime(rawDeltaMs);

    const frameDt = Math.min(0.05, rawDeltaMs / 1000);
    const biome = BIOME_MANIFESTS[this.mapId];
    const skin = SKIN_MANIFESTS[this.skinId];

    let visualScrollDx = 0;

    if (this.phase === 'ready') {
      // Freeze the entire background (scenery, ground, clouds, water, particles) until gameplay begins;
      // keep only the orb's gentle idle hover and internal shimmer alive.
      this.orbIdleTimeSec += frameDt;
      visualScrollDx = 0;
    } else if (this.phase === 'playing') {
      this.elapsedSec += frameDt;
      this.orbIdleTimeSec += frameDt;
      const prevDist = this.simState.distanceTraveled;
      this.accumulator += frameDt;

      while (this.accumulator >= FIXED_DT && !this.simState.collided) {
        this.accumulator -= FIXED_DT;

        let flapNow = false;
        if (this.bufferedFlapTicks > 0) {
          const delta = this.simState.tick - this.lastFlapTick;
          if (delta >= MIN_FLAP_INTERVAL_TICKS) {
            this.flapDeltas.push(delta);
            this.lastFlapTick = this.simState.tick;
            this.bufferedFlapTicks = 0;
            flapNow = true;
          } else {
            this.bufferedFlapTicks -= 1;
          }
        }

        stepSimulationTick(this.simState, flapNow, this.stepEvents);

        if (this.stepEvents.flapped) {
          this.onFlapExecuted();
        }
        if (this.stepEvents.passedObstacle) {
          this.audio.playObstaclePoint(this.simState.obstaclesPassed);
        }
        if (this.stepEvents.collectedStar) {
          this.audio.playStarPickup(this.simState.starsCollected);
          this.particlePool?.emitStarBurst(ORB_X, this.simState.orbY, this.qualityScale);
        }
        if (this.stepEvents.collided) {
          this.handleCollision(skin);
          break;
        }
      }

      visualScrollDx = this.simState.distanceTraveled - prevDist;
      this.cycleDistance = this.simState.distanceTraveled;

      // Detect near-miss through tight obstacle gap for subtle Neon Pulse shimmer
      let minClearance = 999;
      for (let i = 0; i < this.simState.obstacles.length; i += 1) {
        const obs = this.simState.obstacles[i]!;
        if (!obs.active) continue;
        if (ORB_X >= obs.x - 16 && ORB_X <= obs.x + obs.width + 16) {
          const topClear = this.simState.orbY - ORB_RADIUS - obs.gapTop;
          const botClear = obs.gapBottom - (this.simState.orbY + ORB_RADIUS);
          const localMin = topClear < botClear ? topClear : botClear;
          if (localMin < minClearance) minClearance = localMin;
        }
      }
      if (minClearance < 18) {
        this.nearMissGlow = 1;
      }

      this.emitHudIfChanged(false);
    } else if (this.phase === 'game_over') {
      visualScrollDx = 0;
    }

    // Smooth visual decay for squash, near-miss shimmer, and crash screen shake
    this.squashValue = Math.max(0, this.squashValue - frameDt * 5.2);
    this.nearMissGlow = Math.max(0, this.nearMissGlow - frameDt * 3.4);
    this.shakeTime = Math.max(0, this.shakeTime - frameDt);

    if (this.phase === 'playing') {
      this.updateParallaxAndGround(visualScrollDx);

      this.ambientTimer += frameDt;
      if (this.ambientTimer >= 0.09) {
        this.ambientTimer = 0;
        this.particlePool?.emitAmbientMote(
          this.cameraOffsetX + this.visibleWorldWidth,
          PLAYABLE_BOTTOM_Y,
          biome.ambientKind,
          biome.ambientColorRgb,
          this.qualityScale,
        );
      }

      this.particlePool?.update(frameDt, visualScrollDx);
    } else if (this.phase === 'game_over') {
      this.particlePool?.update(frameDt, 0);
    }

    const cycleProgress = (this.cycleDistance / (60 * 268)) % 1;
    this.skyLayer?.update(this.elapsedSec, cycleProgress, biome);

    if (this.waterLayer && biome.hasWaterReflection && this.qualityScale > 0.6 && this.skyLayer) {
      this.waterLayer.update(
        this.elapsedSec,
        this.cycleDistance,
        this.skyLayer.sample.horizon,
        biome.waterTintRgb,
        this.skyLayer.sample.sunColor,
      );
    }

    const alpha = this.phase === 'playing' ? this.accumulator / FIXED_DT : 1;
    this.syncWorldVisuals(alpha);

    if (this.phase === 'playing') {
      const interpY =
        this.simState.prevOrbY + (this.simState.orbY - this.simState.prevOrbY) * alpha;
      this.ribbonTrail?.update(this.elapsedSec, ORB_X, interpY, visualScrollDx);
      this.particlePool?.emitOrbTrail(ORB_X, interpY, skin, this.elapsedSec, this.qualityScale);
    }

    // Subtle micro screen-shake right after collision
    if (this.worldContainer) {
      if (this.shakeTime > 0) {
        const mag = (this.shakeTime / 0.24) * 6 * this.worldScale;
        this.worldContainer.x = -this.cameraOffsetX * this.worldScale + (Math.random() - 0.5) * mag;
        this.worldContainer.y = (Math.random() - 0.5) * mag;
      } else {
        this.worldContainer.x = -this.cameraOffsetX * this.worldScale;
        this.worldContainer.y = 0;
      }
    }

    this.app.render();
    this.rafId = requestAnimationFrame(this.onFrame);
  };

  private handleCollision(skin: (typeof SKIN_MANIFESTS)[FlappyOrbsSkinId]): void {
    this.shakeTime = 0.24;
    this.audio.playCrash();
    this.audio.setAmbienceActive(false);
    this.particlePool?.emitCrashShatter(ORB_X, this.simState.orbY, skin);
    this.emitHudIfChanged(true);
    this.setPhase('game_over');

    this.callbacks.onRunFinished({
      seed: this.activeSeed,
      mapId: this.mapId,
      skinId: this.skinId,
      score: this.simState.score,
      obstaclesPassed: this.simState.obstaclesPassed,
      starsCollected: this.simState.starsCollected,
      flapDeltas: this.flapDeltas.slice(),
      finalTick: this.simState.tick,
      durationMs: Math.round((this.simState.tick / SIM_TICK_HZ) * 1000),
    });
  }

  private updateParallaxAndGround(scrollDx: number): void {
    if (scrollDx <= 0) {
      return;
    }

    const leftCullX = this.cameraOffsetX - 360;
    const farDx = scrollDx * 0.16;
    const midDx = scrollDx * 0.38;

    let farRightmost = -9999;
    for (let i = 0; i < this.farPool.length; i += 1) {
      const item = this.farPool[i]!;
      item.sprite.x -= farDx;
      const rightEdge = item.sprite.x + item.logicalWidth;
      if (rightEdge > farRightmost) farRightmost = rightEdge;
    }
    if (this.farDeck) {
      for (let i = 0; i < this.farPool.length; i += 1) {
        const item = this.farPool[i]!;
        if (item.sprite.x + item.logicalWidth < leftCullX) {
          const piece = this.farDeck.next();
          const scale = 0.86 + Math.random() * 0.28;
          item.sprite.texture = piece.texture;
          item.logicalWidth = piece.logicalWidth * scale;
          item.sprite.width = item.logicalWidth;
          item.sprite.height = piece.logicalHeight * scale;
          item.sprite.x = farRightmost - item.logicalWidth * 0.15;
          farRightmost = item.sprite.x + item.logicalWidth;
        }
      }
    }

    let midRightmost = -9999;
    for (let i = 0; i < this.midPool.length; i += 1) {
      const item = this.midPool[i]!;
      item.sprite.x -= midDx;
      const rightEdge = item.sprite.x + item.logicalWidth;
      if (rightEdge > midRightmost) midRightmost = rightEdge;
    }
    if (this.midDeck) {
      for (let i = 0; i < this.midPool.length; i += 1) {
        const item = this.midPool[i]!;
        if (item.sprite.x + item.logicalWidth < leftCullX) {
          const piece = this.midDeck.next();
          const scale = 0.85 + Math.random() * 0.3;
          item.sprite.texture = piece.texture;
          item.logicalWidth = piece.logicalWidth * scale;
          item.sprite.width = item.logicalWidth;
          item.sprite.height = piece.logicalHeight * scale;
          item.sprite.x = midRightmost - item.logicalWidth * 0.1;
          midRightmost = item.sprite.x + item.logicalWidth;
        }
      }
    }

    // Gently sway god rays
    for (let i = 0; i < this.godRaySprites.length; i += 1) {
      const ray = this.godRaySprites[i]!;
      if (!ray.visible) continue;
      ray.rotation = -0.26 + i * 0.08 + Math.sin(this.elapsedSec * 0.35 + i * 1.4) * 0.04;
    }

    this.groundScrollX = (this.groundScrollX + scrollDx) % GROUND_TILE_WIDTH;
  }

  private syncWorldVisuals(alpha: number): void {
    // Sync scrolling ground strip
    const startTileX =
      Math.floor(this.cameraOffsetX / GROUND_TILE_WIDTH) * GROUND_TILE_WIDTH - GROUND_TILE_WIDTH;
    for (let i = 0; i < this.groundSprites.length; i += 1) {
      this.groundSprites[i]!.x = startTileX + i * GROUND_TILE_WIDTH - this.groundScrollX;
    }

    // Sync obstacles
    const showObstacles = this.phase !== 'ready';
    for (let i = 0; i < this.obstacleVisuals.length; i += 1) {
      const vis = this.obstacleVisuals[i]!;
      const obs = this.simState.obstacles[i]!;
      if (!showObstacles || !obs.active) {
        vis.topBody.visible = false;
        vis.topCap.visible = false;
        vis.bottomBody.visible = false;
        vis.bottomCap.visible = false;
        vis.topAccent.visible = false;
        vis.bottomAccent.visible = false;
        continue;
      }

      const capX = obs.x - (CAP_WIDTH - OBSTACLE_WIDTH) * 0.5;
      const topBodyH = Math.max(0, obs.gapTop - CAP_HEIGHT);
      vis.topBody.visible = topBodyH > 0;
      vis.topBody.x = obs.x;
      vis.topBody.y = 0;
      vis.topBody.width = obs.width;
      vis.topBody.height = topBodyH;

      vis.topCap.visible = true;
      vis.topCap.x = capX;
      vis.topCap.y = obs.gapTop - CAP_HEIGHT;
      vis.topCap.width = CAP_WIDTH;
      vis.topCap.height = CAP_HEIGHT;

      const bottomBodyY = obs.gapBottom + CAP_HEIGHT;
      const bottomBodyH = Math.max(0, PLAYABLE_BOTTOM_Y - bottomBodyY);
      vis.bottomCap.visible = true;
      vis.bottomCap.x = capX;
      vis.bottomCap.y = obs.gapBottom;
      vis.bottomCap.width = CAP_WIDTH;
      vis.bottomCap.height = CAP_HEIGHT;

      vis.bottomBody.visible = bottomBodyH > 0;
      vis.bottomBody.x = obs.x;
      vis.bottomBody.y = bottomBodyY;
      vis.bottomBody.width = obs.width;
      vis.bottomBody.height = bottomBodyH;

      // Subtle dynamic shimmer/pulse overlay batched in obstacleAccentContainer (+1 draw call total)
      const pulse = 0.34 + 0.44 * (0.5 + 0.5 * Math.sin(this.elapsedSec * 4.2 + obs.index * 1.35));
      vis.topAccent.visible = true;
      vis.topAccent.x = capX;
      vis.topAccent.y = obs.gapTop - CAP_HEIGHT;
      vis.topAccent.width = CAP_WIDTH;
      vis.topAccent.height = CAP_HEIGHT;
      vis.topAccent.alpha = pulse;

      vis.bottomAccent.visible = true;
      vis.bottomAccent.x = capX;
      vis.bottomAccent.y = obs.gapBottom;
      vis.bottomAccent.width = CAP_WIDTH;
      vis.bottomAccent.height = CAP_HEIGHT;
      vis.bottomAccent.alpha =
        0.34 + 0.44 * (0.5 + 0.5 * Math.cos(this.elapsedSec * 4.2 + obs.index * 1.35));
    }

    // Sync collectible stars (cosmetic bobbing & rotation strictly visual; collision stays pure deterministic)
    for (let i = 0; i < this.starVisuals.length; i += 1) {
      const vis = this.starVisuals[i]!;
      const star = this.simState.stars[i]!;
      if (!showObstacles || !star.active || star.collected) {
        vis.star.visible = false;
        vis.halo.visible = false;
        continue;
      }
      const bob = Math.sin(this.elapsedSec * 4.5 + star.obstacleIndex * 1.1) * 4.5;
      const pulse = 0.88 + 0.14 * Math.sin(this.elapsedSec * 6.0 + star.obstacleIndex);
      vis.star.visible = true;
      vis.star.x = star.x;
      vis.star.y = star.y + bob;
      vis.star.scale.set(0.68 * pulse);
      vis.star.rotation = Math.sin(this.elapsedSec * 2.2 + star.obstacleIndex) * 0.22;

      vis.halo.visible = true;
      vis.halo.x = star.x;
      vis.halo.y = star.y + bob;
      vis.halo.scale.set(0.5 * pulse);
      vis.halo.alpha = 0.45 + 0.2 * pulse;
    }

    // Sync SDF Orb + Halo
    const visualOrbY =
      this.phase === 'ready'
        ? ORB_START_Y + Math.sin(this.orbIdleTimeSec * 3.1) * 9
        : this.simState.prevOrbY + (this.simState.orbY - this.simState.prevOrbY) * alpha;
    const velocityNorm = Math.max(-1, Math.min(1, this.simState.orbVy / 450));

    if (this.orbShader) {
      this.orbShader.mesh.x = ORB_X;
      this.orbShader.mesh.y = visualOrbY;
      this.orbShader.mesh.rotation = this.phase === 'ready' ? 0 : velocityNorm * 0.38;
      this.orbShader.update(
        this.phase === 'ready' ? this.orbIdleTimeSec : this.elapsedSec,
        this.squashValue,
        velocityNorm,
        this.nearMissGlow,
      );
    }
    if (this.orbHalo) {
      this.orbHalo.x = ORB_X;
      this.orbHalo.y = visualOrbY;
      const haloScale = 0.64 + this.squashValue * 0.18;
      this.orbHalo.scale.set(haloScale);
      this.orbHalo.alpha = 0.46 + this.squashValue * 0.2;
    }

    // Atmospheric depth tint on far/mid parallax silhouettes synced to time-of-day
    if (this.skyLayer) {
      const fog = this.skyLayer.sample.fog;
      const farTint = rgbTupleToTint(
        0.55 + fog[0] * 0.45,
        0.55 + fog[1] * 0.45,
        0.55 + fog[2] * 0.45,
      );
      const midTint = rgbTupleToTint(
        0.72 + fog[0] * 0.28,
        0.72 + fog[1] * 0.28,
        0.72 + fog[2] * 0.28,
      );
      if (this.farContainer) this.farContainer.tint = farTint;
      if (this.midContainer) this.midContainer.tint = midTint;
    }
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    const canvas = this.app?.canvas;
    if (canvas) {
      canvas.removeEventListener('pointerdown', this.handlePointerDown);
      canvas.removeEventListener('webglcontextlost', this.handleContextLost);
      canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    }
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    this.audio.dispose();
    this.skyLayer?.destroy();
    this.waterLayer?.destroy();
    this.orbShader?.destroy();
    this.ribbonTrail?.destroy();
    this.particlePool?.destroy();
    disposeBakedBiomeTextures(this.bakedTextures);
    this.bakedTextures = null;

    if (this.app) {
      this.app.destroy(
        { removeView: true },
        { children: true, texture: true, textureSource: true, context: true },
      );
      this.app = null;
    }
    this.hostEl = null;
  }
}
