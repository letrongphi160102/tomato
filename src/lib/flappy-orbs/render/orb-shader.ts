import type { OrbSkinManifest } from '@/lib/flappy-orbs/biomes';
import {
  GlProgram,
  Mesh,
  MeshGeometry,
  Shader,
  UniformGroup,
} from '@/lib/flappy-orbs/render/pixi-runtime';

const ORB_VERTEX = `#version 300 es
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

const ORB_FRAGMENT = `#version 300 es
precision highp float;

in vec2 vUV;
out vec4 finalColor;

uniform float uTime;
uniform float uSkinId;
uniform float uSquash;
uniform float uVelocityNorm;
uniform float uNearMiss;
uniform vec3 uPrimaryRgb;
uniform vec3 uSecondaryRgb;
uniform vec3 uGlowRgb;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.08 + vec2(5.2, 1.3);
    a *= 0.5;
  }
  return v;
}

float voronoi(vec2 x) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  float minDist = 1.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = vec2(hash21(n + g), hash21(n + g + vec2(17.1, 31.7)));
      o = 0.5 + 0.42 * sin(uTime * 0.9 + 6.2831 * o);
      vec2 r = g + o - f;
      minDist = min(minDist, dot(r, r));
    }
  }
  return sqrt(minDist);
}

vec3 rainbowSpectrum(float t) {
  vec3 a = vec3(0.55, 0.55, 0.55);
  vec3 b = vec3(0.45, 0.45, 0.45);
  vec3 c = vec3(1.0, 1.0, 1.0);
  vec3 d = vec3(0.0, 0.33, 0.67);
  return a + b * cos(6.28318 * (c * t + d));
}

void main() {
  // Normalized coordinates [-1.52..1.52] so the circular glow reaches exact 0.0 well inside the quad edges.
  vec2 p = (vUV - 0.5) * 3.04;

  // Elastic squash-and-stretch deformation on flap impulse
  float sx = 1.0 + uSquash * 0.16;
  float sy = 1.0 - uSquash * 0.14;
  vec2 sp = vec2(p.x / sx, p.y / sy);

  // Subtle horizontal scanline glitch for Neon Pulse on near misses
  int skin = int(uSkinId + 0.5);
  if (skin == 4 && uNearMiss > 0.02) {
    sp.x += sin(sp.y * 42.0 + uTime * 35.0) * 0.06 * uNearMiss;
  }

  float r = length(sp);
  float sphereRadius = 0.82;

  // Strict circular falloff envelope ensures zero non-zero alpha anywhere near the square quad boundary
  float radialEnvelope = smoothstep(1.42, 0.90, r);
  float outerGlow = exp(-max(0.0, r - sphereRadius) * 5.2) * 0.40 * radialEnvelope;
  vec3 glowCol = uGlowRgb;

  // Cosmic Void (skin 3) rotating accretion ring outside core
  float ringAlpha = 0.0;
  vec3 ringColor = vec3(0.0);
  if (skin == 3) {
    vec2 rp = vec2(sp.x, sp.y * 2.15);
    float rr = length(rp);
    float ringBand = exp(-abs(rr - 0.96) * 14.0);
    float swirl = 0.65 + 0.35 * sin(atan(rp.y, rp.x) * 4.0 - uTime * 3.8);
    ringAlpha = ringBand * swirl * smoothstep(1.40, 1.02, r);
    ringColor = mix(uPrimaryRgb, uSecondaryRgb, swirl);
  }

  // Smooth anti-aliased SDF sphere mask
  float bodyMask = smoothstep(sphereRadius + 0.025, sphereRadius - 0.02, r);
  if (bodyMask < 0.002 && outerGlow < 0.002 && ringAlpha < 0.002) {
    discard;
  }

  // Fake 3D sphere normal
  vec2 np = sp / max(sphereRadius, 0.001);
  float nz = sqrt(max(0.0, 1.0 - dot(np, np)));
  vec3 N = normalize(vec3(np, nz));
  // Specular highlight angle shifts subtly with vertical velocity
  vec3 L = normalize(vec3(-0.42, -0.58 - uVelocityNorm * 0.25, 0.72));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 H = normalize(L + V);

  float diff = clamp(dot(N, L), 0.0, 1.0);
  float fresnel = pow(1.0 - max(0.0, dot(N, V)), 2.6);
  float spec = pow(max(0.0, dot(N, H)), 26.0);

  vec3 col = uPrimaryRgb;

  if (skin == 0) {
    // 0: Rainbow Prism (Hero orb inspired by flappyorbs.png)
    float band = (np.x * 0.55 + np.y * 0.85) * 0.62 - uTime * 0.22;
    vec3 prism = rainbowSpectrum(band);
    float glossy = pow(max(0.0, dot(N, normalize(vec3(-0.38, -0.62, 0.68)))), 36.0);
    col = prism * (0.68 + 0.42 * diff) + vec3(1.0) * (glossy * 0.95 + fresnel * 0.42);
    glowCol = rainbowSpectrum(uTime * 0.3 + np.x * 0.25);
  } else if (skin == 1) {
    // 1: Magma Core — swirling turbulent molten fissures + dark obsidian crust
    float turb = fbm(np * 3.4 + vec2(uTime * 0.45, -uTime * 0.3));
    float lava = smoothstep(0.36, 0.68, turb);
    vec3 crust = vec3(0.14, 0.04, 0.04);
    vec3 molten = mix(vec3(1.0, 0.28, 0.04), vec3(1.0, 0.92, 0.35), smoothstep(0.55, 0.88, turb));
    col = mix(crust, molten, lava) * (0.7 + 0.45 * diff) + vec3(1.0, 0.5, 0.12) * fresnel * 1.15;
  } else if (skin == 2) {
    // 2: Aqua Droplet — translucent glass refraction + bright caustic inner bounce
    float caustic = fbm(np * 4.2 + vec2(0.0, uTime * 0.7));
    vec3 deepWater = vec3(0.03, 0.38, 0.68);
    vec3 brightWater = vec3(0.45, 0.93, 1.0);
    col = mix(deepWater, brightWater, 0.35 + caustic * 0.45 + (1.0 - nz) * 0.4);
    col += vec3(0.95, 1.0, 1.0) * (spec * 1.2 + fresnel * 0.75);
  } else if (skin == 3) {
    // 3: Cosmic Void — dark event horizon surrounded by swirling nebula starlight
    float angle = atan(np.y, np.x) + r * 3.2 - uTime * 1.4;
    float spiral = 0.5 + 0.5 * sin(angle * 3.0 + fbm(np * 3.0) * 3.0);
    float coreDark = smoothstep(0.15, 0.58, r);
    vec3 nebula = mix(vec3(0.38, 0.12, 0.85), vec3(0.15, 0.76, 1.0), spiral);
    col = mix(vec3(0.02, 0.01, 0.06), nebula, coreDark) + uSecondaryRgb * fresnel * 1.1;
  } else if (skin == 4) {
    // 4: Neon Pulse — holographic scanlines + glowing geometric energy ring
    float scan = 0.78 + 0.22 * sin(np.y * 46.0 - uTime * 8.0);
    float grid = smoothstep(0.08, 0.02, abs(fract(np.x * 3.5 + uTime * 0.4) - 0.5));
    vec3 baseHolo = mix(uPrimaryRgb, uSecondaryRgb, 0.5 + 0.5 * sin(uTime * 2.2 + np.y * 3.0));
    col = baseHolo * scan * (0.55 + 0.5 * diff) + vec3(0.9, 1.0, 1.0) * (grid * 0.35 + fresnel * 1.15);
  } else if (skin == 5) {
    // 5: Frost Crystal — faceted Voronoi ice crystal shimmer
    float facets = voronoi(np * 3.6);
    float sparkle = pow(clamp(1.0 - facets, 0.0, 1.0), 2.2);
    vec3 iceBase = mix(vec3(0.14, 0.44, 0.82), vec3(0.76, 0.96, 1.0), facets);
    col = iceBase * (0.65 + 0.45 * diff) + vec3(1.0) * (sparkle * 0.55 + spec * 0.95 + fresnel * 0.85);
  } else if (skin == 6) {
    // 6: Solar Flare — animated golden plasma + incandescent corona rim
    float plasma = fbm(np * 3.8 - vec2(uTime * 0.65, uTime * 0.25));
    vec3 sunBase = mix(vec3(0.95, 0.44, 0.05), vec3(1.0, 0.96, 0.55), plasma);
    col = sunBase * (0.82 + 0.28 * diff) + vec3(1.0, 0.95, 0.7) * (fresnel * 1.0 + spec * 0.6);
  } else if (skin == 7) {
    // 7: Emerald Spirit — glowing jade core with organic energy swirl
    float swirl = fbm(np * 3.0 + vec2(cos(uTime * 0.6), sin(uTime * 0.6)));
    vec3 jade = mix(vec3(0.04, 0.42, 0.28), vec3(0.45, 1.0, 0.68), swirl * 0.85 + 0.15);
    col = jade * (0.65 + 0.45 * diff) + vec3(0.85, 1.0, 0.9) * (spec * 0.85 + fresnel * 0.78);
  } else if (skin == 8) {
    // 8: Sakura Pearl — iridescent rose-gold mother-of-pearl sheen
    float irid = 0.5 + 0.5 * sin((np.x - np.y) * 4.5 + uTime * 1.4);
    vec3 pearl = mix(vec3(1.0, 0.72, 0.85), vec3(1.0, 0.93, 0.96), irid);
    col = pearl * (0.72 + 0.35 * diff) + vec3(1.0, 0.96, 0.99) * (spec * 1.15 + fresnel * 0.62);
  } else {
    // 9: Holiday Ornament — glossy festive crimson with metallic gold ribbon band
    float ribbonWave = sin(np.x * 4.2 + uTime * 1.8) * 0.14;
    float goldBand = smoothstep(0.18, 0.06, abs(np.y - ribbonWave));
    vec3 redGlass = vec3(0.82, 0.08, 0.14) * (0.62 + 0.52 * diff);
    vec3 goldStripe = vec3(1.0, 0.84, 0.26) * (0.78 + 0.4 * diff);
    col = mix(redGlass, goldStripe, goldBand) + vec3(1.0, 0.96, 0.85) * (spec * 1.15 + fresnel * 0.52);
  }

  // Crisp glossy outline rim
  float rimStroke = smoothstep(sphereRadius - 0.09, sphereRadius - 0.015, r) * bodyMask;
  col += vec3(1.0) * rimStroke * 0.22;

  // Exact single-pass premultiplied Porter-Duff source-over compositing (eliminates darkened square quad artifacts)
  vec3 bodyPremul = clamp(col, 0.0, 1.0) * bodyMask;
  vec3 haloPremul = clamp(glowCol, 0.0, 1.0) * outerGlow + clamp(ringColor, 0.0, 1.0) * ringAlpha;
  float haloAlpha = clamp(max(outerGlow, ringAlpha), 0.0, 1.0);
  vec3 outPremul = bodyPremul + haloPremul * (1.0 - bodyMask);
  float outAlpha = bodyMask + haloAlpha * (1.0 - bodyMask);
  finalColor = vec4(clamp(outPremul, 0.0, 1.0), clamp(outAlpha, 0.0, 1.0));
}
`;

export interface OrbShaderHandle {
  readonly mesh: Mesh<MeshGeometry, Shader>;
  setSkin(skin: OrbSkinManifest): void;
  update(timeSec: number, squash: number, velocityNorm: number, nearMiss: number): void;
  destroy(): void;
}

export function createOrbShaderMesh(
  visualRadius: number,
  initialSkin: OrbSkinManifest,
): OrbShaderHandle {
  // Quad extends to 1.52x radius in normalized space so radial glow hits exact 0.0 well before edges
  const half = visualRadius * 1.85;
  const positions = new Float32Array([-half, -half, half, -half, half, half, -half, half]);
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);

  const geometry = new MeshGeometry({ positions, uvs, indices });
  const orbUniforms = new UniformGroup({
    uTime: { value: 0, type: 'f32' },
    uSkinId: { value: initialSkin.shaderId, type: 'f32' },
    uSquash: { value: 0, type: 'f32' },
    uVelocityNorm: { value: 0, type: 'f32' },
    uNearMiss: { value: 0, type: 'f32' },
    uPrimaryRgb: { value: new Float32Array(initialSkin.primaryRgb), type: 'vec3<f32>' },
    uSecondaryRgb: { value: new Float32Array(initialSkin.secondaryRgb), type: 'vec3<f32>' },
    uGlowRgb: { value: new Float32Array(initialSkin.glowRgb), type: 'vec3<f32>' },
  });

  const glProgram = GlProgram.from({
    name: 'flappy-orbs-orb-sdf',
    vertex: ORB_VERTEX,
    fragment: ORB_FRAGMENT,
  });

  const shader = new Shader({
    glProgram,
    resources: { orbUniforms },
  });

  const mesh = new Mesh({ geometry, shader });

  return {
    mesh,
    setSkin(skin: OrbSkinManifest) {
      const u = orbUniforms.uniforms;
      u.uSkinId = skin.shaderId;
      const p = u.uPrimaryRgb as Float32Array;
      const s = u.uSecondaryRgb as Float32Array;
      const g = u.uGlowRgb as Float32Array;
      p[0] = skin.primaryRgb[0];
      p[1] = skin.primaryRgb[1];
      p[2] = skin.primaryRgb[2];
      s[0] = skin.secondaryRgb[0];
      s[1] = skin.secondaryRgb[1];
      s[2] = skin.secondaryRgb[2];
      g[0] = skin.glowRgb[0];
      g[1] = skin.glowRgb[1];
      g[2] = skin.glowRgb[2];
    },
    update(timeSec: number, squash: number, velocityNorm: number, nearMiss: number) {
      const u = orbUniforms.uniforms;
      u.uTime = timeSec;
      u.uSquash = squash;
      u.uVelocityNorm = velocityNorm;
      u.uNearMiss = nearMiss;
    },
    destroy() {
      mesh.destroy();
      geometry.destroy(true);
      shader.destroy();
    },
  };
}
