'use client';

import * as React from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

import { PALETTES } from '@/games/mini-fishing/config/palettes';
import { QUALITY_PRESETS, type QualityTier } from '@/games/mini-fishing/config/quality';
import {
  ROUND_ONE_SAMPLE_LAYOUT,
  sampleShorePoint,
} from '@/games/mini-fishing/core/shorelineCurve';
import { sampleWaterWaveHeight, sampleWaterWaveTilt } from '@/games/mini-fishing/core/waterWaves';
import {
  buildBambooCardAttributes,
  buildBroadleafCardAttributes,
  buildBroadleafTreeWoodGeometry,
  buildCurvedShoreBankGeometry,
  buildDistantTreelineRibbonGeometry,
  createInstancedLeafCardGeometry,
  createJointedBambooCulmGeometry,
  createOverhangingShoreGrassGeometry,
  createRiverRockGeometry,
} from '@/games/mini-fishing/scene/procedural/foliageGeometry';
import {
  createAnimeBarkTexture,
  createBambooCulmTexture,
  createBambooLeafClusterTexture,
  createBroadleafClusterTexture,
  createDistantTreelineTexture,
  createLowTierBambooBillboardTexture,
  createLowTierBroadleafBillboardTexture,
} from '@/games/mini-fishing/scene/procedural/foliageTextures';
import { createLilyPadTexture } from '@/games/mini-fishing/scene/procedural/rodTextures';
import {
  syncEnvironmentAtmosphereUniforms,
  type EnvironmentAtmosphereMats,
} from '@/games/mini-fishing/scene/procedural/sceneHelpers';
import { createSoftToonGradientMap } from '@/games/mini-fishing/scene/procedural/toonMaterial';
import { useFishingStore } from '@/games/mini-fishing/store/fishingStore';

// Deterministic lightweight PRNG so countryside foliage placement is 100% consistent
function createSeededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// =============================================================================
// 1. Atmospheric Layered Mountain Ranges (Layer 5)
// =============================================================================

const MOUNTAIN_VERTEX_SHADER = /* glsl */ `
  attribute float aHeightFrac;
  varying float vHeightFrac;
  void main() {
    vHeightFrac = aHeightFrac;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const MOUNTAIN_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uPeakColor;
  uniform vec3 uFogColor;
  uniform float uMistStrength;
  varying float vHeightFrac;

  void main() {
    vec3 body = mix(uBaseColor, uPeakColor, smoothstep(0.08, 0.88, vHeightFrac));
    float mist = (1.0 - smoothstep(0.0, 0.56, vHeightFrac)) * uMistStrength;
    vec3 col = mix(body, uFogColor, mist);
    gl_FragColor = vec4(col, 1.0);
  }
`;

function buildMountainRibbonGeometry(
  radius: number,
  baseY: number,
  minHeight: number,
  maxHeight: number,
  seed: number,
): THREE.BufferGeometry {
  const segs = 68;
  const positions: number[] = [];
  const heightFracs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i += 1) {
    const t = i / segs;
    const angle = -Math.PI * 0.66 + Math.PI * 1.32 * t;
    const x = Math.sin(angle) * radius;
    const z = -Math.cos(angle) * radius + 1.5;

    const w1 = Math.sin(t * Math.PI * 3.1 + seed) * 0.44;
    const w2 = Math.sin(t * Math.PI * 6.5 + seed * 1.9) * 0.28;
    const w3 = Math.cos(t * Math.PI * 11.4 - seed * 0.7) * 0.14;
    const ridge01 = Math.max(0.08, Math.min(1, 0.5 + w1 + w2 + w3));
    const edgeDrop = 0.74 + 0.26 * Math.sin(t * Math.PI);
    const topY = baseY + (minHeight + (maxHeight - minHeight) * ridge01) * edgeDrop;

    positions.push(x, baseY, z);
    heightFracs.push(0);
    positions.push(x, topY, z);
    heightFracs.push(1);
  }

  for (let i = 0; i < segs; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b, b, c, d);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('aHeightFrac', new THREE.Float32BufferAttribute(heightFracs, 1));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

// =============================================================================
// 2. Far Canvas-Painted Treeline Billboards (Depth Layer 1 — Under Mountains)
// =============================================================================

const FAR_TREELINE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FAR_TREELINE_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uTreeBaseColor;
  uniform vec3 uSunHighlight;
  uniform vec3 uCoolShadow;
  uniform vec3 uFogColor;
  uniform float uHazeStrength;
  varying vec2 vUv;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < 0.04) discard;

    // Decode semantic anime gouache channels into live 4-period atmospheric treeline colors
    vec3 col = mix(uCoolShadow, uTreeBaseColor, smoothstep(0.18, 0.85, tex.g));
    col = mix(col, uSunHighlight, smoothstep(0.55, 0.96, tex.r) * 0.36);

    // Subtle cool mist rising from the foot of the far treeline + distance haze
    float baseMist = (1.0 - smoothstep(0.0, 0.32, vUv.y)) * 0.35;
    col = mix(col, uFogColor, clamp(uHazeStrength + baseMist * (1.0 - uHazeStrength), 0.0, 0.92));

    gl_FragColor = vec4(col, tex.a);
  }
`;

// =============================================================================
// 3. Undulating Low Earthen Shoreline Bank (Layer 4a)
// =============================================================================

const SHORE_VERTEX_SHADER = /* glsl */ `
  attribute float aBankDNorm;
  attribute float aBankAngle;
  varying vec3 vWorldPos;
  varying vec3 vNormalWorld;
  varying float vBankDNorm;
  varying float vBankAngle;

  void main() {
    vBankDNorm = aBankDNorm;
    vBankAngle = aBankAngle;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SHORE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uWetBankColor;
  uniform vec3 uEarthBankColor;
  uniform vec3 uGrassSunColor;
  uniform vec3 uGrassShadeColor;
  uniform vec3 uCoolShadow;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec3 vWorldPos;
  varying vec3 vNormalWorld;
  varying float vBankDNorm;
  varying float vBankAngle;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.53);
    return fract(p.x * p.y);
  }

  float noise2d(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vec3 N = normalize(vNormalWorld);
    vec3 sunDir = normalize(uSunDir);
    float ndl = dot(N, sunDir) * 0.5 + 0.5;

    float brushA = noise2d(vWorldPos.xz * 0.55);
    float brushB = noise2d(vWorldPos.xz * 1.9 + vec2(3.1, 7.4));
    float patchNoise = brushA * 0.65 + brushB * 0.35;

    // 1. Damp silt edge right at waterline -> warm exposed low earthen bank cut -> lush meadow turf
    vec3 wetSoil = uWetBankColor * (0.72 + 0.24 * brushB);
    vec3 dryEarth = mix(uWetBankColor, uEarthBankColor, 0.52 + 0.48 * patchNoise) * (0.86 + 0.22 * ndl);
    vec3 grass = mix(uGrassShadeColor, uGrassSunColor, clamp(ndl * 0.66 + patchNoise * 0.34, 0.0, 1.0));

    float earthT = smoothstep(-0.008, 0.018, vBankDNorm);
    float grassEdgeNoise = (brushA - 0.5) * 0.016;
    float grassT = smoothstep(0.026 + grassEdgeNoise, 0.056 + grassEdgeNoise, vBankDNorm);

    vec3 col = mix(wetSoil, dryEarth, earthT);
    col = mix(col, grass, grassT);

    // Subtle dark wet-earth shading right where water laps the bank
    float waterlineWet = 1.0 - smoothstep(-0.005, 0.018, vBankDNorm);
    col = mix(col, uWetBankColor * 0.58, waterlineWet * 0.55);

    // Soft baked canopy contact shadow under the hero bamboo grove & broadleaf tree roots
    float distBamboo = length(vec2((vBankAngle + 0.22) * 1.4, (vBankDNorm - 0.085) * 3.8));
    float distTree = length(vec2((vBankAngle - 0.165) * 1.75, (vBankDNorm - 0.072) * 4.2));
    float groveAo = smoothstep(0.32, 0.0, distBamboo) * 0.38 + smoothstep(0.28, 0.0, distTree) * 0.42;
    col = mix(col, uCoolShadow * 0.85, clamp(groveAo, 0.0, 0.46));

    float dist = length(cameraPosition - vWorldPos);
    float fogF = smoothstep(uFogNear, uFogFar, dist);
    col = mix(col, uFogColor, fogF);

    gl_FragColor = vec4(col, 1.0);
  }
`;

// =============================================================================
// 4. Cozy Anime Leaf Cards (Spherical Outward Canopy Normals + Wind Sway)
// =============================================================================

const LEAF_CARD_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aCardCenter;
  attribute vec3 aCanopyNormal;
  attribute vec4 aCardParams; // x = size, y = roll, z = crownH, w = hueShift

  uniform float uTime;
  uniform float uSwayAmp;
  uniform float uSwayFreq;

  varying vec2 vUv;
  varying vec3 vCanopyNormal;
  varying vec3 vWorldPos;
  varying float vCrownH;
  varying float vHueShift;

  void main() {
    vUv = uv;
    vCanopyNormal = aCanopyNormal;
    vCrownH = aCardParams.z;
    vHueShift = aCardParams.w;

    float phase = aCardCenter.x * 0.48 + aCardCenter.z * 0.37 + aCardCenter.y * 0.25;
    float gust = sin(uTime * uSwayFreq + phase) + 0.38 * sin(uTime * (uSwayFreq * 1.78) + phase * 1.5);
    float swayScale = (0.35 + vCrownH * 0.85) * uSwayAmp;

    vec3 centerWorld = aCardCenter;
    centerWorld.x += gust * swayScale;
    centerWorld.y += cos(uTime * (uSwayFreq * 0.9) + phase) * swayScale * 0.28;
    centerWorld.z += gust * swayScale * 0.35;

    // Smooth camera-facing billboard expansion (works identically in main & planar reflection cameras)
    // Eliminates flat edge-on plane slicing completely!
    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);

    float flutter = sin(uTime * (uSwayFreq * 1.45) + phase * 2.1) * 0.045 * (0.4 + vCrownH);
    float roll = aCardParams.y + flutter;
    float cR = cos(roll);
    float sR = sin(roll);
    vec2 rotQuad = vec2(
      position.x * cR - position.y * sR,
      position.x * sR + position.y * cR
    ) * aCardParams.x;

    vec3 wp = centerWorld + camRight * rotQuad.x + camUp * rotQuad.y;
    vWorldPos = wp;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }
`;

const LEAF_CARD_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uLeafMap;
  uniform vec3 uSunHighlight;
  uniform vec3 uMidColor;
  uniform vec3 uCoolShadow;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uWarmLift;

  varying vec2 vUv;
  varying vec3 vCanopyNormal;
  varying vec3 vWorldPos;
  varying float vCrownH;
  varying float vHueShift;

  void main() {
    vec4 tex = texture2D(uLeafMap, vUv);
    if (tex.a < 0.48) discard;

    // Spherical outward canopy normal gives smooth sculpted anime volume across overlapping cards
    vec3 N = normalize(vCanopyNormal);
    vec3 sunDir = normalize(uSunDir);
    // Slight front-upper directional key bias so sunlit crests pop clearly from viewer angle
    vec3 keyDir = normalize(mix(sunDir, vec3(-0.36, 0.78, 0.45), 0.42));
    float ndl = dot(N, keyDir) * 0.5 + 0.5;
    float skyWrap = N.y * 0.5 + 0.5;

    // Combine macroscopic canopy volume light with hand-painted leaf-cluster brushwork
    float macroLight = clamp(ndl * 0.46 + skyWrap * 0.32 + vCrownH * 0.30, 0.0, 1.0);
    float leafDetail = (tex.g - 0.55) * 0.42 + (tex.r - 0.55) * 0.34;
    float shade = clamp(macroLight + leafDetail, 0.0, 1.0);

    // 3-stop painterly color ramp: cool blue-teal underside -> lush anime green -> warm sunlit yellow-green crest
    vec3 midTone = uMidColor * (1.0 + vec3(vHueShift * 0.65, vHueShift * 0.35, -vHueShift * 0.55));
    vec3 col = mix(uCoolShadow, midTone, smoothstep(0.08, 0.52, shade));
    col = mix(col, uSunHighlight, smoothstep(0.50, 0.92, shade) * (0.78 + uWarmLift * 0.22));

    // Delicate sunlit translucency rim along highest crown clusters
    float rimGlow = smoothstep(0.66, 0.98, shade) * smoothstep(0.45, 0.95, tex.r);
    col += uSunColor * rimGlow * 0.14;

    float dist = length(cameraPosition - vWorldPos);
    float fogF = smoothstep(uFogNear, uFogFar, dist);
    col = mix(col, uFogColor, fogF);

    gl_FragColor = vec4(col, 1.0);
  }
`;

// =============================================================================
// 5. Anime Tree Wood / Bark & Jointed Bamboo Culm Shader
// =============================================================================

const WOOD_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSwayAmp;
  uniform float uSwayFreq;

  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  varying float vLocalY;

  void main() {
    vUv = uv;
    vLocalY = max(0.0, position.y);

    #ifdef USE_INSTANCING
      mat4 worldMat = modelMatrix * instanceMatrix;
      vec4 instOrigin = worldMat * vec4(0.0, 0.0, 0.0, 1.0);
    #else
      mat4 worldMat = modelMatrix;
      vec4 instOrigin = worldMat * vec4(0.0, 0.0, 0.0, 1.0);
    #endif

    vec3 localPos = position;
    if (uSwayAmp > 0.0001) {
      float phase = instOrigin.x * 0.48 + instOrigin.z * 0.37;
      float gust = sin(uTime * uSwayFreq + phase) + 0.35 * sin(uTime * (uSwayFreq * 1.78) + phase * 1.5);
      float bend = vLocalY * vLocalY * uSwayAmp;
      localPos.x += gust * bend;
      localPos.z += gust * bend * 0.35;
    }

    vec4 wp = worldMat * vec4(localPos, 1.0);
    vWorldPos = wp.xyz;
    vNormalWorld = normalize(mat3(worldMat) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WOOD_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uBarkMap;
  uniform vec3 uWoodSun;
  uniform vec3 uWoodShade;
  uniform vec3 uCoolShadow;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  varying float vLocalY;

  void main() {
    vec3 N = normalize(vNormalWorld);
    vec3 keyDir = normalize(mix(normalize(uSunDir), vec3(-0.35, 0.72, 0.55), 0.45));
    float ndl = dot(N, keyDir) * 0.5 + 0.5;
    float barkVal = texture2D(uBarkMap, vUv).g;

    float lit = clamp(ndl * 0.78 + (barkVal - 0.5) * 0.46, 0.0, 1.0);
    vec3 col = mix(uWoodShade, uWoodSun, smoothstep(0.16, 0.86, lit));

    // Subtle cool canopy bounce under lower bark & root contact
    float rootShade = 1.0 - smoothstep(-0.05, 0.55, vWorldPos.y);
    col = mix(col, mix(uWoodShade, uCoolShadow, 0.45), rootShade * 0.38);

    float dist = length(cameraPosition - vWorldPos);
    float fogF = smoothstep(uFogNear, uFogFar, dist);
    col = mix(col, uFogColor, fogF);

    gl_FragColor = vec4(col, 1.0);
  }
`;

// =============================================================================
// 6. Low-Tier Cozy Anime Billboard Shader (4-Period Dynamic Lighting, 0 Re-Bake)
// =============================================================================

const LOW_BILLBOARD_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSwayAmp;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec3 localPos = position;
    float bend = uv.y * uv.y * uSwayAmp;
    localPos.x += sin(uTime * 1.25 + modelMatrix[3].x * 0.5) * bend;
    vec4 wp = modelMatrix * vec4(localPos, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const LOW_BILLBOARD_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uSunHighlight;
  uniform vec3 uMidColor;
  uniform vec3 uCoolShadow;
  uniform vec3 uWoodSun;
  uniform vec3 uWoodShade;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < 0.42) discard;

    float sun = tex.r;
    float detail = tex.g;
    float isFoliage = smoothstep(0.25, 0.78, tex.b);

    vec3 woodCol = mix(uWoodShade, uWoodSun, smoothstep(0.18, 0.85, sun * 0.7 + detail * 0.3));
    float shade = clamp(sun * 0.68 + detail * 0.32, 0.0, 1.0);
    vec3 leafCol = mix(uCoolShadow, uMidColor, smoothstep(0.12, 0.56, shade));
    leafCol = mix(leafCol, uSunHighlight, smoothstep(0.54, 0.94, shade) * 0.85);

    vec3 col = mix(woodCol, leafCol, isFoliage);
    float dist = length(cameraPosition - vWorldPos);
    float fogF = smoothstep(uFogNear, uFogFar, dist);
    col = mix(col, uFogColor, fogF);

    gl_FragColor = vec4(col, 1.0);
  }
`;

// =============================================================================
// 7. Overhanging Shoreline Grass & Mossy River Stones (Layer 4a Detail)
// =============================================================================

const SHORE_GRASS_VERTEX_SHADER = /* glsl */ `
  attribute float aTipFactor;
  uniform float uTime;
  varying float vTipFactor;
  varying vec3 vWorldPos;
  varying vec3 vColor;

  void main() {
    vTipFactor = aTipFactor;
    #ifdef USE_INSTANCING_COLOR
      vColor = instanceColor;
    #else
      vColor = vec3(1.0);
    #endif

    vec4 origin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    float phase = origin.x * 0.65 + origin.z * 0.5;
    float sway = sin(uTime * 1.65 + phase) * 0.055 * aTipFactor * aTipFactor;
    vec3 localPos = position;
    localPos.x += sway;
    localPos.y += cos(uTime * 1.3 + phase) * 0.025 * aTipFactor;

    vec4 wp = modelMatrix * instanceMatrix * vec4(localPos, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SHORE_GRASS_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uGrassSunColor;
  uniform vec3 uGrassMidColor;
  uniform vec3 uCoolShadow;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying float vTipFactor;
  varying vec3 vWorldPos;
  varying vec3 vColor;

  void main() {
    vec3 col = mix(uCoolShadow * 0.85, uGrassMidColor * vColor, smoothstep(0.05, 0.62, vTipFactor));
    col = mix(col, uGrassSunColor * vColor, smoothstep(0.55, 1.0, vTipFactor) * 0.62);

    float dist = length(cameraPosition - vWorldPos);
    float fogF = smoothstep(uFogNear, uFogFar, dist);
    col = mix(col, uFogColor, fogF);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const SHORE_ROCK_VERTEX_SHADER = /* glsl */ `
  attribute float aMossFactor;
  varying float vMossFactor;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    vMossFactor = aMossFactor;
    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalWorld = normalize(mat3(modelMatrix * instanceMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SHORE_ROCK_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uRockLit;
  uniform vec3 uRockShade;
  uniform vec3 uMossColor;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;

  varying float vMossFactor;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;

  void main() {
    vec3 N = normalize(vNormalWorld);
    vec3 keyDir = normalize(mix(normalize(uSunDir), vec3(-0.32, 0.78, 0.54), 0.4));
    float ndl = dot(N, keyDir) * 0.5 + 0.5;
    float toon = smoothstep(0.18, 0.85, ndl);
    vec3 rock = mix(uRockShade, uRockLit, toon);

    // Subtle soft green moss cap on upper boulder faces + damp dark base near water
    float mossMask = smoothstep(0.52, 0.88, vMossFactor * max(0.0, N.y + 0.25));
    vec3 col = mix(rock, uMossColor * (0.65 + 0.35 * toon), mossMask * 0.62);
    float wetBase = 1.0 - smoothstep(-0.02, 0.14, vWorldPos.y);
    col *= (1.0 - wetBase * 0.36);

    float dist = length(cameraPosition - vWorldPos);
    float fogF = smoothstep(uFogNear, uFogFar, dist);
    col = mix(col, uFogColor, fogF);

    gl_FragColor = vec4(col, 1.0);
  }
`;

// =============================================================================
// 8. Instanced Foreground Reeds & Cattails + Dawn Mist + Night Fireflies
// =============================================================================

const INSTANCED_SWAY_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSwayAmp;
  uniform float uSwayFreq;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  varying vec3 vColor;
  varying float vLocalY;

  void main() {
    vLocalY = max(0.0, position.y);
    #ifdef USE_INSTANCING_COLOR
      vColor = instanceColor;
    #else
      vColor = vec3(1.0);
    #endif

    vec4 instOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    float phase = instOrigin.x * 0.43 + instOrigin.z * 0.31;
    float gust = sin(uTime * uSwayFreq + phase) + 0.35 * sin(uTime * (uSwayFreq * 1.85) + phase * 1.7);

    float bendFactor = vLocalY * vLocalY * uSwayAmp;
    vec3 localDisplaced = position;
    localDisplaced.x += gust * bendFactor;
    localDisplaced.z += gust * bendFactor * 0.42;

    vec4 wp = modelMatrix * instanceMatrix * vec4(localDisplaced, 1.0);
    vWorldPos = wp.xyz;
    mat3 normalMat = mat3(modelMatrix * instanceMatrix);
    vNormalWorld = normalize(normalMat * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const INSTANCED_SWAY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uBaseTint;
  uniform vec3 uPeriodTint;
  uniform vec3 uCoolShadow;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uWaterlineFade;
  varying vec3 vNormalWorld;
  varying vec3 vWorldPos;
  varying vec3 vColor;
  varying float vLocalY;

  void main() {
    vec3 N = normalize(vNormalWorld);
    vec3 keyDir = normalize(vec3(-0.35, 0.78, 0.52));
    float keyWrap = dot(N, keyDir) * 0.5 + 0.5;
    float skyBounce = N.y * 0.5 + 0.5;
    float shadeMix = clamp(keyWrap * 0.58 + skyBounce * 0.42, 0.0, 1.0);

    float toon = mix(0.68, 1.12, smoothstep(0.15, 0.88, shadeMix));
    vec3 lit = mix(
      uCoolShadow,
      uBaseTint * uPeriodTint * vColor * toon,
      smoothstep(0.05, 0.52, shadeMix) * 0.75 + 0.25
    );

    lit += uSunColor * smoothstep(0.68, 0.98, shadeMix) * 0.12;
    lit *= (0.9 + clamp(vLocalY * 0.05, 0.0, 0.16));

    if (uWaterlineFade > 0.5) {
      float wetBase = smoothstep(-0.04, 0.22, vWorldPos.y);
      lit = mix(uCoolShadow * 0.65, lit, 0.45 + 0.55 * wetBase);
    }

    float dist = length(cameraPosition - vWorldPos);
    float fogF = smoothstep(uFogNear, uFogFar, dist);
    vec3 col = mix(lit, uFogColor, fogF);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const DAWN_MIST_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DAWN_MIST_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uMistColor;
  uniform float uOpacity;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.53);
    return fract(p.x * p.y);
  }

  float noise2d(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float radial = 1.0 - smoothstep(0.28, 1.0, length(centered));
    float wispA = noise2d(vUv * vec2(4.2, 3.1) + vec2(uTime * 0.032, -uTime * 0.015));
    float wispB = noise2d(vUv * vec2(8.5, 6.2) + vec2(-uTime * 0.024, uTime * 0.018));
    float wisps = smoothstep(0.25, 0.85, wispA * 0.65 + wispB * 0.35);
    float alpha = radial * wisps * uOpacity;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(uMistColor, alpha);
  }
`;

const FIREFLY_VERTEX_SHADER = /* glsl */ `
  attribute float aPhase;
  attribute float aRadius;
  attribute float aSize;
  uniform float uTime;
  uniform float uNightFactor;
  varying float vGlow;

  void main() {
    float t = uTime * (0.55 + aRadius * 0.25) + aPhase;
    vec3 displaced = position;
    displaced.x += sin(t * 1.15) * (0.28 + aRadius * 0.42);
    displaced.y += sin(t * 0.85 + 1.3) * 0.22;
    displaced.z += cos(t * 0.95) * (0.24 + aRadius * 0.35);

    float pulse = 0.22 + 0.78 * pow(0.5 + 0.5 * sin(uTime * 1.85 + aPhase * 2.3), 2.2);
    vGlow = pulse * uNightFactor;

    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    float distScale = clamp(18.0 / max(1.2, -mvPos.z), 0.75, 4.2);
    gl_PointSize = aSize * distScale * (0.8 + 0.35 * pulse);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FIREFLY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  varying float vGlow;

  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float r = length(c);
    float halo = smoothstep(0.5, 0.0, r);
    float core = smoothstep(0.22, 0.0, r);
    float alpha = (halo * halo * 0.75 + core * 0.55) * vGlow;
    if (alpha < 0.01) discard;
    vec3 col = mix(uColor, vec3(0.98, 1.0, 0.86), core * 0.65);
    gl_FragColor = vec4(col, alpha);
  }
`;

function createFirefliesGeometry(count: number): THREE.BufferGeometry {
  const rand = createSeededRand(77412);
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const radii = new Float32Array(count);
  const sizes = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    const bucket = i % 5;
    let fx: number;
    let fy: number;
    let fz: number;

    if (bucket === 0 || bucket === 1) {
      fx = -(1.1 + rand() * 3.6);
      fy = 0.28 + rand() * 1.45;
      fz = -(2.4 + rand() * 6.0);
    } else if (bucket === 2) {
      fx = 1.35 + rand() * 3.4;
      fy = 0.3 + rand() * 1.4;
      fz = -(2.8 + rand() * 5.8);
    } else {
      const ang = -0.35 + rand() * 0.7;
      const pt = sampleShorePoint(ang, -0.05 + rand() * 0.14);
      fx = pt.x * 0.88;
      fy = 0.45 + rand() * 2.2;
      fz = Math.max(-22, pt.z * 0.86);
    }

    positions[i * 3] = fx;
    positions[i * 3 + 1] = fy;
    positions[i * 3 + 2] = fz;
    phases[i] = rand() * Math.PI * 2;
    radii[i] = rand();
    sizes[i] = 4.5 + rand() * 4.5;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geom.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1));
  geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  return geom;
}

/** Builds a gracefully arching tapered lakeside reed/grass blade with pivot at y = 0. */
function createReedBladeGeometry(): THREE.BufferGeometry {
  const segs = 5;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i += 1) {
    const t = i / segs;
    const y = t;
    const archX = Math.pow(t, 2.15) * 0.22;
    const halfW = 0.025 * (1 - t * 0.88);
    positions.push(archX - halfW, y, 0);
    positions.push(archX + halfW, y, 0);
    normals.push(0, 0.2, 1, 0, 0.2, 1);
  }

  for (let i = 0; i < segs; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

interface LilyPadSpec {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly rotY: number;
  readonly hasFlower: boolean;
}

const LILY_PADS: readonly LilyPadSpec[] = [
  { x: -0.94, z: -2.55, radius: 0.23, rotY: 0.45, hasFlower: true },
  { x: -0.66, z: -2.88, radius: 0.17, rotY: 2.05, hasFlower: false },
  { x: -1.2, z: -2.96, radius: 0.19, rotY: 3.25, hasFlower: false },
  { x: -0.82, z: -3.32, radius: 0.16, rotY: 4.85, hasFlower: true },
  { x: -1.35, z: -3.45, radius: 0.15, rotY: 1.15, hasFlower: false },
  { x: 1.48, z: -3.35, radius: 0.19, rotY: 2.35, hasFlower: false },
  { x: 1.72, z: -3.62, radius: 0.16, rotY: 5.1, hasFlower: true },
];

const LILY_FLOWER_PADS: readonly LilyPadSpec[] = LILY_PADS.filter((p) => p.hasFlower);
const LILY_OUTER_PETAL_COUNT = LILY_FLOWER_PADS.length * 7;
const LILY_INNER_PETAL_COUNT = LILY_FLOWER_PADS.length * 5;
const LILY_STAMEN_COUNT = LILY_FLOWER_PADS.length;

const _lilyParentMat = new THREE.Matrix4();
const _lilyLocalMat = new THREE.Matrix4();
const _lilyFinalMat = new THREE.Matrix4();
const _lilyPos = new THREE.Vector3();
const _lilyQuat = new THREE.Quaternion();
const _lilyScale = new THREE.Vector3();
const _lilyEuler = new THREE.Euler();
const _padFlatRot = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
const _petalTiltOuter = new THREE.Quaternion();
const _petalTiltInner = new THREE.Quaternion();
const _flowerLocalScale = new THREE.Vector3(0.92, 0.92, 0.92);
const _flowerOffset = new THREE.Vector3(0.015, 0.008, 0);
const _flowerOriginMat = new THREE.Matrix4().compose(
  _flowerOffset,
  new THREE.Quaternion(),
  _flowerLocalScale,
);
const _flowerWorldMat = new THREE.Matrix4();
const _outerPetalOffsets: readonly THREE.Matrix4[] = Array.from({ length: 7 }, (_, p) => {
  const a = (p / 7) * Math.PI * 2;
  const yaw = new THREE.Matrix4().makeRotationY(a);
  _petalTiltOuter.setFromEuler(new THREE.Euler(0.95, 0, 0));
  const local = new THREE.Matrix4().compose(
    new THREE.Vector3(0, 0.018, 0.032),
    _petalTiltOuter,
    new THREE.Vector3(0.52, 1.25, 0.24),
  );
  return yaw.multiply(local);
});
const _innerPetalOffsets: readonly THREE.Matrix4[] = Array.from({ length: 5 }, (_, p) => {
  const a = (p / 5) * Math.PI * 2 + 0.35;
  const yaw = new THREE.Matrix4().makeRotationY(a);
  _petalTiltInner.setFromEuler(new THREE.Euler(0.52, 0, 0));
  const local = new THREE.Matrix4().compose(
    new THREE.Vector3(0, 0.026, 0.018),
    _petalTiltInner,
    new THREE.Vector3(0.46, 1.1, 0.24),
  );
  return yaw.multiply(local);
});
const _stamenOffsetMat = new THREE.Matrix4().makeTranslation(0, 0.022, 0);

export interface LakeEnvironmentProps {
  readonly qualityTier: QualityTier;
}

/**
 * Layers 5 & 4 (Stage 5 Round 1 — Cozy Anime Hand-Painted Countryside Shore Sample):
 * - 3 atmospheric mountain bands melting softly into horizon mist.
 * - Far depth layer: 2 Canvas-painted irregular Vietnamese treeline ribbons fading into blue mist.
 * - Continuous undulating low earthen shoreline bank (`sampleShorePoint`) + overhanging shore grass
 *   + mossy river stones (0 floating bushes/trees).
 * - Round 1 sample visible on BOTH 390×844 portrait & 1917×949 desktop:
 *   - 1 Hero Bamboo Grove (`lũy tre`) on the left-center spit (jointed stalks + leaf-fan cards).
 *   - 1 Hero Broadleaf Lakeside Tree on the right-center bank (visible trunk/branches/roots + spherical-normal leaf cards).
 *   - Low tier switches cleanly to 100% billboard foliage with live 4-period lighting.
 * - Thinned varied foreground reeds & cattails + bobbing water lilies (`hoa súng`).
 */
export function LakeEnvironment({ qualityTier }: LakeEnvironmentProps) {
  const preset = QUALITY_PRESETS[qualityTier];
  const bambooCulmRef = React.useRef<THREE.InstancedMesh | null>(null);
  const shoreGrassRef = React.useRef<THREE.InstancedMesh | null>(null);
  const shoreRockRef = React.useRef<THREE.InstancedMesh | null>(null);
  const reedBladeRef = React.useRef<THREE.InstancedMesh | null>(null);
  const cattailStalkRef = React.useRef<THREE.InstancedMesh | null>(null);
  const cattailHeadRef = React.useRef<THREE.InstancedMesh | null>(null);
  const mistGroupRef = React.useRef<THREE.Group | null>(null);
  const firefliesRef = React.useRef<THREE.Points | null>(null);
  const lilyPadsRef = React.useRef<THREE.InstancedMesh | null>(null);
  const lilyOuterPetalsRef = React.useRef<THREE.InstancedMesh | null>(null);
  const lilyInnerPetalsRef = React.useRef<THREE.InstancedMesh | null>(null);
  const lilyStamensRef = React.useRef<THREE.InstancedMesh | null>(null);

  const fireflyGeom = React.useMemo(
    () => createFirefliesGeometry(preset.fireflyCount),
    [preset.fireflyCount],
  );

  React.useEffect(() => {
    return () => {
      fireflyGeom.dispose();
    };
  }, [fireflyGeom]);

  const instanceCounts = React.useMemo(() => {
    const stalks = Math.min(
      ROUND_ONE_SAMPLE_LAYOUT.bambooStalks.length,
      preset.bambooStalksPerGrove,
    );
    const rocks = ROUND_ONE_SAMPLE_LAYOUT.shoreRocks.length;
    const shoreGrass = preset.shoreGrassCount;
    const blades = preset.reedCount;
    const cattails = Math.max(5, Math.floor(preset.reedCount * 0.16));
    return { stalks, rocks, shoreGrass, blades, cattails };
  }, [preset.bambooStalksPerGrove, preset.reedCount, preset.shoreGrassCount]);

  // Core shared geometry + textures + shaders (created once on mount, disposed cleanly on unmount)
  const assets = React.useMemo(() => {
    const day = PALETTES.day;
    const gradientMap = createSoftToonGradientMap();
    const padTex = createLilyPadTexture();

    const broadleafTex = createBroadleafClusterTexture();
    const bambooLeafTex = createBambooLeafClusterTexture();
    const barkTex = createAnimeBarkTexture();
    const bambooCulmTex = createBambooCulmTexture();
    const farTreelineNearTex = createDistantTreelineTexture(4011, 'near');
    const farTreelineFarTex = createDistantTreelineTexture(8923, 'far');
    const lowBambooTex = createLowTierBambooBillboardTexture();
    const lowTreeTex = createLowTierBroadleafBillboardTexture();

    const mountainFarGeom = buildMountainRibbonGeometry(98, -0.5, 10.5, 27.5, 0.4);
    const mountainMidGeom = buildMountainRibbonGeometry(76, -0.5, 6.4, 18.2, 2.35);
    const mountainNearGeom = buildMountainRibbonGeometry(54, -0.5, 3.0, 10.4, 4.7);

    // 2 far Canvas-painted treeline bands tucked seamlessly behind the grassy bank at the foot of the mountains
    const farTreelineNearGeom = buildDistantTreelineRibbonGeometry(36, 40, 0.45, 7.6, 2.6);
    const farTreelineFarGeom = buildDistantTreelineRibbonGeometry(45, 50, 0.95, 9.2, 3.0);

    const shoreGeom = buildCurvedShoreBankGeometry();
    const shoreGrassGeom = createOverhangingShoreGrassGeometry();
    const shoreRockGeom = createRiverRockGeometry();
    const bambooCulmGeom = createJointedBambooCulmGeometry();
    const reedBladeGeom = createReedBladeGeometry();
    const cattailStalkGeom = new THREE.CylinderGeometry(0.011, 0.022, 1.0, 6);
    cattailStalkGeom.translate(0, 0.5, 0);
    const cattailHeadGeom = new THREE.CapsuleGeometry(0.025, 0.12, 4, 8);
    cattailHeadGeom.translate(0, 1.04, 0);
    const lilyPadGeom = new THREE.CircleGeometry(1.0, 22, 0.22, Math.PI * 1.88);
    const lilyOuterPetalGeom = new THREE.SphereGeometry(0.028, 7, 5);
    const lilyInnerPetalGeom = new THREE.SphereGeometry(0.022, 7, 5);
    const lilyStamenGeom = new THREE.SphereGeometry(0.015, 7, 5);

    // Hero Broadleaf Tree rooted solidly on the right-center earthen sample bank
    const treeAnchor = ROUND_ONE_SAMPLE_LAYOUT.broadleafTree;
    const treeBasePt = sampleShorePoint(treeAnchor.angle, treeAnchor.dNorm);
    const broadleafBuilt = buildBroadleafTreeWoodGeometry(
      treeBasePt.x,
      treeBasePt.y,
      treeBasePt.z,
      treeAnchor.angle,
      treeAnchor.dNorm,
      treeAnchor.yaw,
      treeAnchor.heightScale,
      treeAnchor.seed,
    );

    // Low-tier billboard planes (grounded cleanly with pivot at bottom edge `y = 0`)
    const lowBambooPlaneGeom = new THREE.PlaneGeometry(5.6, 6.2, 1, 4);
    lowBambooPlaneGeom.translate(0, 3.0, 0);
    const lowTreePlaneGeom = new THREE.PlaneGeometry(6.2, 6.2, 1, 4);
    lowTreePlaneGeom.translate(0, 3.0, 0);

    const bambooCenterPt = sampleShorePoint(
      ROUND_ONE_SAMPLE_LAYOUT.bambooGroveCenter.angle,
      ROUND_ONE_SAMPLE_LAYOUT.bambooGroveCenter.dNorm,
    );

    // Shaders
    const mountainFarMat = new THREE.ShaderMaterial({
      uniforms: {
        uBaseColor: { value: new THREE.Color(day.mountainFarBase) },
        uPeakColor: { value: new THREE.Color(day.mountainFarPeak) },
        uFogColor: { value: new THREE.Color(day.fogColor) },
        uMistStrength: { value: 0.78 },
      },
      vertexShader: MOUNTAIN_VERTEX_SHADER,
      fragmentShader: MOUNTAIN_FRAGMENT_SHADER,
    });
    const mountainMidMat = new THREE.ShaderMaterial({
      uniforms: {
        uBaseColor: { value: new THREE.Color(day.mountainMidBase) },
        uPeakColor: { value: new THREE.Color(day.mountainMidPeak) },
        uFogColor: { value: new THREE.Color(day.fogColor) },
        uMistStrength: { value: 0.62 },
      },
      vertexShader: MOUNTAIN_VERTEX_SHADER,
      fragmentShader: MOUNTAIN_FRAGMENT_SHADER,
    });
    const mountainNearMat = new THREE.ShaderMaterial({
      uniforms: {
        uBaseColor: { value: new THREE.Color(day.mountainNearBase) },
        uPeakColor: { value: new THREE.Color(day.mountainNearPeak) },
        uFogColor: { value: new THREE.Color(day.fogColor) },
        uMistStrength: { value: 0.45 },
      },
      vertexShader: MOUNTAIN_VERTEX_SHADER,
      fragmentShader: MOUNTAIN_FRAGMENT_SHADER,
    });

    const farTreelineNearMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uMap: { value: farTreelineNearTex },
        uTreeBaseColor: { value: new THREE.Color(day.farTreeNear) },
        uSunHighlight: { value: new THREE.Color(day.foliageSunHighlight) },
        uCoolShadow: { value: new THREE.Color(day.foliageCoolShadow) },
        uFogColor: { value: new THREE.Color(day.fogColor) },
        uHazeStrength: { value: 0.34 },
      },
      vertexShader: FAR_TREELINE_VERTEX_SHADER,
      fragmentShader: FAR_TREELINE_FRAGMENT_SHADER,
    });
    const farTreelineFarMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uMap: { value: farTreelineFarTex },
        uTreeBaseColor: { value: new THREE.Color(day.farTreeFar) },
        uSunHighlight: { value: new THREE.Color(day.foliageSunHighlight) },
        uCoolShadow: { value: new THREE.Color(day.mountainNearPeak) },
        uFogColor: { value: new THREE.Color(day.fogColor) },
        uHazeStrength: { value: 0.56 },
      },
      vertexShader: FAR_TREELINE_VERTEX_SHADER,
      fragmentShader: FAR_TREELINE_FRAGMENT_SHADER,
    });

    const shoreMat = new THREE.ShaderMaterial({
      uniforms: {
        uWetBankColor: { value: new THREE.Color(day.shoreWet) },
        uEarthBankColor: { value: new THREE.Color(day.shoreEarth) },
        uGrassSunColor: { value: new THREE.Color(day.shoreSun) },
        uGrassShadeColor: { value: new THREE.Color(day.shoreShade) },
        uCoolShadow: { value: new THREE.Color(day.foliageCoolShadow) },
        uSunDir: { value: new THREE.Vector3(...day.sunDir).normalize() },
        uFogColor: { value: new THREE.Color(day.fogColor) },
        uFogNear: { value: day.fogNear },
        uFogFar: { value: day.fogFar },
      },
      vertexShader: SHORE_VERTEX_SHADER,
      fragmentShader: SHORE_FRAGMENT_SHADER,
    });

    const shoreGrassMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uGrassSunColor: { value: new THREE.Color(day.foliageSunHighlight) },
        uGrassMidColor: { value: new THREE.Color(day.shoreSun) },
        uCoolShadow: { value: new THREE.Color(day.foliageCoolShadow) },
        uFogColor: { value: new THREE.Color(day.fogColor) },
        uFogNear: { value: day.fogNear },
        uFogFar: { value: day.fogFar },
      },
      vertexShader: SHORE_GRASS_VERTEX_SHADER,
      fragmentShader: SHORE_GRASS_FRAGMENT_SHADER,
    });

    const shoreRockMat = new THREE.ShaderMaterial({
      uniforms: {
        uRockLit: { value: new THREE.Color(day.rockLit) },
        uRockShade: { value: new THREE.Color(day.rockShade) },
        uMossColor: { value: new THREE.Color(day.shoreSun) },
        uSunDir: { value: new THREE.Vector3(...day.sunDir).normalize() },
        uFogColor: { value: new THREE.Color(day.fogColor) },
        uFogNear: { value: day.fogNear },
        uFogFar: { value: day.fogFar },
      },
      vertexShader: SHORE_ROCK_VERTEX_SHADER,
      fragmentShader: SHORE_ROCK_FRAGMENT_SHADER,
    });

    const broadleafWoodMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSwayAmp: { value: 0 },
        uSwayFreq: { value: 1.0 },
        uBarkMap: { value: barkTex },
        uWoodSun: { value: new THREE.Color(day.woodBarkSun) },
        uWoodShade: { value: new THREE.Color(day.woodBarkShade) },
        uCoolShadow: { value: new THREE.Color(day.foliageCoolShadow) },
        uSunDir: { value: new THREE.Vector3(...day.sunDir).normalize() },
        uFogColor: { value: new THREE.Color(day.fogColor) },
        uFogNear: { value: day.fogNear },
        uFogFar: { value: day.fogFar },
      },
      vertexShader: WOOD_VERTEX_SHADER,
      fragmentShader: WOOD_FRAGMENT_SHADER,
    });

    const bambooCulmMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSwayAmp: { value: 0.022 },
        uSwayFreq: { value: 1.18 },
        uBarkMap: { value: bambooCulmTex },
        uWoodSun: { value: new THREE.Color(day.foliageSunHighlight) },
        uWoodShade: { value: new THREE.Color(day.shoreShade) },
        uCoolShadow: { value: new THREE.Color(day.foliageCoolShadow) },
        uSunDir: { value: new THREE.Vector3(...day.sunDir).normalize() },
        uFogColor: { value: new THREE.Color(day.fogColor) },
        uFogNear: { value: day.fogNear },
        uFogFar: { value: day.fogFar },
      },
      vertexShader: WOOD_VERTEX_SHADER,
      fragmentShader: WOOD_FRAGMENT_SHADER,
    });

    const makeLeafCardMat = (
      leafMap: THREE.Texture,
      swayAmp: number,
      swayFreq: number,
      warmLift: number,
    ) =>
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: {
          uLeafMap: { value: leafMap },
          uTime: { value: 0 },
          uSwayAmp: { value: swayAmp },
          uSwayFreq: { value: swayFreq },
          uSunHighlight: { value: new THREE.Color(day.foliageSunHighlight) },
          uMidColor: { value: new THREE.Color(day.foliageMid) },
          uCoolShadow: { value: new THREE.Color(day.foliageCoolShadow) },
          uSunColor: { value: new THREE.Color(day.sunColor) },
          uSunDir: { value: new THREE.Vector3(...day.sunDir).normalize() },
          uFogColor: { value: new THREE.Color(day.fogColor) },
          uFogNear: { value: day.fogNear },
          uFogFar: { value: day.fogFar },
          uWarmLift: { value: warmLift },
        },
        vertexShader: LEAF_CARD_VERTEX_SHADER,
        fragmentShader: LEAF_CARD_FRAGMENT_SHADER,
      });

    const broadleafLeafMat = makeLeafCardMat(broadleafTex, 0.055, 1.05, 0.88);
    const bambooLeafMat = makeLeafCardMat(bambooLeafTex, 0.095, 1.32, 0.56);

    const makeLowBillboardMat = (tex: THREE.Texture, swayAmp: number) =>
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: {
          uMap: { value: tex },
          uTime: { value: 0 },
          uSwayAmp: { value: swayAmp },
          uSunHighlight: { value: new THREE.Color(day.foliageSunHighlight) },
          uMidColor: { value: new THREE.Color(day.foliageMid) },
          uCoolShadow: { value: new THREE.Color(day.foliageCoolShadow) },
          uWoodSun: { value: new THREE.Color(day.woodBarkSun) },
          uWoodShade: { value: new THREE.Color(day.woodBarkShade) },
          uFogColor: { value: new THREE.Color(day.fogColor) },
          uFogNear: { value: day.fogNear },
          uFogFar: { value: day.fogFar },
        },
        vertexShader: LOW_BILLBOARD_VERTEX_SHADER,
        fragmentShader: LOW_BILLBOARD_FRAGMENT_SHADER,
      });

    const lowBillboardBambooMat = makeLowBillboardMat(lowBambooTex, 0.14);
    const lowBillboardTreeMat = makeLowBillboardMat(lowTreeTex, 0.06);

    const makeSwayMat = (
      tint: string,
      swayAmp: number,
      swayFreq: number,
      doubleSided = false,
      waterlineFade = false,
    ) =>
      new THREE.ShaderMaterial({
        side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
        uniforms: {
          uTime: { value: 0 },
          uSwayAmp: { value: swayAmp },
          uSwayFreq: { value: swayFreq },
          uBaseTint: { value: new THREE.Color(tint) },
          uPeriodTint: { value: new THREE.Color(day.foliageTint) },
          uCoolShadow: { value: new THREE.Color(day.foliageCoolShadow) },
          uSunColor: { value: new THREE.Color(day.sunColor) },
          uFogColor: { value: new THREE.Color(day.fogColor) },
          uFogNear: { value: day.fogNear },
          uFogFar: { value: day.fogFar },
          uWaterlineFade: { value: waterlineFade ? 1.0 : 0.0 },
        },
        vertexShader: INSTANCED_SWAY_VERTEX_SHADER,
        fragmentShader: INSTANCED_SWAY_FRAGMENT_SHADER,
      });

    const reedBladeMat = makeSwayMat('#FFFFFF', 0.062, 1.8, true, true);
    const cattailStalkMat = makeSwayMat('#5F9247', 0.045, 1.62, false, true);
    const cattailHeadMat = makeSwayMat('#9E6D40', 0.045, 1.62);

    const mistMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uMistColor: { value: new THREE.Color(PALETTES.dawn.fogColor) },
        uOpacity: { value: 0 },
      },
      vertexShader: DAWN_MIST_VERTEX_SHADER,
      fragmentShader: DAWN_MIST_FRAGMENT_SHADER,
    });

    const fireflyMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(day.fireflyColor) },
        uNightFactor: { value: 0 },
      },
      vertexShader: FIREFLY_VERTEX_SHADER,
      fragmentShader: FIREFLY_FRAGMENT_SHADER,
    });

    const lilyPadMat = new THREE.MeshToonMaterial({
      map: padTex,
      color: '#EAF7DE',
      gradientMap,
      side: THREE.DoubleSide,
    });
    const lilyOuterMat = new THREE.MeshToonMaterial({ color: '#F39DB5', gradientMap });
    const lilyInnerMat = new THREE.MeshToonMaterial({ color: '#FDE0E8', gradientMap });
    const lilyStamenMat = new THREE.MeshToonMaterial({ color: '#F7CE5B', gradientMap });

    const envMats: EnvironmentAtmosphereMats = {
      mountainFarMat,
      mountainMidMat,
      mountainNearMat,
      farTreelineNearMat,
      farTreelineFarMat,
      shoreMat,
      shoreGrassMat,
      shoreRockMat,
      bambooCulmMat,
      bambooLeafMat,
      broadleafWoodMat,
      broadleafLeafMat,
      lowBillboardBambooMat,
      lowBillboardTreeMat,
      reedBladeMat,
      cattailStalkMat,
      cattailHeadMat,
      mistMat,
      fireflyMat,
    };

    return {
      gradientMap,
      padTex,
      broadleafTex,
      bambooLeafTex,
      barkTex,
      bambooCulmTex,
      farTreelineNearTex,
      farTreelineFarTex,
      lowBambooTex,
      lowTreeTex,
      mountainFarGeom,
      mountainMidGeom,
      mountainNearGeom,
      farTreelineNearGeom,
      farTreelineFarGeom,
      shoreGeom,
      shoreGrassGeom,
      shoreRockGeom,
      bambooCulmGeom,
      broadleafWoodGeom: broadleafBuilt.woodGeometry,
      broadleafSubCrowns: broadleafBuilt.subCrowns,
      lowBambooPlaneGeom,
      lowTreePlaneGeom,
      bambooCenterPt,
      treeBasePt,
      reedBladeGeom,
      cattailStalkGeom,
      cattailHeadGeom,
      lilyPadGeom,
      lilyOuterPetalGeom,
      lilyInnerPetalGeom,
      lilyStamenGeom,
      mountainFarMat,
      mountainMidMat,
      mountainNearMat,
      farTreelineNearMat,
      farTreelineFarMat,
      shoreMat,
      shoreGrassMat,
      shoreRockMat,
      bambooCulmMat,
      bambooLeafMat,
      broadleafWoodMat,
      broadleafLeafMat,
      lowBillboardBambooMat,
      lowBillboardTreeMat,
      reedBladeMat,
      cattailStalkMat,
      cattailHeadMat,
      mistMat,
      fireflyMat,
      envMats,
      lilyPadMat,
      lilyOuterMat,
      lilyInnerMat,
      lilyStamenMat,
    };
  }, []);

  React.useEffect(() => {
    return () => {
      assets.gradientMap.dispose();
      assets.padTex.dispose();
      assets.broadleafTex.dispose();
      assets.bambooLeafTex.dispose();
      assets.barkTex.dispose();
      assets.bambooCulmTex.dispose();
      assets.farTreelineNearTex.dispose();
      assets.farTreelineFarTex.dispose();
      assets.lowBambooTex.dispose();
      assets.lowTreeTex.dispose();
      assets.mountainFarGeom.dispose();
      assets.mountainMidGeom.dispose();
      assets.mountainNearGeom.dispose();
      assets.farTreelineNearGeom.dispose();
      assets.farTreelineFarGeom.dispose();
      assets.shoreGeom.dispose();
      assets.shoreGrassGeom.dispose();
      assets.shoreRockGeom.dispose();
      assets.bambooCulmGeom.dispose();
      assets.broadleafWoodGeom.dispose();
      assets.lowBambooPlaneGeom.dispose();
      assets.lowTreePlaneGeom.dispose();
      assets.reedBladeGeom.dispose();
      assets.cattailStalkGeom.dispose();
      assets.cattailHeadGeom.dispose();
      assets.lilyPadGeom.dispose();
      assets.lilyOuterPetalGeom.dispose();
      assets.lilyInnerPetalGeom.dispose();
      assets.lilyStamenGeom.dispose();
      assets.mountainFarMat.dispose();
      assets.mountainMidMat.dispose();
      assets.mountainNearMat.dispose();
      assets.farTreelineNearMat.dispose();
      assets.farTreelineFarMat.dispose();
      assets.shoreMat.dispose();
      assets.shoreGrassMat.dispose();
      assets.shoreRockMat.dispose();
      assets.bambooCulmMat.dispose();
      assets.bambooLeafMat.dispose();
      assets.broadleafWoodMat.dispose();
      assets.broadleafLeafMat.dispose();
      assets.lowBillboardBambooMat.dispose();
      assets.lowBillboardTreeMat.dispose();
      assets.reedBladeMat.dispose();
      assets.cattailStalkMat.dispose();
      assets.cattailHeadMat.dispose();
      assets.mistMat.dispose();
      assets.fireflyMat.dispose();
      assets.lilyPadMat.dispose();
      assets.lilyOuterMat.dispose();
      assets.lilyInnerMat.dispose();
      assets.lilyStamenMat.dispose();
    };
  }, [assets]);

  // Tier-dependent InstancedBufferGeometries for leaf-card canopies (only created on Medium/High)
  const leafCardGeoms = React.useMemo(() => {
    if (preset.foliageBillboardOnly) {
      return null;
    }

    const broadleafAttrs = buildBroadleafCardAttributes(
      assets.broadleafSubCrowns,
      preset.leafCardDensity,
      60321,
    );
    const broadleafCards = createInstancedLeafCardGeometry(
      broadleafAttrs.centers,
      broadleafAttrs.canopyNormals,
      broadleafAttrs.params,
    );

    const activeStalks = ROUND_ONE_SAMPLE_LAYOUT.bambooStalks
      .slice(0, instanceCounts.stalks)
      .map((st) => {
        const pt = sampleShorePoint(st.angle, st.dNorm);
        return {
          baseX: pt.x,
          baseY: pt.y - 0.05,
          baseZ: pt.z,
          height: st.height,
          leanAngle: st.leanAngle,
          yaw: st.yaw,
        };
      });

    const bambooAttrs = buildBambooCardAttributes(
      activeStalks,
      assets.bambooCenterPt.x,
      assets.bambooCenterPt.y + 3.1,
      assets.bambooCenterPt.z,
      preset.leafCardDensity,
      80517,
    );
    const bambooCards = createInstancedLeafCardGeometry(
      bambooAttrs.centers,
      bambooAttrs.canopyNormals,
      bambooAttrs.params,
    );

    return { broadleafCards, bambooCards };
  }, [
    preset.foliageBillboardOnly,
    preset.leafCardDensity,
    assets.broadleafSubCrowns,
    assets.bambooCenterPt,
    instanceCounts.stalks,
  ]);

  React.useEffect(() => {
    return () => {
      leafCardGeoms?.broadleafCards.dispose();
      leafCardGeoms?.bambooCards.dispose();
    };
  }, [leafCardGeoms]);

  // Populate InstancedMeshes deterministically whenever quality tier changes
  React.useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const rand = createSeededRand(90210);

    // 1. Sample Bamboo Culms (Medium/High — Low uses billboard only)
    const culmMesh = bambooCulmRef.current;
    if (culmMesh && !preset.foliageBillboardOnly) {
      for (let i = 0; i < instanceCounts.stalks; i += 1) {
        const st = ROUND_ONE_SAMPLE_LAYOUT.bambooStalks[i];
        if (!st) {
          continue;
        }
        const pt = sampleShorePoint(st.angle, st.dNorm);
        dummy.position.set(pt.x, pt.y - 0.06, pt.z);
        dummy.rotation.set(0, st.yaw, st.leanAngle);
        dummy.scale.set(st.radiusScale, st.height, st.radiusScale);
        dummy.updateMatrix();
        culmMesh.setMatrixAt(i, dummy.matrix);
      }
      culmMesh.instanceMatrix.needsUpdate = true;
    }

    // 2. Overhanging Shoreline Grass (`cỏ rủ xuống nước`) clustered organically along the bank lip
    // Leaves natural clearings around stones & roots so the exposed damp earthen cut reads clearly!
    const grassMesh = shoreGrassRef.current;
    if (grassMesh) {
      const grassColors = ['#9BC868', '#83B85B', '#6FA653', '#A7D272'];
      const [minAng, maxAng] = ROUND_ONE_SAMPLE_LAYOUT.sampleGrassAngles;
      for (let i = 0; i < instanceCounts.shoreGrass; i += 1) {
        const frac = i / Math.max(1, instanceCounts.shoreGrass - 1);
        // Organic non-uniform clustering using smooth sine bunching (avoids uniform fence spacing)
        const baseAngle = minAng + (maxAng - minAng) * frac;
        const clumpWarp = Math.sin(frac * Math.PI * 11) * 0.018 + (rand() - 0.5) * 0.028;
        const angle = baseAngle + clumpWarp;
        const dNorm = 0.014 + rand() * 0.044;
        const pt = sampleShorePoint(angle, dNorm);

        const faceLakeYaw = Math.atan2(-pt.x, 1.5 - pt.z) + (rand() - 0.5) * 0.65;
        dummy.position.set(pt.x, pt.y - 0.03, pt.z);
        dummy.rotation.set(0, faceLakeYaw, (rand() - 0.5) * 0.16);
        const s = 0.58 + rand() * 0.62;
        dummy.scale.set(s, s * (0.78 + rand() * 0.42), s * (0.85 + rand() * 0.38));
        dummy.updateMatrix();
        grassMesh.setMatrixAt(i, dummy.matrix);
        color.set(grassColors[Math.floor(rand() * grassColors.length)] ?? '#83B85B');
        grassMesh.setColorAt(i, color);
      }
      grassMesh.instanceMatrix.needsUpdate = true;
      if (grassMesh.instanceColor) {
        grassMesh.instanceColor.needsUpdate = true;
      }
    }

    // 3. Mossy Lakeside River Stones embedded firmly in the damp bank edge
    const rockMesh = shoreRockRef.current;
    if (rockMesh) {
      for (let i = 0; i < instanceCounts.rocks; i += 1) {
        const rk = ROUND_ONE_SAMPLE_LAYOUT.shoreRocks[i];
        if (!rk) {
          continue;
        }
        const pt = sampleShorePoint(rk.angle, rk.dNorm);
        dummy.position.set(pt.x, pt.y - 0.04, pt.z);
        dummy.rotation.set((rand() - 0.5) * 0.18, rk.rotY, (rand() - 0.5) * 0.18);
        dummy.scale.set(rk.scaleX, rk.scaleY, rk.scaleZ);
        dummy.updateMatrix();
        rockMesh.setMatrixAt(i, dummy.matrix);
      }
      rockMesh.instanceMatrix.needsUpdate = true;
    }

    // 4. Thinned Foreground Reeds (~1/3 sparser than before, clustered organically with varied heights & leans)
    const bladeMesh = reedBladeRef.current;
    const stalkMesh = cattailStalkRef.current;
    const headMesh = cattailHeadRef.current;
    if (bladeMesh && stalkMesh && headMesh) {
      const reedPalette = ['#5D9245', '#73A64E', '#487B3E', '#84B055', '#689C4B'];
      const leftClumps: readonly { cx: number; cz: number }[] = [
        { cx: -1.68, cz: -2.85 },
        { cx: -2.25, cz: -3.9 },
        { cx: -1.32, cz: -4.45 },
      ];
      const rightClumps: readonly { cx: number; cz: number }[] = [
        { cx: 1.98, cz: -2.95 },
        { cx: 2.48, cz: -4.05 },
      ];

      for (let i = 0; i < instanceCounts.blades; i += 1) {
        const isLeft = i < instanceCounts.blades * 0.58;
        const clumps = isLeft ? leftClumps : rightClumps;
        const clump = clumps[i % clumps.length] ?? { cx: isLeft ? -1.8 : 2.1, cz: -3.4 };
        const rx = clump.cx + (rand() - 0.5) * 0.85;
        const rz = clump.cz + (rand() - 0.5) * 0.95;

        // Wide organic height mix: short young lakeside shoots -> medium arching -> occasional tall spears
        const hRoll = rand();
        const h =
          hRoll < 0.35
            ? 0.42 + rand() * 0.35
            : hRoll < 0.78
              ? 0.78 + rand() * 0.48
              : 1.24 + rand() * 0.44;
        const yaw = isLeft ? -0.5 + (rand() - 0.5) * 1.45 : Math.PI + 0.5 + (rand() - 0.5) * 1.45;
        const leanX = (rand() - 0.5) * 0.34;
        const leanZ = (isLeft ? 0.08 : -0.08) + (rand() - 0.5) * 0.32;

        dummy.position.set(rx, -0.08, rz);
        dummy.rotation.set(leanX, yaw, leanZ);
        dummy.scale.set(0.85 + rand() * 0.55, h, 1.0);
        dummy.updateMatrix();
        bladeMesh.setMatrixAt(i, dummy.matrix);
        color.set(reedPalette[Math.floor(rand() * reedPalette.length)] ?? '#5D9245');
        bladeMesh.setColorAt(i, color);
      }
      bladeMesh.instanceMatrix.needsUpdate = true;
      if (bladeMesh.instanceColor) {
        bladeMesh.instanceColor.needsUpdate = true;
      }

      for (let i = 0; i < instanceCounts.cattails; i += 1) {
        const isLeft = i < instanceCounts.cattails * 0.6;
        const clumps = isLeft ? leftClumps : rightClumps;
        const clump = clumps[i % clumps.length] ?? { cx: isLeft ? -1.85 : 2.15, cz: -3.4 };
        const cx = clump.cx + (rand() - 0.5) * 0.55;
        const cz = clump.cz + (rand() - 0.5) * 0.65;
        const ch = 0.88 + rand() * 0.62;
        const leanZ = (isLeft ? -0.09 : 0.09) + (rand() - 0.5) * 0.16;

        dummy.position.set(cx, -0.08, cz);
        dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, leanZ);
        dummy.scale.set(1, ch, 1);
        dummy.updateMatrix();
        stalkMesh.setMatrixAt(i, dummy.matrix);
        headMesh.setMatrixAt(i, dummy.matrix);
      }
      stalkMesh.instanceMatrix.needsUpdate = true;
      headMesh.instanceMatrix.needsUpdate = true;
    }
  }, [instanceCounts, preset.foliageBillboardOnly]);

  useFrame(() => {
    const runtime = useFishingStore.getState().runtime;
    const t = runtime.totalElapsedS;
    const atm = runtime.atmosphere;

    syncEnvironmentAtmosphereUniforms(assets.envMats, atm, t);

    if (mistGroupRef.current) {
      mistGroupRef.current.visible = atm.dawnMistOpacity > 0.01;
    }
    if (firefliesRef.current) {
      firefliesRef.current.visible = atm.nightFactor > 0.04;
    }

    // Sync instanced floating water lilies & flowers gently to the wave field
    const padMesh = lilyPadsRef.current;
    const outerMesh = lilyOuterPetalsRef.current;
    const innerMesh = lilyInnerPetalsRef.current;
    const stamenMesh = lilyStamensRef.current;

    if (padMesh) {
      let outerIdx = 0;
      let innerIdx = 0;
      let stamenIdx = 0;

      for (let i = 0; i < LILY_PADS.length; i += 1) {
        const spec = LILY_PADS[i];
        if (!spec) {
          continue;
        }
        const waveY = sampleWaterWaveHeight(spec.x, spec.z, t);
        const tilt = sampleWaterWaveTilt(spec.x, spec.z, t);
        _lilyPos.set(spec.x, 0.032 + waveY * 0.45, spec.z);
        _lilyEuler.set(tilt.tiltX * 0.28, spec.rotY, tilt.tiltZ * 0.28);
        _lilyQuat.setFromEuler(_lilyEuler);
        _lilyScale.set(1, 1, 1);
        _lilyParentMat.compose(_lilyPos, _lilyQuat, _lilyScale);

        _lilyScale.set(spec.radius, spec.radius, 1);
        _lilyLocalMat.compose(_lilyPos.set(0, 0, 0), _padFlatRot, _lilyScale);
        _lilyFinalMat.multiplyMatrices(_lilyParentMat, _lilyLocalMat);
        padMesh.setMatrixAt(i, _lilyFinalMat);

        if (spec.hasFlower && outerMesh && innerMesh && stamenMesh) {
          _flowerWorldMat.multiplyMatrices(_lilyParentMat, _flowerOriginMat);

          for (let p = 0; p < _outerPetalOffsets.length; p += 1) {
            _lilyFinalMat.multiplyMatrices(_flowerWorldMat, _outerPetalOffsets[p]!);
            outerMesh.setMatrixAt(outerIdx, _lilyFinalMat);
            outerIdx += 1;
          }
          for (let p = 0; p < _innerPetalOffsets.length; p += 1) {
            _lilyFinalMat.multiplyMatrices(_flowerWorldMat, _innerPetalOffsets[p]!);
            innerMesh.setMatrixAt(innerIdx, _lilyFinalMat);
            innerIdx += 1;
          }
          _lilyFinalMat.multiplyMatrices(_flowerWorldMat, _stamenOffsetMat);
          stamenMesh.setMatrixAt(stamenIdx, _lilyFinalMat);
          stamenIdx += 1;
        }
      }

      padMesh.instanceMatrix.needsUpdate = true;
      if (outerMesh) {
        outerMesh.instanceMatrix.needsUpdate = true;
      }
      if (innerMesh) {
        innerMesh.instanceMatrix.needsUpdate = true;
      }
      if (stamenMesh) {
        stamenMesh.instanceMatrix.needsUpdate = true;
      }
    }
  });

  // Face Low-tier billboard planes toward camera `(0, 1.2, 0)`
  const lowBambooYaw = Math.atan2(-assets.bambooCenterPt.x, -assets.bambooCenterPt.z);
  const lowTreeYaw = Math.atan2(-assets.treeBasePt.x, -assets.treeBasePt.z);

  return (
    <group name="layers-4-5-environment">
      {/* Layer 5: 3 Atmospheric Mountain Ranges melting softly into horizon fog */}
      <mesh geometry={assets.mountainFarGeom} material={assets.mountainFarMat} />
      <mesh geometry={assets.mountainMidGeom} material={assets.mountainMidMat} />
      <mesh geometry={assets.mountainNearGeom} material={assets.mountainNearMat} />

      {/* Depth Layer 1 (Far, Foot of Mountains): 2 Canvas-Painted Irregular Treeline Billboards */}
      <mesh
        geometry={assets.farTreelineFarGeom}
        material={assets.farTreelineFarMat}
        renderOrder={1}
      />
      <mesh
        geometry={assets.farTreelineNearGeom}
        material={assets.farTreelineNearMat}
        renderOrder={2}
      />

      {/* Layer 4a: Undulating Low Earthen Shoreline Bank + Overhanging Grass + Mossy Stones */}
      <mesh geometry={assets.shoreGeom} material={assets.shoreMat} receiveShadow={preset.shadows} />
      <instancedMesh
        ref={shoreGrassRef}
        args={[assets.shoreGrassGeom, assets.shoreGrassMat, instanceCounts.shoreGrass]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={shoreRockRef}
        args={[assets.shoreRockGeom, assets.shoreRockMat, instanceCounts.rocks]}
        frustumCulled={false}
      />

      {/* Depth Layers 2 & 3: Round 1 Sample Hero Bamboo Grove & Hero Broadleaf Tree */}
      {preset.foliageBillboardOnly ? (
        <>
          {/* Low tier: 100% billboard foliage with dynamic 4-period lighting */}
          <mesh
            position={[
              assets.bambooCenterPt.x,
              assets.bambooCenterPt.y - 0.12,
              assets.bambooCenterPt.z,
            ]}
            rotation={[0, lowBambooYaw, 0]}
            geometry={assets.lowBambooPlaneGeom}
            material={assets.lowBillboardBambooMat}
          />
          <mesh
            position={[assets.treeBasePt.x, assets.treeBasePt.y - 0.15, assets.treeBasePt.z]}
            rotation={[0, lowTreeYaw, 0]}
            geometry={assets.lowTreePlaneGeom}
            material={assets.lowBillboardTreeMat}
          />
        </>
      ) : (
        <>
          {/* Medium & High: Real jointed bamboo culms + bamboo leaf-fan cards */}
          <instancedMesh
            ref={bambooCulmRef}
            args={[assets.bambooCulmGeom, assets.bambooCulmMat, instanceCounts.stalks]}
            frustumCulled={false}
          />
          {leafCardGeoms ? (
            <mesh
              geometry={leafCardGeoms.bambooCards}
              material={assets.bambooLeafMat}
              frustumCulled={false}
            />
          ) : null}

          {/* Medium & High: Broadleaf tree wood (trunk, V-branches, exposed shoreline roots) + spherical-normal leaf cards */}
          <mesh
            geometry={assets.broadleafWoodGeom}
            material={assets.broadleafWoodMat}
            castShadow={preset.shadows}
          />
          {leafCardGeoms ? (
            <mesh
              geometry={leafCardGeoms.broadleafCards}
              material={assets.broadleafLeafMat}
              frustumCulled={false}
            />
          ) : null}
        </>
      )}

      {/* Layer 4c: Thinned Varied Foreground Reeds & Cattails */}
      <instancedMesh
        ref={reedBladeRef}
        args={[assets.reedBladeGeom, assets.reedBladeMat, instanceCounts.blades]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={cattailStalkRef}
        args={[assets.cattailStalkGeom, assets.cattailStalkMat, instanceCounts.cattails]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={cattailHeadRef}
        args={[assets.cattailHeadGeom, assets.cattailHeadMat, instanceCounts.cattails]}
        frustumCulled={false}
      />

      {/* Dawn Low-Lying Mist Ribbon Drifting Gently Over Lake Surface */}
      <group ref={mistGroupRef} visible={false}>
        <mesh position={[0, 0.24, -13]} rotation={[-Math.PI / 2, 0, 0]} material={assets.mistMat}>
          <planeGeometry args={[30, 18]} />
        </mesh>
        <mesh position={[0, 0.62, -21]} rotation={[-Math.PI / 2, 0, 0]} material={assets.mistMat}>
          <planeGeometry args={[40, 16]} />
        </mesh>
      </group>

      {/* Night Bioluminescent Fireflies (#E6FF8F, 20 / 40 / 60 per quality tier) */}
      <points
        ref={firefliesRef}
        geometry={fireflyGeom}
        material={assets.fireflyMat}
        visible={false}
        frustumCulled={false}
      />

      {/* Layer 4d: Instanced Foreground Water Lilies (`hoa súng`) floating on lake waves */}
      <instancedMesh
        ref={lilyPadsRef}
        args={[assets.lilyPadGeom, assets.lilyPadMat, LILY_PADS.length]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={lilyOuterPetalsRef}
        args={[assets.lilyOuterPetalGeom, assets.lilyOuterMat, LILY_OUTER_PETAL_COUNT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={lilyInnerPetalsRef}
        args={[assets.lilyInnerPetalGeom, assets.lilyInnerMat, LILY_INNER_PETAL_COUNT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={lilyStamensRef}
        args={[assets.lilyStamenGeom, assets.lilyStamenMat, LILY_STAMEN_COUNT]}
        frustumCulled={false}
      />
    </group>
  );
}
