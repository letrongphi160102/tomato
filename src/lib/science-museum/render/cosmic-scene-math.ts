import * as THREE from 'three';

import type { DeviceProfile } from '@/lib/science-museum/device/device-profile';
import {
  INITIAL_COSMIC_IDLE_FOV,
  INITIAL_COSMIC_IDLE_POSITION,
  INITIAL_COSMIC_IDLE_TARGET,
} from '@/lib/science-museum/render/scene-registry';
import type { Vec3 } from '@/lib/science-museum/types';

export { INITIAL_COSMIC_IDLE_FOV, INITIAL_COSMIC_IDLE_POSITION, INITIAL_COSMIC_IDLE_TARGET };

export const MAX_DESKTOP_STAR_COUNT = 2600;
export const MAX_TABLET_STAR_COUNT = 1800;
export const MAX_MOBILE_STAR_COUNT = 1100;
export const MAX_COSMIC_STAR_BUFFER = 3000;

export const EARTH_RADIUS = 1.75;
export const EARTH_SEGMENTS = 64;
export const EARTH_CLOUD_RADIUS = 1.775;
export const EARTH_CLOUD_SEGMENTS = 48;
export const ATMOSPHERE_RADIUS = 1.86;

export const INTRO_FLYTHROUGH_DURATION_SECONDS = 25.0;
export const INTRO_BEAT_TIMESTAMPS = [0.0, 4.0, 8.5, 13.0, 17.5] as const;
export const INTRO_OCEAN_SPLASH_TIME_SECONDS = 22.2;
export const OUTRO_ASCENT_DURATION_SECONDS = 3.0;
export const COSMIC_OCEAN_SURFACE_Y = 2.18;
export const COSMIC_UNDERWATER_BUBBLE_COUNT = 120;

/**
 * Local NASA Public Domain Earth & Tomato Studio cloud texture manifest under `public/`.
 * Zero external CDN requests — every entry maps 1-to-1 to `public/science-museum/credits.json`.
 */
export const COSMIC_TEXTURE_PATHS = {
  dayDesktop: '/science-museum/human/textures/earth-day-desktop.webp',
  dayMobile: '/science-museum/human/textures/earth-day-mobile.webp',
  nightDesktop: '/science-museum/human/textures/earth-night-desktop.webp',
  nightMobile: '/science-museum/human/textures/earth-night-mobile.webp',
  cloudPuff: '/science-museum/human/textures/cloud-puff.webp',
} as const;

export type ProceduralPlanetKind = 'jupiter' | 'saturn' | 'mars' | 'moon';

export interface CosmicCameraPose {
  readonly position: Vec3;
  readonly target: Vec3;
  readonly fov: number;
}

export interface CosmicStarfieldBuffers {
  readonly positions: Float32Array;
  readonly colors: Float32Array;
  readonly scales: Float32Array;
}

export interface DistantGalaxySpec {
  readonly position: Vec3;
  readonly rotation: Vec3;
  readonly scale: number;
  readonly colorHex: string;
}

export interface SolarPlanetOrbitSpec {
  readonly id: 'mars' | 'jupiter' | 'saturn';
  readonly semiMajorAxis: number;
  readonly semiMinorAxis: number;
  readonly initialAngle: number;
  readonly angularSpeed: number;
  readonly spinSpeed: number;
  readonly radius: number;
  readonly axialTiltZ: number;
}

/**
 * Colossal Sun placement off-axis left in Act 3 so the star towers over the left viewport
 * with realistic astronomical dominance — never lined up beside toy-scale planets or Earth.
 */
export const COSMIC_SUN_POSITION: Vec3 = [-13.5, 2.2, 17.8];
export const COSMIC_SOLAR_SYSTEM_TILT: Vec3 = [0.14, 0.02, -0.07];
export const COSMIC_SUN_RADIUS = 6.2;
export const COSMIC_SUN_CORONA_RADIUS = 13.8;

/**
 * Solar planet orbital parameters in Solar System local space (Sun at local origin).
 */
export const COSMIC_SOLAR_PLANETS: readonly SolarPlanetOrbitSpec[] = [
  {
    id: 'mars',
    semiMajorAxis: 6.2,
    semiMinorAxis: 5.9,
    initialAngle: -0.56,
    angularSpeed: 0.012,
    spinSpeed: 0.12,
    radius: 0.34,
    axialTiltZ: 0.44,
  },
  {
    id: 'jupiter',
    semiMajorAxis: 9.4,
    semiMinorAxis: 8.9,
    initialAngle: 0.06,
    angularSpeed: 0.0065,
    spinSpeed: 0.16,
    radius: 0.88,
    axialTiltZ: 0.06,
  },
  {
    id: 'saturn',
    semiMajorAxis: 11.8,
    semiMinorAxis: 11.2,
    initialAngle: 0.32,
    angularSpeed: 0.0045,
    spinSpeed: 0.14,
    radius: 0.72,
    axialTiltZ: (26.7 * Math.PI) / 180,
  },
];

/** Additional inner-system hairline ellipse giving astronomical clarity around the Sun. */
export const COSMIC_INNER_ORBIT_ELLIPSE = {
  semiMajorAxis: 3.55,
  semiMinorAxis: 3.4,
} as const;

export const COSMIC_SATURN_RING_INNER = 0.96;
export const COSMIC_SATURN_RING_OUTER = 1.72;

/** Properly scaled Moon (~0.25x Earth radius) in the Act 4 approach arc. */
export const COSMIC_MOON_BASE_POSITION: Vec3 = [1.85, 1.68, 7.2];
export const COSMIC_MOON_RADIUS = 0.44;

/** Milky Way 3D volumetric corridor center (traversed across Act 2: 4.0s -> 8.5s). */
export const COSMIC_MILKY_WAY_POSITION: Vec3 = [-0.6, 2.7, 32.0];
export const COSMIC_MILKY_WAY_ROTATION: Vec3 = [0.22, 0.12, -0.34];

/** 7 distant tilted spiral galaxies rendered in 1 InstancedMesh draw call across deep space. */
export const COSMIC_DISTANT_GALAXIES: readonly DistantGalaxySpec[] = [
  { position: [-15.5, 9.2, 26.0], rotation: [0.52, 0.3, -0.45], scale: 5.8, colorHex: '#DCE8FF' },
  { position: [14.8, 7.6, 28.5], rotation: [-0.42, -0.35, 0.62], scale: 5.2, colorHex: '#FFE2B8' },
  { position: [-19.2, -5.4, 34.0], rotation: [0.68, -0.22, 0.28], scale: 4.9, colorHex: '#BFD4FF' },
  { position: [18.5, -4.8, 36.5], rotation: [-0.55, 0.4, -0.38], scale: 4.4, colorHex: '#F3D6FF' },
  { position: [-9.8, 12.6, 18.0], rotation: [0.35, -0.5, 0.42], scale: 6.4, colorHex: '#FFE8C8' },
  { position: [12.4, -9.2, 20.5], rotation: [-0.62, 0.25, -0.52], scale: 5.6, colorHex: '#C5DCFF' },
  { position: [2.2, 13.8, -14.0], rotation: [0.48, 0.18, 0.24], scale: 8.6, colorHex: '#E8D8FF' },
];

export const COSMIC_STARFIELD_VERTEX_SHADER = /* glsl */ `
attribute vec3 aColor;
attribute float aScale;

uniform float uPixelRatio;
uniform float uBaseSize;

varying vec3 vColor;
varying float vAlpha;

void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  float dist = max(1.0, -mvPosition.z);
  gl_PointSize = clamp(aScale * uBaseSize * uPixelRatio * (54.0 / dist), 1.45, 7.2);
  vColor = aColor;
  vAlpha = clamp(0.55 + aScale * 0.44, 0.34, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const COSMIC_STARFIELD_FRAGMENT_SHADER = /* glsl */ `
uniform float uOpacity;

varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float dist = length(uv);
  if (dist > 0.5) {
    discard;
  }
  float core = smoothstep(0.5, 0.08, dist);
  float sparkle = core * core;
  float finalAlpha = sparkle * vAlpha * uOpacity;
  if (finalAlpha < 0.01) {
    discard;
  }
  gl_FragColor = vec4(vColor, finalAlpha);
}
`;

/**
 * Volumetric 3D Milky Way nebula dust-arm shader (1 merged draw call across 3 intersecting ribbons).
 * Uses soft distance fade near the camera so flying through the galactic band in Act 2
 * feels ethereal with zero near-plane popping.
 */
export const COSMIC_MILKY_WAY_VERTEX_SHADER = /* glsl */ `
attribute float aLayer;

varying vec2 vUv;
varying float vLayer;
varying float vCamDist;

void main() {
  vUv = uv;
  vLayer = aLayer;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vCamDist = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const COSMIC_MILKY_WAY_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uOpacity;

varying vec2 vUv;
varying float vLayer;
varying float vCamDist;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2d(vec2 p) {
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
  float value = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 4; i++) {
    value += amp * noise2d(p);
    p = p * 2.06 + vec2(13.1, 7.7);
    amp *= 0.5;
  }
  return value;
}

void main() {
  vec2 centered = (vUv - 0.5) * 2.0;
  // Elongated diagonal galactic ribbon envelope
  float bandY = exp(-centered.y * centered.y * (4.6 + vLayer * 0.9));
  float bandX = 1.0 - smoothstep(0.55, 1.0, abs(centered.x));
  float envelope = bandY * bandX;
  if (envelope < 0.004) {
    discard;
  }

  vec2 driftUv = vec2(vUv.x * 3.8 + uTime * 0.01 + vLayer * 1.7, vUv.y * 2.5 - vLayer * 0.8);
  float cloudA = fbm(driftUv);
  float cloudB = fbm(driftUv * 2.1 + vec2(cloudA * 1.15, -cloudA * 0.85));
  float fineMist = fbm(driftUv * 4.4 + vec2(-cloudB * 0.6, cloudA * 0.5));
  float dustRift = smoothstep(0.36, 0.68, fbm(driftUv * 1.85 + vec2(0.0, 2.3)));

  // Soft dark interstellar dust lanes bisecting the bright galactic equator for photographic depth
  float riftMask = 1.0 - 0.52 * exp(-centered.y * centered.y * 18.0) * dustRift;

  // Warm galactic core softly controlled below clipping so foreground typography stays crisp
  float coreRadial = exp(-dot(centered * vec2(1.4, 2.4), centered * vec2(1.4, 2.4)) * 1.85);

  vec3 deepIndigo = vec3(0.11, 0.19, 0.48);
  vec3 nebulaViolet = vec3(0.34, 0.26, 0.58);
  vec3 starGold = vec3(0.96, 0.76, 0.48);
  vec3 starCyan = vec3(0.46, 0.72, 1.02);

  vec3 col = mix(deepIndigo, nebulaViolet, cloudA);
  col = mix(col, starCyan, smoothstep(0.45, 0.85, cloudB) * 0.42);
  col = mix(col, starGold, coreRadial * 0.62 + smoothstep(0.62, 0.92, fineMist) * 0.24);
  col *= riftMask;

  // Smooth fade when camera passes right through a ribbon plane (zero near-plane pop)
  float nearFade = smoothstep(2.2, 8.0, vCamDist);
  float alpha = envelope * (0.24 + cloudB * 0.46 + coreRadial * 0.26) * riftMask * nearFade * uOpacity;
  if (alpha < 0.005) {
    discard;
  }

  gl_FragColor = vec4(col * alpha, alpha);
}
`;

/**
 * Animated HDR solar photosphere granulation shader (`toneMapped: false` -> catches Selective Bloom).
 */
export const COSMIC_SUN_VERTEX_SHADER = /* glsl */ `
varying vec3 vNormalDir;
varying vec3 vViewDir;
varying vec3 vLocalPos;

void main() {
  vLocalPos = normalize(position);
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vNormalDir = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

export const COSMIC_SUN_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;

varying vec3 vNormalDir;
varying vec3 vViewDir;
varying vec3 vLocalPos;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3d(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}

void main() {
  vec3 sampleP = vLocalPos * 8.2 + vec3(uTime * 0.14, -uTime * 0.1, uTime * 0.08);
  float g1 = noise3d(sampleP);
  float g2 = noise3d(sampleP * 2.25 + vec3(g1 * 1.2));
  float g3 = noise3d(sampleP * 4.4 - vec3(g2 * 0.8));
  float gran = clamp(g1 * 0.46 + g2 * 0.36 + g3 * 0.18, 0.0, 1.0);

  float ndotv = clamp(dot(normalize(vNormalDir), normalize(vViewDir)), 0.0, 1.0);
  float limbDarkening = pow(ndotv, 0.48);
  float rim = pow(1.0 - ndotv, 2.6);

  // Photorealistic solar photosphere HDR palette (> 1.45 luminance -> soft Selective Bloom)
  vec3 limbAmber = vec3(1.28, 0.56, 0.14);
  vec3 solarGold = vec3(1.78, 1.24, 0.48);
  vec3 hotCore = vec3(2.18, 1.94, 1.32);

  vec3 color = mix(limbAmber, solarGold, smoothstep(0.24, 0.78, gran) * (0.35 + 0.65 * limbDarkening));
  color = mix(color, hotCore, smoothstep(0.64, 0.95, gran) * limbDarkening * 0.85);
  color += vec3(1.55, 0.92, 0.32) * rim * 0.55;

  gl_FragColor = vec4(color, 1.0);
}
`;

/**
 * Photorealistic 3D spherical domain-warped FBM cloud shell shader for Earth's outer rotating
 * atmosphere deck (infinitely sharp up close, zero UV seams, sunlit snow-white -> warm twilight
 * peach terminator -> soft midnight dusk).
 */
export const COSMIC_EARTH_CLOUDS_VERTEX_SHADER = /* glsl */ `
varying vec3 vLocalDir;
varying vec3 vWorldNormal;

void main() {
  vLocalDir = normalize(position);
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const COSMIC_EARTH_CLOUDS_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform vec3 uSunDirection;

varying vec3 vLocalDir;
varying vec3 vWorldNormal;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3d(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}

float fbm3(vec3 p) {
  float value = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 5; i++) {
    value += amp * noise3d(p);
    p = p * 2.06 + vec3(5.2, 1.3, 9.7);
    amp *= 0.49;
  }
  return value;
}

void main() {
  // Subtle Coriolis trade-wind zonal shear across latitude bands
  vec3 dir = normalize(vLocalDir);
  float latShear = sin(dir.y * 7.5) * 0.34;
  vec3 sheared = vec3(
    dir.x * cos(latShear) - dir.z * sin(latShear),
    dir.y * 1.55,
    dir.x * sin(latShear) + dir.z * cos(latShear)
  );

  // Domain-warped satellite weather systems (wispy fronts + cumulus banks, generous blue ocean windows)
  vec3 p = sheared * 3.1 + vec3(uTime * 0.008, 0.0, -uTime * 0.005);
  float warpA = fbm3(p * 1.15);
  float warpB = fbm3(p * 1.85 + vec3(warpA * 1.45, -warpA * 0.85, warpA * 0.95));
  float wisps = fbm3(p * 3.6 + vec3(warpB * 1.3, warpA * 0.6, -warpB * 1.1));

  float rawDensity = warpB * 0.62 + wisps * 0.38;
  float cloudMask = smoothstep(0.49, 0.77, rawDensity);
  if (cloudMask < 0.01) {
    discard;
  }

  // Physically-inspired sunlit day / warm twilight terminator / dim night-side shading
  vec3 sunDir = normalize(uSunDirection);
  float ndotl = dot(normalize(vWorldNormal), sunDir);
  float dayLit = smoothstep(-0.14, 0.52, ndotl);
  float terminatorGlow = exp(-pow((ndotl - 0.02) * 5.2, 2.0)) * 0.36;

  vec3 nightCloud = vec3(0.04, 0.07, 0.14);
  vec3 dayCloud = vec3(0.95, 0.97, 1.0);
  vec3 sunsetTint = vec3(1.0, 0.76, 0.56);

  vec3 col = mix(nightCloud, dayCloud, dayLit);
  col = mix(col, sunsetTint, terminatorGlow);
  // Subtle internal self-shadow contrast inside dense cloud tops
  col *= 0.82 + 0.22 * smoothstep(0.54, 0.84, wisps);

  float alpha = cloudMask * uOpacity * (0.28 + 0.72 * dayLit);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.9));
}
`;

/**
 * Additive billboard corona halo around the Sun (`toneMapped: false`).
 */
export const COSMIC_CORONA_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const COSMIC_CORONA_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uOpacity;

varying vec2 vUv;

void main() {
  vec2 centered = (vUv - 0.5) * 2.0;
  float r = length(centered);
  if (r >= 1.0) {
    discard;
  }

  float angle = atan(centered.y, centered.x);
  float rays =
    0.8 +
    0.12 * sin(angle * 6.0 + uTime * 0.28) +
    0.08 * sin(angle * 11.0 - uTime * 0.42);
  // Subtle wide solar flare streak sweeping diagonally across space
  float diagFlare = exp(-abs(centered.y - centered.x * 0.24) * 14.0) * pow(max(0.0, 1.0 - r), 1.65) * 0.48;

  float innerGlow = exp(-r * r * 4.6);
  float outerHalo = pow(max(0.0, 1.0 - r), 2.55) * rays;
  float intensity = (innerGlow * 1.48 + outerHalo * 0.92 + diagFlare) * uOpacity;

  vec3 coreTint = vec3(2.15, 1.68, 0.94);
  vec3 rimTint = vec3(1.48, 0.78, 0.26);
  vec3 color = mix(rimTint, coreTint, smoothstep(0.72, 0.12, r));

  gl_FragColor = vec4(color * intensity, clamp(intensity, 0.0, 1.0));
}
`;

/**
 * Animated 3D Ocean Surface shader for Act 5 (`y = COSMIC_OCEAN_SURFACE_Y`).
 * Viewed from above: sunlit turquoise-sapphire rolling swells with glittering sun path.
 * Viewed from below (`!gl_FrontFacing`): luminous rippling refracted water surface overhead.
 */
export const COSMIC_OCEAN_SURFACE_VERTEX_SHADER = /* glsl */ `
uniform float uTime;

varying vec3 vWorldPos;
varying vec2 vUv;
varying float vWaveHeight;

void main() {
  vUv = uv;
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  float w1 = sin(worldPosition.x * 0.55 + uTime * 1.25) * cos(worldPosition.z * 0.42 - uTime * 0.85) * 0.11;
  float w2 = sin((worldPosition.x * 0.95 - worldPosition.z * 0.85) + uTime * 1.85) * 0.055;
  float w3 = cos(worldPosition.z * 1.65 + uTime * 2.2) * 0.025;
  float h = w1 + w2 + w3;
  worldPosition.y += h;
  vWaveHeight = h;
  vWorldPos = worldPosition.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

export const COSMIC_OCEAN_SURFACE_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform float uSubmergeMix;

varying vec3 vWorldPos;
varying vec2 vUv;
varying float vWaveHeight;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

float noise2d(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec2 p = vWorldPos.xz;
  float r1 = noise2d(p * 0.95 + vec2(uTime * 0.42, -uTime * 0.34));
  float r2 = noise2d(p * 2.35 + vec2(-uTime * 0.65, uTime * 0.52) + r1 * 0.8);
  float r3 = noise2d(p * 5.2 + vec2(uTime * 0.9, uTime * 0.7));

  vec3 normal = normalize(vec3(
    (r1 - 0.5) * 0.45 + (r2 - 0.5) * 0.32 + (r3 - 0.5) * 0.16,
    1.0,
    (r2 - 0.5) * 0.48 - (r1 - 0.5) * 0.28 + (r3 - 0.5) * 0.16
  ));

  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  vec3 sunDir = normalize(vec3(-0.32, 0.42, -0.85));

  float dist = length(vWorldPos.xz - cameraPosition.xz);
  float horizonFade = 1.0 - smoothstep(10.0, 23.0, dist);
  if (horizonFade < 0.005) {
    discard;
  }

  if (gl_FrontFacing) {
    // Above-water sunlit rolling ocean
    float fresnel = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), 3.4);
    vec3 halfVec = normalize(sunDir + viewDir);
    float specWide = pow(max(dot(normal, halfVec), 0.0), 22.0);
    float specGlint = pow(max(dot(normal, halfVec), 0.0), 140.0);

    vec3 deepSapphire = vec3(0.02, 0.14, 0.24);
    vec3 midTurquoise = vec3(0.06, 0.34, 0.46);
    vec3 skyReflect = vec3(0.46, 0.78, 0.88);
    vec3 sunGold = vec3(1.45, 1.32, 1.04);

    vec3 waterCol = mix(deepSapphire, midTurquoise, smoothstep(-0.1, 0.14, vWaveHeight) * 0.75 + r2 * 0.25);
    waterCol = mix(waterCol, skyReflect, fresnel * 0.72);
    waterCol += vec3(0.45, 0.82, 0.88) * smoothstep(0.66, 0.92, r2 * 0.5 + r3 * 0.5 + vWaveHeight * 1.4) * 0.22;
    waterCol += sunGold * (specWide * 0.38 + specGlint * 1.35);

    // Blend seamlessly into misty sunlit horizon
    vec3 horizonMist = mix(vec3(0.38, 0.72, 0.82), vec3(0.05, 0.23, 0.30), uSubmergeMix);
    waterCol = mix(horizonMist, waterCol, smoothstep(23.0, 7.5, dist));
    gl_FragColor = vec4(waterCol, clamp(uOpacity * horizonFade, 0.0, 1.0));
  } else {
    // Underside of ocean waves seen from underwater looking upward (Snell's window shimmer)
    vec3 underNormal = -normal;
    float caustic = pow(clamp(r1 * 0.45 + r2 * 0.55, 0.0, 1.0), 2.2);
    float upGlow = smoothstep(14.0, 1.5, dist);
    vec3 underDeep = vec3(0.04, 0.22, 0.30);
    vec3 snellBright = vec3(0.42, 0.90, 0.94);
    vec3 col = mix(underDeep, snellBright, (0.35 + caustic * 0.65) * upGlow);
    float underAlpha = uOpacity * horizonFade * (0.48 + 0.42 * upGlow) * (0.3 + 0.7 * abs(dot(underNormal, viewDir)));
    gl_FragColor = vec4(col, clamp(underAlpha, 0.0, 0.92));
  }
}
`;

/**
 * Seamless sky-to-underwater atmospheric dome enclosing the Act 5 ocean descent.
 * Transitions from sunlit ocean horizon (`uSubmergeMix = 0`) to exact Stage 01 Cambrian water
 * (`#041624` zenith / `#0D3B4C` horizon / `#04131C` nadir at `uSubmergeMix = 1`).
 */
export const COSMIC_DESCENT_BACKDROP_VERTEX_SHADER = /* glsl */ `
varying vec3 vDir;

void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const COSMIC_DESCENT_BACKDROP_FRAGMENT_SHADER = /* glsl */ `
uniform float uOpacity;
uniform float uSubmergeMix;

varying vec3 vDir;

void main() {
  float h = clamp(vDir.y, -1.0, 1.0);
  float aboveT = smoothstep(0.0, 0.65, max(0.0, h));
  float belowT = smoothstep(0.0, 0.6, max(0.0, -h));

  // Sunlit coastal ocean sky
  vec3 airZenith = vec3(0.06, 0.26, 0.42);
  vec3 airHorizon = vec3(0.42, 0.78, 0.86);
  vec3 airNadir = vec3(0.02, 0.14, 0.22);
  vec3 airCol = mix(airHorizon, airZenith, aboveT);
  airCol = mix(airCol, airNadir, belowT);
  // Soft sun glow on the forward horizon
  float sunGlow = pow(max(0.0, dot(normalize(vDir), normalize(vec3(-0.28, 0.14, -0.95)))), 8.0);
  airCol += vec3(0.95, 0.88, 0.68) * sunGlow * 0.42;

  // Exact Stage 01 Cambrian sky dome palette (#041624 -> #0D3B4C -> #04131C)
  vec3 seaZenith = vec3(0.016, 0.086, 0.141);
  vec3 seaHorizon = vec3(0.051, 0.231, 0.298);
  vec3 seaNadir = vec3(0.016, 0.075, 0.110);
  vec3 seaCol = mix(seaHorizon, seaZenith, aboveT);
  seaCol = mix(seaCol, seaNadir, belowT);
  float surfaceLight = smoothstep(0.2, 0.95, h);
  seaCol += vec3(0.14, 0.56, 0.62) * surfaceLight * 0.45;

  vec3 finalCol = mix(airCol, seaCol, clamp(uSubmergeMix, 0.0, 1.0));
  gl_FragColor = vec4(finalCol, clamp(uOpacity, 0.0, 1.0));
}
`;

/**
 * Water-entry splash & refractive surface veil sweeping over the lens right at surface impact.
 */
export const COSMIC_WATER_SPLASH_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const COSMIC_WATER_SPLASH_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uStrength;

varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 41.2);
  return fract(p.x * p.y);
}

float noise2d(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec2 centered = (vUv - 0.5) * 2.0;
  float r = length(centered);
  float n = noise2d(vUv * 6.5 + vec2(uTime * 1.4, -uTime * 1.1));
  float ripple = 0.5 + 0.5 * sin(r * 16.0 - uTime * 8.5 + n * 3.2);
  float foamRing = smoothstep(0.25, 0.95, r) * (0.45 + 0.55 * n);
  float centerMist = exp(-r * r * 1.5) * 0.45;

  vec3 aquaSplash = vec3(0.24, 0.74, 0.82);
  vec3 sunlitFoam = vec3(0.86, 0.97, 1.0);
  vec3 col = mix(aquaSplash, sunlitFoam, ripple * 0.55 + foamRing * 0.35);

  float alpha = (foamRing * 0.65 + ripple * 0.28 + centerMist) * uStrength;
  if (alpha < 0.005) {
    discard;
  }
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.78));
}
`;

/**
 * Volumetric underwater sunlight god-rays streaming down from the ocean surface in Act 5D.
 */
export const COSMIC_GODRAYS_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const COSMIC_GODRAYS_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uOpacity;

varying vec2 vUv;

void main() {
  // Diagonal slanting sunbeam shafts filtering downward from the sunlit ocean surface
  float slantX = vUv.x + (1.0 - vUv.y) * 0.34;
  float shaftA = pow(0.5 + 0.5 * sin(slantX * 19.0 + uTime * 0.65), 4.0);
  float shaftB = pow(0.5 + 0.5 * sin(slantX * 31.0 - uTime * 0.48 + 1.7), 5.0);
  float shaftC = pow(0.5 + 0.5 * sin(slantX * 11.0 + uTime * 0.32 + 3.1), 3.0);

  float verticalFade = smoothstep(0.0, 0.88, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
  float edgeFade = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
  float intensity = (shaftA * 0.48 + shaftB * 0.34 + shaftC * 0.28) * verticalFade * edgeFade * uOpacity;
  if (intensity < 0.004) {
    discard;
  }

  vec3 deepAqua = vec3(0.22, 0.78, 0.86);
  vec3 sunlitCrest = vec3(0.76, 0.98, 0.96);
  vec3 col = mix(deepAqua, sunlitCrest, smoothstep(0.25, 0.9, vUv.y));
  gl_FragColor = vec4(col * intensity, clamp(intensity, 0.0, 0.75));
}
`;

/**
 * Translucent rising underwater micro-bubbles rendered in 1 draw call during Act 5D plunge.
 */
export const COSMIC_BUBBLES_VERTEX_SHADER = /* glsl */ `
attribute float aScale;
attribute float aPhase;

uniform float uTime;
uniform float uPixelRatio;

varying float vAlpha;

void main() {
  vec3 p = position;
  float rise = mod(p.y + uTime * (0.55 + aScale * 0.35) + aPhase * 3.0, 5.2) - 1.6;
  p.y = rise;
  p.x += sin(uTime * 1.8 + aPhase * 6.2831) * 0.08;
  p.z += cos(uTime * 1.4 + aPhase * 4.5) * 0.06;

  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  float dist = max(0.8, -mvPosition.z);
  gl_PointSize = clamp(aScale * 7.5 * uPixelRatio * (4.5 / dist), 2.0, 14.0);
  vAlpha = smoothstep(-1.5, -0.6, rise) * smoothstep(3.5, 2.2, rise);
  gl_Position = projectionMatrix * mvPosition;
}
`;

export const COSMIC_BUBBLES_FRAGMENT_SHADER = /* glsl */ `
uniform float uOpacity;

varying float vAlpha;

void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float d = length(uv);
  if (d > 0.5) {
    discard;
  }
  float rim = smoothstep(0.22, 0.44, d) * smoothstep(0.5, 0.42, d);
  float glint = exp(-dot(uv - vec2(-0.15, -0.15), uv - vec2(-0.15, -0.15)) * 38.0);
  float alpha = (rim * 0.72 + glint * 0.85 + 0.1 * (1.0 - d * 2.0)) * vAlpha * uOpacity;
  if (alpha < 0.01) {
    discard;
  }
  vec3 col = mix(vec3(0.52, 0.92, 0.96), vec3(0.95, 1.0, 1.0), glint);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
}
`;

/**
 * Soft-lit multi-layer volumetric cloud descent shader for Act 5 (and nocturnal Outro ascent).
 * Smoothly shifts from sunlit silver-white (`uModeMix = 0`) to Cambrian sea teal (`uModeMix = 1`),
 * or deep nocturnal midnight-blue when `uNightMode = 1`.
 */
export const COSMIC_CLOUD_LAYER_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const COSMIC_CLOUD_LAYER_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uSeed;
uniform float uOpacity;
uniform float uCambrianMix;
uniform float uNightMode;

varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise2d(vec2 p) {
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
  float value = 0.0;
  float amp = 0.54;
  for (int i = 0; i < 4; i++) {
    value += amp * noise2d(p);
    p = p * 2.02 + vec2(7.3, 11.9);
    amp *= 0.48;
  }
  return value;
}

void main() {
  vec2 centered = (vUv - 0.5) * 2.0;
  float radial = length(centered);
  if (radial >= 1.0) {
    discard;
  }

  float mask = smoothstep(1.0, 0.22, radial);
  vec2 flow = vec2(uTime * 0.07 + uSeed * 3.1, -uTime * 0.03 + uSeed * 1.9);
  float n1 = fbm(vUv * 3.6 + flow);
  float n2 = fbm(vUv * 6.8 - flow * 0.65 + vec2(n1 * 0.9, n1 * 0.45));
  float billow = smoothstep(0.24, 0.82, n1 * 0.62 + n2 * 0.38);

  // Top-left sunlit crest lighting for sculpted 3D cloud depth (never flat grey fog!)
  float sunHighlight = clamp(0.58 - centered.x * 0.28 + centered.y * 0.34 + (n2 - 0.5) * 0.35, 0.0, 1.0);

  vec3 dayShadow = vec3(0.44, 0.56, 0.69);
  vec3 daySilver = vec3(0.92, 0.95, 0.99);
  vec3 dayWarmRim = vec3(1.0, 0.93, 0.82);
  vec3 dayColor = mix(dayShadow, daySilver, smoothstep(0.15, 0.72, sunHighlight));
  dayColor = mix(dayColor, dayWarmRim, smoothstep(0.68, 0.98, sunHighlight) * 0.48);

  vec3 cambrianDeep = vec3(0.05, 0.22, 0.30);
  vec3 cambrianTeal = vec3(0.18, 0.56, 0.64);
  vec3 cambrianCrest = vec3(0.44, 0.84, 0.88);
  vec3 cambrianColor = mix(cambrianDeep, cambrianTeal, smoothstep(0.18, 0.72, sunHighlight));
  cambrianColor = mix(cambrianColor, cambrianCrest, smoothstep(0.68, 0.98, sunHighlight) * 0.45);

  vec3 nightDeep = vec3(0.04, 0.08, 0.16);
  vec3 nightRim = vec3(0.18, 0.32, 0.52);
  vec3 nightColor = mix(nightDeep, nightRim, smoothstep(0.25, 0.9, sunHighlight));

  vec3 diveColor = mix(dayColor, cambrianColor, clamp(uCambrianMix, 0.0, 1.0));
  vec3 finalColor = mix(diveColor, nightColor, clamp(uNightMode, 0.0, 1.0));

  float alpha = mask * billow * uOpacity;
  if (alpha < 0.004) {
    discard;
  }

  gl_FragColor = vec4(finalColor, clamp(alpha, 0.0, 0.94));
}
`;

function createDeterministicPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Resolves the active starfield particle draw count within strict Spec §6.1 budgets:
 * Desktop <= 3000, Mobile <= 1200, halved cleanly when `PerformanceMonitor` degrades.
 */
export function resolveCosmicStarCount(
  profile: Pick<DeviceProfile, 'kind' | 'tier'>,
  degraded: boolean,
): number {
  let base: number;
  if (profile.kind === 'mobile') {
    base = profile.tier === 'low' ? 800 : MAX_MOBILE_STAR_COUNT;
  } else if (profile.kind === 'tablet') {
    base = profile.tier === 'low' ? 1200 : MAX_TABLET_STAR_COUNT;
  } else {
    base = profile.tier === 'low' ? 1600 : MAX_DESKTOP_STAR_COUNT;
  }

  const adjusted = degraded ? Math.max(400, Math.floor(base * 0.55)) : base;
  const hardCap = profile.kind === 'mobile' ? 1200 : MAX_COSMIC_STAR_BUFFER;
  return Math.min(hardCap, adjusted);
}

/**
 * Generates deterministic multi-depth Milky Way corridor + deep-space celestial sphere starfield
 * buffers (zero `Math.random()`, single draw call via `THREE.Points`).
 */
export function seedCosmicStarfieldBuffers(count: number): CosmicStarfieldBuffers {
  const safeCount = Math.max(0, Math.min(MAX_COSMIC_STAR_BUFFER, Math.floor(count)));
  const positions = new Float32Array(safeCount * 3);
  const colors = new Float32Array(safeCount * 3);
  const scales = new Float32Array(safeCount);
  const rand = createDeterministicPrng(0x70ca7017);

  // Subtle tilt of the Milky Way galactic plane aligned with the Act 2 nebula corridor
  const tiltX = 0.24;
  const tiltZ = -0.34;
  const cosX = Math.cos(tiltX);
  const sinX = Math.sin(tiltX);
  const cosZ = Math.cos(tiltZ);
  const sinZ = Math.sin(tiltZ);

  for (let i = 0; i < safeCount; i += 1) {
    const isMilkyWayCorridor = i < safeCount * 0.45;
    let x: number;
    let y: number;
    let z: number;

    if (isMilkyWayCorridor) {
      // Spiral dust-arm stars clustered around the Act 2 Milky Way band (z ~ 30)
      const arm = i % 2;
      const radialT = Math.pow(rand(), 0.72);
      const radius = 5 + radialT * 42;
      const spiralAngle = arm * Math.PI + radialT * 4.1 + (rand() - 0.5) * (0.65 + radialT * 0.55);
      const thickness = (rand() - 0.5) * (2.2 + (1 - radialT) * 3.8);

      const gx = Math.cos(spiralAngle) * radius;
      const gy = thickness;
      const gz = Math.sin(spiralAngle) * radius * 0.55;

      const y1 = gy * cosX - gz * sinX;
      const z1 = gy * sinX + gz * cosX;
      x = gx * cosZ - y1 * sinZ;
      y = gx * sinZ + y1 * cosZ + 1.8;
      z = z1 + 29.5;
    } else {
      // Full-depth isotropic celestial halo visible cleanly from z = 46 AND around Outro Earth (0,0,0)
      const u = rand() * 2 - 1;
      const theta = rand() * Math.PI * 2;
      const radius = 22 + rand() * 78;
      const root = Math.sqrt(Math.max(0, 1 - u * u));
      x = radius * root * Math.cos(theta);
      y = radius * u;
      z = radius * root * Math.sin(theta) + 8;
    }

    const offset = i * 3;
    positions[offset] = x;
    positions[offset + 1] = y;
    positions[offset + 2] = z;

    // Realistic blackbody-inspired star tints: hot blue-white, crisp starlight, warm golden amber
    const temp = rand();
    if (temp < 0.28) {
      colors[offset] = 0.72;
      colors[offset + 1] = 0.86;
      colors[offset + 2] = 1.0;
    } else if (temp < 0.76) {
      colors[offset] = 0.95;
      colors[offset + 1] = 0.94;
      colors[offset + 2] = 0.91;
    } else {
      colors[offset] = 1.0;
      colors[offset + 1] = 0.84;
      colors[offset + 2] = 0.62;
    }

    const mag = Math.pow(rand(), 2.15);
    scales[i] = 0.58 + mag * 1.55;
  }

  return { positions, colors, scales };
}

/**
 * Builds a single merged `BufferGeometry` combining 3 subtly intersecting translucent planes
 * for the 3D volumetric Milky Way nebula corridor (1 draw call total).
 */
export function createMilkyWayRibbonGeometry(): THREE.BufferGeometry {
  const configs: readonly {
    readonly width: number;
    readonly height: number;
    readonly rotX: number;
    readonly rotY: number;
    readonly rotZ: number;
    readonly offsetZ: number;
    readonly layer: number;
  }[] = [
    { width: 52, height: 15.5, rotX: 0.0, rotY: 0.0, rotZ: 0.0, offsetZ: 2.2, layer: 0.0 },
    { width: 46, height: 13.0, rotX: 0.26, rotY: 0.14, rotZ: 0.08, offsetZ: -0.4, layer: 1.0 },
    { width: 42, height: 12.0, rotX: -0.22, rotY: -0.12, rotZ: -0.07, offsetZ: -3.0, layer: 2.0 },
  ];

  const vertexCount = configs.length * 4;
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const layers = new Float32Array(vertexCount);
  const indices: number[] = [];

  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const v = new THREE.Vector3();

  configs.forEach((cfg, planeIdx) => {
    euler.set(cfg.rotX, cfg.rotY, cfg.rotZ);
    quat.setFromEuler(euler);

    const hw = cfg.width * 0.5;
    const hh = cfg.height * 0.5;
    const corners: readonly (readonly [number, number, number, number])[] = [
      [-hw, -hh, 0, 0],
      [hw, -hh, 1, 0],
      [hw, hh, 1, 1],
      [-hw, hh, 0, 1],
    ];

    const baseVertex = planeIdx * 4;
    corners.forEach(([cx, cy, u, tv], cornerIdx) => {
      v.set(cx, cy, 0).applyQuaternion(quat);
      const vi = baseVertex + cornerIdx;
      positions[vi * 3] = v.x;
      positions[vi * 3 + 1] = v.y;
      positions[vi * 3 + 2] = v.z + cfg.offsetZ;
      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = tv;
      layers[vi] = cfg.layer;
    });

    indices.push(
      baseVertex,
      baseVertex + 1,
      baseVertex + 2,
      baseVertex,
      baseVertex + 2,
      baseVertex + 3,
    );
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('aLayer', new THREE.BufferAttribute(layers, 1));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Builds a single `LineSegments` geometry containing all fine elliptical Solar System orbital rings
 * (1 draw call total for astronomical clarity without clutter).
 */
export function createSolarOrbitLinesGeometry(segmentsPerOrbit = 96): THREE.BufferGeometry {
  const ellipses: readonly { readonly a: number; readonly b: number }[] = [
    { a: COSMIC_INNER_ORBIT_ELLIPSE.semiMajorAxis, b: COSMIC_INNER_ORBIT_ELLIPSE.semiMinorAxis },
    ...COSMIC_SOLAR_PLANETS.map((planet) => ({
      a: planet.semiMajorAxis,
      b: planet.semiMinorAxis,
    })),
  ];

  const safeSegs = Math.max(24, Math.floor(segmentsPerOrbit));
  const totalVertices = ellipses.length * safeSegs * 2;
  const positions = new Float32Array(totalVertices * 3);
  let cursor = 0;

  for (const ellipse of ellipses) {
    for (let i = 0; i < safeSegs; i += 1) {
      const a0 = (i / safeSegs) * Math.PI * 2;
      const a1 = ((i + 1) / safeSegs) * Math.PI * 2;

      positions[cursor] = Math.cos(a0) * ellipse.a;
      positions[cursor + 1] = 0;
      positions[cursor + 2] = Math.sin(a0) * ellipse.b;
      cursor += 3;

      positions[cursor] = Math.cos(a1) * ellipse.a;
      positions[cursor + 1] = 0;
      positions[cursor + 2] = Math.sin(a1) * ellipse.b;
      cursor += 3;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Creates a `RingGeometry` for Saturn with radially mapped UVs (`u = 0` inner edge -> `u = 1` outer edge)
 * so concentric icy ring bands and the Cassini Division wrap cleanly around the planet.
 */
export function createSaturnRingGeometry(
  innerRadius = COSMIC_SATURN_RING_INNER,
  outerRadius = COSMIC_SATURN_RING_OUTER,
  thetaSegments = 64,
): THREE.RingGeometry {
  const geometry = new THREE.RingGeometry(innerRadius, outerRadius, thetaSegments, 1);
  const posAttr = geometry.attributes.position;
  const uvAttr = geometry.attributes.uv;
  if (posAttr && uvAttr) {
    const span = Math.max(1e-4, outerRadius - innerRadius);
    for (let i = 0; i < posAttr.count; i += 1) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const radius = Math.hypot(x, y);
      const radialU = Math.max(0, Math.min(1, (radius - innerRadius) / span));
      const angleV = (Math.atan2(y, x) + Math.PI) / (Math.PI * 2);
      uvAttr.setXY(i, radialU, angleV);
    }
    uvAttr.needsUpdate = true;
  }
  return geometry;
}

/**
 * Generates deterministic underwater bubble particle buffers for the Act 5D Cambrian plunge.
 */
export function seedUnderwaterBubbleBuffers(count = COSMIC_UNDERWATER_BUBBLE_COUNT): {
  readonly positions: Float32Array;
  readonly scales: Float32Array;
  readonly phases: Float32Array;
} {
  const safeCount = Math.max(0, Math.min(300, Math.floor(count)));
  const positions = new Float32Array(safeCount * 3);
  const scales = new Float32Array(safeCount);
  const phases = new Float32Array(safeCount);
  const rand = createDeterministicPrng(0xbab1e501);

  for (let i = 0; i < safeCount; i += 1) {
    const o = i * 3;
    positions[o] = (rand() - 0.5) * 6.8;
    positions[o + 1] = rand() * 5.0 - 1.5;
    positions[o + 2] = (rand() - 0.5) * 6.0 + 1.0;
    scales[i] = 0.45 + Math.pow(rand(), 1.6) * 1.35;
    phases[i] = rand();
  }

  return { positions, scales, phases };
}

/**
 * Selects desktop or mobile local NASA WebP texture paths for Intro (day) and Outro (night).
 */
export function resolveEarthTextureUrl(
  variant: 'day' | 'night',
  kind: DeviceProfile['kind'],
): string {
  const isMobile = kind === 'mobile';
  if (variant === 'day') {
    return isMobile ? COSMIC_TEXTURE_PATHS.dayMobile : COSMIC_TEXTURE_PATHS.dayDesktop;
  }
  return isMobile ? COSMIC_TEXTURE_PATHS.nightMobile : COSMIC_TEXTURE_PATHS.nightDesktop;
}

function createSolidFallbackDataTexture(
  r: number,
  g: number,
  b: number,
  a: number,
  colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace,
  radialFade = false,
): THREE.DataTexture {
  const width = 16;
  const height = 16;
  const data = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y += 1) {
    const v = y / (height - 1);
    for (let x = 0; x < width; x += 1) {
      const u = x / (width - 1);
      const idx = (y * width + x) * 4;
      const alphaScale = radialFade ? Math.max(0, 1 - Math.hypot(u - 0.5, v - 0.5) * 2.05) : 1;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = Math.round(a * alphaScale);
    }
  }

  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.colorSpace = colorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createFallbackDataTexture(variant: 'day' | 'night' | 'cloud'): THREE.DataTexture {
  if (variant === 'cloud') {
    return createSolidFallbackDataTexture(240, 244, 250, 220, THREE.SRGBColorSpace, true);
  }
  if (variant === 'day') {
    return createSolidFallbackDataTexture(26, 86, 144, 255, THREE.SRGBColorSpace, false);
  }
  return createSolidFallbackDataTexture(8, 14, 26, 255, THREE.SRGBColorSpace, false);
}

function getOffscreen2dCanvas(
  width: number,
  height: number,
): { readonly canvas: HTMLCanvasElement; readonly ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }
  return { canvas, ctx };
}

/**
 * Generates an immediate deterministic procedural Earth texture on an offscreen 2D canvas
 * (deep ocean + continental relief for `'day'`; midnight globe + golden city-light clusters for `'night'`)
 * so frame 0 renders with zero network wait or Suspense flash.
 */
export function createProceduralEarthTexture(variant: 'day' | 'night'): THREE.Texture {
  const surface = getOffscreen2dCanvas(512, 256);
  if (!surface) {
    return createFallbackDataTexture(variant);
  }
  const { canvas, ctx } = surface;
  const rand = createDeterministicPrng(variant === 'day' ? 0x1a2b3c4d : 0x9e8d7c6b);

  if (variant === 'day') {
    const oceanGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    oceanGrad.addColorStop(0, '#4d7f9e');
    oceanGrad.addColorStop(0.18, '#164b74');
    oceanGrad.addColorStop(0.5, '#0f3f69');
    oceanGrad.addColorStop(0.82, '#164b74');
    oceanGrad.addColorStop(1, '#588aa8');
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < 24; i += 1) {
      const cx = rand() * canvas.width;
      const cy = 36 + rand() * (canvas.height - 72);
      const rx = 18 + rand() * 44;
      const ry = 12 + rand() * 26;
      const rotShelf = rand() * Math.PI;
      const rotLand = rand() * Math.PI;

      const shelfGrad = ctx.createRadialGradient(cx, cy, rx * 0.2, cx, cy, rx * 1.25);
      shelfGrad.addColorStop(0, 'rgba(60, 145, 140, 0.34)');
      shelfGrad.addColorStop(1, 'rgba(15, 63, 105, 0)');
      ctx.fillStyle = shelfGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * 1.25, ry * 1.25, rotShelf, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = i % 3 === 0 ? 'rgba(116, 134, 96, 0.78)' : 'rgba(138, 128, 96, 0.74)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * 0.78, ry * 0.74, rotLand, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const nightGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    nightGrad.addColorStop(0, '#070c16');
    nightGrad.addColorStop(0.5, '#091222');
    nightGrad.addColorStop(1, '#060a13');
    ctx.fillStyle = nightGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const hubs: { x: number; y: number }[] = [];
    for (let i = 0; i < 18; i += 1) {
      const cx = 30 + rand() * (canvas.width - 60);
      const cy = 44 + rand() * (canvas.height - 88);
      const rx = 20 + rand() * 44;
      const ry = 14 + rand() * 24;
      ctx.fillStyle = 'rgba(20, 30, 44, 0.65)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
      hubs.push({ x: cx, y: cy });
    }

    for (const hub of hubs) {
      const clusterSize = 14 + Math.floor(rand() * 22);
      for (let j = 0; j < clusterSize; j += 1) {
        const px = hub.x + (rand() - 0.5) * 58;
        const py = hub.y + (rand() - 0.5) * 32;
        const radius = 0.8 + rand() * 2.4;
        const glow = ctx.createRadialGradient(px, py, 0, px, py, radius * 2.4);
        glow.addColorStop(0, 'rgba(255, 224, 152, 0.95)');
        glow.addColorStop(0.45, 'rgba(235, 168, 76, 0.45)');
        glow.addColorStop(1, 'rgba(235, 168, 76, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(px, py, radius * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a matching linear roughness map for the procedural frame-0 Earth so oceans catch
 * realistic warm solar glint (`roughness ~0.26`) while landmasses remain matte (`~0.86`).
 */
export function createProceduralEarthOceanRoughnessTexture(): THREE.Texture {
  const surface = getOffscreen2dCanvas(256, 128);
  if (!surface) {
    return createSolidFallbackDataTexture(110, 110, 110, 255, THREE.NoColorSpace, false);
  }
  const { canvas, ctx } = surface;
  const rand = createDeterministicPrng(0x1a2b3c4d);

  // Ocean base: low roughness (~0.26 -> 66/255) for crisp sunlight reflection on water
  ctx.fillStyle = 'rgb(66, 66, 66)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Polar ice sheets: matte (~0.84 -> 214/255)
  ctx.fillStyle = 'rgb(214, 214, 214)';
  ctx.fillRect(0, 0, canvas.width, 14);
  ctx.fillRect(0, canvas.height - 14, canvas.width, 14);

  // Landmasses matching procedural Earth seed: matte (~0.88 -> 224/255)
  for (let i = 0; i < 24; i += 1) {
    const cx = rand() * canvas.width;
    const cy = 18 + rand() * (canvas.height - 36);
    const rx = 9 + rand() * 22;
    const ry = 6 + rand() * 13;
    rand(); // consume shelf angle to stay aligned with day seed
    const rotLand = rand() * Math.PI;

    ctx.fillStyle = 'rgb(224, 224, 224)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.78, ry * 0.74, rotLand, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Derives a photorealistic coastline-accurate linear `roughnessMap` directly from a decoded
 * local NASA Blue Marble `CanvasImageSource` (zero extra image assets or CDN fetches).
 * Oceans become specular (`~0.24` roughness) while continents, deserts, and ice stay matte (`~0.88`).
 */
export function deriveEarthOceanRoughnessTexture(
  image: CanvasImageSource | null | undefined,
): THREE.Texture | null {
  if (!image) {
    return null;
  }
  const surface = getOffscreen2dCanvas(512, 256);
  if (!surface) {
    return null;
  }
  const { canvas, ctx } = surface;

  try {
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = imageData.data;

    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i] ?? 0;
      const g = pixels[i + 1] ?? 0;
      const b = pixels[i + 2] ?? 0;

      const luma = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      const blueDominance = (b - Math.max(r * 1.08, g * 0.96)) / 255;
      const isDeepWater = b > r * 1.14 && b > g * 0.92 && luma < 0.66;

      let oceanMask = 0;
      if (isDeepWater) {
        oceanMask = Math.max(0, Math.min(1, 0.55 + blueDominance * 4.5));
      } else if (b > r * 1.04 && luma < 0.34) {
        oceanMask = 0.5;
      }

      // Glossy ocean ~0.24 (62) vs matte continent/ice ~0.88 (224)
      const roughByte = Math.round(224 - oceanMask * 162);
      pixels[i] = roughByte;
      pixels[i + 1] = roughByte;
      pixels[i + 2] = roughByte;
      pixels[i + 3] = 255;
    }

    ctx.putImageData(imageData, 0, 0);
  } catch {
    return null;
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a deterministic procedural planetary texture (`jupiter`, `saturn`, `mars`, or `moon`)
 * with safe headless `DataTexture` fallback when DOM 2D canvas is unavailable.
 */
export function createProceduralPlanetTexture(planet: ProceduralPlanetKind): THREE.Texture {
  const surface = getOffscreen2dCanvas(512, 256);
  if (!surface) {
    const fallbackRgb: Record<ProceduralPlanetKind, readonly [number, number, number]> = {
      jupiter: [198, 152, 108],
      saturn: [216, 194, 146],
      mars: [184, 92, 58],
      moon: [158, 162, 168],
    };
    const [r, g, b] = fallbackRgb[planet];
    return createSolidFallbackDataTexture(r, g, b, 255, THREE.SRGBColorSpace, false);
  }

  const { canvas, ctx } = surface;
  const seeds: Record<ProceduralPlanetKind, number> = {
    jupiter: 0x3f8c2a11,
    saturn: 0x5c2e9b44,
    mars: 0x91442c77,
    moon: 0x778899aa,
  };
  const rand = createDeterministicPrng(seeds[planet]);

  if (planet === 'jupiter') {
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0.0, '#78685a');
    grad.addColorStop(0.14, '#c7a47b');
    grad.addColorStop(0.24, '#e6d7be');
    grad.addColorStop(0.35, '#b66f45');
    grad.addColorStop(0.46, '#ece1cd');
    grad.addColorStop(0.56, '#c48352');
    grad.addColorStop(0.67, '#e2cfaf');
    grad.addColorStop(0.79, '#9f613f');
    grad.addColorStop(0.9, '#c7aa82');
    grad.addColorStop(1.0, '#6e6054');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Wavy zonal cloud turbulence streaks
    for (let i = 0; i < 42; i += 1) {
      const y = 14 + rand() * (canvas.height - 28);
      const thickness = 2 + rand() * 7;
      const amp = 2 + rand() * 5;
      const freq = 0.02 + rand() * 0.03;
      const phase = rand() * Math.PI * 2;
      ctx.strokeStyle =
        i % 3 === 0
          ? 'rgba(244, 232, 210, 0.34)'
          : i % 3 === 1
            ? 'rgba(152, 78, 44, 0.32)'
            : 'rgba(196, 134, 82, 0.28)';
      ctx.lineWidth = thickness;
      ctx.beginPath();
      for (let x = 0; x <= canvas.width; x += 16) {
        const wy = y + Math.sin(x * freq + phase) * amp;
        if (x === 0) {
          ctx.moveTo(x, wy);
        } else {
          ctx.lineTo(x, wy);
        }
      }
      ctx.stroke();
    }

    // Iconic Great Red Spot storm oval
    const spotX = 304;
    const spotY = 160;
    const spotGrad = ctx.createRadialGradient(spotX, spotY, 4, spotX, spotY, 34);
    spotGrad.addColorStop(0, 'rgba(194, 72, 46, 0.94)');
    spotGrad.addColorStop(0.55, 'rgba(216, 108, 66, 0.82)');
    spotGrad.addColorStop(0.82, 'rgba(242, 224, 198, 0.55)');
    spotGrad.addColorStop(1, 'rgba(220, 180, 140, 0)');
    ctx.fillStyle = spotGrad;
    ctx.beginPath();
    ctx.ellipse(spotX, spotY, 34, 19, -0.06, 0, Math.PI * 2);
    ctx.fill();
  } else if (planet === 'saturn') {
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0.0, '#8d9288');
    grad.addColorStop(0.14, '#cbb98c');
    grad.addColorStop(0.32, '#e6d7ae');
    grad.addColorStop(0.48, '#d4bd8c');
    grad.addColorStop(0.62, '#eadcb8');
    grad.addColorStop(0.78, '#bfa675');
    grad.addColorStop(0.9, '#9f8f6e');
    grad.addColorStop(1.0, '#7e8179');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle silk-smooth zonal cloud bands
    for (let i = 0; i < 34; i += 1) {
      const y = 12 + rand() * (canvas.height - 24);
      ctx.fillStyle =
        i % 2 === 0
          ? `rgba(248, 238, 210, ${(0.08 + rand() * 0.14).toFixed(3)})`
          : `rgba(156, 128, 84, ${(0.08 + rand() * 0.14).toFixed(3)})`;
      ctx.fillRect(0, y, canvas.width, 2 + rand() * 6);
    }
  } else if (planet === 'mars') {
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0.0, '#dde4ea');
    grad.addColorStop(0.08, '#c56b44');
    grad.addColorStop(0.5, '#b65433');
    grad.addColorStop(0.92, '#b9603c');
    grad.addColorStop(1.0, '#dce3e8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Dark basalt highlands & rust dust basins
    for (let i = 0; i < 38; i += 1) {
      const cx = rand() * canvas.width;
      const cy = 22 + rand() * (canvas.height - 44);
      const rx = 14 + rand() * 44;
      const ry = 8 + rand() * 22;
      const isDark = i % 2 === 0;
      const blotch = ctx.createRadialGradient(cx, cy, rx * 0.1, cx, cy, rx);
      blotch.addColorStop(0, isDark ? 'rgba(98, 42, 26, 0.52)' : 'rgba(222, 132, 84, 0.42)');
      blotch.addColorStop(1, 'rgba(182, 84, 51, 0)');
      ctx.fillStyle = blotch;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine craters
    for (let i = 0; i < 45; i += 1) {
      const cx = rand() * canvas.width;
      const cy = 24 + rand() * (canvas.height - 48);
      const r = 1.8 + rand() * 5.2;
      ctx.fillStyle = 'rgba(72, 30, 18, 0.34)';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(235, 162, 118, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx - 0.6, cy - 0.6, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    // Moon: silvery regolith + dark basaltic maria + crisp rimmed impact craters
    ctx.fillStyle = '#a4a8ae';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Broad dark volcanic maria basins
    for (let i = 0; i < 20; i += 1) {
      const cx = rand() * canvas.width;
      const cy = 24 + rand() * (canvas.height - 48);
      const rx = 20 + rand() * 54;
      const ry = 14 + rand() * 32;
      const mare = ctx.createRadialGradient(cx, cy, rx * 0.15, cx, cy, rx);
      mare.addColorStop(0, 'rgba(92, 96, 104, 0.72)');
      mare.addColorStop(0.65, 'rgba(110, 114, 122, 0.42)');
      mare.addColorStop(1, 'rgba(164, 168, 174, 0)');
      ctx.fillStyle = mare;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Layered impact craters with bright sunlit ejecta rims
    for (let i = 0; i < 95; i += 1) {
      const cx = rand() * canvas.width;
      const cy = 14 + rand() * (canvas.height - 28);
      const r = 1.6 + Math.pow(rand(), 1.8) * 11.5;

      // Subtle bright ejecta halo
      const halo = ctx.createRadialGradient(cx, cy, r * 0.75, cx, cy, r * 1.65);
      halo.addColorStop(0, 'rgba(226, 230, 236, 0.34)');
      halo.addColorStop(1, 'rgba(180, 184, 190, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.65, 0, Math.PI * 2);
      ctx.fill();

      // Crater depression shadow
      ctx.fillStyle = `rgba(74, 78, 86, ${(0.34 + rand() * 0.28).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Lit rim edge
      ctx.strokeStyle = 'rgba(232, 236, 240, 0.44)';
      ctx.lineWidth = Math.max(0.8, r * 0.14);
      ctx.beginPath();
      ctx.arc(cx - r * 0.12, cy - r * 0.12, r * 0.94, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a translucent radial multi-band texture for Saturn's icy rings,
 * including inner C-ring, bright B-ring, sharp Cassini Division gap, and outer A-ring.
 */
export function createProceduralSaturnRingTexture(): THREE.Texture {
  const surface = getOffscreen2dCanvas(512, 32);
  if (!surface) {
    return createSolidFallbackDataTexture(228, 208, 170, 175, THREE.SRGBColorSpace, false);
  }
  const { canvas, ctx } = surface;
  const rand = createDeterministicPrng(0x5a709123);

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let x = 0; x < canvas.width; x += 1) {
    const t = x / (canvas.width - 1);
    let alpha = 0;
    let r = 224;
    let g = 204;
    let b = 166;

    if (t < 0.04 || t > 0.97) {
      alpha = 0;
    } else if (t < 0.2) {
      // Inner dusty C-ring
      const local = (t - 0.04) / 0.16;
      alpha = 0.18 + local * 0.2;
      r = 186;
      g = 168;
      b = 142;
    } else if (t < 0.6) {
      // Dense luminous icy B-ring with fine concentric ringlets
      const ringlet = 0.72 + 0.28 * Math.sin(t * 140) * Math.cos(t * 53);
      alpha = 0.64 + ringlet * 0.26;
      r = 236;
      g = 216;
      b = 176;
    } else if (t < 0.68) {
      // Iconic translucent Cassini Division gap
      const edge = Math.min((t - 0.6) / 0.015, (0.68 - t) / 0.015, 1);
      alpha = Math.max(0.05, 0.22 * (1 - edge));
      r = 142;
      g = 128;
      b = 108;
    } else if (t < 0.97) {
      // Outer A-ring with subtle Encke gap around t = 0.87
      const enckeGap = Math.abs(t - 0.87) < 0.012 ? 0.18 : 1.0;
      const outerFade = t > 0.91 ? (0.97 - t) / 0.06 : 1.0;
      const ringlet = 0.78 + 0.22 * Math.sin(t * 185);
      alpha = 0.56 * ringlet * enckeGap * outerFade;
      r = 218;
      g = 202;
      b = 172;
    }

    const jitter = 0.92 + rand() * 0.14;
    const clampedAlpha = Math.max(0, Math.min(0.92, alpha * jitter));
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${clampedAlpha.toFixed(3)})`;
    ctx.fillRect(x, 0, 1, canvas.height);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates an independent organic wispy cloud-band shell texture (`RGBA`) using pixel-level
 * value-noise FBM (zero hand-drawn strokes), preserving generous blue-ocean windows.
 */
export function createProceduralEarthCloudShellTexture(): THREE.Texture {
  const surface = getOffscreen2dCanvas(256, 128);
  if (!surface) {
    return createSolidFallbackDataTexture(248, 251, 255, 130, THREE.SRGBColorSpace, false);
  }
  const { canvas, ctx } = surface;
  const width = canvas.width;
  const height = canvas.height;
  const imageData = ctx.createImageData(width, height);
  const pixels = imageData.data;

  const hash3 = (x: number, y: number, z: number): number => {
    const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };

  const noise3 = (x: number, y: number, z: number): number => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fy = y - iy;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const uz = fz * fz * (3 - 2 * fz);

    const n000 = hash3(ix, iy, iz);
    const n100 = hash3(ix + 1, iy, iz);
    const n010 = hash3(ix, iy + 1, iz);
    const n110 = hash3(ix + 1, iy + 1, iz);
    const n001 = hash3(ix, iy, iz + 1);
    const n101 = hash3(ix + 1, iy, iz + 1);
    const n011 = hash3(ix, iy + 1, iz + 1);
    const n111 = hash3(ix + 1, iy + 1, iz + 1);

    const nx00 = n000 + (n100 - n000) * ux;
    const nx10 = n010 + (n110 - n010) * ux;
    const nx01 = n001 + (n101 - n001) * ux;
    const nx11 = n011 + (n111 - n011) * ux;
    const nxy0 = nx00 + (nx10 - nx00) * uy;
    const nxy1 = nx01 + (nx11 - nx01) * uy;
    return nxy0 + (nxy1 - nxy0) * uz;
  };

  for (let py = 0; py < height; py += 1) {
    const lat = (py / (height - 1) - 0.5) * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);
    for (let px = 0; px < width; px += 1) {
      const lon = (px / width) * Math.PI * 2;
      const sx = cosLat * Math.cos(lon) * 3.0;
      const sy = sinLat * 4.2;
      const sz = cosLat * Math.sin(lon) * 3.0;

      const f1 = noise3(sx, sy, sz);
      const f2 = noise3(sx * 2.1 + f1 * 1.4, sy * 2.1, sz * 2.1 - f1 * 1.2);
      const f3 = noise3(sx * 4.2 - f2, sy * 4.2 + f1, sz * 4.2 + f2);
      const density = f1 * 0.45 + f2 * 0.35 + f3 * 0.2;
      const alpha = Math.max(0, Math.min(1, (density - 0.48) / 0.3));

      const idx = (py * width + px) * 4;
      pixels[idx] = 248;
      pixels[idx + 1] = 251;
      pixels[idx + 2] = 255;
      pixels[idx + 3] = Math.round(alpha * 225);
    }
  }

  ctx.putImageData(imageData, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a luminous deterministic spiral galaxy sprite texture (warm golden core + dual
 * logarithmic blue-violet spiral arms, zero hard quad border) for the distant galaxy `InstancedMesh`.
 */
export function createProceduralSpiralGalaxyTexture(): THREE.Texture {
  const surface = getOffscreen2dCanvas(256, 256);
  if (!surface) {
    return createSolidFallbackDataTexture(220, 214, 246, 220, THREE.SRGBColorSpace, true);
  }
  const { canvas, ctx } = surface;
  const rand = createDeterministicPrng(0x9a1a4321);

  ctx.clearRect(0, 0, 256, 256);
  const cx = 128;
  const cy = 128;

  // Soft outer galactic halo
  const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, 112);
  halo.addColorStop(0, 'rgba(255, 240, 208, 0.96)');
  halo.addColorStop(0.18, 'rgba(255, 218, 168, 0.56)');
  halo.addColorStop(0.45, 'rgba(136, 172, 244, 0.24)');
  halo.addColorStop(0.76, 'rgba(118, 128, 220, 0.08)');
  halo.addColorStop(1, 'rgba(80, 100, 190, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 256, 256);

  // Two logarithmic spiral arms composed of overlapping soft star-cloud knots
  for (let arm = 0; arm < 2; arm += 1) {
    const baseAngle = arm * Math.PI;
    for (let i = 0; i < 64; i += 1) {
      const t = i / 63;
      const radius = 10 + Math.pow(t, 0.92) * 94;
      const theta = baseAngle + t * 4.35 + (rand() - 0.5) * 0.28;
      const px = cx + Math.cos(theta) * radius;
      const py = cy + Math.sin(theta) * radius * 0.72;
      const knotR = 5 + (1 - t) * 14 + rand() * 5;
      const alpha = (1 - t * 0.82) * (0.14 + rand() * 0.18);

      const knot = ctx.createRadialGradient(px, py, 0, px, py, knotR);
      if (t < 0.35) {
        knot.addColorStop(0, `rgba(255, 232, 186, ${alpha.toFixed(3)})`);
      } else {
        knot.addColorStop(0, `rgba(164, 202, 255, ${alpha.toFixed(3)})`);
      }
      knot.addColorStop(1, 'rgba(120, 150, 240, 0)');
      ctx.fillStyle = knot;
      ctx.beginPath();
      ctx.arc(px, py, knotR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Radiant golden-white galactic nucleus
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 26);
  core.addColorStop(0, 'rgba(255, 252, 240, 1)');
  core.addColorStop(0.45, 'rgba(255, 226, 174, 0.78)');
  core.addColorStop(1, 'rgba(255, 210, 146, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, 26, 0, Math.PI * 2);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates an immediate soft procedural cloud puff alpha texture as a zero-network fallback
 * before `/science-museum/human/textures/cloud-puff.webp` finishes decoding.
 */
export function createProceduralCloudTexture(): THREE.Texture {
  const surface = getOffscreen2dCanvas(256, 256);
  if (!surface) {
    return createFallbackDataTexture('cloud');
  }
  const { canvas, ctx } = surface;

  ctx.clearRect(0, 0, 256, 256);

  const puffs: readonly (readonly [number, number, number, number])[] = [
    [128, 128, 108, 0.52],
    [94, 118, 74, 0.42],
    [164, 122, 72, 0.4],
    [118, 96, 66, 0.34],
    [142, 152, 68, 0.36],
  ];

  for (const [cx, cy, radius, alpha] of puffs) {
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    grad.addColorStop(0, `rgba(244, 246, 250, ${alpha})`);
    grad.addColorStop(0.55, `rgba(232, 238, 246, ${(alpha * 0.45).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(232, 238, 246, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * C1 trapezoidal acceleration curve: silky zero-velocity launch from `INTRO_IDLE` over the first
 * ~1.44s, steady cinematic cruise aligned 1-to-1 with the 5 narration beats, and gentle deceleration
 * into Stage 01 over the final ~1.44s.
 */
function easeCinematicFlythroughProgress(progress01: number): number {
  const s = Math.max(0, Math.min(1, progress01));
  const ramp = 0.08;
  const cruiseVelocity = 1 / (1 - ramp);

  if (s < ramp) {
    return 0.5 * (cruiseVelocity / ramp) * s * s;
  }
  if (s > 1 - ramp) {
    const rem = 1 - s;
    return 1 - 0.5 * (cruiseVelocity / ramp) * rem * rem;
  }
  return 0.5 * cruiseVelocity * ramp + cruiseVelocity * (s - ramp);
}

// Pre-computed centripetal Catmull-Rom splines (zero allocations inside `useFrame`).
// Strictly monotonic downward (y: 5.2 -> 1.62) & inward (z: 48.0 -> 3.82) arriving directly at Stage 01!
const INTRO_POSITION_CURVE = new THREE.CatmullRomCurve3(
  [
    // Knot 0 (0.0s, Act 1): Deep intergalactic space (identical to INTRO_IDLE — 0-snap launch)
    new THREE.Vector3(
      INITIAL_COSMIC_IDLE_POSITION[0],
      INITIAL_COSMIC_IDLE_POSITION[1],
      INITIAL_COSMIC_IDLE_POSITION[2],
    ),
    // Knot 1 (~4.0s, Act 2 entry): Entering the glowing Milky Way dust corridor
    new THREE.Vector3(-1.4, 4.4, 37.8),
    // Knot 2 (~6.75s, Act 2 exit): Gliding through Milky Way nebula toward colossal Sun
    new THREE.Vector3(1.2, 3.8, 28.5),
    // Knot 3 (~9.63s, Act 3): Sweeping past the colossal blazing Sun horizon
    new THREE.Vector3(3.4, 3.2, 20.6),
    // Knot 4 (~12.50s, Act 4 entry): Turning away across dark space past properly scaled Moon -> Earth
    new THREE.Vector3(5.2, 3.15, 12.2),
    // Knot 5 (~15.38s, Act 4 peak): Low Earth Orbit gazing over sunlit hemisphere
    new THREE.Vector3(1.65, 3.05, 5.45),
    // Knot 6 (~18.25s, Act 5A): Pitching gently down through sunlit atmospheric cloud deck
    new THREE.Vector3(0.95, 2.98, 4.75),
    // Knot 7 (~21.13s, Act 5B/5C): Clouds parted! Gliding +0.34m above the 3D Ocean Surface (y = 2.18)
    new THREE.Vector3(0.64, 2.52, 4.2),
    // Knot 8 (25.0s, Act 5D end): Submerged cleanly at ~22.2s, arriving at Stage 01 Pikaia
    new THREE.Vector3(0.48, 1.62, 3.82),
  ],
  false,
  'centripetal',
  0.5,
);

const INTRO_TARGET_CURVE = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(
      INITIAL_COSMIC_IDLE_TARGET[0],
      INITIAL_COSMIC_IDLE_TARGET[1],
      INITIAL_COSMIC_IDLE_TARGET[2],
    ),
    new THREE.Vector3(-0.8, 1.3, 14.0),
    new THREE.Vector3(-4.2, 1.5, 17.5),
    new THREE.Vector3(-7.0, 1.8, 16.0),
    new THREE.Vector3(0.0, 0.25, 0.0),
    new THREE.Vector3(0.0, 0.12, 0.0),
    new THREE.Vector3(0.0, 1.05, -1.2),
    new THREE.Vector3(0.0, 1.72, -3.0),
    new THREE.Vector3(0.0, 0.39, -0.02),
  ],
  false,
  'centripetal',
  0.5,
);

// Reusable scratch vectors for spline evaluation (0 heap allocation per frame).
const SCRATCH_EVAL_POS = new THREE.Vector3();
const SCRATCH_EVAL_TARGET = new THREE.Vector3();

function resolveIntroProfileScale(
  profile: Pick<DeviceProfile, 'kind'> & { readonly orientation?: DeviceProfile['orientation'] },
): { readonly depthScale: number; readonly fovBoost: number } {
  if (profile.kind === 'mobile') {
    if (profile.orientation === 'landscape') {
      return { depthScale: 1.06, fovBoost: 3 };
    }
    return { depthScale: 1.12, fovBoost: 5 };
  }
  if (profile.kind === 'tablet') {
    return { depthScale: 1.04, fovBoost: 2 };
  }
  return { depthScale: 1.0, fovBoost: 0 };
}

/**
 * Evaluates the smooth 5-act (18s) Cosmic Intro `CatmullRomCurve3` fly-through camera spline
 * into caller-owned arrays (zero per-frame heap allocations).
 */
export function evaluateIntroFlythroughPose(
  progress01: number,
  profile: Pick<DeviceProfile, 'kind'> & { readonly orientation?: DeviceProfile['orientation'] },
  outPosition: [number, number, number],
  outTarget: [number, number, number],
): number {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress01) ? progress01 : 0));
  const curveT = easeCinematicFlythroughProgress(clamped);
  const { depthScale, fovBoost } = resolveIntroProfileScale(profile);

  INTRO_POSITION_CURVE.getPoint(curveT, SCRATCH_EVAL_POS);
  INTRO_TARGET_CURVE.getPoint(curveT, SCRATCH_EVAL_TARGET);

  outPosition[0] = SCRATCH_EVAL_POS.x;
  outPosition[1] = SCRATCH_EVAL_POS.y;
  outPosition[2] = SCRATCH_EVAL_POS.z * depthScale;

  outTarget[0] = SCRATCH_EVAL_TARGET.x;
  outTarget[1] = SCRATCH_EVAL_TARGET.y;
  outTarget[2] = SCRATCH_EVAL_TARGET.z;

  const baseFov = lerp(INITIAL_COSMIC_IDLE_FOV, 40, smoothstep(0.0, 1.0, curveT));
  return baseFov + fovBoost;
}

/**
 * Calm deep-space framing for `INTRO_IDLE`: strictly identical to `evaluateIntroFlythroughPose(0)`
 * so clicking "Begin the journey" launches forward smoothly with **0.0 positional snap**.
 */
export function resolveCosmicIntroIdlePose(
  profile: Pick<DeviceProfile, 'kind' | 'orientation'>,
): CosmicCameraPose {
  const position: [number, number, number] = [0, 0, 0];
  const target: [number, number, number] = [0, 0, 0];
  const fov = evaluateIntroFlythroughPose(0, profile, position, target);
  return { position, target, fov };
}

/**
 * Serene orbital framing for `OUTRO`: glowing NASA Black Marble night-side Earth sits cleanly
 * in the upper-center so the closing quote and actions float across the dark space field below.
 */
export function resolveCosmicOutroIdlePose(
  profile: Pick<DeviceProfile, 'kind' | 'orientation'>,
): CosmicCameraPose {
  if (profile.kind === 'mobile') {
    if (profile.orientation === 'landscape') {
      return {
        position: [-0.32, 0.28, 6.0],
        target: [0, -0.18, 0],
        fov: 46,
      };
    }
    return {
      position: [0, 0.22, 7.25],
      target: [0, -0.62, 0],
      fov: 48,
    };
  }
  if (profile.kind === 'tablet') {
    return {
      position: [-0.22, 0.26, 6.95],
      target: [0, -0.28, 0],
      fov: 44,
    };
  }
  return {
    position: [-0.28, 0.24, 6.55],
    target: [0, -0.24, 0],
    fov: 42,
  };
}

/**
 * Evaluates the graceful 3.0s orbital ascent climb from Exhibit 11 into the settled Night-Earth
 * `OUTRO` pose along a gentle curved arc (zero per-frame heap allocations).
 */
export function evaluateOutroAscentPose(
  progress01: number,
  profile: Pick<DeviceProfile, 'kind' | 'orientation'>,
  outPosition: [number, number, number],
  outTarget: [number, number, number],
): number {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress01) ? progress01 : 0));
  const eased = smoothstep(0, 1, clamped);
  const settled = resolveCosmicOutroIdlePose(profile);

  const startX = 0.08;
  const startY = -0.32;
  const startZ = 2.32;
  const arcSwingX = Math.sin(eased * Math.PI) * 0.42;
  const arcLiftY = Math.sin(eased * Math.PI) * 0.24;

  outPosition[0] = lerp(startX, settled.position[0], eased) + arcSwingX;
  outPosition[1] = lerp(startY, settled.position[1], eased) + arcLiftY;
  outPosition[2] = lerp(startZ, settled.position[2], eased);

  outTarget[0] = lerp(0, settled.target[0], eased);
  outTarget[1] = lerp(0.18, settled.target[1], eased);
  outTarget[2] = lerp(0, settled.target[2], eased);

  return lerp(settled.fov + 6, settled.fov, eased);
}
