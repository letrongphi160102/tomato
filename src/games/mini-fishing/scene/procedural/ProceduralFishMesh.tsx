'use client';

import * as React from 'react';
import * as THREE from 'three';

import type { FishPreset, Species } from '@/games/mini-fishing/config/species';
import {
  buildProceduralFishGeometries,
  buildProceduralPrawnGeometries,
} from '@/games/mini-fishing/scene/procedural/fishGeometry';
import {
  createFishSkinTexture,
  createPrawnShellTexture,
} from '@/games/mini-fishing/scene/procedural/fishTextures';
import { createSoftToonGradientMap } from '@/games/mini-fishing/scene/procedural/toonMaterial';

export interface ProceduralFishMeshProps {
  readonly species: Species;
  /** Optional ref to drive live lateral tail swish (`rotation.x`) in `useFrame`. */
  readonly tailPivotRef?: React.RefObject<THREE.Group | null>;
}

const DEFAULT_FALLBACK_PRESET: FishPreset = {
  shape: 'oval',
  colors: { back: '#5E7272', side: '#9AAAA4', belly: '#E6E4DA', fin: '#8C7A74' },
  pattern: 'none',
  barbelPairs: 0,
  tail: 'rounded',
};

function PrawnAssembly({
  preset,
  tailPivotRef,
}: {
  readonly preset: FishPreset;
  readonly tailPivotRef?: React.RefObject<THREE.Group | null>;
}) {
  const resources = React.useMemo(() => {
    const gradientMap = createSoftToonGradientMap();
    const shellTex = createPrawnShellTexture(preset);
    const geoms = buildProceduralPrawnGeometries();

    const shellMat = new THREE.MeshToonMaterial({
      map: shellTex,
      color: '#FFFFFF',
      gradientMap,
    });
    const clawMat = new THREE.MeshToonMaterial({
      color: preset.colors.fin, // Vivid cobalt-blue #2F5FA8 pincer claws
      gradientMap,
    });
    const fanMat = new THREE.MeshToonMaterial({
      color: preset.colors.back,
      gradientMap,
      side: THREE.DoubleSide,
    });
    const legMat = new THREE.MeshToonMaterial({
      color: preset.colors.side,
      gradientMap,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: '#141B22' });
    const glintMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
    const eyeGeom = new THREE.SphereGeometry(0.017, 10, 8);
    const glintGeom = new THREE.SphereGeometry(0.0055, 8, 6);

    return {
      gradientMap,
      shellTex,
      geoms,
      shellMat,
      clawMat,
      fanMat,
      legMat,
      eyeMat,
      glintMat,
      eyeGeom,
      glintGeom,
    };
  }, [preset]);

  React.useEffect(() => {
    return () => {
      resources.gradientMap.dispose();
      resources.shellTex.dispose();
      resources.geoms.dispose();
      resources.shellMat.dispose();
      resources.clawMat.dispose();
      resources.fanMat.dispose();
      resources.legMat.dispose();
      resources.eyeMat.dispose();
      resources.glintMat.dispose();
      resources.eyeGeom.dispose();
      resources.glintGeom.dispose();
    };
  }, [resources]);

  const fanAngles = [-0.46, -0.23, 0, 0.23, 0.46] as const;

  return (
    <group name="procedural-prawn">
      {/* Cephalothorax & curved rostrum */}
      <mesh geometry={resources.geoms.carapace} material={resources.shellMat} />
      <mesh geometry={resources.geoms.rostrum} material={resources.shellMat} />

      {/* 5 overlapping curved abdominal segments */}
      {resources.geoms.abdomenSegments.map((segGeom, idx) => (
        <mesh key={`abd-${idx}`} geometry={segGeom} material={resources.shellMat} />
      ))}

      {/* Prominent glossy black stalked eyes */}
      <mesh
        position={[-0.01, -0.14, 0.044]}
        geometry={resources.eyeGeom}
        material={resources.eyeMat}
      />
      <mesh
        position={[-0.003, -0.135, 0.056]}
        geometry={resources.glintGeom}
        material={resources.glintMat}
      />
      <mesh
        position={[-0.01, -0.14, -0.044]}
        geometry={resources.eyeGeom}
        material={resources.eyeMat}
      />
      <mesh
        position={[-0.003, -0.135, -0.056]}
        geometry={resources.glintGeom}
        material={resources.glintMat}
      />

      {/* Iconic long vibrant blue pincer arms & open chelae */}
      {resources.geoms.clawArms.map((armGeom, idx) => (
        <mesh key={`claw-${idx}`} geometry={armGeom} material={resources.clawMat} />
      ))}

      {/* Long sweeping antennae & walking legs */}
      {resources.geoms.antennae.map((antGeom, idx) => (
        <mesh key={`ant-${idx}`} geometry={antGeom} material={resources.clawMat} />
      ))}
      {resources.geoms.legs.map((legGeom, idx) => (
        <mesh key={`leg-${idx}`} geometry={legGeom} material={resources.legMat} />
      ))}

      {/* Broad 5-lobe fan tail */}
      <group ref={tailPivotRef} position={[0.06, -0.84, 0]}>
        {fanAngles.map((ang, idx) => (
          <mesh
            key={`fan-${idx}`}
            rotation={[ang * 0.55, 0, ang * 0.85]}
            geometry={resources.geoms.fanBlades}
            material={resources.fanMat}
          />
        ))}
      </group>
    </group>
  );
}

function FinnedFishAssembly({
  preset,
  tailPivotRef,
}: {
  readonly preset: FishPreset;
  readonly tailPivotRef?: React.RefObject<THREE.Group | null>;
}) {
  const resources = React.useMemo(() => {
    const gradientMap = createSoftToonGradientMap();
    const skinTex = createFishSkinTexture(preset);
    const geoms = buildProceduralFishGeometries(preset);

    const bodyMat = new THREE.MeshToonMaterial({
      map: skinTex,
      color: '#FFFFFF',
      gradientMap,
    });
    const finMat = new THREE.MeshToonMaterial({
      color: preset.colors.fin,
      gradientMap,
      side: THREE.DoubleSide,
    });
    const barbelMat = new THREE.MeshToonMaterial({
      color: preset.colors.back,
      gradientMap,
    });
    const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: '#FFFDF5' });
    const eyePupilMat = new THREE.MeshBasicMaterial({ color: '#141D22' });
    const eyeGlintMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });

    const rEye = geoms.anchors.eyeRadius;
    const eyeGeom = new THREE.SphereGeometry(rEye, 12, 10);
    eyeGeom.scale(1.0, 1.0, 0.58);
    const pupilGeom = new THREE.SphereGeometry(rEye * 0.58, 10, 8);
    pupilGeom.scale(1.0, 1.0, 0.58);
    const glintGeom = new THREE.SphereGeometry(rEye * 0.24, 8, 6);

    return {
      gradientMap,
      skinTex,
      geoms,
      bodyMat,
      finMat,
      barbelMat,
      eyeWhiteMat,
      eyePupilMat,
      eyeGlintMat,
      eyeGeom,
      pupilGeom,
      glintGeom,
    };
  }, [preset]);

  React.useEffect(() => {
    return () => {
      resources.gradientMap.dispose();
      resources.skinTex.dispose();
      resources.geoms.dispose();
      resources.bodyMat.dispose();
      resources.finMat.dispose();
      resources.barbelMat.dispose();
      resources.eyeWhiteMat.dispose();
      resources.eyePupilMat.dispose();
      resources.eyeGlintMat.dispose();
      resources.eyeGeom.dispose();
      resources.pupilGeom.dispose();
      resources.glintGeom.dispose();
    };
  }, [resources]);

  const { anchors } = resources.geoms;
  const [ex, ey, ez] = anchors.eyePos;
  const [px, py, pz] = anchors.pectoralPos;
  const rEye = anchors.eyeRadius;

  return (
    <group name="procedural-finned-fish">
      {/* Parametric outward-wound sculpted body */}
      <mesh geometry={resources.geoms.body} material={resources.bodyMat} />

      {/* Dorsal & anal fins */}
      <mesh geometry={resources.geoms.dorsal} material={resources.finMat} />
      {resources.geoms.anal ? (
        <mesh geometry={resources.geoms.anal} material={resources.finMat} />
      ) : null}

      {/* Paired pectoral side fins */}
      <mesh
        position={[px, py, pz]}
        rotation={[0.3, -0.32, -0.22]}
        geometry={resources.geoms.pectoral}
        material={resources.finMat}
      />
      <mesh
        position={[px, py, -pz]}
        rotation={[-0.3, 0.32, -0.22]}
        geometry={resources.geoms.pectoral}
        material={resources.finMat}
      />

      {/* Signature trailing pelvic feelers (Cá sặc rằn) */}
      {resources.geoms.pelvic ? (
        <>
          <mesh geometry={resources.geoms.pelvic} material={resources.finMat} />
          <mesh scale={[1, 1, -1]} geometry={resources.geoms.pelvic} material={resources.finMat} />
        </>
      ) : null}

      {/* Whiskered barbels (Cá chép 2 pairs, Cá trê vàng 4 pairs) */}
      {resources.geoms.barbels.map((barbelGeom, idx) => (
        <mesh key={`barbel-${idx}`} geometry={barbelGeom} material={resources.barbelMat} />
      ))}

      {/* Lateral eyes seated cleanly on both cheeks */}
      <mesh position={[ex, ey, ez]} geometry={resources.eyeGeom} material={resources.eyeWhiteMat} />
      <mesh
        position={[ex, ey + rEye * 0.14, ez + rEye * 0.42]}
        geometry={resources.pupilGeom}
        material={resources.eyePupilMat}
      />
      <mesh
        position={[ex + rEye * 0.25, ey + rEye * 0.36, ez + rEye * 0.66]}
        geometry={resources.glintGeom}
        material={resources.eyeGlintMat}
      />

      <mesh
        position={[ex, ey, -ez]}
        geometry={resources.eyeGeom}
        material={resources.eyeWhiteMat}
      />
      <mesh
        position={[ex, ey + rEye * 0.14, -(ez + rEye * 0.42)]}
        geometry={resources.pupilGeom}
        material={resources.eyePupilMat}
      />
      <mesh
        position={[ex + rEye * 0.25, ey + rEye * 0.36, -(ez + rEye * 0.66)]}
        geometry={resources.glintGeom}
        material={resources.eyeGlintMat}
      />

      {/* Animated caudal tail */}
      <group ref={tailPivotRef} position={[0, anchors.tailJoinY + 0.02, 0]}>
        <mesh geometry={resources.geoms.tail} material={resources.finMat} />
      </group>
    </group>
  );
}

/**
 * Reusable procedural 3D renderer for every species in `SPECIES_LIST` (`03-du-lieu.md` Section 2.3).
 * Normalized strictly to snout `(0, 0, 0)` -> tail `(0, -1.0, 0)` for `AV-30` scaling & `mf_gallery=1`.
 */
export function ProceduralFishMesh({ species, tailPivotRef }: ProceduralFishMeshProps) {
  const preset =
    species.visual.type === 'procedural' ? species.visual.preset : DEFAULT_FALLBACK_PRESET;

  if (preset.shape === 'prawn') {
    return <PrawnAssembly preset={preset} tailPivotRef={tailPivotRef} />;
  }
  return <FinnedFishAssembly preset={preset} tailPivotRef={tailPivotRef} />;
}
