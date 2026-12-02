import type { BiomeAmbientKind, OrbSkinManifest, RgbTuple } from '@/lib/flappy-orbs/biomes';
import {
  Container,
  GlProgram,
  Mesh,
  MeshGeometry,
  Shader,
  Sprite,
  Texture,
  UniformGroup,
} from '@/lib/flappy-orbs/render/pixi-runtime';

export const MAX_PARTICLES = 500;
const PARTICLE_STRIDE = 11; // x, y, vx, vy, life, maxLife, size, r, g, b, kind (0=normal, 1=gravity, 2=ambient)

function rgbToHexInt(r: number, g: number, b: number): number {
  const ri = Math.max(0, Math.min(255, Math.round(r * 255)));
  const gi = Math.max(0, Math.min(255, Math.round(g * 255)));
  const bi = Math.max(0, Math.min(255, Math.round(b * 255)));
  return (ri << 16) | (gi << 8) | bi;
}

/**
 * Zero-GC pre-allocated 500-slot particle pool backed by a flat Float32Array and pre-allocated Sprites.
 * Renders in 1 batched draw call via shared dot texture; zero heap allocations in `update()`.
 */
export class ZeroGcParticlePool {
  public readonly container: Container;
  private readonly data: Float32Array;
  private readonly sprites: Sprite[];
  private cursor = 0;

  constructor(texture: Texture) {
    this.container = new Container();
    this.data = new Float32Array(MAX_PARTICLES * PARTICLE_STRIDE);
    this.sprites = new Array<Sprite>(MAX_PARTICLES);

    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5);
      sprite.visible = false;
      sprite.blendMode = 'add';
      this.sprites[i] = sprite;
      this.container.addChild(sprite);
    }
  }

  setTexture(texture: Texture): void {
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      this.sprites[i]!.texture = texture;
    }
  }

  private spawn(
    x: number,
    y: number,
    vx: number,
    vy: number,
    maxLife: number,
    size: number,
    r: number,
    g: number,
    b: number,
    kind: number,
  ): void {
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;
    const base = idx * PARTICLE_STRIDE;

    this.data[base] = x;
    this.data[base + 1] = y;
    this.data[base + 2] = vx;
    this.data[base + 3] = vy;
    this.data[base + 4] = maxLife;
    this.data[base + 5] = maxLife;
    this.data[base + 6] = size;
    this.data[base + 7] = r;
    this.data[base + 8] = g;
    this.data[base + 9] = b;
    this.data[base + 10] = kind;

    const sp = this.sprites[idx]!;
    sp.visible = true;
    sp.x = x;
    sp.y = y;
    sp.tint = rgbToHexInt(r, g, b);
    sp.alpha = 1;
    sp.scale.set(size / 32);
  }

  emitFlapBurst(x: number, y: number, skin: OrbSkinManifest, qualityScale: number): void {
    const count = Math.max(4, Math.round(10 * qualityScale));
    for (let i = 0; i < count; i += 1) {
      const angle = Math.PI * 0.35 + (i / count) * Math.PI * 1.3 + (Math.random() - 0.5) * 0.25;
      const speed = 55 + Math.random() * 95;
      const rgb = i % 2 === 0 ? skin.primaryRgb : skin.secondaryRgb;
      this.spawn(
        x - 6,
        y + 4,
        Math.cos(angle) * speed - 40,
        Math.sin(angle) * speed + 25,
        0.3 + Math.random() * 0.24,
        8 + Math.random() * 9,
        rgb[0],
        rgb[1],
        rgb[2],
        0,
      );
    }
  }

  emitOrbTrail(
    x: number,
    y: number,
    skin: OrbSkinManifest,
    timeSec: number,
    qualityScale: number,
  ): void {
    if (Math.random() > 0.72 * qualityScale) {
      return;
    }
    let r = skin.trailRgb[0];
    let g = skin.trailRgb[1];
    let b = skin.trailRgb[2];
    if (skin.isRainbowTrail) {
      const h = (timeSec * 1.4) % 1;
      r = 0.55 + 0.45 * Math.cos(6.28318 * h);
      g = 0.55 + 0.45 * Math.cos(6.28318 * (h + 0.33));
      b = 0.55 + 0.45 * Math.cos(6.28318 * (h + 0.67));
    }
    this.spawn(
      x - 10 + (Math.random() - 0.5) * 6,
      y + (Math.random() - 0.5) * 10,
      -55 - Math.random() * 35,
      (Math.random() - 0.5) * 28,
      0.32 + Math.random() * 0.26,
      7 + Math.random() * 7,
      r,
      g,
      b,
      0,
    );
  }

  emitStarBurst(x: number, y: number, qualityScale: number): void {
    const count = Math.max(8, Math.round(18 * qualityScale));
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.2;
      const speed = 75 + Math.random() * 145;
      this.spawn(
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        0.42 + Math.random() * 0.32,
        10 + Math.random() * 11,
        1.0,
        0.86 + Math.random() * 0.14,
        0.24,
        1,
      );
    }
  }

  emitCrashShatter(x: number, y: number, skin: OrbSkinManifest): void {
    for (let i = 0; i < 28; i += 1) {
      const angle = (i / 28) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const speed = 90 + Math.random() * 230;
      const rgb = i % 3 === 0 ? skin.glowRgb : i % 2 === 0 ? skin.primaryRgb : skin.secondaryRgb;
      this.spawn(
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 40,
        0.48 + Math.random() * 0.38,
        11 + Math.random() * 13,
        rgb[0],
        rgb[1],
        rgb[2],
        1,
      );
    }
  }

  emitAmbientMote(
    worldWidth: number,
    worldHeight: number,
    kind: BiomeAmbientKind,
    colorRgb: RgbTuple,
    qualityScale: number,
  ): void {
    if (Math.random() > 0.28 * qualityScale) {
      return;
    }
    const spawnX = worldWidth + 20;
    const spawnY = Math.random() * worldHeight * 0.88;
    let vx = -140 - Math.random() * 110;
    let vy = (Math.random() - 0.5) * 28;
    let size = 7 + Math.random() * 8;
    let maxLife = 2.8 + Math.random() * 1.8;

    if (kind === 'snow') {
      vx = -90 - Math.random() * 65;
      vy = 45 + Math.random() * 55;
      size = 6 + Math.random() * 8;
    } else if (kind === 'petals' || kind === 'leaves') {
      vx = -125 - Math.random() * 85;
      vy = 26 + Math.random() * 34;
      size = 9 + Math.random() * 8;
    } else if (kind === 'fireflies' || kind === 'bokeh') {
      vx = -80 - Math.random() * 60;
      vy = -12 + Math.random() * 24;
      size = 10 + Math.random() * 11;
    } else if (kind === 'sand') {
      vx = -230 - Math.random() * 120;
      vy = 10 + Math.random() * 16;
      size = 5 + Math.random() * 6;
      maxLife = 2.0 + Math.random();
    }

    this.spawn(spawnX, spawnY, vx, vy, maxLife, size, colorRgb[0], colorRgb[1], colorRgb[2], 2);
  }

  update(dt: number, scrollDx: number): void {
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const base = i * PARTICLE_STRIDE;
      const life = this.data[base + 4]!;
      if (life <= 0) {
        continue;
      }

      const nextLife = life - dt;
      const sp = this.sprites[i]!;
      if (nextLife <= 0) {
        this.data[base + 4] = 0;
        sp.visible = false;
        continue;
      }

      this.data[base + 4] = nextLife;
      const maxLife = this.data[base + 5]!;
      const kind = this.data[base + 10]!;

      let vy = this.data[base + 3]!;
      if (kind === 1) {
        vy += 460 * dt;
        this.data[base + 3] = vy;
      }

      const x =
        this.data[base]! +
        this.data[base + 2]! * dt -
        (kind === 2 ? scrollDx * 0.45 : scrollDx * 0.35);
      const y = this.data[base + 1]! + vy * dt;
      this.data[base] = x;
      this.data[base + 1] = y;

      const t = nextLife / maxLife;
      const baseSize = this.data[base + 6]!;
      sp.x = x;
      sp.y = y;
      sp.alpha = kind === 2 ? Math.min(0.65, t * 1.4) : t * 0.92;
      sp.scale.set((baseSize / 32) * (kind === 2 ? 1 : 0.45 + 0.55 * t));
    }
  }

  clear(): void {
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      this.data[i * PARTICLE_STRIDE + 4] = 0;
      this.sprites[i]!.visible = false;
    }
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}

const TRAIL_SEGMENTS = 24;
const TRAIL_VERTEX_COUNT = TRAIL_SEGMENTS * 2; // 48 vertices

const RIBBON_VERTEX = `#version 300 es
precision highp float;

in vec2 aPosition;
in vec2 aUV;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

out vec2 vUV;

void main() {
  vUV = aUV;
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
}
`;

const RIBBON_FRAGMENT = `#version 300 es
precision highp float;

in vec2 vUV;
out vec4 finalColor;

uniform float uTime;
uniform float uRainbow;
uniform vec3 uTrailRgb;

vec3 rainbow(float t) {
  return vec3(0.55) + vec3(0.45) * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}

void main() {
  // vUV.x = 0 at head (orb), 1 at tail; vUV.y = 0..1 across ribbon width
  float lengthFade = pow(clamp(1.0 - vUV.x, 0.0, 1.0), 1.55);
  float edgeFade = 1.0 - abs(vUV.y * 2.0 - 1.0);
  edgeFade = smoothstep(0.0, 0.65, edgeFade);

  vec3 col = uTrailRgb;
  if (uRainbow > 0.5) {
    col = rainbow(vUV.y * 0.85 - uTime * 0.45 + vUV.x * 0.2);
  }

  float alpha = lengthFade * edgeFade * 0.68;
  finalColor = vec4(col * alpha, alpha);
}
`;

export interface RibbonTrailHandle {
  readonly mesh: Mesh<MeshGeometry, Shader>;
  setSkin(skin: OrbSkinManifest): void;
  reset(orbX: number, orbY: number): void;
  update(timeSec: number, orbX: number, orbY: number, scrollDx: number): void;
  destroy(): void;
}

export function createRibbonTrail(initialSkin: OrbSkinManifest): RibbonTrailHandle {
  const trailX = new Float32Array(TRAIL_SEGMENTS);
  const trailY = new Float32Array(TRAIL_SEGMENTS);

  const positions = new Float32Array(TRAIL_VERTEX_COUNT * 2);
  const uvs = new Float32Array(TRAIL_VERTEX_COUNT * 2);
  const indices = new Uint32Array((TRAIL_SEGMENTS - 1) * 6);

  for (let i = 0; i < TRAIL_SEGMENTS; i += 1) {
    const t = i / (TRAIL_SEGMENTS - 1);
    uvs[i * 4] = t;
    uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = t;
    uvs[i * 4 + 3] = 1;
  }

  for (let i = 0; i < TRAIL_SEGMENTS - 1; i += 1) {
    const v0 = i * 2;
    const v1 = v0 + 1;
    const v2 = v0 + 2;
    const v3 = v0 + 3;
    const idx = i * 6;
    indices[idx] = v0;
    indices[idx + 1] = v2;
    indices[idx + 2] = v1;
    indices[idx + 3] = v1;
    indices[idx + 4] = v2;
    indices[idx + 5] = v3;
  }

  const geometry = new MeshGeometry({ positions, uvs, indices });
  const ribbonUniforms = new UniformGroup({
    uTime: { value: 0, type: 'f32' },
    uRainbow: { value: initialSkin.isRainbowTrail ? 1 : 0, type: 'f32' },
    uTrailRgb: { value: new Float32Array(initialSkin.trailRgb), type: 'vec3<f32>' },
  });

  const glProgram = GlProgram.from({
    name: 'flappy-orbs-ribbon',
    vertex: RIBBON_VERTEX,
    fragment: RIBBON_FRAGMENT,
  });

  const shader = new Shader({
    glProgram,
    resources: { ribbonUniforms },
  });

  const mesh = new Mesh({ geometry, shader });
  mesh.blendMode = 'add';

  const syncVertices = () => {
    const pos = geometry.positions;
    for (let i = 0; i < TRAIL_SEGMENTS; i += 1) {
      const t = i / (TRAIL_SEGMENTS - 1);
      const halfWidth = (1 - t) * 14.5;
      const x = trailX[i]!;
      const y = trailY[i]!;
      const base = i * 4;
      pos[base] = x;
      pos[base + 1] = y - halfWidth;
      pos[base + 2] = x;
      pos[base + 3] = y + halfWidth;
    }
    geometry.getBuffer('aPosition').update();
  };

  return {
    mesh,
    setSkin(skin: OrbSkinManifest) {
      ribbonUniforms.uniforms.uRainbow = skin.isRainbowTrail ? 1 : 0;
      const arr = ribbonUniforms.uniforms.uTrailRgb as Float32Array;
      arr[0] = skin.trailRgb[0];
      arr[1] = skin.trailRgb[1];
      arr[2] = skin.trailRgb[2];
    },
    reset(orbX: number, orbY: number) {
      for (let i = 0; i < TRAIL_SEGMENTS; i += 1) {
        trailX[i] = orbX - i * 4;
        trailY[i] = orbY;
      }
      syncVertices();
    },
    update(timeSec: number, orbX: number, orbY: number, scrollDx: number) {
      ribbonUniforms.uniforms.uTime = timeSec;
      for (let i = TRAIL_SEGMENTS - 1; i > 0; i -= 1) {
        trailX[i] = trailX[i - 1]! - scrollDx;
        trailY[i] = trailY[i - 1]!;
      }
      trailX[0] = orbX - 4;
      trailY[0] = orbY;
      syncVertices();
    },
    destroy() {
      mesh.destroy();
      geometry.destroy(true);
      shader.destroy();
    },
  };
}
