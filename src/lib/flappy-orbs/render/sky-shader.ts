import type { BiomeManifest, RgbTuple, TimeOfDayPalette } from '@/lib/flappy-orbs/biomes';
import {
  GlProgram,
  Mesh,
  MeshGeometry,
  Shader,
  UniformGroup,
} from '@/lib/flappy-orbs/render/pixi-runtime';

const SKY_VERTEX = `#version 300 es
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

const SKY_FRAGMENT = `#version 300 es
precision highp float;

in vec2 vUV;
out vec4 finalColor;

uniform float uTime;
uniform float uAspect;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uCloudRim;
uniform vec3 uSunColor;
uniform float uStarIntensity;
uniform float uCloudDensity;
uniform float uAuroraStrength;
uniform float uCyclePhase;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float val = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 4; i++) {
    val += amp * valueNoise(p);
    p = p * 2.05 + vec2(13.7, 7.3);
    amp *= 0.5;
  }
  return val;
}

void main() {
  vec2 uv = vUV;
  // vUV.y = 0 at top of screen, 1 at bottom
  float elev = clamp(1.0 - uv.y, 0.0, 1.0);

  // Rich atmospheric gradient with subtle horizon bloom curve
  vec3 sky = mix(uHorizon, uZenith, pow(elev, 0.62));
  float horizonGlow = exp(-elev * 5.2) * 0.24;
  sky += uSunColor * horizonGlow;

  // Celestial arc (sun by day, luminous moon by night)
  float arcAngle = uCyclePhase * 6.2831853;
  vec2 celestialPos = vec2(0.74 + cos(arcAngle) * 0.14, 0.22 + sin(arcAngle) * 0.08);
  vec2 diff = (uv - celestialPos) * vec2(uAspect, 1.0);
  float dist = length(diff);
  float coreDisc = smoothstep(0.056, 0.042, dist);
  float halo = exp(-dist * 5.5) * 0.45 + exp(-dist * 16.0) * 0.35;
  sky += uSunColor * (coreDisc * 0.95 + halo);

  // Twinkling night starfield in upper sky
  if (uStarIntensity > 0.01) {
    vec2 starGrid = uv * vec2(88.0 * uAspect, 52.0);
    vec2 cell = floor(starGrid);
    vec2 f = fract(starGrid) - 0.5;
    float rnd = hash21(cell);
    if (rnd > 0.968) {
      float twinkle = 0.55 + 0.45 * sin(uTime * (2.0 + rnd * 5.0) + rnd * 40.0);
      float dotMask = smoothstep(0.24, 0.02, length(f));
      float heightMask = smoothstep(0.22, 0.72, elev);
      sky += vec3(0.95, 0.98, 1.0) * dotMask * twinkle * heightMask * uStarIntensity * 1.1;
    }
  }

  // Animated Aurora Borealis ribbons (Snowy Valley / Christmas night phases)
  if (uAuroraStrength > 0.01 && uStarIntensity > 0.15) {
    float wave1 = sin(uv.x * 4.5 + uTime * 0.32 + fbm(vec2(uv.x * 2.2, uTime * 0.1)) * 2.4);
    float band1 = exp(-abs((uv.y - 0.24) - wave1 * 0.065) * 14.0);
    float wave2 = cos(uv.x * 3.1 - uTime * 0.25 + fbm(vec2(uv.x * 1.8 + 4.0, uTime * 0.08)) * 2.0);
    float band2 = exp(-abs((uv.y - 0.34) - wave2 * 0.055) * 16.0);
    float curtain = 0.65 + 0.35 * sin(uv.x * 26.0 + uTime * 1.1);
    vec3 auroraColor = mix(vec3(0.18, 0.95, 0.68), vec3(0.55, 0.38, 1.0), uv.y * 1.8);
    sky += auroraColor * (band1 * 0.65 + band2 * 0.45) * curtain * uAuroraStrength * uStarIntensity * 0.62;
  }

  // Drifting FBM rim-lit cloud layer
  float cloudMaskBand = smoothstep(0.08, 0.36, elev) * smoothstep(0.98, 0.48, elev);
  if (cloudMaskBand > 0.005 && uCloudDensity > 0.01) {
    vec2 cloudUV = vec2(uv.x * uAspect * 1.65 + uTime * 0.028, uv.y * 2.8);
    float n1 = fbm(cloudUV);
    float n2 = fbm(cloudUV * 1.9 + vec2(uTime * 0.016, 4.2));
    float density = n1 * 0.68 + n2 * 0.32;
    float threshold = 0.64 - uCloudDensity * 0.26;
    float cloudAlpha = smoothstep(threshold, threshold + 0.26, density) * cloudMaskBand * 0.62;
    // Top rim illumination from celestial light
    float rim = smoothstep(0.42, 0.78, n1) * 0.42;
    vec3 cloudShade = mix(uHorizon * 0.85, uCloudRim, 0.55 + rim);
    sky = mix(sky, cloudShade, cloudAlpha);
  }

  finalColor = vec4(clamp(sky, 0.0, 1.0), 1.0);
}
`;

export interface BlendedSkySample {
  readonly zenith: [number, number, number];
  readonly horizon: [number, number, number];
  readonly cloudRim: [number, number, number];
  readonly sunColor: [number, number, number];
  readonly fog: [number, number, number];
  starIntensity: number;
  cloudDensity: number;
}

function lerpRgbInto(a: RgbTuple, b: RgbTuple, t: number, out: [number, number, number]): void {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
}

export function sampleBiomeSkyCycleInto(
  biome: BiomeManifest,
  cycleProgress: number,
  out: BlendedSkySample,
): void {
  const wrapped = ((cycleProgress % 1) + 1) % 1;
  const scaled = wrapped * 4;
  const idx = Math.floor(scaled) % 4;
  const frac = scaled - Math.floor(scaled);
  // Smoothstep easing between atmospheric phases
  const t = frac * frac * (3 - 2 * frac);

  const phases: readonly TimeOfDayPalette[] = [
    biome.skyCycle.day,
    biome.skyCycle.sunset,
    biome.skyCycle.night,
    biome.skyCycle.dawn,
  ];
  const from = phases[idx]!;
  const to = phases[(idx + 1) % 4]!;

  lerpRgbInto(from.zenith, to.zenith, t, out.zenith);
  lerpRgbInto(from.horizon, to.horizon, t, out.horizon);
  lerpRgbInto(from.cloudRim, to.cloudRim, t, out.cloudRim);
  lerpRgbInto(from.sunColor, to.sunColor, t, out.sunColor);
  lerpRgbInto(from.fog, to.fog, t, out.fog);
  out.starIntensity = from.starIntensity + (to.starIntensity - from.starIntensity) * t;
  out.cloudDensity = from.cloudDensity + (to.cloudDensity - from.cloudDensity) * t;
}

export interface SkyLayerHandle {
  readonly mesh: Mesh<MeshGeometry, Shader>;
  readonly sample: BlendedSkySample;
  resize(width: number, height: number): void;
  update(timeSec: number, cycleProgress: number, biome: BiomeManifest): void;
  destroy(): void;
}

export function createSkyLayer(
  width: number,
  height: number,
  biome: BiomeManifest,
): SkyLayerHandle {
  const positions = new Float32Array([0, 0, width, 0, width, height, 0, height]);
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);

  const geometry = new MeshGeometry({ positions, uvs, indices });
  const sample: BlendedSkySample = {
    zenith: [0, 0, 0],
    horizon: [0, 0, 0],
    cloudRim: [0, 0, 0],
    sunColor: [0, 0, 0],
    fog: [0, 0, 0],
    starIntensity: 0,
    cloudDensity: 0.45,
  };
  sampleBiomeSkyCycleInto(biome, 0, sample);

  const skyUniforms = new UniformGroup({
    uTime: { value: 0, type: 'f32' },
    uAspect: { value: Math.max(0.4, width / Math.max(1, height)), type: 'f32' },
    uZenith: { value: new Float32Array(sample.zenith), type: 'vec3<f32>' },
    uHorizon: { value: new Float32Array(sample.horizon), type: 'vec3<f32>' },
    uCloudRim: { value: new Float32Array(sample.cloudRim), type: 'vec3<f32>' },
    uSunColor: { value: new Float32Array(sample.sunColor), type: 'vec3<f32>' },
    uStarIntensity: { value: sample.starIntensity, type: 'f32' },
    uCloudDensity: { value: sample.cloudDensity, type: 'f32' },
    uAuroraStrength: { value: biome.auroraStrength, type: 'f32' },
    uCyclePhase: { value: 0, type: 'f32' },
  });

  const glProgram = GlProgram.from({
    name: 'flappy-orbs-sky',
    vertex: SKY_VERTEX,
    fragment: SKY_FRAGMENT,
  });

  const shader = new Shader({
    glProgram,
    resources: { skyUniforms },
  });

  const mesh = new Mesh({ geometry, shader });

  return {
    mesh,
    sample,
    resize(nextW: number, nextH: number) {
      const pos = geometry.positions;
      pos[2] = nextW;
      pos[4] = nextW;
      pos[5] = nextH;
      pos[7] = nextH;
      geometry.getBuffer('aPosition').update();
      skyUniforms.uniforms.uAspect = Math.max(0.4, nextW / Math.max(1, nextH));
    },
    update(timeSec: number, cycleProgress: number, activeBiome: BiomeManifest) {
      sampleBiomeSkyCycleInto(activeBiome, cycleProgress, sample);
      const u = skyUniforms.uniforms;
      u.uTime = timeSec;
      u.uCyclePhase = ((cycleProgress % 1) + 1) % 1;
      u.uStarIntensity = sample.starIntensity;
      u.uCloudDensity = sample.cloudDensity;
      u.uAuroraStrength = activeBiome.auroraStrength;

      const zArr = u.uZenith as Float32Array;
      const hArr = u.uHorizon as Float32Array;
      const cArr = u.uCloudRim as Float32Array;
      const sArr = u.uSunColor as Float32Array;
      zArr[0] = sample.zenith[0];
      zArr[1] = sample.zenith[1];
      zArr[2] = sample.zenith[2];
      hArr[0] = sample.horizon[0];
      hArr[1] = sample.horizon[1];
      hArr[2] = sample.horizon[2];
      cArr[0] = sample.cloudRim[0];
      cArr[1] = sample.cloudRim[1];
      cArr[2] = sample.cloudRim[2];
      sArr[0] = sample.sunColor[0];
      sArr[1] = sample.sunColor[1];
      sArr[2] = sample.sunColor[2];
    },
    destroy() {
      mesh.destroy();
      geometry.destroy(true);
      shader.destroy();
    },
  };
}
