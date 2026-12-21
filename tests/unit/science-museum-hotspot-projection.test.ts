import { describe, expect, it } from 'vitest';

import { HUMAN_STAGES } from '@/lib/science-museum/exhibits/human/stages';
import {
  computeHotspotViewportPadding,
  ndcToClampedViewport,
  type ViewportPadding,
} from '@/lib/science-museum/render/hotspot-projection';
import { resolveInteractiveNodeTarget } from '@/lib/science-museum/render/scene-registry';
import { createMuseumStore } from '@/lib/science-museum/state/museum-store';

describe('Science Museum — Hotspot 3D-to-2D Projection & Safe Viewport Clamping', () => {
  const defaultPadding: ViewportPadding = {
    top: 88,
    bottom: 36,
    left: 36,
    right: 96,
  };

  it('maps NDC center (0, 0, 0) to the exact viewport midpoint with visible=true', () => {
    const projected = ndcToClampedViewport(0, 0, 0, 1280, 800, defaultPadding);
    expect(projected).toEqual({
      x: 640,
      y: 400,
      visible: true,
    });
  });

  it('marks points behind the camera or outside clip bounds (ndcZ > 1 || ndcZ < -1) as visible=false', () => {
    expect(ndcToClampedViewport(0, 0, 1.2, 1280, 800, defaultPadding).visible).toBe(false);
    expect(ndcToClampedViewport(0, 0, -1.05, 1280, 800, defaultPadding).visible).toBe(false);
    expect(ndcToClampedViewport(Number.NaN, 0, 0, 1280, 800, defaultPadding).visible).toBe(false);
    expect(ndcToClampedViewport(0, 0, 0, 0, 800, defaultPadding).visible).toBe(false);
    expect(ndcToClampedViewport(0, 0, 0, 1280, -10, defaultPadding).visible).toBe(false);
  });

  it('clamps extreme corner NDC values strictly within { top, bottom, left, right } safe padding', () => {
    const topLeft = ndcToClampedViewport(-4.5, 3.2, 0.2, 1280, 800, defaultPadding);
    expect(topLeft).toEqual({
      x: defaultPadding.left,
      y: defaultPadding.top,
      visible: true,
    });

    const bottomRight = ndcToClampedViewport(5.0, -6.0, 0.5, 1280, 800, defaultPadding);
    expect(bottomRight).toEqual({
      x: 1280 - defaultPadding.right,
      y: 800 - defaultPadding.bottom,
      visible: true,
    });

    // Overlapping padding edge case safely centers without NaN or inverted bounds
    const cramped = ndcToClampedViewport(-1, 1, 0, 200, 120, {
      top: 90,
      bottom: 90,
      left: 150,
      right: 150,
    });
    expect(cramped).toEqual({
      x: 100,
      y: 60,
      visible: true,
    });
  });

  it('computes safe padding that clears Mobile bottom HUD/sheet and Desktop HotspotCard', () => {
    const mobileBrowsing = computeHotspotViewportPadding(
      { kind: 'mobile', orientation: 'portrait' },
      390,
      844,
      'SLIDE_BROWSING',
    );
    const mobileInspect = computeHotspotViewportPadding(
      { kind: 'mobile', orientation: 'portrait' },
      390,
      844,
      'HOTSPOT_INSPECT',
    );
    expect(mobileBrowsing.top).toBeGreaterThanOrEqual(72);
    expect(mobileBrowsing.bottom).toBeGreaterThanOrEqual(Math.round(844 * 0.44));
    expect(mobileInspect.bottom).toBeGreaterThan(mobileBrowsing.bottom);

    const desktopBrowsing = computeHotspotViewportPadding(
      { kind: 'desktop', orientation: 'landscape' },
      1440,
      900,
      'SLIDE_BROWSING',
    );
    const desktopInspect = computeHotspotViewportPadding(
      { kind: 'desktop', orientation: 'landscape' },
      1440,
      900,
      'HOTSPOT_INSPECT',
    );
    expect(desktopInspect.right).toBeGreaterThan(340);
    expect(desktopInspect.right).toBeGreaterThan(desktopBrowsing.right);
  });

  it('resolves interactive targets through nested GLB parent chains and ignores non-interactive meshes', () => {
    const validHotspotIds = new Set(['anomalocaris', 'microbial_mat', 'burgess_shale']);

    const specimenGroup = { name: 'specimen_main', parent: null };
    const specimenChildMesh = { name: 'pikaia_body_mesh', parent: specimenGroup };
    expect(resolveInteractiveNodeTarget(specimenChildMesh, validHotspotIds)).toEqual({
      kind: 'specimen',
    });

    const hotspotGroup = { name: 'hotspot_anomalocaris', parent: null };
    const hotspotSubMesh = { name: 'claw_mesh', parent: hotspotGroup };
    expect(resolveInteractiveNodeTarget(hotspotSubMesh, validHotspotIds)).toEqual({
      kind: 'hotspot',
      hotspotId: 'anomalocaris',
    });

    const unknownHotspot = { name: 'hotspot_nonexistent', parent: null };
    const groundMesh = { name: 'habitat_ground', parent: null };
    expect(resolveInteractiveNodeTarget(unknownHotspot, validHotspotIds)).toBeNull();
    expect(resolveInteractiveNodeTarget(groundMesh, validHotspotIds)).toBeNull();
    expect(resolveInteractiveNodeTarget(null, validHotspotIds)).toBeNull();
  });
});

describe('Science Museum — Hotspot Discovery Deduplication & Store Cycling', () => {
  it('records OPEN_HOTSPOT once even when dispatched repeatedly, and records every hotspot visited via NEXT_HOTSPOT / PREV_HOTSPOT', () => {
    const store = createMuseumStore({
      stages: HUMAN_STAGES,
      phase: 'SLIDE_BROWSING',
      stageIndex: 0,
    });

    // Stage 01 hotspots: ['anomalocaris', 'microbial_mat', 'burgess_shale']
    store.getState().dispatch({ type: 'OPEN_HOTSPOT', hotspotId: 'anomalocaris' });
    expect(store.getState().phase).toBe('HOTSPOT_INSPECT');
    expect(store.getState().activeHotspotId).toBe('anomalocaris');
    expect(store.getState().discoveredHotspotIds).toEqual(['anomalocaris']);

    // Re-opening the same hotspot (directly or after CLOSE) never duplicates the ID
    store.getState().dispatch({ type: 'OPEN_HOTSPOT', hotspotId: 'anomalocaris' });
    expect(store.getState().discoveredHotspotIds).toEqual(['anomalocaris']);

    store.getState().dispatch({ type: 'CLOSE' });
    expect(store.getState().phase).toBe('SLIDE_BROWSING');
    expect(store.getState().activeHotspotId).toBeNull();

    store.getState().dispatch({ type: 'OPEN_HOTSPOT', hotspotId: 'anomalocaris' });
    expect(store.getState().discoveredHotspotIds).toEqual(['anomalocaris']);

    // Cycle forward through every hotspot on the stage
    store.getState().dispatch({ type: 'NEXT_HOTSPOT' });
    expect(store.getState().activeHotspotId).toBe('microbial_mat');
    expect(store.getState().discoveredHotspotIds).toEqual(['anomalocaris', 'microbial_mat']);

    store.getState().dispatch({ type: 'NEXT_HOTSPOT' });
    expect(store.getState().activeHotspotId).toBe('burgess_shale');
    expect(store.getState().discoveredHotspotIds).toEqual([
      'anomalocaris',
      'microbial_mat',
      'burgess_shale',
    ]);

    // Wrap around forward back to first hotspot without creating duplicates
    store.getState().dispatch({ type: 'NEXT_HOTSPOT' });
    expect(store.getState().activeHotspotId).toBe('anomalocaris');
    expect(store.getState().discoveredHotspotIds).toEqual([
      'anomalocaris',
      'microbial_mat',
      'burgess_shale',
    ]);

    // Cycle backward from first hotspot wraps to last hotspot
    store.getState().dispatch({ type: 'PREV_HOTSPOT' });
    expect(store.getState().activeHotspotId).toBe('burgess_shale');
    expect(store.getState().discoveredHotspotIds).toEqual([
      'anomalocaris',
      'microbial_mat',
      'burgess_shale',
    ]);
  });

  it('cycles backward to discover unseen hotspots on a 4-hotspot stage (Stage 07)', () => {
    const store = createMuseumStore({
      stages: HUMAN_STAGES,
      phase: 'SLIDE_BROWSING',
      stageIndex: 6, // stage-07-neanderthal: glacier, mammoth, levallois_spear, cave_shelter
    });

    store.getState().dispatch({ type: 'OPEN_HOTSPOT', hotspotId: 'glacier' });
    store.getState().dispatch({ type: 'PREV_HOTSPOT' });
    expect(store.getState().activeHotspotId).toBe('cave_shelter');

    store.getState().dispatch({ type: 'PREV_HOTSPOT' });
    expect(store.getState().activeHotspotId).toBe('levallois_spear');

    store.getState().dispatch({ type: 'PREV_HOTSPOT' });
    expect(store.getState().activeHotspotId).toBe('mammoth');

    expect(store.getState().discoveredHotspotIds).toEqual([
      'glacier',
      'cave_shelter',
      'levallois_spear',
      'mammoth',
    ]);
  });
});
