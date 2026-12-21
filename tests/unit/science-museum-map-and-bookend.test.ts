import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createFresnelAtmosphereMaterial,
  DEFAULT_FRESNEL_GLOW_COLOR,
  DEFAULT_FRESNEL_INTENSITY,
  DEFAULT_FRESNEL_POWER,
} from '@/components/science-museum/scene/fresnel-atmosphere';
import { humanContentEn } from '@/lib/science-museum/exhibits/human/content/en';
import { humanContentVi } from '@/lib/science-museum/exhibits/human/content/vi';
import { HUMAN_MAP_NODES, HUMAN_RELATED_BRANCHES } from '@/lib/science-museum/exhibits/human/map';
import {
  buildEvolutionTreeLayout,
  computeLogTimelinePosition,
  DEFAULT_MAX_YEARS_AGO,
  DEFAULT_MIN_YEARS_AGO,
  MAP_MIN_BRANCH_GAP,
  MAP_MIN_MAIN_GAP,
} from '@/lib/science-museum/exhibits/human/map-layout';
import {
  COSMIC_MOON_RADIUS,
  COSMIC_OCEAN_SURFACE_Y,
  COSMIC_SUN_RADIUS,
  COSMIC_TEXTURE_PATHS,
  COSMIC_UNDERWATER_BUBBLE_COUNT,
  createMilkyWayRibbonGeometry,
  createProceduralCloudTexture,
  createProceduralEarthCloudShellTexture,
  createProceduralEarthOceanRoughnessTexture,
  createProceduralEarthTexture,
  createProceduralPlanetTexture,
  createProceduralSaturnRingTexture,
  createProceduralSpiralGalaxyTexture,
  createSaturnRingGeometry,
  createSolarOrbitLinesGeometry,
  EARTH_RADIUS,
  evaluateIntroFlythroughPose,
  evaluateOutroAscentPose,
  INTRO_BEAT_TIMESTAMPS,
  INTRO_FLYTHROUGH_DURATION_SECONDS,
  INTRO_OCEAN_SPLASH_TIME_SECONDS,
  OUTRO_ASCENT_DURATION_SECONDS,
  resolveCosmicIntroIdlePose,
  resolveCosmicStarCount,
  seedCosmicStarfieldBuffers,
  seedUnderwaterBubbleBuffers,
} from '@/lib/science-museum/render/cosmic-scene-math';
import { useMuseumStore } from '@/lib/science-museum/state/museum-store';

describe('Science Museum MS-07 — Log-Scale Timeline & Branching Evolution Tree Layout', () => {
  it('computeLogTimelinePosition is strictly monotonically increasing as yearsAgo decreases from 508M to 10', () => {
    expect(computeLogTimelinePosition(DEFAULT_MAX_YEARS_AGO)).toBe(0);
    expect(computeLogTimelinePosition(DEFAULT_MIN_YEARS_AGO)).toBe(1);

    let prevPosition = -1;
    for (const node of HUMAN_MAP_NODES) {
      const pos = computeLogTimelinePosition(node.yearsAgo);
      expect(Number.isFinite(pos)).toBe(true);
      expect(pos).toBeGreaterThanOrEqual(0);
      expect(pos).toBeLessThanOrEqual(1);
      expect(pos).toBeGreaterThan(prevPosition);
      prevPosition = pos;
    }
  });

  it('computeLogTimelinePosition clamps edge inputs (0, negative, > max, NaN, ±Infinity) safely into [0, 1]', () => {
    const edgeInputs = [
      0,
      -1,
      -500_000,
      5,
      DEFAULT_MAX_YEARS_AGO + 1_000_000,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ];

    for (const input of edgeInputs) {
      const value = computeLogTimelinePosition(input);
      expect(Number.isFinite(value), `Expected finite output for ${String(input)}`).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }

    expect(computeLogTimelinePosition(0)).toBe(1);
    expect(computeLogTimelinePosition(-100)).toBe(1);
    expect(computeLogTimelinePosition(900_000_000)).toBe(0);
  });

  it('buildEvolutionTreeLayout positions all 11 exhibits and 5 branches with valid connectors and Neanderthal on the side branch', () => {
    const layout = buildEvolutionTreeLayout(HUMAN_MAP_NODES, HUMAN_RELATED_BRANCHES);

    expect(layout.exhibitNodes).toHaveLength(11);
    expect(layout.branchNodes).toHaveLength(5);
    expect(layout.trunkPath).toMatch(/^M\s+/);
    expect(layout.viewBoxWidth).toBeGreaterThan(0);
    expect(layout.viewBoxHeight).toBeGreaterThan(0);

    const exhibitById = new Map(layout.exhibitNodes.map((node) => [node.stageId, node]));

    // Verify Neanderthal sits on the side branch lane while the other 10 exhibits sit on the main trunk
    const neanderthal = exhibitById.get('stage-07-neanderthal');
    expect(neanderthal).toBeDefined();
    expect(neanderthal!.lane).toBe('branch');
    expect(neanderthal!.x).not.toBe(layout.trunkX);
    expect(neanderthal!.parentStageId).toBe('stage-06-erectus');
    expect(neanderthal!.connectorPath).toMatch(/^M\s+.*C\s+/);

    const mainExhibits = layout.exhibitNodes.filter((n) => n.stageId !== 'stage-07-neanderthal');
    expect(mainExhibits).toHaveLength(10);
    for (let i = 0; i < mainExhibits.length; i += 1) {
      const current = mainExhibits[i]!;
      expect(current.lane).toBe('main');
      expect(current.x).toBe(layout.trunkX);
      expect(current.connectorPath).toBeNull();
      if (i > 0) {
        const previous = mainExhibits[i - 1]!;
        expect(current.y - previous.y).toBeGreaterThanOrEqual(MAP_MIN_MAIN_GAP - 0.2);
      }
    }

    // Verify every related branch resolves to a valid parent exhibit and connects from that parent's coordinates
    const branchIds = layout.branchNodes.map((b) => b.id);
    expect(branchIds).toEqual([
      'paranthropus',
      'heidelbergensis',
      'naledi',
      'denisovan',
      'floresiensis',
    ]);

    for (const branch of layout.branchNodes) {
      const parent = exhibitById.get(branch.branchesFromStageId);
      expect(parent, `Missing parent exhibit for branch ${branch.id}`).toBeDefined();
      expect(branch.parentX).toBe(parent!.x);
      expect(branch.parentY).toBe(parent!.y);
      expect(branch.x).not.toBe(layout.trunkX);
      expect(branch.connectorPath).toMatch(/^M\s+.*C\s+/);
      expect(branch.stubPath).toMatch(/^M\s+.*L\s+/);
    }

    // Denisovans specifically branch off Neanderthal as a nested sister branch
    const denisovan = layout.branchNodes.find((b) => b.id === 'denisovan');
    expect(denisovan).toBeDefined();
    expect(denisovan!.branchesFromStageId).toBe('stage-07-neanderthal');
    expect(denisovan!.isNestedBranch).toBe(true);
    expect(denisovan!.parentX).toBe(neanderthal!.x);
    expect(denisovan!.parentY).toBe(neanderthal!.y);

    // Ensure right-lane nodes maintain readable non-overlapping vertical separation
    const rightLaneYs = [neanderthal!.y, ...layout.branchNodes.map((b) => b.y)].sort(
      (a, b) => a - b,
    );
    for (let i = 1; i < rightLaneYs.length; i += 1) {
      expect(rightLaneYs[i]! - rightLaneYs[i - 1]!).toBeGreaterThanOrEqual(
        MAP_MIN_BRANCH_GAP - 0.2,
      );
    }
  });
});

describe('Science Museum MS-07 — Cosmic Bookend Content, Store Restart & Shaders', () => {
  afterEach(() => {
    useMuseumStore.getState().reset();
  });

  it('provides exactly 5 non-empty poetic intro narration beats in both Vietnamese and English', () => {
    expect(humanContentVi.intro.beats).toHaveLength(5);
    expect(humanContentEn.intro.beats).toHaveLength(5);

    for (const beat of [...humanContentVi.intro.beats, ...humanContentEn.intro.beats]) {
      expect(beat.trim().length).toBeGreaterThan(0);
    }
  });

  it('RESTART from OUTRO transitions to INTRO_IDLE without wiping visitedStageIds or discoveredHotspotIds', () => {
    const store = useMuseumStore;
    store.getState().reset();

    store.getState().dispatch({ type: 'ASSETS_READY' });
    store.getState().dispatch({ type: 'SKIP_INTRO' });
    store.getState().dispatch({ type: 'REVEAL_DONE' });
    store.getState().dispatch({ type: 'OPEN_HOTSPOT', hotspotId: 'anomalocaris' });
    store.getState().dispatch({ type: 'CLOSE' });
    store.getState().dispatch({ type: 'GO_TO', stageIndex: 10 });
    store.getState().dispatch({ type: 'REVEAL_DONE' });
    store.getState().dispatch({ type: 'OPEN_HOTSPOT', hotspotId: 'microchip' });
    store.getState().dispatch({ type: 'CLOSE' });
    store.getState().dispatch({ type: 'NEXT' });

    expect(store.getState().phase).toBe('OUTRO');
    expect(store.getState().visitedStageIds).toEqual(['stage-01-pikaia', 'stage-11-digital']);
    expect(store.getState().discoveredHotspotIds).toEqual(['anomalocaris', 'microchip']);

    store.getState().dispatch({ type: 'RESTART' });

    expect(store.getState().phase).toBe('INTRO_IDLE');
    expect(store.getState().stageIndex).toBe(0);
    expect(store.getState().mapOpen).toBe(false);
    expect(store.getState().visitedStageIds).toEqual(['stage-01-pikaia', 'stage-11-digital']);
    expect(store.getState().discoveredHotspotIds).toEqual(['anomalocaris', 'microchip']);
  });

  it('createFresnelAtmosphereMaterial builds a transparent depthWrite=false ShaderMaterial with valid uniforms', () => {
    const defaultMat = createFresnelAtmosphereMaterial();
    expect(defaultMat).toBeInstanceOf(THREE.ShaderMaterial);
    expect(defaultMat.transparent).toBe(true);
    expect(defaultMat.depthWrite).toBe(false);
    expect(defaultMat.blending).toBe(THREE.AdditiveBlending);
    expect(`#${(defaultMat.uniforms.uGlowColor?.value as THREE.Color).getHexString()}`).toBe(
      DEFAULT_FRESNEL_GLOW_COLOR.toLowerCase(),
    );
    expect(defaultMat.uniforms.uPower?.value).toBe(DEFAULT_FRESNEL_POWER);
    expect(defaultMat.uniforms.uIntensity?.value).toBe(DEFAULT_FRESNEL_INTENSITY);
    expect(defaultMat.vertexShader).toContain('vViewNormal');
    expect(defaultMat.fragmentShader).toContain('uGlowColor');
    expect(defaultMat.uniforms.uSunDirection?.value).toBeInstanceOf(THREE.Vector3);
    defaultMat.dispose();

    const customMat = createFresnelAtmosphereMaterial({
      glowColor: '#4A92FF',
      power: 4.0,
      intensity: 1.5,
      opacity: 0.8,
    });
    expect(`#${(customMat.uniforms.uGlowColor?.value as THREE.Color).getHexString()}`).toBe(
      '#4a92ff',
    );
    expect(customMat.uniforms.uPower?.value).toBe(4.0);
    expect(customMat.uniforms.uIntensity?.value).toBe(1.5);
    expect(customMat.uniforms.uOpacity?.value).toBe(0.8);
    customMat.dispose();
  });

  it('enforces cosmic starfield draw budgets, local NASA texture manifest integrity, and finite camera splines', () => {
    const desktopStars = resolveCosmicStarCount({ kind: 'desktop', tier: 'high' }, false);
    const mobileStars = resolveCosmicStarCount({ kind: 'mobile', tier: 'medium' }, false);
    const mobileDegradedStars = resolveCosmicStarCount({ kind: 'mobile', tier: 'medium' }, true);

    expect(desktopStars).toBeLessThanOrEqual(3000);
    expect(mobileStars).toBeLessThanOrEqual(1200);
    expect(mobileDegradedStars).toBeLessThan(mobileStars);

    const buffers = seedCosmicStarfieldBuffers(desktopStars);
    expect(buffers.positions.length).toBe(desktopStars * 3);
    expect(buffers.colors.length).toBe(desktopStars * 3);
    expect(buffers.scales.length).toBe(desktopStars);
    for (let i = 0; i < 60; i += 1) {
      expect(Number.isFinite(buffers.positions[i])).toBe(true);
      expect(Number.isFinite(buffers.colors[i])).toBe(true);
    }

    // All 5 declared local cosmic textures exist on disk under public/ (zero external URLs)
    for (const textureUrl of Object.values(COSMIC_TEXTURE_PATHS)) {
      expect(textureUrl.startsWith('/science-museum/human/textures/')).toBe(true);
      expect(existsSync(join(process.cwd(), 'public', textureUrl.replace(/^\//, '')))).toBe(true);
    }

    // V4-MS-05 25-second cinematic cadence, honest astronomical scale (Sun >> Earth >> Moon), and ocean plunge
    expect(INTRO_FLYTHROUGH_DURATION_SECONDS).toBe(25.0);
    expect(INTRO_BEAT_TIMESTAMPS).toEqual([0.0, 4.0, 8.5, 13.0, 17.5]);
    expect(INTRO_BEAT_TIMESTAMPS).toHaveLength(5);
    expect(INTRO_OCEAN_SPLASH_TIME_SECONDS).toBeGreaterThan(INTRO_BEAT_TIMESTAMPS[4]);
    expect(INTRO_OCEAN_SPLASH_TIME_SECONDS).toBeLessThan(INTRO_FLYTHROUGH_DURATION_SECONDS);
    expect(OUTRO_ASCENT_DURATION_SECONDS).toBe(3.0);
    expect(COSMIC_SUN_RADIUS).toBeGreaterThan(EARTH_RADIUS * 3);
    expect(COSMIC_MOON_RADIUS).toBeLessThan(EARTH_RADIUS * 0.35);

    const bubbleBuffers = seedUnderwaterBubbleBuffers();
    expect(bubbleBuffers.positions.length).toBe(COSMIC_UNDERWATER_BUBBLE_COUNT * 3);
    expect(bubbleBuffers.scales.length).toBe(COSMIC_UNDERWATER_BUBBLE_COUNT);
    expect(bubbleBuffers.phases.length).toBe(COSMIC_UNDERWATER_BUBBLE_COUNT);

    // Headless procedural fallbacks & cosmic geometries construct and dispose cleanly without DOM canvas
    const proceduralTextures: THREE.Texture[] = [
      createProceduralEarthTexture('day'),
      createProceduralEarthTexture('night'),
      createProceduralEarthOceanRoughnessTexture(),
      createProceduralEarthCloudShellTexture(),
      createProceduralCloudTexture(),
      createProceduralPlanetTexture('jupiter'),
      createProceduralPlanetTexture('saturn'),
      createProceduralPlanetTexture('mars'),
      createProceduralPlanetTexture('moon'),
      createProceduralSaturnRingTexture(),
      createProceduralSpiralGalaxyTexture(),
    ];
    for (const texture of proceduralTextures) {
      expect(texture).toBeInstanceOf(THREE.Texture);
      texture.dispose();
    }

    const milkyWayGeo = createMilkyWayRibbonGeometry();
    const orbitLinesGeo = createSolarOrbitLinesGeometry();
    const saturnRingGeo = createSaturnRingGeometry();
    expect(milkyWayGeo.attributes.position?.count).toBe(12);
    expect(orbitLinesGeo.attributes.position?.count).toBeGreaterThan(100);
    expect(saturnRingGeo.attributes.uv?.count).toBeGreaterThan(32);
    milkyWayGeo.dispose();
    orbitLinesGeo.dispose();
    saturnRingGeo.dispose();

    // Zero camera snap at t = 0 across desktop, tablet, mobile portrait, and mobile landscape
    const pos: [number, number, number] = [0, 0, 0];
    const target: [number, number, number] = [0, 0, 0];
    const testProfiles = [
      { kind: 'desktop', orientation: 'landscape' },
      { kind: 'tablet', orientation: 'landscape' },
      { kind: 'mobile', orientation: 'portrait' },
      { kind: 'mobile', orientation: 'landscape' },
    ] as const;

    for (const profile of testProfiles) {
      const idlePose = resolveCosmicIntroIdlePose(profile);
      const startFov = evaluateIntroFlythroughPose(0, profile, pos, target);

      const posDelta = Math.hypot(
        idlePose.position[0] - pos[0],
        idlePose.position[1] - pos[1],
        idlePose.position[2] - pos[2],
      );
      const targetDelta = Math.hypot(
        idlePose.target[0] - target[0],
        idlePose.target[1] - target[1],
        idlePose.target[2] - target[2],
      );

      expect(posDelta).toBeLessThan(1e-3);
      expect(targetDelta).toBeLessThan(1e-3);
      expect(Math.abs(idlePose.fov - startFov)).toBeLessThan(1e-3);
    }

    // CatmullRomCurve3 intro spline smoothness check across 60 samples (finite, bounded steps,
    // deep space -> crossing 3D ocean surface -> arriving beneath water at Stage 01 Pikaia pose)
    const sampleCount = 60;
    let prevPos: [number, number, number] | null = null;
    let crossedOceanSurface = false;
    for (let i = 0; i <= sampleCount; i += 1) {
      const t = i / sampleCount;
      const introFov = evaluateIntroFlythroughPose(t, { kind: 'desktop' }, pos, target);
      expect(Number.isFinite(introFov)).toBe(true);
      expect(pos.every(Number.isFinite)).toBe(true);
      expect(target.every(Number.isFinite)).toBe(true);

      if (i === 0) {
        expect(pos[2]).toBeGreaterThan(44);
        expect(pos[1]).toBeGreaterThan(COSMIC_OCEAN_SURFACE_Y);
      }
      if (i === sampleCount) {
        expect(pos[2]).toBeCloseTo(3.82, 2);
        expect(pos[1]).toBeLessThan(COSMIC_OCEAN_SURFACE_Y);
      }
      if (prevPos) {
        if (prevPos[1] >= COSMIC_OCEAN_SURFACE_Y && pos[1] < COSMIC_OCEAN_SURFACE_Y) {
          crossedOceanSurface = true;
        }
        const stepDist = Math.hypot(pos[0] - prevPos[0], pos[1] - prevPos[1], pos[2] - prevPos[2]);
        expect(stepDist).toBeLessThan(2.5);
      }
      prevPos = [pos[0], pos[1], pos[2]];
    }
    expect(crossedOceanSurface).toBe(true);

    // Outro ascent spline evaluates cleanly across [0, 1]
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const outroFov = evaluateOutroAscentPose(
        t,
        { kind: 'mobile', orientation: 'portrait' },
        pos,
        target,
      );
      expect(Number.isFinite(outroFov)).toBe(true);
      expect(pos.every(Number.isFinite)).toBe(true);
      expect(target.every(Number.isFinite)).toBe(true);
    }
  });
});
