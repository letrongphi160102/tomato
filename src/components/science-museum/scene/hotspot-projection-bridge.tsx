'use client';

import * as React from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

import type { DeviceProfile } from '@/lib/science-museum/device/device-profile';
import {
  computeHotspotViewportPadding,
  ndcToClampedViewport,
} from '@/lib/science-museum/render/hotspot-projection';
import {
  applyHotspotMarkerPosition,
  hideHotspotMarker,
  type MuseumSceneBridge,
} from '@/lib/science-museum/render/scene-registry';
import { useMuseumStore } from '@/lib/science-museum/state/museum-store';

export interface HotspotProjectionBridgeProps {
  readonly sceneBridge: MuseumSceneBridge;
  readonly profile: Pick<DeviceProfile, 'kind' | 'orientation'>;
}

interface CachedMarkerStyle {
  element: HTMLButtonElement;
  x: number;
  y: number;
  visible: boolean;
  align: 'left' | 'right';
}

/**
 * R3F frame-loop projection bridge mounted inside `<Canvas>`.
 * Reads each registered `hotspot_<id>` node's `Box3` world center once per diorama mount,
 * projects to NDC each frame, clamps safely inside viewport insets, and imperatively updates
 * DOM `<button>` transforms (`translate3d`) with ZERO React `setState` calls in `useFrame`.
 */
export function HotspotProjectionBridge({ sceneBridge, profile }: HotspotProjectionBridgeProps) {
  const profileRef = React.useRef(profile);
  const boxRef = React.useRef(new THREE.Box3());
  const projectedVecRef = React.useRef(new THREE.Vector3());
  const cachedCentersRef = React.useRef<Map<string, THREE.Vector3>>(new Map());
  const cachedStylesRef = React.useRef<Map<string, CachedMarkerStyle>>(new Map());
  const lastVersionRef = React.useRef(-1);

  React.useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useFrame((state) => {
    const store = useMuseumStore.getState();
    const shouldProject =
      !store.readingMode && (store.phase === 'SLIDE_BROWSING' || store.phase === 'HOTSPOT_INSPECT');

    const centers = cachedCentersRef.current;
    if (lastVersionRef.current !== sceneBridge.nodes.version) {
      centers.clear();
      cachedStylesRef.current.clear();

      for (const [hotspotId, node] of sceneBridge.nodes.hotspotsById) {
        node.updateWorldMatrix(true, true);
        const box = boxRef.current.setFromObject(node);
        if (!box.isEmpty()) {
          const center = new THREE.Vector3();
          box.getCenter(center);
          centers.set(hotspotId, center);
        }
      }
      lastVersionRef.current = sceneBridge.nodes.version;
    }

    const viewportWidth = state.size.width;
    const viewportHeight = state.size.height;
    const padding = computeHotspotViewportPadding(
      profileRef.current,
      viewportWidth,
      viewportHeight,
      store.phase,
    );

    const tempVec = projectedVecRef.current;
    const stylesCache = cachedStylesRef.current;

    for (const [hotspotId, buttonEl] of sceneBridge.markerElements) {
      const worldCenter = shouldProject ? centers.get(hotspotId) : undefined;
      if (!worldCenter) {
        const prev = stylesCache.get(hotspotId);
        if (!prev || prev.element !== buttonEl || prev.visible) {
          hideHotspotMarker(buttonEl);
          stylesCache.set(hotspotId, {
            element: buttonEl,
            x: 0,
            y: 0,
            visible: false,
            align: 'right',
          });
        }
        continue;
      }

      tempVec.copy(worldCenter).project(state.camera);
      const projected = ndcToClampedViewport(
        tempVec.x,
        tempVec.y,
        tempVec.z,
        viewportWidth,
        viewportHeight,
        padding,
      );

      const roundedX = Math.round(projected.x * 2) / 2;
      const roundedY = Math.round(projected.y * 2) / 2;
      const flipThresholdX = Math.min(viewportWidth * 0.62, viewportWidth - 316);
      const align: 'left' | 'right' = roundedX > flipThresholdX ? 'left' : 'right';
      const prev = stylesCache.get(hotspotId);

      if (!projected.visible) {
        if (!prev || prev.element !== buttonEl || prev.visible) {
          hideHotspotMarker(buttonEl);
          stylesCache.set(hotspotId, {
            element: buttonEl,
            x: 0,
            y: 0,
            visible: false,
            align,
          });
        }
        continue;
      }

      if (
        !prev ||
        prev.element !== buttonEl ||
        !prev.visible ||
        prev.x !== roundedX ||
        prev.y !== roundedY ||
        prev.align !== align
      ) {
        applyHotspotMarkerPosition(buttonEl, roundedX, roundedY, align);
        stylesCache.set(hotspotId, {
          element: buttonEl,
          x: roundedX,
          y: roundedY,
          visible: true,
          align,
        });
      }
    }
  });

  return null;
}
