'use client';

import * as React from 'react';
import { Line } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Line2 } from 'three-stdlib';

import { BALANCE } from '@/games/mini-fishing/config/balance';
import { QUALITY_PRESETS, type QualityTier } from '@/games/mini-fishing/config/quality';
import {
  CAMERA_LAYOUT,
  computeCameraRigConfig,
  screenPercentToCameraSpace,
} from '@/games/mini-fishing/core/cameraProjection';
import { sampleWaterWaveHeight, sampleWaterWaveTilt } from '@/games/mini-fishing/core/waterWaves';
import { createVietnameseFloatGeometries } from '@/games/mini-fishing/scene/procedural/floatModel';
import { syncBobberNightGlow } from '@/games/mini-fishing/scene/procedural/sceneHelpers';
import { createSoftToonGradientMap } from '@/games/mini-fishing/scene/procedural/toonMaterial';
import { ROD_LINE_ANCHOR_COUNT, useFishingStore } from '@/games/mini-fishing/store/fishingStore';

const BOBBER_GLOW_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BOBBER_GLOW_FRAGMENT_SHADER = /* glsl */ `
  uniform float uIntensity;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    float center = pow(max(dot(normalize(vNormalView), normalize(vViewDir)), 0.0), 1.85);
    float alpha = center * uIntensity * 0.78;
    if (alpha < 0.01) discard;
    vec3 col = mix(vec3(1.0, 0.42, 0.18), vec3(1.0, 0.92, 0.62), center);
    gl_FragColor = vec4(col, alpha);
  }
`;

// Continuous fishing line:
// - 6 rod-threading segments (reel spool -> 5 line guides -> tip-top)
// - 18 catenary Bezier segments (tip-top -> float/fish)
const ROD_THREAD_SEGMENTS = ROD_LINE_ANCHOR_COUNT - 1;
const AIR_CURVE_SEGMENTS = 18;
const TOTAL_LINE_SEGMENTS = ROD_THREAD_SEGMENTS + AIR_CURVE_SEGMENTS;

const INITIAL_LINE_POINTS: readonly [number, number, number][] = Array.from(
  { length: TOTAL_LINE_SEGMENTS + 1 },
  (_, i) => [0.3 - i * 0.012, 1.0 - i * 0.025, -0.8 - i * 0.12] as [number, number, number],
);

const _pStart = new THREE.Vector3();
const _pEnd = new THREE.Vector3();
const _pCtrl = new THREE.Vector3();
const _pSample = new THREE.Vector3();
const _pPrev = new THREE.Vector3();
const _showCamLocal = new THREE.Vector3();
const _breachApexWorld = new THREE.Vector3();
const _showHeroWorld = new THREE.Vector3();
const _dropDummy = new THREE.Object3D();

const DROPLET_SEEDS: readonly (readonly [number, number, number])[] = Array.from(
  { length: 14 },
  (_, i) => {
    const angle = (i / 14) * Math.PI * 2 + (i % 3) * 0.19;
    const speed = 0.48 + (i % 4) * 0.18;
    const lift = 1.15 + (i % 5) * 0.28;
    return [Math.cos(angle) * speed, lift, Math.sin(angle) * speed] as const;
  },
);

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutQuad(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export interface LineAndFloatProps {
  readonly qualityTier: QualityTier;
}

/**
 * Layer 2 (Stage 2):
 * - Continuous `drei` `<Line>` (`Line2`) running from the vintage reel spool -> 5 metallic guides ->
 *   ruby tip-top -> bobber / hooked fish mouth (ZERO per-frame allocations).
 * - Unmistakable `BITING` visual signals (`GP-20`, `GP-21`): sharp plunge within first 0.6s, gradual
 *   submerging + 1-2 underwater tugs, taut vibrating line.
 * - `Q5` escape bounce (0.5s buoyant spring back up when fish escapes).
 * - `HOOKED` & `SHOWING` fish-mouth world target export so `PlaceholderFishRig` locks to the line.
 */
export function LineAndFloat({ qualityTier }: LineAndFloatProps) {
  const size = useThree((state) => state.size);
  const rootGroupRef = React.useRef<THREE.Group | null>(null);
  const floatGroupRef = React.useRef<THREE.Group | null>(null);
  const glowHaloRef = React.useRef<THREE.Mesh | null>(null);
  const lineRef = React.useRef<Line2 | null>(null);
  const dropletsRef = React.useRef<THREE.InstancedMesh | null>(null);
  const dropletCount = QUALITY_PRESETS[qualityTier].splashDroplets;

  const anchorsCam = React.useMemo(() => {
    const camCfg = computeCameraRigConfig(size.width, size.height);
    // 1. Breach apex at end of HOOKED (further out over the lake, slightly left of rod)
    const apexPt = screenPercentToCameraSpace(44, 40, 1.54, camCfg.fovYDeg, camCfg.aspect);
    // 2. Close-up centered hero showcase in SHOWING (~0.98m, mouth at 35% Y so line & bobber rise cleanly ABOVE head!)
    const heroPt = screenPercentToCameraSpace(48, 35, 0.98, camCfg.fovYDeg, camCfg.aspect);
    return {
      breachApex: new THREE.Vector3(apexPt.x, apexPt.y, apexPt.z),
      showHero: new THREE.Vector3(heroPt.x, heroPt.y, heroPt.z),
    };
  }, [size.width, size.height]);

  const assets = React.useMemo(() => {
    const geoms = createVietnameseFloatGeometries();
    const gradientMap = createSoftToonGradientMap();
    const tipOrangeMat = new THREE.MeshBasicMaterial({ color: '#FF5A36' });
    const tipBeadMat = new THREE.MeshBasicMaterial({ color: '#FF5A36' });
    const glowHaloGeom = new THREE.SphereGeometry(0.088, 12, 10);
    const glowHaloMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uIntensity: { value: 0 },
      },
      vertexShader: BOBBER_GLOW_VERTEX_SHADER,
      fragmentShader: BOBBER_GLOW_FRAGMENT_SHADER,
    });
    const stripeCreamMat = new THREE.MeshBasicMaterial({ color: '#FFF8EB' });
    const collarGoldMat = new THREE.MeshToonMaterial({ color: '#E8C57B', gradientMap });
    const bellyMat = new THREE.MeshToonMaterial({ color: '#246A5B', gradientMap });
    const keelMat = new THREE.MeshToonMaterial({ color: '#222F36', gradientMap });
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#D9B15E',
      metalness: 0.65,
      roughness: 0.3,
    });
    const dropletGeom = new THREE.SphereGeometry(0.017, 7, 6);
    const dropletMat = new THREE.MeshBasicMaterial({
      color: '#ECFAFF',
      transparent: true,
      opacity: 0.88,
    });
    return {
      geoms,
      gradientMap,
      tipOrangeMat,
      tipBeadMat,
      glowHaloGeom,
      glowHaloMat,
      stripeCreamMat,
      collarGoldMat,
      bellyMat,
      keelMat,
      brassMat,
      dropletGeom,
      dropletMat,
    };
  }, []);

  React.useEffect(() => {
    return () => {
      assets.geoms.dispose();
      assets.gradientMap.dispose();
      assets.tipOrangeMat.dispose();
      assets.tipBeadMat.dispose();
      assets.glowHaloGeom.dispose();
      assets.glowHaloMat.dispose();
      assets.stripeCreamMat.dispose();
      assets.collarGoldMat.dispose();
      assets.bellyMat.dispose();
      assets.keelMat.dispose();
      assets.brassMat.dispose();
      assets.dropletGeom.dispose();
      assets.dropletMat.dispose();
    };
  }, [assets]);

  // Runs at priority -1 (CameraRig -3 -> FishingRodRig -2 -> LineAndFloat -1 -> WaterSurface 0)
  useFrame((state) => {
    const runtime = useFishingStore.getState().runtime;
    const phase = runtime.core.phase;
    const t = runtime.phaseProgress;
    const totalS = runtime.totalElapsedS;

    const tipX = runtime.rodTipWorld[0];
    const tipY = runtime.rodTipWorld[1];
    const tipZ = runtime.rodTipWorld[2];

    const targetX = CAMERA_LAYOUT.floatTargetWorld.x;
    const targetY = CAMERA_LAYOUT.floatTargetWorld.y;
    const targetZ = CAMERA_LAYOUT.floatTargetWorld.z;

    // Gentle pendulum hang below the ruby rod tip when IDLE
    const idleHangX = tipX + Math.sin(totalS * 1.45) * 0.022;
    const idleHangY = Math.max(0.28, tipY - 0.52);
    const idleHangZ = tipZ - 0.03 + Math.cos(totalS * 1.15) * 0.012;

    let fx = idleHangX;
    let fy = idleHangY;
    let fz = idleHangZ;
    let tiltX = Math.sin(totalS * 1.45) * 0.055;
    let tiltZ = Math.cos(totalS * 1.25) * 0.048;
    let lineSag = 0.035;
    let lineVibrate = 0;

    // Default line endpoint = float tie eye; overridden to fish mouth in HOOKED / SHOWING
    let lineEndX = fx;
    let lineEndY = fy + 0.032;
    let lineEndZ = fz;

    // Compute continuous world-space anchors for HOOKED breach apex & SHOWING close-up hero
    _showCamLocal.copy(anchorsCam.breachApex);
    _breachApexWorld.copy(_showCamLocal).applyMatrix4(state.camera.matrixWorld);
    _showCamLocal.copy(anchorsCam.showHero);
    _showHeroWorld.copy(_showCamLocal).applyMatrix4(state.camera.matrixWorld);

    if (phase === 'CASTING') {
      if (t < 0.34) {
        fx = tipX;
        fy = tipY - 0.44;
        fz = tipZ + 0.08;
        lineSag = 0.018;
      } else {
        const u = easeOutCubic((t - 0.34) / 0.66);
        const startX = tipX;
        const startY = tipY - 0.32;
        const startZ = tipZ;
        fx = startX + (targetX - startX) * u;
        fz = startZ + (targetZ - startZ) * u;
        const arcLift = Math.sin(u * Math.PI) * 0.74;
        fy = startY + (targetY - startY) * u + arcLift;
        tiltX = 0.34 * (1 - u);
        tiltZ = 0.14 * (1 - u);
        lineSag = 0.045 + 0.08 * Math.sin(u * Math.PI);
      }
      lineEndX = fx;
      lineEndY = fy + 0.032;
      lineEndZ = fz;
    } else if (phase === 'WAITING') {
      // Gentle ±3.5 cm serene lake drift + exact wave-field vertical bobbing & tilt
      const driftX = Math.sin(totalS * 0.46) * 0.032;
      const driftZ = Math.cos(totalS * 0.35) * 0.024;
      fx = targetX + driftX;
      fz = targetZ + driftZ;
      const waveY = sampleWaterWaveHeight(fx, fz, totalS);
      const waveTilt = sampleWaterWaveTilt(fx, fz, totalS);

      // Q5: 0.5s buoyant spring bounce back to surface right after fish escapes
      const escapeElapsed = runtime.core.escapeBounceElapsedS;
      let bounceOffsetY = 0;
      let bounceTilt = 0;
      if (escapeElapsed !== null) {
        const u = Math.min(1, escapeElapsed / BALANCE.timingS.escapeBounce);
        bounceOffsetY = -0.125 * Math.exp(-5.4 * u) * Math.cos(u * Math.PI * 2.5);
        bounceTilt = 0.28 * Math.exp(-5.0 * u) * Math.sin(u * Math.PI * 2.0);
        lineSag = 0.015 + 0.135 * easeOutCubic(u);
      } else {
        lineSag = 0.15;
      }

      fy = targetY + waveY + bounceOffsetY;
      tiltX = waveTilt.tiltX + Math.sin(totalS * 1.5) * 0.025 + bounceTilt;
      tiltZ = waveTilt.tiltZ + Math.cos(totalS * 1.2) * 0.025 - bounceTilt * 0.6;
      lineEndX = fx;
      lineEndY = fy + 0.032;
      lineEndZ = fz;
    } else if (phase === 'BITING') {
      // GP-20 & GP-21: Clear plunge in first 0.6s, gradual submerge + 1-2 tugs, taut vibrating line
      const e = runtime.core.phaseElapsedS;
      const windowS = Math.max(4, runtime.core.biteWindowS);
      const windowFrac = Math.min(1, e / windowS);

      let plungeY = 0;
      let dartX = 0;
      let dartZ = 0;
      if (e < BALANCE.timingS.biteInitialDip) {
        // 0..0.6s: Fast unmistakable initial strike dip (~16.8cm down -> brief bob -> deeper pull)
        const u = e / BALANCE.timingS.biteInitialDip;
        if (u < 0.35) {
          plungeY = -0.168 * easeOutCubic(u / 0.35);
        } else if (u < 0.65) {
          const r = (u - 0.35) / 0.3;
          plungeY = -0.168 + 0.056 * Math.sin(r * Math.PI);
        } else {
          const d = (u - 0.65) / 0.35;
          plungeY = -0.168 - 0.028 * easeInOutQuad(d);
        }
        dartX = Math.sin(u * Math.PI * 2.5) * 0.05;
        dartZ = -0.045 * easeOutCubic(u);
      } else {
        // After 0.6s: steadily pulled deeper with crisp fish tugs submerging the 1.5x antenna cleanly
        const tugA = Math.exp(-Math.pow((e - 1.45) / 0.24, 2));
        const tugB = Math.exp(-Math.pow((e - 2.9) / 0.24, 2));
        const tugC = Math.exp(-Math.pow((e - 4.35) / 0.24, 2));
        const tugs = tugA + tugB + tugC;
        plungeY = -0.168 - 0.068 * windowFrac - 0.065 * tugs;
        dartX = Math.sin(e * 4.8) * 0.036 + 0.062 * (tugA - tugB + 0.7 * tugC);
        dartZ = -0.055 - 0.062 * windowFrac - 0.04 * tugs;
      }

      fx = targetX + dartX;
      fz = targetZ + dartZ;
      const waveY = sampleWaterWaveHeight(fx, fz, totalS);
      fy = targetY + waveY + plungeY;
      tiltX = 0.36 + Math.sin(e * 16) * 0.08;
      tiltZ = -0.22 * Math.sign(dartX || 1) + Math.cos(e * 13) * 0.09;
      lineSag = 0.008; // Taut monofilament line!
      lineVibrate = 0.0045;
      lineEndX = fx;
      lineEndY = fy + 0.032;
      lineEndZ = fz;
    } else if (phase === 'HOOKED') {
      // 4.5s HOOKED:
      // - 0.00..0.80 (3.6s): prolonged underwater tug-of-war across the lake (3 lateral runs + dives)
      // - 0.80..1.00 (0.9s): crisp breach out of water up to `_breachApexWorld` (zero handoff jump!)
      let fishX: number;
      let fishY: number;
      let fishZ: number;

      if (t < 0.8) {
        const u = t / 0.8;
        const progressZ = easeInOutQuad(u);
        // 3 strong lateral fish runs tapering as the angler reels it closer toward the shore
        const lateralRun =
          Math.sin(u * Math.PI * 3) * (0.48 - 0.22 * u) + Math.sin(u * Math.PI * 11) * 0.055;
        // Occasional deep dive resists pulling straight in
        const resistZ = Math.sin(u * Math.PI * 3) * 0.24 * (1 - u * 0.4);
        fishX = targetX + lateralRun;
        fishZ = targetZ + (-2.3 - targetZ) * progressZ - Math.abs(resistZ) * 0.35;
        // Stay submerged during fight, rising right beneath surface foam in the final moments before breach
        const diveDepth = -0.22 + 0.14 * u - 0.08 * Math.abs(Math.sin(u * Math.PI * 3));
        const preBreachLift = u > 0.85 ? easeInOutQuad((u - 0.85) / 0.15) * 0.1 : 0;
        fishY = Math.min(-0.02, diveDepth + preBreachLift);

        // Bobber skims & plunges chaotically just ahead of the submerged fighting fish
        fx = fishX * 0.92;
        fz = fishZ + 0.22;
        fy = -0.055 + Math.sin(totalS * 16) * 0.032 + preBreachLift * 0.4;
        tiltX = 0.72;
        tiltZ = -lateralRun * 1.15;
        lineSag = 0.004;
        lineVibrate = 0.0065;
      } else {
        // Breach water at t=0.80 & arc smoothly up to `_breachApexWorld` at t=1.00
        const u = easeOutCubic((t - 0.8) / 0.2);
        const breachX = targetX;
        const breachZ = -2.3;
        const breachY = -0.02;

        fishX = breachX + (_breachApexWorld.x - breachX) * u;
        fishZ = breachZ + (_breachApexWorld.z - breachZ) * u;
        const leapArc = Math.sin(u * Math.PI) * 0.36;
        fishY = breachY + (_breachApexWorld.y - breachY) * u + leapArc;

        // Fixed physical leader distance along the taut line above the fish mouth (100% continuous into SHOWING!)
        const dxL = tipX - fishX;
        const dyL = tipY - fishY;
        const dzL = tipZ - fishZ;
        const lenL = Math.hypot(dxL, dyL, dzL) || 1;
        const leaderDist = Math.min(0.28, lenL * 0.44);
        fx = fishX + (dxL / lenL) * leaderDist;
        fy = fishY + (dyL / lenL) * leaderDist;
        fz = fishZ + (dzL / lenL) * leaderDist;
        const lineAngleZ = -Math.atan2(dxL, Math.max(0.05, dyL));
        tiltX = 0.14 * (1 - u) + 0.08 * u;
        tiltZ = Math.max(-0.85, Math.min(0.85, lineAngleZ * 0.72));
        lineSag = 0.005;
        lineVibrate = 0.003 * (1 - u);
      }

      runtime.fishMouthWorld[0] = fishX;
      runtime.fishMouthWorld[1] = fishY;
      runtime.fishMouthWorld[2] = fishZ;

      lineEndX = fishX;
      lineEndY = fishY;
      lineEndZ = fishZ;
    } else if (phase === 'SHOWING') {
      // 3.0s Steam-grade hero showcase (`AV-30`):
      // - 0.00..0.22: smoothly glides closer & centered from `_breachApexWorld` -> `_showHeroWorld`
      // - 0.22..0.84: close-up centered dangle with gentle damped pendulum sway
      // - 0.84..1.00: smoothly lowers into creel before IDLE
      const e = runtime.core.phaseElapsedS;
      const approach = t < 0.22 ? easeOutCubic(t / 0.22) : 1;
      const lowerOut = t > 0.84 ? easeInOutCubic((t - 0.84) / 0.16) : 0;

      const baseX = _breachApexWorld.x + (_showHeroWorld.x - _breachApexWorld.x) * approach;
      const baseY = _breachApexWorld.y + (_showHeroWorld.y - _breachApexWorld.y) * approach;
      const baseZ = _breachApexWorld.z + (_showHeroWorld.z - _breachApexWorld.z) * approach;

      const pendulumX = Math.exp(-1.15 * e) * Math.sin(e * 4.4) * 0.042 * approach;
      const pendulumZ = Math.exp(-1.25 * e) * Math.cos(e * 3.5) * 0.016 * approach;

      const fishX = baseX + pendulumX;
      const fishY = baseY - lowerOut * 0.62;
      const fishZ = baseZ + pendulumZ;

      runtime.fishMouthWorld[0] = fishX;
      runtime.fishMouthWorld[1] = fishY;
      runtime.fishMouthWorld[2] = fishZ;

      // Exact same physical leader distance along the line as HOOKED breach (ZERO bobber teleport!)
      const dxL = tipX - fishX;
      const dyL = tipY - fishY;
      const dzL = tipZ - fishZ;
      const lenL = Math.hypot(dxL, dyL, dzL) || 1;
      const leaderDist = Math.min(0.28, lenL * 0.44);
      fx = fishX + (dxL / lenL) * leaderDist;
      fy = fishY + (dyL / lenL) * leaderDist;
      fz = fishZ + (dzL / lenL) * leaderDist;
      const lineAngleZ = -Math.atan2(dxL, Math.max(0.05, dyL));
      tiltX = 0.08;
      tiltZ = Math.max(-0.85, Math.min(0.85, lineAngleZ * 0.72));
      lineSag = 0.004;

      lineEndX = fishX;
      lineEndY = fishY;
      lineEndZ = fishZ;
    } else if (phase === 'RETRIEVING') {
      const u = easeInOutQuad(t);
      fx = targetX + (idleHangX - targetX) * u;
      fz = targetZ + (idleHangZ - targetZ) * u;
      fy = targetY + (idleHangY - targetY) * u + Math.sin(u * Math.PI) * 0.34;
      tiltX = -0.28 * Math.sin(u * Math.PI);
      tiltZ = 0.08;
      lineSag = 0.045;
      lineEndX = fx;
      lineEndY = fy + 0.032;
      lineEndZ = fz;
    }

    runtime.floatWorld[0] = fx;
    runtime.floatWorld[1] = fy;
    runtime.floatWorld[2] = fz;
    runtime.lineTension = phase === 'BITING' || phase === 'HOOKED' ? 1 : 0;

    if (rootGroupRef.current) {
      // Only include float/line in planar water reflection when actively over/on the lake surface
      rootGroupRef.current.userData.inWater =
        phase === 'CASTING' ||
        phase === 'WAITING' ||
        phase === 'BITING' ||
        phase === 'RETRIEVING' ||
        (phase === 'HOOKED' && t < 0.88);
    }

    const floatGroup = floatGroupRef.current;
    if (floatGroup) {
      floatGroup.position.set(fx, fy, fz);
      floatGroup.rotation.set(tiltX, 0, tiltZ);
    }

    // B5 & AV-10: Night luminescent bobber tip + soft warm additive halo (0 allocations)
    syncBobberNightGlow(
      assets.tipBeadMat,
      glowHaloRef.current,
      assets.glowHaloMat,
      runtime.atmosphere.bobberGlow,
      totalS,
    );

    // Update continuous Line2 instanced segments in-place (0 allocations/frame)
    const lineObj = lineRef.current;
    if (lineObj) {
      const startAttr = lineObj.geometry.attributes.instanceStart as
        THREE.InterleavedBufferAttribute | undefined;
      if (startAttr && startAttr.data && startAttr.data.array) {
        const arr = startAttr.data.array as Float32Array;
        const rodAnchors = runtime.rodLineWorld;

        // 1. Thread through vintage reel spool & all 5 metallic rod guides up to tip-top
        for (let seg = 0; seg < ROD_THREAD_SEGMENTS; seg += 1) {
          const a = rodAnchors[seg];
          const b = rodAnchors[seg + 1];
          if (!a || !b) {
            continue;
          }
          const baseIdx = seg * 6;
          arr[baseIdx] = a[0];
          arr[baseIdx + 1] = a[1];
          arr[baseIdx + 2] = a[2];
          arr[baseIdx + 3] = b[0];
          arr[baseIdx + 4] = b[1];
          arr[baseIdx + 5] = b[2];
        }

        // 2. Smooth Bezier line from tip-top down to bobber or hooked fish mouth
        _pStart.set(tipX, tipY, tipZ);
        _pEnd.set(lineEndX, lineEndY, lineEndZ);
        _pCtrl.copy(_pStart).add(_pEnd).multiplyScalar(0.5);
        _pCtrl.y -= lineSag;
        if (lineVibrate > 0) {
          _pCtrl.x += Math.sin(totalS * 48) * lineVibrate;
        }

        for (let i = 0; i <= AIR_CURVE_SEGMENTS; i += 1) {
          const s = i / AIR_CURVE_SEGMENTS;
          const inv = 1 - s;
          _pSample.set(
            inv * inv * _pStart.x + 2 * inv * s * _pCtrl.x + s * s * _pEnd.x,
            inv * inv * _pStart.y + 2 * inv * s * _pCtrl.y + s * s * _pEnd.y,
            inv * inv * _pStart.z + 2 * inv * s * _pCtrl.z + s * s * _pEnd.z,
          );

          if (i > 0) {
            const baseIdx = (ROD_THREAD_SEGMENTS + i - 1) * 6;
            arr[baseIdx] = _pPrev.x;
            arr[baseIdx + 1] = _pPrev.y;
            arr[baseIdx + 2] = _pPrev.z;
            arr[baseIdx + 3] = _pSample.x;
            arr[baseIdx + 4] = _pSample.y;
            arr[baseIdx + 5] = _pSample.z;
          }
          _pPrev.copy(_pSample);
        }
        startAttr.data.needsUpdate = true;
      }
    }

    // Animate stylized splash droplets on cast landing, bite strike, and fish breach (0.58s lifetime)
    const drops = dropletsRef.current;
    if (drops) {
      const splashAge = totalS - runtime.splashEventTimeS;
      const activeSplash = splashAge >= 0 && splashAge < 0.58;
      drops.visible = activeSplash;
      if (activeSplash) {
        const ox = runtime.splashOrigin[0];
        const oz = runtime.splashOrigin[2];
        const fade = 1 - splashAge / 0.58;
        const boost = phase === 'HOOKED' ? 1.35 : phase === 'BITING' ? 1.15 : 1.0;
        for (let i = 0; i < dropletCount; i += 1) {
          const seed = DROPLET_SEEDS[i];
          if (!seed) {
            continue;
          }
          const dx = ox + seed[0] * boost * splashAge;
          const dy = Math.max(0.005, seed[1] * boost * splashAge - 2.35 * splashAge * splashAge);
          const dz = oz + seed[2] * boost * splashAge;
          _dropDummy.position.set(dx, dy, dz);
          const sc = fade * (0.68 + (i % 3) * 0.22) * (phase === 'HOOKED' ? 1.2 : 1.0);
          _dropDummy.scale.set(sc, sc * 1.25, sc);
          _dropDummy.updateMatrix();
          drops.setMatrixAt(i, _dropDummy.matrix);
        }
        drops.instanceMatrix.needsUpdate = true;
      }
    }
  }, -1);

  return (
    <group ref={rootGroupRef} name="layer-2-line-and-float">
      <Line
        ref={lineRef}
        points={INITIAL_LINE_POINTS as [number, number, number][]}
        color="#F4FAFC"
        lineWidth={1.65}
        transparent
        opacity={0.84}
        frustumCulled={false}
      />

      {/* Detailed ~1.5x Vietnamese elongated bobber (`LatheGeometry`) — vivid #FF5A36 focal point */}
      <group ref={floatGroupRef} position={[0, 0, -4.0]}>
        <mesh position={[0, -0.116, 0]} geometry={assets.geoms.keel} material={assets.keelMat} />
        <mesh
          position={[0, -0.158, 0]}
          geometry={assets.geoms.leadWeight}
          material={assets.brassMat}
        />
        <mesh geometry={assets.geoms.belly} material={assets.bellyMat} />
        <mesh geometry={assets.geoms.collar} material={assets.collarGoldMat} />
        <mesh geometry={assets.geoms.antenna} material={assets.tipOrangeMat} />
        <mesh
          position={[0, 0.128, 0]}
          geometry={assets.geoms.bandLower}
          material={assets.stripeCreamMat}
        />
        <mesh
          position={[0, 0.186, 0]}
          geometry={assets.geoms.bandUpper}
          material={assets.stripeCreamMat}
        />
        <mesh
          position={[0, 0.214, 0]}
          geometry={assets.geoms.accentBand}
          material={assets.keelMat}
        />
        <mesh
          position={[0, 0.256, 0]}
          geometry={assets.geoms.tipBead}
          material={assets.tipBeadMat}
        />
        <mesh
          ref={glowHaloRef}
          position={[0, 0.256, 0]}
          geometry={assets.glowHaloGeom}
          material={assets.glowHaloMat}
          visible={false}
        />
      </group>

      {/* Lightweight splashdown / bite / breach water droplets */}
      <instancedMesh
        ref={dropletsRef}
        args={[assets.dropletGeom, assets.dropletMat, dropletCount]}
        visible={false}
        frustumCulled={false}
      />
    </group>
  );
}
