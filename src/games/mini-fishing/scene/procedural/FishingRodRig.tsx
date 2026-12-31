'use client';

import * as React from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

import { BALANCE } from '@/games/mini-fishing/config/balance';
import { computeHookedRodBend } from '@/games/mini-fishing/core/bite';
import {
  computeCameraRigConfig,
  computeRodCameraAnchors,
} from '@/games/mini-fishing/core/cameraProjection';
import {
  buildRodFrameQuaternion,
  createFlexibleRodBlankGeometry,
  evaluateRodBlankPoint,
  mergeBakedGeometries,
  type MergeGeometryPart,
  ROD_GUIDE_FRACTIONS,
  updateFlexibleRodBlankGeometry,
} from '@/games/mini-fishing/scene/procedural/rodGeometry';
import {
  createBambooBlankTexture,
  createCorkTexture,
  createReelSideplateTexture,
  createSpoolLineTexture,
} from '@/games/mini-fishing/scene/procedural/rodTextures';
import { createSoftToonGradientMap } from '@/games/mini-fishing/scene/procedural/toonMaterial';
import { useFishingStore } from '@/games/mini-fishing/store/fishingStore';

// Balanced roll (-0.11 X): dead-center between leftward (-0.34) and rightward (+0.08) lean,
// keeping guides vertical above the rod and spool angled gently ~+6 deg up-right like the reference pose.
const PREFERRED_ROD_UP = new THREE.Vector3(-0.11, 0.993, 0.02).normalize();
const _curvePos = new THREE.Vector3();
const _curveTan = new THREE.Vector3();
const _normalTop = new THREE.Vector3();
const _upY = new THREE.Vector3(0, 1, 0);
const _worldPt = new THREE.Vector3();
const _guideQuat = new THREE.Quaternion();

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

export interface RodAssemblyProps {
  /** Total length of the flexible blank above the foregrip. */
  readonly blankLength: number;
  /** Length of the cork butt behind the reel seat. */
  readonly buttLength: number;
  /** Current normalized cantilever bend `[0..1]`. Used in standalone gallery mode. */
  readonly galleryBend?: number;
  /** Continuous reel crank spin radians. Used in standalone gallery mode. */
  readonly galleryReelSpinRad?: number;
  /** Optional ref for updating blank mesh & guides directly from first-person useFrame. */
  readonly blankMeshRef?: React.RefObject<THREE.Mesh | null>;
  readonly guideRefs?: React.RefObject<(THREE.Group | null)[]>;
  readonly crankGroupRef?: React.RefObject<THREE.Group | null>;
  readonly spoolMeshRef?: React.RefObject<THREE.Mesh | null>;
  readonly spoolExitRef?: React.RefObject<THREE.Object3D | null>;
}

const FOREGRIP_START = 0.068;
const FOREGRIP_LENGTH = 0.125;
const BLANK_START_Y = FOREGRIP_START + FOREGRIP_LENGTH;
const BLANK_BASE_RADIUS = 0.0112;
const BLANK_TIP_RADIUS = 0.0034;

/**
 * Reusable detailed procedural fishing rod & vintage drum reel assembly (NO hand/arm).
 * Shared verbatim between the live first-person lake scene (`FishingRodRig`) and `mf_gallery=1`.
 */
export function FishingRodAssembly({
  blankLength,
  buttLength,
  galleryBend,
  galleryReelSpinRad,
  blankMeshRef,
  guideRefs,
  crankGroupRef,
  spoolMeshRef,
  spoolExitRef,
}: RodAssemblyProps) {
  const localBlankRef = React.useRef<THREE.Mesh | null>(null);
  const localGuideRefs = React.useRef<(THREE.Group | null)[]>([]);
  const localCrankRef = React.useRef<THREE.Group | null>(null);
  const localSpoolRef = React.useRef<THREE.Mesh | null>(null);

  const activeBlankRef = blankMeshRef ?? localBlankRef;
  const activeGuideRefs = guideRefs ?? localGuideRefs;
  const activeCrankRef = crankGroupRef ?? localCrankRef;
  const activeSpoolRef = spoolMeshRef ?? localSpoolRef;

  const assets = React.useMemo(() => {
    const gradientMap = createSoftToonGradientMap();
    const corkTex = createCorkTexture();
    const blankTex = createBambooBlankTexture();
    const sideplateTex = createReelSideplateTexture();
    const spoolTex = createSpoolLineTexture();

    const blankGeom = createFlexibleRodBlankGeometry(10, 22);
    updateFlexibleRodBlankGeometry(
      blankGeom,
      BLANK_BASE_RADIUS,
      BLANK_TIP_RADIUS,
      blankLength,
      0.05,
    );

    const corkMat = new THREE.MeshToonMaterial({ map: corkTex, color: '#F2DEC0', gradientMap });
    const foregripMat = new THREE.MeshToonMaterial({ color: '#4A2C1D', gradientMap });
    const blankMat = new THREE.MeshToonMaterial({ map: blankTex, color: '#F6E3C6', gradientMap });
    const aluminumMat = new THREE.MeshStandardMaterial({
      color: '#C7D3DC',
      metalness: 0.62,
      roughness: 0.34,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: '#46525C',
      metalness: 0.58,
      roughness: 0.4,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#DFB664',
      metalness: 0.6,
      roughness: 0.32,
    });
    const sideplateMat = new THREE.MeshStandardMaterial({
      map: sideplateTex,
      roughness: 0.38,
      metalness: 0.25,
    });
    const spoolMat = new THREE.MeshToonMaterial({ map: spoolTex, color: '#FFFDF7', gradientMap });
    const knobMat = new THREE.MeshToonMaterial({ color: '#F0C04E', gradientMap });
    const wrapMat = new THREE.MeshToonMaterial({ color: '#3B2318', gradientMap });
    const rubyTipMat = new THREE.MeshBasicMaterial({ color: '#E8432E' });

    // Merge static same-material handle/reel/crank/guide sub-parts to cut ~35 draw calls cleanly (05 Section 5)
    const staticAluminumGeom = mergeBakedGeometries([
      { geometry: new THREE.CylinderGeometry(0.0168, 0.0172, 0.115, 16), position: [0, 0.01, 0] },
      { geometry: new THREE.BoxGeometry(0.015, 0.058, 0.012), position: [0, 0.01, 0.016] },
      { geometry: new THREE.BoxGeometry(0.026, 0.022, 0.032), position: [0, 0.01, 0.034] },
      {
        geometry: new THREE.CylinderGeometry(0.041, 0.041, 0.004, 22),
        position: [-0.035, 0.01, 0.058],
        rotation: [0, 0, Math.PI / 2],
      },
      {
        geometry: new THREE.CylinderGeometry(0.041, 0.041, 0.004, 22),
        position: [0.035, 0.01, 0.058],
        rotation: [0, 0, Math.PI / 2],
      },
      {
        geometry: new THREE.CylinderGeometry(0.0465, 0.0465, 0.011, 24),
        position: [-0.041, 0.01, 0.058],
        rotation: [0, 0, Math.PI / 2],
      },
      {
        geometry: new THREE.CylinderGeometry(0.0465, 0.0465, 0.011, 24),
        position: [0.041, 0.01, 0.058],
        rotation: [0, 0, Math.PI / 2],
      },
      {
        geometry: new THREE.CylinderGeometry(0.0032, 0.0032, 0.084, 8),
        position: [0, 0.051, 0.072],
        rotation: [0, 0, Math.PI / 2],
      },
      {
        geometry: new THREE.CylinderGeometry(0.0032, 0.0032, 0.084, 8),
        position: [0, 0.028, 0.098],
        rotation: [0, 0, Math.PI / 2],
      },
      {
        geometry: new THREE.CylinderGeometry(0.0032, 0.0032, 0.084, 8),
        position: [0, -0.026, 0.08],
        rotation: [0, 0, Math.PI / 2],
      },
      {
        geometry: new THREE.CylinderGeometry(0.0032, 0.0032, 0.084, 8),
        position: [0, -0.016, 0.025],
        rotation: [0, 0, Math.PI / 2],
      },
    ]);

    const staticBrassGeom = mergeBakedGeometries([
      {
        geometry: new THREE.CylinderGeometry(0.0198, 0.0185, 0.014, 16),
        position: [0, -0.048 - buttLength, 0],
      },
      { geometry: new THREE.CylinderGeometry(0.0184, 0.0184, 0.01, 16), position: [0, -0.048, 0] },
      {
        geometry: new THREE.CylinderGeometry(0.011, 0.012, 0.006, 16),
        position: [-0.049, 0.01, 0.058],
        rotation: [0, 0, Math.PI / 2],
      },
      {
        geometry: new THREE.CylinderGeometry(0.0124, 0.015, 0.014, 16),
        position: [0, BLANK_START_Y, 0],
      },
    ]);

    const staticDarkMetalGeom = mergeBakedGeometries([
      { geometry: new THREE.CylinderGeometry(0.0192, 0.0192, 0.02, 16), position: [0, -0.028, 0] },
      { geometry: new THREE.CylinderGeometry(0.019, 0.0182, 0.022, 16), position: [0, 0.052, 0] },
      { geometry: new THREE.TorusGeometry(0.0065, 0.0018, 8, 12), position: [0, 0.051, 0.078] },
      {
        geometry: new THREE.CylinderGeometry(0.015, 0.017, 0.007, 10),
        position: [0.05, 0.01, 0.058],
        rotation: [0, 0, Math.PI / 2],
      },
    ]);

    const staticSideplatesGeom = mergeBakedGeometries([
      {
        geometry: new THREE.CircleGeometry(0.0435, 24),
        position: [-0.0472, 0.01, 0.058],
        rotation: [0, -Math.PI / 2, 0],
      },
      {
        geometry: new THREE.CircleGeometry(0.042, 24),
        position: [0.0472, 0.01, 0.058],
        rotation: [0, Math.PI / 2, 0],
      },
    ]);

    const crankMetalGeom = mergeBakedGeometries([
      {
        geometry: new THREE.BoxGeometry(0.0055, 0.048, 0.01),
        position: [0.003, 0.008, 0.023],
        rotation: [1.24, 0, 0],
      },
      {
        geometry: new THREE.CylinderGeometry(0.004, 0.004, 0.012, 8),
        position: [0.007, 0.015, 0.044],
        rotation: [0.75, 0, -0.65],
      },
    ]);

    const guideGeoms = ROD_GUIDE_FRACTIONS.map((frac, idx) => {
      const isTip = idx === ROD_GUIDE_FRACTIONS.length - 1;
      const scale = 1 - frac * 0.56;
      const ringRadius = isTip ? 0.0055 : 0.0115 * scale;
      const standoffZ = isTip ? 0.006 : 0.018 * scale + 0.007;
      const blankR =
        BLANK_BASE_RADIUS + (BLANK_TIP_RADIUS - BLANK_BASE_RADIUS) * Math.pow(frac, 0.85);

      const metalParts: MergeGeometryPart[] = [
        {
          geometry: new THREE.TorusGeometry(
            ringRadius,
            isTip ? 0.0014 : 0.0019 * (0.65 + 0.35 * scale),
            8,
            16,
          ),
          position: [0, isTip ? 0.013 : 0.001, blankR + standoffZ],
          rotation: [Math.PI / 2, 0, 0],
        },
      ];
      if (!isTip) {
        metalParts.push(
          {
            geometry: new THREE.CylinderGeometry(0.0013, 0.0016, standoffZ * 1.15, 6),
            position: [0, -0.007, blankR + standoffZ * 0.45],
            rotation: [0.42, 0, 0],
          },
          {
            geometry: new THREE.CylinderGeometry(0.0012, 0.0014, standoffZ * 1.05, 6),
            position: [0, 0.005, blankR + standoffZ * 0.48],
            rotation: [-0.25, 0, 0],
          },
        );
      }

      const accentGeom = isTip
        ? mergeBakedGeometries([
            { geometry: new THREE.CylinderGeometry(blankR + 0.0014, blankR + 0.0016, 0.018, 10) },
            { geometry: new THREE.SphereGeometry(0.0065, 10, 10), position: [0, 0.011, 0] },
          ])
        : mergeBakedGeometries([
            { geometry: new THREE.CylinderGeometry(blankR + 0.0014, blankR + 0.0016, 0.022, 10) },
            {
              geometry: new THREE.TorusGeometry(ringRadius * 0.82, 0.0011, 6, 14),
              position: [0, 0.001, blankR + standoffZ],
              rotation: [Math.PI / 2, 0, 0],
            },
          ]);

      return {
        isTip,
        initY: BLANK_START_Y + frac * blankLength,
        metalGeom: mergeBakedGeometries(metalParts),
        accentGeom,
      };
    });

    return {
      gradientMap,
      corkTex,
      blankTex,
      sideplateTex,
      spoolTex,
      blankGeom,
      staticAluminumGeom,
      staticBrassGeom,
      staticDarkMetalGeom,
      staticSideplatesGeom,
      crankMetalGeom,
      guideGeoms,
      corkMat,
      foregripMat,
      blankMat,
      aluminumMat,
      darkMetalMat,
      brassMat,
      sideplateMat,
      spoolMat,
      knobMat,
      wrapMat,
      rubyTipMat,
    };
  }, [blankLength, buttLength]);

  React.useEffect(() => {
    return () => {
      assets.gradientMap.dispose();
      assets.corkTex.dispose();
      assets.blankTex.dispose();
      assets.sideplateTex.dispose();
      assets.spoolTex.dispose();
      assets.blankGeom.dispose();
      assets.staticAluminumGeom.dispose();
      assets.staticBrassGeom.dispose();
      assets.staticDarkMetalGeom.dispose();
      assets.staticSideplatesGeom.dispose();
      assets.crankMetalGeom.dispose();
      for (const g of assets.guideGeoms) {
        g.metalGeom.dispose();
        g.accentGeom.dispose();
      }
      assets.corkMat.dispose();
      assets.foregripMat.dispose();
      assets.blankMat.dispose();
      assets.aluminumMat.dispose();
      assets.darkMetalMat.dispose();
      assets.brassMat.dispose();
      assets.sideplateMat.dispose();
      assets.spoolMat.dispose();
      assets.knobMat.dispose();
      assets.wrapMat.dispose();
      assets.rubyTipMat.dispose();
    };
  }, [assets]);

  // Synchronize standalone gallery mode props cleanly when driven by gallery sliders
  React.useEffect(() => {
    if (galleryBend === undefined) {
      return;
    }
    updateFlexibleRodBlankGeometry(
      assets.blankGeom,
      BLANK_BASE_RADIUS,
      BLANK_TIP_RADIUS,
      blankLength,
      galleryBend,
    );
    for (let i = 0; i < ROD_GUIDE_FRACTIONS.length; i += 1) {
      const s = ROD_GUIDE_FRACTIONS[i]!;
      const g = activeGuideRefs.current[i];
      if (!g) {
        continue;
      }
      evaluateRodBlankPoint(s, blankLength, galleryBend, _curvePos, _curveTan);
      g.position.set(_curvePos.x, BLANK_START_Y + _curvePos.y, _curvePos.z);
      _guideQuat.setFromUnitVectors(_upY, _curveTan);
      g.quaternion.copy(_guideQuat);
    }
  }, [assets.blankGeom, blankLength, galleryBend, activeGuideRefs]);

  React.useEffect(() => {
    if (galleryReelSpinRad === undefined) {
      return;
    }
    if (activeCrankRef.current) {
      activeCrankRef.current.rotation.x = galleryReelSpinRad;
    }
    if (activeSpoolRef.current) {
      activeSpoolRef.current.rotation.x = galleryReelSpinRad * 2.1;
    }
  }, [galleryReelSpinRad, activeCrankRef, activeSpoolRef]);

  return (
    <group name="fishing-rod-assembly">
      {/* 1. Lower warm cork butt handle & espresso foregrip */}
      <mesh position={[0, -0.048 - buttLength * 0.5, 0]} material={assets.corkMat}>
        <cylinderGeometry args={[0.0175, 0.0195, buttLength, 16]} />
      </mesh>
      <mesh position={[0, FOREGRIP_START + FOREGRIP_LENGTH * 0.5, 0]} material={assets.foregripMat}>
        <cylinderGeometry args={[0.0145, 0.0172, FOREGRIP_LENGTH, 16]} />
      </mesh>

      {/* 2. Merged static metal reel seat, drum frame, brass collars & vintage sideplates (4 draw calls total!) */}
      <mesh geometry={assets.staticAluminumGeom} material={assets.aluminumMat} />
      <mesh geometry={assets.staticBrassGeom} material={assets.brassMat} />
      <mesh geometry={assets.staticDarkMetalGeom} material={assets.darkMetalMat} />
      <mesh geometry={assets.staticSideplatesGeom} material={assets.sideplateMat} />

      {/* 3. Dynamic rotating reel spool + crank handle & line exit anchor */}
      <group position={[0, 0.01, 0.058]} name="vintage-drum-reel">
        <mesh ref={activeSpoolRef} rotation={[0, 0, Math.PI / 2]} material={assets.spoolMat}>
          <cylinderGeometry args={[0.036, 0.036, 0.068, 22]} />
        </mesh>
        <object3D ref={spoolExitRef} position={[0, 0.042, 0.02]} />

        <group ref={activeCrankRef} position={[0.056, 0, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2]} material={assets.brassMat}>
            <cylinderGeometry args={[0.007, 0.007, 0.008, 12]} />
          </mesh>
          <mesh geometry={assets.crankMetalGeom} material={assets.aluminumMat} />
          <mesh
            position={[0.014, 0.017, 0.048]}
            rotation={[0.75, 0, -0.65]}
            material={assets.knobMat}
          >
            <capsuleGeometry args={[0.01, 0.017, 8, 12]} />
          </mesh>
        </group>
      </group>

      {/* 4. Flexible tapered warm bamboo/cedar blank (updates in-place by `bend`) */}
      <mesh
        ref={activeBlankRef}
        position={[0, BLANK_START_Y, 0]}
        geometry={assets.blankGeom}
        material={assets.blankMat}
      />

      {/* 5. 5 metallic line guides + crimson-accented tip-top guide (2 draw calls each instead of 5!) */}
      {assets.guideGeoms.map((g, idx) => (
        <group
          key={`guide-${idx}`}
          position={[0, g.initY, 0]}
          ref={(el) => {
            activeGuideRefs.current[idx] = el;
          }}
        >
          <mesh geometry={g.accentGeom} material={g.isTip ? assets.rubyTipMat : assets.wrapMat} />
          <mesh geometry={g.metalGeom} material={assets.aluminumMat} />
        </group>
      ))}
    </group>
  );
}

/**
 * Layer 1 (Stage 1b): Standalone first-person fishing rod & vintage drum reel locked cleanly
 * in camera space (no hand/arm), bending dynamically under cast/retrieve/fish load and exporting
 * exact world positions of `[spoolExit, guide0..4, tipTop]` for zero-allocation line threading.
 */
export function FishingRodRig() {
  const size = useThree((state) => state.size);
  const rigGroupRef = React.useRef<THREE.Group | null>(null);
  const pivotGroupRef = React.useRef<THREE.Group | null>(null);
  const blankMeshRef = React.useRef<THREE.Mesh | null>(null);
  const guideRefs = React.useRef<(THREE.Group | null)[]>([]);
  const crankGroupRef = React.useRef<THREE.Group | null>(null);
  const spoolMeshRef = React.useRef<THREE.Mesh | null>(null);
  const spoolExitRef = React.useRef<THREE.Object3D | null>(null);
  const lastAppliedBendRef = React.useRef<number>(-1);

  const layout = React.useMemo(() => {
    const camCfg = computeCameraRigConfig(size.width, size.height);
    const anchors = computeRodCameraAnchors(camCfg);

    const butt = new THREE.Vector3(
      anchors.rodButtAnchor.x,
      anchors.rodButtAnchor.y,
      anchors.rodButtAnchor.z,
    );
    const reel = new THREE.Vector3(anchors.reelMount.x, anchors.reelMount.y, anchors.reelMount.z);
    const tip = new THREE.Vector3(anchors.rodTipRest.x, anchors.rodTipRest.y, anchors.rodTipRest.z);

    const rodVec = tip.clone().sub(reel);
    const forwardLen = rodVec.length();
    const rodDir = rodVec.clone().normalize();
    const buttLen = Math.max(0.24, butt.distanceTo(reel) + 0.14);
    const blankLength = Math.max(1.0, forwardLen - BLANK_START_Y);
    const baseQuat = buildRodFrameQuaternion(rodDir, PREFERRED_ROD_UP);

    return {
      reel,
      buttLen,
      blankLength,
      baseQuat,
    };
  }, [size.width, size.height]);

  useFrame((state, delta) => {
    const rig = rigGroupRef.current;
    const pivot = pivotGroupRef.current;
    const blankMesh = blankMeshRef.current;
    if (!rig || !pivot || !blankMesh) {
      return;
    }

    // Lock rod rig strictly to fixed first-person camera transform (AV-05)
    rig.position.copy(state.camera.position);
    rig.quaternion.copy(state.camera.quaternion);

    const runtime = useFishingStore.getState().runtime;
    const phase = runtime.core.phase;
    const t = runtime.phaseProgress;
    const totalS = runtime.totalElapsedS;
    const dt = Math.min(delta, 0.25);

    // Calm resting micro-sway + eased cast/retrieve animations
    let pitchDelta = Math.sin(totalS * 1.15) * 0.0055;
    let yawDelta = Math.cos(totalS * 0.8) * 0.0035;
    let heaveY = Math.sin(totalS * 1.15) * 0.0028;
    let targetBend = 0.05 + Math.sin(totalS * 1.4) * 0.008;
    let shakePitch = 0;
    let shakeRoll = 0;
    let reelSpinSpeed = 0;

    if (phase === 'CASTING') {
      if (t < 0.34) {
        const u = easeInOutCubic(t / 0.34);
        pitchDelta = 0.24 * u;
        yawDelta = -0.05 * u;
        heaveY = 0.024 * u;
        targetBend = 0.05 + 0.16 * u;
        shakePitch = 0.0014 * u;
      } else if (t < 0.62) {
        const u = easeOutCubic((t - 0.34) / 0.28);
        pitchDelta = 0.24 - 0.42 * u;
        yawDelta = -0.05 + 0.07 * u;
        heaveY = 0.024 - 0.038 * u;
        targetBend = 0.24 * Math.sin(u * Math.PI) + 0.06;
        shakePitch = -0.003 * Math.sin(u * Math.PI);
        shakeRoll = -0.0016 * Math.sin(u * Math.PI);
        reelSpinSpeed = -12 * Math.sin(u * Math.PI); // Free-spool line payout spin
      } else {
        const u = easeInOutCubic((t - 0.62) / 0.38);
        pitchDelta = -0.18 * (1 - u);
        yawDelta = 0.02 * (1 - u);
        heaveY = -0.014 * (1 - u);
        targetBend = 0.08 + 0.06 * Math.sin(u * Math.PI * 2) * (1 - u);
      }
    } else if (phase === 'WAITING') {
      const escapeElapsed = runtime.core.escapeBounceElapsedS;
      if (escapeElapsed !== null) {
        const u = Math.min(1, escapeElapsed / BALANCE.timingS.escapeBounce);
        const springBack = Math.exp(-5 * u) * Math.sin(u * Math.PI * 2.5);
        targetBend = 0.065 + 0.09 * Math.abs(springBack);
        pitchDelta = 0.03 * Math.exp(-5 * u);
      } else {
        targetBend = 0.065 + Math.sin(totalS * 1.8) * 0.012;
      }
    } else if (phase === 'BITING') {
      // GP-21: Distinct rod bend in [0.15..0.25] + tip tremble & tug pulses synced to bobber dips
      const e = runtime.core.phaseElapsedS;
      const [minBitBend, maxBitBend] = BALANCE.rodBendRange.biting;
      const initialDipPulse =
        e < BALANCE.timingS.biteInitialDip
          ? Math.sin((e / BALANCE.timingS.biteInitialDip) * Math.PI)
          : 0;
      const tugPulse = Math.pow(Math.max(0, Math.sin(e * 4.2)), 4);
      const bendNorm = Math.min(1, 0.35 + 0.55 * initialDipPulse + 0.38 * tugPulse);
      const tremble = Math.sin(totalS * 28) * 0.012;
      targetBend = Math.max(
        minBitBend,
        Math.min(maxBitBend, minBitBend + (maxBitBend - minBitBend) * bendNorm + tremble),
      );
      pitchDelta = -0.025 - 0.028 * initialDipPulse - 0.018 * tugPulse;
      yawDelta = Math.sin(totalS * 18) * 0.008;
      heaveY = -0.008 * initialDipPulse;
      shakePitch = -0.0018 * initialDipPulse - 0.001 * tugPulse;
      shakeRoll = Math.sin(totalS * 22) * 0.0009;
    } else if (phase === 'HOOKED') {
      // 4.5s HOOKED (B12):
      // - 0.00..0.08: crisp hook-set snap
      // - 0.08..0.80 (3.24s): intense underwater tug-of-war with 3 distinct fish surges & hard cranking
      // - 0.80..1.00 (0.90s): dramatic water breach hoist seamlessly handing off into SHOWING
      const weightNorm = runtime.core.activeCatch?.weightNorm ?? 0.5;
      const peakBend = computeHookedRodBend(weightNorm);
      const hoistEndBend = 0.26 + 0.12 * weightNorm;

      if (t < 0.08) {
        const u = easeOutCubic(t / 0.08);
        pitchDelta = 0.18 * u;
        heaveY = 0.022 * u;
        targetBend = 0.2 + (peakBend - 0.2) * u;
        shakePitch = 0.0038 * Math.sin(u * Math.PI);
        shakeRoll = -0.0022 * Math.sin(u * Math.PI);
        reelSpinSpeed = 12 * u;
      } else if (t < 0.8) {
        const u = (t - 0.08) / 0.72;
        // 3 rhythmic fish fight runs (pulling hard left, right, then deep dive near bank)
        const surgeWave = Math.sin(u * Math.PI * 3);
        const surgeLoad = Math.abs(surgeWave);
        const fightTremble = Math.sin(totalS * 18) * (0.032 + 0.025 * weightNorm);

        pitchDelta = 0.14 - 0.09 * surgeLoad + 0.08 * u;
        yawDelta = surgeWave * (0.048 + 0.032 * weightNorm);
        heaveY = 0.018 - 0.014 * surgeLoad + Math.sin(totalS * 12) * 0.006;
        targetBend = Math.min(0.92, peakBend * (0.86 + 0.16 * surgeLoad) + fightTremble);
        shakePitch =
          Math.sin(totalS * 17) * (0.0018 + 0.0016 * weightNorm) * (0.6 + 0.4 * surgeLoad);
        shakeRoll = Math.cos(totalS * 14) * (0.0015 + 0.0013 * weightNorm);
        // Reel slows slightly while fish surges away, speeds up briskly on pull-in!
        reelSpinSpeed = 12.5 + 8.5 * (1 - surgeLoad);
      } else {
        const u = easeInOutCubic((t - 0.8) / 0.2);
        pitchDelta = 0.22 + 0.03 * Math.sin(u * Math.PI);
        yawDelta = 0;
        heaveY = 0.024;
        targetBend = peakBend * 0.88 * (1 - u) + hoistEndBend * u;
        shakePitch = 0.002 * Math.sin(u * Math.PI);
        reelSpinSpeed = 14 * (1 - u * 0.65);
      }
    } else if (phase === 'SHOWING') {
      // Steam-style catch showcase (100% gravity-accurate):
      // Swing the rod smoothly aside to the right while keeping its tip ELEVATED above the fish's mouth
      // so the fish genuinely hangs downward from the taut line and the bobber stays cleanly above its head!
      const weightNorm = runtime.core.activeCatch?.weightNorm ?? 0.5;
      const hoistStartBend = 0.26 + 0.12 * weightNorm;
      const enterTuck = t < 0.24 ? easeInOutCubic(t / 0.24) : 1;
      const exitReturn = t > 0.84 ? easeInOutCubic((t - 0.84) / 0.16) : 0;
      const asideWeight = enterTuck * (1 - exitReturn);

      // Continuous handoff from HOOKED t=1.0 (pitch=0.22, yaw=0, heaveY=0.024) -> high right-aside hold -> IDLE (0)
      const startCarry = 1 - enterTuck;
      pitchDelta = 0.22 * startCarry + 0.16 * asideWeight + Math.sin(totalS * 1.6) * 0.004;
      yawDelta = -0.24 * asideWeight;
      heaveY = 0.024 * startCarry + 0.02 * asideWeight;
      targetBend = hoistStartBend * startCarry + 0.09 * asideWeight + 0.05 * exitReturn;
    } else if (phase === 'RETRIEVING') {
      if (t < 0.58) {
        const u = easeInOutCubic(t / 0.58);
        pitchDelta = 0.22 * u;
        heaveY = 0.026 * u;
        targetBend = 0.07 + 0.15 * Math.sin(u * Math.PI);
        shakePitch = 0.002 * Math.sin(u * Math.PI);
        reelSpinSpeed = 9.5; // Smooth classic crank reeling!
      } else {
        const u = easeInOutCubic((t - 0.58) / 0.42);
        pitchDelta = 0.22 * (1 - u);
        heaveY = 0.026 * (1 - u);
        targetBend = 0.06 + 0.04 * (1 - u);
        reelSpinSpeed = 9.5 * (1 - u);
      }
    }

    // Smoothly approach target bend & spin vintage reel crank/spool
    runtime.rodBend += (targetBend - runtime.rodBend) * Math.min(1, dt * 12);
    runtime.reelSpinRad += reelSpinSpeed * dt;

    if (crankGroupRef.current) {
      crankGroupRef.current.rotation.x = runtime.reelSpinRad;
    }
    if (spoolMeshRef.current) {
      spoolMeshRef.current.rotation.x = runtime.reelSpinRad * 2.2;
    }

    // Update flexible blank vertices in-place only when bend changed visibly (0 allocations)
    if (Math.abs(runtime.rodBend - lastAppliedBendRef.current) > 0.0005) {
      updateFlexibleRodBlankGeometry(
        blankMesh.geometry,
        BLANK_BASE_RADIUS,
        BLANK_TIP_RADIUS,
        layout.blankLength,
        runtime.rodBend,
      );
      lastAppliedBendRef.current = runtime.rodBend;
    }

    // Align every metallic line guide along the exact curved rod spline
    for (let i = 0; i < ROD_GUIDE_FRACTIONS.length; i += 1) {
      const s = ROD_GUIDE_FRACTIONS[i]!;
      const g = guideRefs.current[i];
      if (!g) {
        continue;
      }
      evaluateRodBlankPoint(s, layout.blankLength, runtime.rodBend, _curvePos, _curveTan);
      g.position.set(_curvePos.x, BLANK_START_Y + _curvePos.y, _curvePos.z);
      _guideQuat.setFromUnitVectors(_upY, _curveTan);
      g.quaternion.copy(_guideQuat);
    }

    pivot.position.set(layout.reel.x, layout.reel.y + heaveY, layout.reel.z);
    pivot.rotation.set(pitchDelta, yawDelta, 0);

    runtime.cameraShakePitchRad = shakePitch;
    runtime.cameraShakeRollRad = shakeRoll;

    rig.updateMatrixWorld(true);

    // Export exact world positions: [spoolExit, guide0..4, tipTop] for continuous line threading!
    const anchorsOut = runtime.rodLineWorld;
    if (spoolExitRef.current && anchorsOut[0]) {
      _worldPt.set(0, 0, 0);
      spoolExitRef.current.localToWorld(_worldPt);
      anchorsOut[0][0] = _worldPt.x;
      anchorsOut[0][1] = _worldPt.y;
      anchorsOut[0][2] = _worldPt.z;
    }

    for (let i = 0; i < ROD_GUIDE_FRACTIONS.length; i += 1) {
      const s = ROD_GUIDE_FRACTIONS[i]!;
      const g = guideRefs.current[i];
      const outSlot = anchorsOut[i + 1];
      if (!g || !outSlot) {
        continue;
      }
      const isTip = i === ROD_GUIDE_FRACTIONS.length - 1;
      const scale = 1 - s * 0.56;
      const standoffZ = isTip ? 0.006 : 0.018 * scale + 0.007;
      const blankR = BLANK_BASE_RADIUS + (BLANK_TIP_RADIUS - BLANK_BASE_RADIUS) * Math.pow(s, 0.85);
      _normalTop.set(0, isTip ? 0.013 : 0.001, blankR + standoffZ);
      g.localToWorld(_normalTop);
      outSlot[0] = _normalTop.x;
      outSlot[1] = _normalTop.y;
      outSlot[2] = _normalTop.z;

      if (isTip) {
        runtime.rodTipWorld[0] = _normalTop.x;
        runtime.rodTipWorld[1] = _normalTop.y;
        runtime.rodTipWorld[2] = _normalTop.z;
      }
    }
  }, -2);

  return (
    <group ref={rigGroupRef} name="layer-1-fishing-rod">
      <group ref={pivotGroupRef} position={[layout.reel.x, layout.reel.y, layout.reel.z]}>
        <group quaternion={layout.baseQuat}>
          <FishingRodAssembly
            blankLength={layout.blankLength}
            buttLength={layout.buttLen}
            blankMeshRef={blankMeshRef}
            guideRefs={guideRefs}
            crankGroupRef={crankGroupRef}
            spoolMeshRef={spoolMeshRef}
            spoolExitRef={spoolExitRef}
          />
        </group>
      </group>
    </group>
  );
}
