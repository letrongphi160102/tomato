'use client';

import * as React from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

import type { MuseumSceneBridge } from '@/lib/science-museum/render/scene-registry';
import { useMuseumStore } from '@/lib/science-museum/state/museum-store';

export interface HoverReticleProps {
  readonly sceneBridge: MuseumSceneBridge;
  readonly isDesktop: boolean;
  readonly accentHex: string;
}

const SEGMENT_COUNT = 24; // 8 bounding-box corners * 3 orthogonal bracket legs
const FLOAT_COUNT = SEGMENT_COUNT * 2 * 3;
const BOUND_PADDING = 0.045;
const MIN_TICK_LENGTH = 0.06;
const MAX_TICK_LENGTH = 0.22;

function writeCornerBracketPositions(targetArray: Float32Array, box: THREE.Box3): void {
  const minX = box.min.x;
  const minY = box.min.y;
  const minZ = box.min.z;
  const maxX = box.max.x;
  const maxY = box.max.y;
  const maxZ = box.max.z;

  const sizeX = Math.max(0.01, maxX - minX);
  const sizeY = Math.max(0.01, maxY - minY);
  const sizeZ = Math.max(0.01, maxZ - minZ);
  const tick = Math.min(
    MAX_TICK_LENGTH,
    Math.max(MIN_TICK_LENGTH, Math.min(sizeX, sizeY, sizeZ) * 0.22),
  );

  const tx = Math.min(tick, sizeX * 0.35);
  const ty = Math.min(tick, sizeY * 0.35);
  const tz = Math.min(tick, sizeZ * 0.35);

  let offset = 0;
  const pushSegment = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
    targetArray[offset] = x1;
    targetArray[offset + 1] = y1;
    targetArray[offset + 2] = z1;
    targetArray[offset + 3] = x2;
    targetArray[offset + 4] = y2;
    targetArray[offset + 5] = z2;
    offset += 6;
  };

  for (const sx of [0, 1] as const) {
    const cx = sx === 0 ? minX : maxX;
    const dx = sx === 0 ? tx : -tx;

    for (const sy of [0, 1] as const) {
      const cy = sy === 0 ? minY : maxY;
      const dy = sy === 0 ? ty : -ty;

      for (const sz of [0, 1] as const) {
        const cz = sz === 0 ? minZ : maxZ;
        const dz = sz === 0 ? tz : -tz;

        pushSegment(cx, cy, cz, cx + dx, cy, cz);
        pushSegment(cx, cy, cz, cx, cy + dy, cz);
        pushSegment(cx, cy, cz, cx, cy, cz + dz);
      }
    }
  }
}

/**
 * 3D wireframe bounding reticle around `specimen_main` composed of 8 crisp corner brackets
 * (`24` LineSegments) tinted with the active theme's `--evo-accent-primary`.
 * Shown strictly on Desktop during `SLIDE_BROWSING` when `specimen_main` is hovered.
 * Performs ZERO `setState` calls inside `useFrame` and disposes all GPU buffers on cleanup.
 */
export function HoverReticle({ sceneBridge, isDesktop, accentHex }: HoverReticleProps) {
  const lineRef = React.useRef<THREE.LineSegments | null>(null);
  const isDesktopRef = React.useRef(isDesktop);
  const boxRef = React.useRef(new THREE.Box3());
  const builtVersionRef = React.useRef(-1);

  const { geometry, material } = React.useMemo(() => {
    const nextGeometry = new THREE.BufferGeometry();
    const positions = new Float32Array(FLOAT_COUNT);
    nextGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const nextMaterial = new THREE.LineBasicMaterial({
      color: new THREE.Color('#B86B35'),
      transparent: true,
      opacity: 0.92,
      depthTest: true,
    });

    return {
      geometry: nextGeometry,
      material: nextMaterial,
    };
  }, []);

  React.useEffect(() => {
    isDesktopRef.current = isDesktop;
  }, [isDesktop]);

  React.useEffect(() => {
    material.color.set(accentHex);
  }, [accentHex, material]);

  React.useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame(() => {
    const line = lineRef.current;
    if (!line) {
      return;
    }

    const store = useMuseumStore.getState();
    const specimen = sceneBridge.nodes.specimenMain;
    const shouldShow =
      isDesktopRef.current &&
      !store.readingMode &&
      store.phase === 'SLIDE_BROWSING' &&
      sceneBridge.hoveredSpecimen &&
      specimen !== null;

    if (!shouldShow || !specimen) {
      if (line.visible) {
        line.visible = false;
      }
      return;
    }

    if (builtVersionRef.current !== sceneBridge.nodes.version) {
      specimen.updateWorldMatrix(true, true);
      const box = boxRef.current.setFromObject(specimen);
      if (box.isEmpty()) {
        line.visible = false;
        return;
      }

      box.expandByScalar(BOUND_PADDING);
      const positionAttr = geometry.getAttribute('position');
      if (positionAttr instanceof THREE.BufferAttribute) {
        writeCornerBracketPositions(positionAttr.array as Float32Array, box);
        positionAttr.needsUpdate = true;
        geometry.computeBoundingSphere();
      }
      builtVersionRef.current = sceneBridge.nodes.version;
    }

    if (!line.visible) {
      line.visible = true;
    }
  });

  return (
    <lineSegments
      ref={lineRef}
      name="specimen_hover_reticle"
      geometry={geometry}
      material={material}
      visible={false}
      frustumCulled={false}
      renderOrder={2}
    />
  );
}
