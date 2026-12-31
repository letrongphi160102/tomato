'use client';

import * as React from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

import { PALETTES } from '@/games/mini-fishing/config/palettes';
import { QUALITY_PRESETS, type QualityTier } from '@/games/mini-fishing/config/quality';
import { createBakedDayReflectionTexture } from '@/games/mini-fishing/scene/procedural/rodTextures';
import {
  renderPlanarWaterReflection,
  updateWaterSurfaceUniforms,
} from '@/games/mini-fishing/scene/procedural/sceneHelpers';
import { useFishingStore, WATER_RIPPLE_SLOTS } from '@/games/mini-fishing/store/fishingStore';

const WATER_VERTEX_SHADER = /* glsl */ `
  uniform mat4 uReflectionVP;
  varying vec3 vWorldPos;
  varying vec4 vReflClipPos;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vReflClipPos = uReflectionVP * wp;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uSkyColor;
  uniform vec3 uSkyHorizonColor;
  uniform vec3 uSkyTopColor;
  uniform vec3 uShoreTintColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uNightFactor;
  uniform float uBobberGlow;
  uniform vec3 uFloatPos;
  uniform float uFloatInWater;
  uniform float uReflectionMode; // 0 = low (gradient), 1 = medium (baked), 2 = high (planar FBO)
  uniform sampler2D uBakedReflMap;
  uniform sampler2D uPlanarMap;
  uniform vec4 uRipples[6]; // (x, z, startTime, strength)

  varying vec3 vWorldPos;
  varying vec4 vReflClipPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.53);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  // MUST stay identical to computeShorelineWobble() in core/shorelineCurve.ts
  float shoreWobble(float ang) {
    return 0.055 * sin(ang * 3.0 + 1.45)
      + 0.042 * cos(ang * 5.0 - 0.55)
      + 0.022 * sin(ang * 8.0 + 0.35);
  }

  void main() {
    vec3 viewVec = cameraPosition - vWorldPos;
    float dist = length(viewVec);
    vec3 V = viewVec / max(dist, 0.0001);

    // Multi-scale irrational-ratio counter-drifting ripples (zero visible tiling, AV-20)
    vec2 uvA = vWorldPos.xz * 0.53 + vec2(uTime * 0.13, uTime * 0.085);
    vec2 uvB = vWorldPos.xz * 0.89 + vec2(-uTime * 0.105, uTime * 0.125);
    vec2 uvC = vWorldPos.xz * 1.73 + vec2(uTime * 0.19, -uTime * 0.16);
    float nA = valueNoise(uvA);
    float nB = valueNoise(uvB);
    float nC = valueNoise(uvC);

    float waveField = nA * 0.45 + nB * 0.35 + nC * 0.2;
    vec2 waveGrad = vec2((nA - 0.5) * 0.14 + (nC - 0.5) * 0.055, (nB - 0.5) * 0.14 - (nC - 0.5) * 0.055);

    // Expand concentric dynamic ripples around splashdown, bob & retrieve (AV-21)
    float dynamicRippleGlow = 0.0;
    for (int i = 0; i < 6; i++) {
      vec4 rip = uRipples[i];
      float age = uTime - rip.z;
      if (rip.w > 0.01 && age >= 0.0 && age < 3.4) {
        vec2 delta = vWorldPos.xz - rip.xy;
        float rDist = length(delta);
        float radius = age * 0.85;
        float band = exp(-pow((rDist - radius) * 5.2, 2.0));
        float wave = cos((rDist - radius) * 26.0) * band;
        float fade = (1.0 - age / 3.4) * (1.0 - age / 3.4) * rip.w;
        vec2 dir = delta / max(rDist, 0.001);
        waveGrad += dir * wave * fade * 0.16;
        dynamicRippleGlow += max(0.0, wave) * fade * 0.38;
      }
    }

    vec3 N = normalize(vec3(waveGrad.x, 1.0, waveGrad.y));
    float ndv = max(dot(N, V), 0.0);
    float fresnel = clamp(pow(1.0 - ndv, 2.7) * 0.88 + 0.06, 0.0, 0.92);

    // Natural shallow-to-deep lake depth gradient (adapts smoothly across all 4 periods)
    float radialLake = length(vec2(vWorldPos.x * 1.12, vWorldPos.z + 5.0));
    float depthT = smoothstep(2.4, 15.5, radialLake);
    vec3 waterBody = mix(uShallowColor, uDeepColor, clamp(depthT * 0.78 + (1.0 - fresnel) * 0.22, 0.0, 1.0));

    // 3-tier reflection lookup (AV-22):
    // - High (2): real-time softened 5-tap planar FBO reflection with near-camera calm attenuation
    // - Medium (1): pre-baked panorama structure dynamically harmonized to active 4-period sky & shore
    // - Low (0): smooth sky Fresnel gradient + gentle shimmer
    vec3 reflColor = mix(uShallowColor, uSkyColor, smoothstep(0.0, 0.65, fresnel));
    if (uReflectionMode > 1.5) {
      vec2 reflUv = (vReflClipPos.xy / max(vReflClipPos.w, 0.0001)) * 0.5 + 0.5;
      // Attenuate reflection UV wobble near camera so foreground reed stems reflect smoothly instead of squiggling
      float nearCalm = mix(0.24, 1.0, smoothstep(2.0, 10.5, dist));
      float rippleShear = sin(vWorldPos.z * 3.8 + uTime * 1.45 + nA * 2.2) * 0.0018 * nearCalm;
      reflUv += vec2(waveGrad.x * 0.088 * nearCalm + rippleShear, waveGrad.y * 0.125 * nearCalm);
      reflUv = clamp(reflUv, vec2(0.008), vec2(0.992));

      // Soft 5-tap cross filter eliminates FBO stair-stepping on portrait DPR screens
      vec2 blurOff = vec2(0.0024, 0.0030);
      vec3 sC = texture2D(uPlanarMap, reflUv).rgb;
      vec3 sL = texture2D(uPlanarMap, clamp(reflUv - vec2(blurOff.x, 0.0), 0.008, 0.992)).rgb;
      vec3 sR = texture2D(uPlanarMap, clamp(reflUv + vec2(blurOff.x, 0.0), 0.008, 0.992)).rgb;
      vec3 sU = texture2D(uPlanarMap, clamp(reflUv + vec2(0.0, blurOff.y), 0.008, 0.992)).rgb;
      vec3 sD = texture2D(uPlanarMap, clamp(reflUv - vec2(0.0, blurOff.y), 0.008, 0.992)).rgb;
      reflColor = (sC * 2.0 + sL + sR + sU + sD) / 6.0;
    } else if (uReflectionMode > 0.5) {
      vec3 R = reflect(-V, N);
      float bakedU = clamp(0.5 + R.x * 0.45 + waveGrad.x * 0.22, 0.02, 0.98);
      float bakedV = clamp(R.y * 1.32 + waveGrad.y * 0.18, 0.02, 0.98);
      vec3 rawBaked = texture2D(uBakedReflMap, vec2(bakedU, bakedV)).rgb;
      // Extract luminance structure from baked map and re-harmonize with active period sky/shore
      float luma = dot(rawBaked, vec3(0.299, 0.587, 0.114));
      float shoreBand = 1.0 - smoothstep(0.04, 0.24, bakedV);
      vec3 periodSky = mix(uSkyHorizonColor, uSkyTopColor, smoothstep(0.05, 0.78, bakedV));
      vec3 periodBaked = mix(periodSky, uShoreTintColor * 0.78, shoreBand * smoothstep(0.75, 0.35, luma));
      reflColor = periodBaked * (0.76 + luma * 0.34);
    }

    // Gently reduce planar reflection right at the immediate bottom foreground margin so IDLE hanging float never peeks under button
    float nearFade = smoothstep(1.35, 3.0, dist);
    float reflWeight = uReflectionMode > 1.5
      ? clamp((fresnel * 0.58 + 0.12) * (0.55 + 0.45 * nearFade), 0.1, 0.68)
      : clamp(fresnel * 0.52 + 0.06, 0.06, 0.6);
    vec3 col = mix(waterBody, reflColor, reflWeight);

    // Delicate twinkling anime sun-glint specks across mid-lake (dawn/day/dusk)
    float dayWeight = clamp(1.0 - uNightFactor * 1.15, 0.0, 1.0);
    float fineWaveA = valueNoise(vWorldPos.xz * 3.8 + vec2(uTime * 0.45, -uTime * 0.32));
    float fineWaveB = valueNoise(vWorldPos.xz * 6.4 + vec2(-uTime * 0.38, uTime * 0.52));
    float shimmerMask = smoothstep(0.56, 0.86, fineWaveA * 0.55 + fineWaveB * 0.45);
    float midLakeMask = smoothstep(2.6, 7.2, dist) * smoothstep(40.0, 14.0, dist);

    if (dayWeight > 0.01) {
      vec3 sunDir = normalize(uSunDir);
      vec3 H = normalize(sunDir + V);
      float specTight = pow(max(dot(N, H), 0.0), 180.0);
      float sparkle = clamp(specTight * 2.2 * shimmerMask * midLakeMask, 0.0, 0.34);
      float softSheen = pow(max(dot(N, H), 0.0), 22.0) * 0.085 * midLakeMask;
      col += uSunColor * (softSheen + sparkle) * dayWeight;
    }

    // Serene lunar shimmer path (vet trang) across the dark night lake (04 Section 3)
    if (uNightFactor > 0.01) {
      vec3 moonDir = normalize(vec3(-0.16, 0.25, -0.955));
      vec3 Hm = normalize(moonDir + V);
      float moonSpec = pow(max(dot(N, Hm), 0.0), 96.0);
      float moonRibbon = pow(max(dot(N, Hm), 0.0), 16.0) * 0.14;
      float moonWave = smoothstep(0.36, 0.82, fineWaveA * 0.6 + fineWaveB * 0.4);
      vec3 moonLight = vec3(0.76, 0.86, 1.0);
      col += moonLight * (moonRibbon + clamp(moonSpec * 2.4 * moonWave, 0.0, 0.52)) * midLakeMask * uNightFactor;
    }

    col += mix(vec3(0.035, 0.07, 0.08), vec3(0.015, 0.03, 0.06), uNightFactor) * smoothstep(0.58, 0.84, waveField);

    // Dynamic splash/bob ring highlights
    vec3 rippleCol = mix(vec3(0.75, 0.89, 0.92), vec3(0.42, 0.58, 0.82), uNightFactor);
    col += rippleCol * clamp(dynamicRippleGlow, 0.0, 0.48);

    // Subtle constant calm ripple halo + guaranteed bobber reflection column on ALL 3 tiers (Decision D, B5)
    if (uFloatInWater > 0.01) {
      vec2 toFloat = vWorldPos.xz - uFloatPos.xz;
      float rDist = length(toFloat);
      float idleRing = sin(rDist * 23.0 - uTime * 3.0) * 0.5 + 0.5;
      float idleMask = smoothstep(0.58, 0.06, rDist) * smoothstep(0.025, 0.1, rDist);
      col += mix(vec3(0.24, 0.34, 0.36), vec3(0.26, 0.36, 0.48), uNightFactor) * idleRing * idleMask * 0.34 * uFloatInWater;

      // Analytical distorted orange-white float reflection streak scaled to 1.5x bobber (glows warmly at night per B5)
      float zAhead = vWorldPos.z - uFloatPos.z;
      float xJitter = toFloat.x + sin(zAhead * 22.0 - uTime * 3.8) * 0.015 + waveGrad.x * 0.1;
      float reflX = smoothstep(0.078 + uBobberGlow * 0.025, 0.0, abs(xJitter));
      float reflZ = smoothstep(-0.01, 0.04, zAhead) * smoothstep(0.62 + uBobberGlow * 0.18, 0.06, zAhead);
      vec3 dayFloatCol = mix(vec3(0.96, 0.95, 0.88), vec3(1.0, 0.36, 0.21), smoothstep(0.05, 0.36, zAhead));
      vec3 nightFloatCol = mix(vec3(1.0, 0.82, 0.46), vec3(1.0, 0.48, 0.24), smoothstep(0.05, 0.38, zAhead));
      vec3 floatReflCol = mix(dayFloatCol, nightFloatCol, uBobberGlow);
      float analyticalWeight = uReflectionMode > 1.5 ? mix(0.32, 0.58, uBobberGlow) : mix(0.66, 0.86, uBobberGlow);
      col = mix(col, floatReflCol, reflX * reflZ * analyticalWeight * uFloatInWater);

      // Soft warm luminescent pool right under the glowing night bobber (B5, AV-10)
      if (uBobberGlow > 0.02) {
        float glowPool = exp(-rDist * rDist * 14.0) * 0.38 * uBobberGlow * uFloatInWater;
        col += vec3(1.0, 0.58, 0.26) * glowPool;
      }
    }

    // Exact undulating shoreline water-edge darkening & soft bank reflection shadow (0 mismatched bright stripe!)
    vec2 shoreE = vec2(vWorldPos.x / 16.5, -(vWorldPos.z - 1.5) / 24.5);
    float shoreAng = atan(shoreE.x, shoreE.y);
    float shoreNorm = length(shoreE);
    float waterlineR = 1.0 + shoreWobble(shoreAng);
    float shoreDist = waterlineR - shoreNorm;
    float edgeRipple = (nA - 0.5) * 0.014 + (nB - 0.5) * 0.009;

    // 1. Soft dark shoreline canopy/bank reflection band hugging the exact curved bank (all 3 tiers)
    float bankReflBand = smoothstep(0.14 + edgeRipple, 0.0, shoreDist) * smoothstep(-0.02, 0.005, shoreDist);
    vec3 bankReflCol = mix(uDeepColor * 0.58, uShoreTintColor * 0.46, 0.56);
    float reflBoost = uReflectionMode > 1.5 ? 0.34 : 0.56;
    col = mix(col, bankReflCol, clamp(bankReflBand * reflBoost, 0.0, 0.62));

    // 2. Deeper wet contact darkening right where earthen bank & hanging grass dip into water
    float wetMargin = smoothstep(0.052 + edgeRipple * 0.6, -0.004, shoreDist) * smoothstep(-0.025, 0.0, shoreDist);
    vec3 wetEdgeCol = mix(uDeepColor * 0.36, uShoreTintColor * 0.24, 0.42);
    col = mix(col, wetEdgeCol, clamp(wetMargin * 0.68, 0.0, 0.72));

    // Smooth atmospheric fog toward horizon
    float fogFactor = smoothstep(uFogNear, uFogFar, dist);
    col = mix(col, uFogColor, fogFactor);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export interface WaterSurfaceProps {
  readonly qualityTier: QualityTier;
}

/**
 * Layer 3 (Stage 4): Calm stylized lake surface with 3-tier period-accurate reflections (`AV-20..22`),
 * shimmering moonpath at night, and warm luminescent night bobber glow reflection (`B5`).
 */
export function WaterSurface({ qualityTier }: WaterSurfaceProps) {
  const meshRef = React.useRef<THREE.Mesh | null>(null);
  const size = useThree((state) => state.size);
  const dpr = useThree((state) => state.viewport.dpr);
  const preset = QUALITY_PRESETS[qualityTier];

  const planarResources = React.useMemo(() => {
    const reflCamera = new THREE.PerspectiveCamera(55, 1, 0.05, 220);
    const vpMatrix = new THREE.Matrix4();
    if (preset.reflectionMode !== 'planar') {
      return { reflCamera, vpMatrix, renderTarget: null as THREE.WebGLRenderTarget | null };
    }

    const rtW = Math.max(480, Math.min(960, Math.floor(size.width * dpr * preset.planarScale)));
    const rtH = Math.max(480, Math.min(720, Math.floor(size.height * dpr * preset.planarScale)));
    const renderTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
      generateMipmaps: false,
    });
    renderTarget.texture.colorSpace = THREE.SRGBColorSpace;
    return { reflCamera, vpMatrix, renderTarget };
  }, [preset.reflectionMode, preset.planarScale, size.width, size.height, dpr]);

  const materialAssets = React.useMemo(() => {
    const day = PALETTES.day;
    const bakedMap = createBakedDayReflectionTexture();
    const initialRipples = Array.from(
      { length: WATER_RIPPLE_SLOTS },
      () => new THREE.Vector4(0, 0, -100, 0),
    );

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uShallowColor: { value: new THREE.Color(day.waterShallow) },
        uDeepColor: { value: new THREE.Color(day.waterDeep) },
        uSkyColor: { value: new THREE.Color(day.skyMid) },
        uSkyHorizonColor: { value: new THREE.Color(day.skyHorizon) },
        uSkyTopColor: { value: new THREE.Color(day.skyTop) },
        uShoreTintColor: { value: new THREE.Color(day.shoreSun) },
        uSunColor: { value: new THREE.Color(day.sunColor) },
        uSunDir: { value: new THREE.Vector3(...day.sunDir).normalize() },
        uFogColor: { value: new THREE.Color(day.fogColor) },
        uFogNear: { value: day.fogNear },
        uFogFar: { value: day.fogFar },
        uNightFactor: { value: 0 },
        uBobberGlow: { value: 0 },
        uFloatPos: { value: new THREE.Vector3(0, 0, -4.0) },
        uFloatInWater: { value: 0 },
        uReflectionMode: { value: 1 },
        uBakedReflMap: { value: bakedMap },
        uPlanarMap: { value: bakedMap },
        uReflectionVP: { value: new THREE.Matrix4() },
        uRipples: { value: initialRipples },
      },
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
    });

    return { bakedMap, material };
  }, []);

  React.useEffect(() => {
    return () => {
      planarResources.renderTarget?.dispose();
    };
  }, [planarResources]);

  React.useEffect(() => {
    return () => {
      materialAssets.bakedMap.dispose();
      materialAssets.material.dispose();
    };
  }, [materialAssets]);

  useFrame((state) => {
    const mesh = meshRef.current;
    if (!mesh || !(mesh.material instanceof THREE.ShaderMaterial)) {
      return;
    }

    const runtime = useFishingStore.getState().runtime;
    const fp = runtime.floatWorld;
    const inWater = runtime.core.phase === 'WAITING' || runtime.core.phase === 'BITING' ? 1.0 : 0.0;

    let modeIndex =
      preset.reflectionMode === 'planar' ? 2 : preset.reflectionMode === 'baked' ? 1 : 0;
    let reflTex: THREE.Texture | null = materialAssets.bakedMap;
    let reflMat: THREE.Matrix4 | null = null;

    if (modeIndex === 2 && planarResources.renderTarget) {
      try {
        renderPlanarWaterReflection(
          state.gl,
          state.scene,
          state.camera,
          planarResources.reflCamera,
          planarResources.renderTarget,
          mesh,
          planarResources.vpMatrix,
        );
        reflTex = planarResources.renderTarget.texture;
        reflMat = planarResources.vpMatrix;
      } catch {
        // Safe FBO fallback to Medium baked reflection
        modeIndex = 1;
        reflTex = materialAssets.bakedMap;
      }
    }

    updateWaterSurfaceUniforms(mesh.material, {
      elapsedS: runtime.totalElapsedS,
      floatX: fp[0],
      floatY: fp[1],
      floatZ: fp[2],
      floatInWater: inWater,
      reflectionModeIndex: modeIndex,
      ripples: runtime.ripples,
      reflectionTexture: reflTex,
      reflectionMatrix: reflMat,
      atmosphere: runtime.atmosphere,
    });
  });

  return (
    <mesh
      ref={meshRef}
      name="layer-3-water"
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, 0, -14]}
      material={materialAssets.material}
    >
      <circleGeometry args={[56, 72]} />
    </mesh>
  );
}
