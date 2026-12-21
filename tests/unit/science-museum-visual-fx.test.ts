import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';

import { HUMAN_STAGES } from '@/lib/science-museum/exhibits/human/stages';
import {
  ATMOSPHERE_BOUNDS,
  ATMOSPHERE_FRAGMENT_SHADER,
  ATMOSPHERE_PARTICLE_PRESETS,
  MAX_ATMOSPHERE_PARTICLES,
  REDUCED_MOTION_PARTICLE_CAP,
  resolveAtmosphereParticleCount,
  seedAtmosphereBuffers,
  stepAtmosphereParticles,
} from '@/lib/science-museum/render/atmosphere-particles';
import {
  blendBiomeColor,
  blendBiomeHex,
  clampBiomeTintFactor,
  DAYLIGHT_BG_BASE_HEX,
  DEFAULT_BIOME_TINT_FACTOR,
  MAX_BIOME_TINT_FACTOR,
  NOCTURNAL_BG_BASE_HEX,
} from '@/lib/science-museum/render/biome-color';
import {
  BIOME_DEFAULT_GROUND_RADIUS,
  BIOME_DEFAULT_GROUND_Y,
  buildBiomeEnvironment,
  MAX_BIOME_DRAW_CALLS,
  resolveBiomeInstanceCount,
  sampleBiomeSurfaceAnchors,
} from '@/lib/science-museum/render/biome-shaders';
import {
  COSMIC_BLOOM_PRESET,
  resolveCinematicBloomTarget,
  shouldEnableCinematicBloom,
} from '@/lib/science-museum/render/cinematic-bloom';
import { createDioramaAnimator } from '@/lib/science-museum/render/diorama-animator';
import {
  applyOutgoingDissolve,
  applyStrataWeaveReveal,
  computeDioramaRevealBounds,
  getAct1ContourOpacity,
  getAct1EdgeOpacity,
  getBiomeWakeWeight,
  HANDOFF_OVERLAP_DELAY_SECONDS,
  MATERIALIZE_DURATION_SECONDS,
  OUTGOING_DISSOLVE_SECONDS,
  patchStrataWeaveShaderSource,
  REDUCED_MOTION_FADE_SECONDS,
  resolveStrataRevealPlan,
  STRATA_ACT3_WAKE_THRESHOLD,
  STRATA_CONTOUR_NODE_NAME,
  STRATA_EDGE_NODE_NAME,
  STRATA_WEAVE_SHADER_ANCHORS,
} from '@/lib/science-museum/render/materialize-material';
import {
  clearDualSlotOutgoing,
  createInitialDualSlotState,
  getIncomingSlotEntry,
  getOutgoingSlotEntry,
  getProtectedModelPaths,
  isDualSlotColdLoading,
  markDualSlotFailed,
  markDualSlotReady,
  reconcileDualSlotStage,
  retryDualSlotIncoming,
} from '@/lib/science-museum/render/dual-slot-state';
import {
  DEFAULT_PBR_ENV_MAP_INTENSITY,
  isNearWhiteColor,
  preparePbrDioramaMaterials,
} from '@/lib/science-museum/render/pbr-diorama-material';
import {
  createMuseumSceneBridge,
  setBiomeRevealWeight,
} from '@/lib/science-museum/render/scene-registry';
import {
  createSkyDomeMaterial,
  SKY_DOME_FRAGMENT_SHADER,
  SKY_DOME_VERTEX_SHADER,
} from '@/lib/science-museum/render/sky-dome-shader';
import type { ParticleType } from '@/lib/science-museum/types';

describe('Science Museum MS-06 — Biome Color Shift (Hard-Clamped <= 20%)', () => {
  it('hard-clamps biome tint factor strictly into [0, 0.20]', () => {
    expect(MAX_BIOME_TINT_FACTOR).toBe(0.2);
    expect(DEFAULT_BIOME_TINT_FACTOR).toBe(0.18);

    const atCap = blendBiomeColor(DAYLIGHT_BG_BASE_HEX, '#1E4A52', 0.2);
    const atPointEight = blendBiomeColor(DAYLIGHT_BG_BASE_HEX, '#1E4A52', 0.8);
    const atOne = blendBiomeColor(DAYLIGHT_BG_BASE_HEX, '#1E4A52', 1.0);
    const atInfinity = blendBiomeColor(DAYLIGHT_BG_BASE_HEX, '#1E4A52', Number.POSITIVE_INFINITY);

    expect(atPointEight.getHexString()).toBe(atCap.getHexString());
    expect(atOne.getHexString()).toBe(atCap.getHexString());
    expect(atInfinity.getHexString()).toBe(atCap.getHexString());

    expect(blendBiomeHex(DAYLIGHT_BG_BASE_HEX, '#6FA3A8', 0.8)).toBe(
      blendBiomeHex(DAYLIGHT_BG_BASE_HEX, '#6FA3A8', 0.2),
    );
    expect(blendBiomeHex(NOCTURNAL_BG_BASE_HEX, '#5A2E1C', 1.0)).toBe(
      blendBiomeHex(NOCTURNAL_BG_BASE_HEX, '#5A2E1C', 0.2),
    );
  });

  it('returns the exact base color when factor is 0, negative, or NaN', () => {
    const expectedLight = new THREE.Color(DAYLIGHT_BG_BASE_HEX).getHexString();
    const expectedDark = new THREE.Color(NOCTURNAL_BG_BASE_HEX).getHexString();

    expect(blendBiomeColor(DAYLIGHT_BG_BASE_HEX, '#6FA3A8', 0).getHexString()).toBe(expectedLight);
    expect(blendBiomeColor(DAYLIGHT_BG_BASE_HEX, '#6FA3A8', -0.4).getHexString()).toBe(
      expectedLight,
    );
    expect(blendBiomeColor(NOCTURNAL_BG_BASE_HEX, '#5A2E1C', Number.NaN).getHexString()).toBe(
      expectedDark,
    );
    expect(clampBiomeTintFactor(-1)).toBe(0);
    expect(clampBiomeTintFactor(Number.NaN)).toBe(0);
    expect(clampBiomeTintFactor(0.99)).toBe(0.2);
  });

  it('produces valid subtle shifts across all 11 exhibits in both Light and Dark themes', () => {
    for (const stage of HUMAN_STAGES) {
      const lightHex = blendBiomeHex(DAYLIGHT_BG_BASE_HEX, stage.atmosphere.biomeTintLight);
      const darkHex = blendBiomeHex(NOCTURNAL_BG_BASE_HEX, stage.atmosphere.biomeTintDark);

      expect(lightHex).toMatch(/^#[0-9a-f]{6}$/);
      expect(darkHex).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe('Science Museum V4-MS-06 — Strata-Weave (3.2s) & Outgoing Dissolve (0.45s)', () => {
  it('exports exact V4-MS-06 timing constants and selects zero-shader 0.35s fade under reducedMotion', () => {
    expect(MATERIALIZE_DURATION_SECONDS).toBe(3.2);
    expect(OUTGOING_DISSOLVE_SECONDS).toBe(0.45);
    expect(REDUCED_MOTION_FADE_SECONDS).toBe(0.35);
    expect(HANDOFF_OVERLAP_DELAY_SECONDS).toBe(0.2);
    expect(STRATA_ACT3_WAKE_THRESHOLD).toBeCloseTo(0.39, 2);

    const normalPlan = resolveStrataRevealPlan(false);
    expect(normalPlan).toEqual({
      mode: 'shader',
      durationSeconds: 3.2,
      usesShaderClones: true,
      usesOutgoingDissolve: true,
    });

    const reducedPlan = resolveStrataRevealPlan(true);
    expect(reducedPlan).toEqual({
      mode: 'reduced-fade',
      durationSeconds: 0.35,
      usesShaderClones: false,
      usesOutgoingDissolve: false,
    });
  });

  it('patches installed Three.js ShaderLib.standard & ShaderLib.physical cleanly across specimen, ground, and dissolve modes without grid artifacts', () => {
    const shaderLibraries = [THREE.ShaderLib.standard, THREE.ShaderLib.physical] as const;

    for (const lib of shaderLibraries) {
      for (const mode of ['specimen', 'ground', 'dissolve'] as const) {
        const patched = patchStrataWeaveShaderSource(lib.vertexShader, lib.fragmentShader, mode);

        expect(patched.vertexShader).not.toBe(lib.vertexShader);
        expect(patched.fragmentShader).not.toBe(lib.fragmentShader);

        expect(patched.vertexShader).toContain(STRATA_WEAVE_SHADER_ANCHORS.vertexPars);
        expect(patched.vertexShader).toContain(STRATA_WEAVE_SHADER_ANCHORS.vertexWorldPos);
        expect(patched.fragmentShader).toContain(STRATA_WEAVE_SHADER_ANCHORS.fragmentPars);
        expect(patched.fragmentShader).toContain(STRATA_WEAVE_SHADER_ANCHORS.fragmentOutput);

        expect(patched.vertexShader).toContain('varying vec3 vMuseumWorldPos;');
        expect(patched.fragmentShader).toContain('museumStrataSnoise');
        // Legacy chunky orange wireframe grid is completely gone
        expect(patched.fragmentShader).not.toContain('matGridLine');

        if (mode === 'specimen') {
          expect(patched.fragmentShader).toContain('uniform float uReveal;');
          expect(patched.fragmentShader).toContain('uniform vec3 uSweepAxis;');
          expect(patched.fragmentShader).toContain('uniform vec3 uAccentColor;');
          expect(patched.fragmentShader).toContain('uniform vec3 uSecondaryColor;');
        } else if (mode === 'ground') {
          expect(patched.fragmentShader).toContain('uniform float uReveal;');
          expect(patched.fragmentShader).toContain('uniform float uMaxRadius;');
          expect(patched.fragmentShader).toContain('length( vMuseumWorldPos.xz )');
        } else {
          expect(patched.fragmentShader).toContain('uniform float uDissolve;');
          expect(patched.fragmentShader).toContain('uniform float uMinY;');
          expect(patched.fragmentShader).toContain('uniform float uMaxY;');
        }
      }
    }
  });

  it('throws an explicit error if a required Three.js #include anchor is missing', () => {
    const validVert = THREE.ShaderLib.standard.vertexShader;
    const validFrag = THREE.ShaderLib.standard.fragmentShader;

    expect(() => patchStrataWeaveShaderSource('void main() {}', validFrag, 'specimen')).toThrow(
      STRATA_WEAVE_SHADER_ANCHORS.vertexPars,
    );
    expect(() => patchStrataWeaveShaderSource(validVert, 'void main() {}', 'ground')).toThrow(
      STRATA_WEAVE_SHADER_ANCHORS.fragmentPars,
    );
  });

  it('evaluates getBiomeWakeWeight(p) strictly as 0 for p <= 0.35, monotonically non-decreasing, and 1 at p = 1.0', () => {
    expect(getBiomeWakeWeight(-0.25)).toBe(0);
    expect(getBiomeWakeWeight(Number.NaN)).toBe(0);
    expect(getBiomeWakeWeight(0)).toBe(0);
    expect(getBiomeWakeWeight(0.35)).toBe(0);

    let prev = 0;
    for (let step = 0; step <= 100; step += 1) {
      const p = step / 100;
      const w = getBiomeWakeWeight(p);
      expect(w).toBeGreaterThanOrEqual(prev);
      expect(w).toBeGreaterThanOrEqual(0);
      expect(w).toBeLessThanOrEqual(1);
      prev = w;
    }

    expect(getBiomeWakeWeight(0.7)).toBeGreaterThan(0.2);
    expect(getBiomeWakeWeight(0.7)).toBeLessThan(0.85);
    expect(getBiomeWakeWeight(1)).toBe(1);
    expect(getBiomeWakeWeight(1.5)).toBe(1);

    // Act 1 edge and contour opacity envelopes rise and cleanly return to 0 before reveal ends
    expect(getAct1EdgeOpacity(0)).toBe(0);
    expect(getAct1EdgeOpacity(0.22)).toBeCloseTo(0.65, 2);
    expect(getAct1EdgeOpacity(0.85)).toBe(0);
    expect(getAct1EdgeOpacity(1)).toBe(0);

    expect(getAct1ContourOpacity(0)).toBe(0);
    expect(getAct1ContourOpacity(0.2)).toBeCloseTo(0.42, 2);
    expect(getAct1ContourOpacity(0.7)).toBe(0);
  });

  it('applyStrataWeaveReveal attaches non-raycast EdgesGeometry LineSegments on specimen_main & hotspot_*, preserves PBR maps, and cleanly restores & disposes on completion', () => {
    const root = new THREE.Group();
    const geom = new THREE.BoxGeometry(1, 1.4, 0.8);

    const albedoMap = new THREE.Texture();
    const normalMap = new THREE.Texture();
    const albedoDisposeSpy = vi.spyOn(albedoMap, 'dispose');
    const normalDisposeSpy = vi.spyOn(normalMap, 'dispose');

    const specimenMat = new THREE.MeshStandardMaterial({
      name: 'SpecimenPBR',
      color: '#5a8f7b',
      map: albedoMap,
      normalMap,
    });
    const hotspotMat = new THREE.MeshPhysicalMaterial({
      name: 'HotspotPBR',
      color: '#d49a52',
      map: albedoMap,
      normalMap,
    });
    const groundMat = new THREE.MeshStandardMaterial({
      name: 'GroundPBR',
      color: '#465243',
      map: albedoMap,
    });

    const specimenGroup = new THREE.Group();
    specimenGroup.name = 'specimen_main';
    const specimenMesh = new THREE.Mesh(geom, specimenMat);
    specimenGroup.add(specimenMesh);

    const hotspotGroup = new THREE.Group();
    hotspotGroup.name = 'hotspot_anomalocaris';
    const hotspotMesh = new THREE.Mesh(geom, hotspotMat);
    hotspotMesh.position.set(0.8, 0.2, 0.4);
    hotspotGroup.add(hotspotMesh);

    const groundGroup = new THREE.Group();
    groundGroup.name = 'habitat_ground';
    const groundMesh = new THREE.Mesh(geom, groundMat);
    groundGroup.add(groundMesh);

    root.add(specimenGroup, hotspotGroup, groundGroup);

    const bounds = computeDioramaRevealBounds(root);
    expect(bounds.maxY).toBeGreaterThan(bounds.minY);
    expect(bounds.maxRadius).toBeGreaterThanOrEqual(1.45);

    const reveal = applyStrataWeaveReveal(root, {
      accentColor: '#4CEAD0',
      initialReveal: 0,
    });

    expect(reveal.materialCount).toBe(3);
    expect(reveal.edgeLineCount).toBe(2); // specimen_main + hotspot_* only (NOT habitat_ground)
    expect(reveal.contourLineCount).toBe(1);

    // Distinct cache keys for specimen vs ground
    const wrappedSpecimen = specimenMesh.material as THREE.MeshStandardMaterial;
    const wrappedHotspot = hotspotMesh.material as THREE.MeshPhysicalMaterial;
    const wrappedGround = groundMesh.material as THREE.MeshStandardMaterial;
    expect(wrappedSpecimen).not.toBe(specimenMat);
    expect(wrappedHotspot).not.toBe(hotspotMat);
    expect(wrappedGround).not.toBe(groundMat);
    expect(wrappedSpecimen.customProgramCacheKey()).toBe('museum-strata-weave-v2-specimen');
    expect(wrappedHotspot.customProgramCacheKey()).toBe('museum-strata-weave-v2-specimen');
    expect(wrappedGround.customProgramCacheKey()).toBe('museum-strata-weave-v2-ground');

    // Verify authentic PBR maps stayed attached on cloned shader materials
    expect(wrappedSpecimen.map).toBe(albedoMap);
    expect(wrappedSpecimen.normalMap).toBe(normalMap);
    expect(wrappedHotspot.map).toBe(albedoMap);
    expect(wrappedGround.map).toBe(albedoMap);

    // Simulate Three.js onBeforeCompile hook
    const mockShader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    };
    wrappedGround.onBeforeCompile(
      mockShader as unknown as THREE.WebGLProgramParametersWithUniforms,
      {} as unknown as THREE.WebGLRenderer,
    );
    expect(mockShader.uniforms.uReveal).toBeDefined();
    expect(mockShader.fragmentShader).toContain('uMaxRadius');

    // Verify true-edge LineSegments on specimen & hotspot only, and non-blocking raycast
    const specimenEdge = specimenMesh.getObjectByName(STRATA_EDGE_NODE_NAME);
    const hotspotEdge = hotspotMesh.getObjectByName(STRATA_EDGE_NODE_NAME);
    const groundEdge = groundMesh.getObjectByName(STRATA_EDGE_NODE_NAME);
    const contourLines = root.getObjectByName(STRATA_CONTOUR_NODE_NAME);

    expect(specimenEdge).toBeInstanceOf(THREE.LineSegments);
    expect(hotspotEdge).toBeInstanceOf(THREE.LineSegments);
    expect(groundEdge).toBeUndefined();
    expect(contourLines).toBeInstanceOf(THREE.LineSegments);

    const raycaster = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));
    const hits: THREE.Intersection[] = [];
    (specimenEdge as THREE.LineSegments).raycast(raycaster, hits);
    (contourLines as THREE.LineSegments).raycast(raycaster, hits);
    expect(hits).toHaveLength(0);

    // Step across all 3 acts
    reveal.setReveal(0.2);
    expect(reveal.getBiomeWakeWeight(0.2)).toBe(0);
    reveal.setAccentColor('#FF9447');
    reveal.setReveal(0.75);
    expect(reveal.getBiomeWakeWeight(0.75)).toBeGreaterThan(0.3);
    reveal.setReveal(1.0);
    expect(reveal.getBiomeWakeWeight(1.0)).toBe(1);

    const disposeSpecimenSpy = vi.spyOn(wrappedSpecimen, 'dispose');
    const disposeGroundSpy = vi.spyOn(wrappedGround, 'dispose');
    const disposeEdgeGeomSpy = vi.spyOn((specimenEdge as THREE.LineSegments).geometry, 'dispose');
    const disposeContourGeomSpy = vi.spyOn(
      (contourLines as THREE.LineSegments).geometry,
      'dispose',
    );

    reveal.dispose();
    reveal.dispose(); // Strictly idempotent

    // Restores exact original PBR material references & removes all transient LineSegments
    expect(specimenMesh.material).toBe(specimenMat);
    expect(hotspotMesh.material).toBe(hotspotMat);
    expect(groundMesh.material).toBe(groundMat);
    expect(specimenMesh.getObjectByName(STRATA_EDGE_NODE_NAME)).toBeUndefined();
    expect(hotspotMesh.getObjectByName(STRATA_EDGE_NODE_NAME)).toBeUndefined();
    expect(root.getObjectByName(STRATA_CONTOUR_NODE_NAME)).toBeUndefined();

    // Disposes ONLY temporary geometries & cloned materials, NEVER shared source textures
    expect(disposeSpecimenSpy).toHaveBeenCalledTimes(1);
    expect(disposeGroundSpy).toHaveBeenCalledTimes(1);
    expect(disposeEdgeGeomSpy).toHaveBeenCalledTimes(1);
    expect(disposeContourGeomSpy).toHaveBeenCalledTimes(1);
    expect(albedoDisposeSpy).not.toHaveBeenCalled();
    expect(normalDisposeSpy).not.toHaveBeenCalled();

    geom.dispose();
    specimenMat.dispose();
    hotspotMat.dispose();
    groundMat.dispose();
    albedoMap.dispose();
    normalMap.dispose();
  });

  it('applyOutgoingDissolve cleans up and restores original materials on both completion and mid-flight rapid-switch abort', () => {
    const root = new THREE.Group();
    const geom = new THREE.BoxGeometry(1, 1, 1);
    const sharedTex = new THREE.Texture();
    const texDisposeSpy = vi.spyOn(sharedTex, 'dispose');
    const matA = new THREE.MeshStandardMaterial({ color: '#8a6f52', map: sharedTex });
    const matB = new THREE.MeshPhysicalMaterial({ color: '#4c7065', map: sharedTex });

    const meshA = new THREE.Mesh(geom, matA);
    const meshB = new THREE.Mesh(geom, matB);
    root.add(meshA, meshB);

    // Mid-flight abort at 35% (simulating rapid wheel/arrow spam)
    const aborted = applyOutgoingDissolve(root, { accentColor: '#D9A05B' });
    expect(aborted.materialCount).toBe(2);
    const clonedA = meshA.material as THREE.MeshStandardMaterial;
    expect(clonedA).not.toBe(matA);
    expect(clonedA.customProgramCacheKey()).toBe('museum-strata-dissolve-v2');
    const disposeClonedASpy = vi.spyOn(clonedA, 'dispose');

    aborted.setDissolve(0.35);
    aborted.dispose();
    aborted.dispose(); // Idempotent

    expect(meshA.material).toBe(matA);
    expect(meshB.material).toBe(matB);
    expect(disposeClonedASpy).toHaveBeenCalledTimes(1);
    expect(texDisposeSpy).not.toHaveBeenCalled();

    // Complete run to 1.0
    const completed = applyOutgoingDissolve(root, { accentColor: '#4CEAD0', initialDissolve: 0 });
    completed.setDissolve(1.0);
    completed.dispose();
    expect(meshA.material).toBe(matA);
    expect(meshB.material).toBe(matB);
    expect(texDisposeSpy).not.toHaveBeenCalled();

    geom.dispose();
    matA.dispose();
    matB.dispose();
    sharedTex.dispose();
  });

  it('orchestrates Dual-Slot ping-pong handoff without placeholder flashes across cold load, distant jumps, rapid spam, and bounce-back', () => {
    const s1 = HUMAN_STAGES[0]!;
    const s2 = HUMAN_STAGES[1]!;
    const s3 = HUMAN_STAGES[2]!;
    const s7 = HUMAN_STAGES[6]!;

    // 1. Cold initial load (no outgoing slot yet)
    let state = createInitialDualSlotState(s1);
    expect(isDualSlotColdLoading(state)).toBe(true);
    expect(getIncomingSlotEntry(state)?.stage.id).toBe(s1.id);
    expect(getOutgoingSlotEntry(state)).toBeNull();

    // Mark s1 ready -> no longer cold loading
    state = markDualSlotReady(state, state.incomingSlot, s1.id);
    expect(isDualSlotColdLoading(state)).toBe(false);

    // 2. Distant jump 01 -> 07: s1 stays frozen at slot 0 while s7 loads in slot 1, ZERO cold loading overlay
    const s1SlotIdx = state.incomingSlot;
    state = reconcileDualSlotStage(state, s7);
    expect(state.slots[s1SlotIdx]?.stage.id).toBe(s1.id); // Exact same JSX slot index!
    expect(getOutgoingSlotEntry(state)?.stage.id).toBe(s1.id);
    expect(getIncomingSlotEntry(state)?.stage.id).toBe(s7.id);
    expect(isDualSlotColdLoading(state)).toBe(false);

    // Protected model paths prevent evictDistantStageModels from disposing s1 while dissolving
    const protectedWhileDissolving = getProtectedModelPaths(state);
    expect(protectedWhileDissolving.has(s1.modelPath!)).toBe(true);
    expect(protectedWhileDissolving.has(s7.modelPath!)).toBe(true);

    // 3. Rapid spam: user presses next to s2 BEFORE s7 finishes loading -> s1 remains calm backdrop, only incoming swaps to s2
    state = reconcileDualSlotStage(state, s2);
    expect(getOutgoingSlotEntry(state)?.stage.id).toBe(s1.id);
    expect(getIncomingSlotEntry(state)?.stage.id).toBe(s2.id);

    // 4. Rapid bounce-back: user jumps right back to s1 while s1 is STILL mounted in outgoing slot ->
    // reclaims s1's exact slot and clears s2 so s1 is NEVER mounted in both slots simultaneously
    state = reconcileDualSlotStage(state, s1);
    expect(state.incomingSlot).toBe(s1SlotIdx);
    expect(getIncomingSlotEntry(state)?.stage.id).toBe(s1.id);
    expect(getIncomingSlotEntry(state)?.ready).toBe(true);
    expect(getOutgoingSlotEntry(state)).toBeNull();

    // 5. Normal handoff + dissolve completion clear
    state = reconcileDualSlotStage(state, s2);
    state = markDualSlotReady(state, state.incomingSlot, s2.id);
    state = clearDualSlotOutgoing(state, s1.id);
    expect(getOutgoingSlotEntry(state)).toBeNull();
    expect(getProtectedModelPaths(state).has(s1.modelPath!)).toBe(false);

    // 6. Runtime failure & retry nonce increment
    state = reconcileDualSlotStage(state, s3);
    state = markDualSlotFailed(state, state.incomingSlot, s3.id);
    expect(getIncomingSlotEntry(state)?.failed).toBe(true);
    state = retryDualSlotIncoming(state);
    expect(getIncomingSlotEntry(state)?.failed).toBe(false);
    expect(getIncomingSlotEntry(state)?.retryNonce).toBe(1);

    // 7. sceneBridge.biomeRevealWeight clamping
    const bridge = createMuseumSceneBridge();
    expect(bridge.biomeRevealWeight).toBe(1);
    setBiomeRevealWeight(bridge, 0.42);
    expect(bridge.biomeRevealWeight).toBe(0.42);
    setBiomeRevealWeight(bridge, -3);
    expect(bridge.biomeRevealWeight).toBe(0);
    setBiomeRevealWeight(bridge, 9);
    expect(bridge.biomeRevealWeight).toBe(1);
    setBiomeRevealWeight(bridge, Number.NaN);
    expect(bridge.biomeRevealWeight).toBe(1);
  });
});

describe('Science Museum V4-MS-03 — PBR Diorama Material Normalization & LIFO Composition', () => {
  function buildSampleDiorama(options?: {
    readonly groundHasMap?: boolean;
    readonly groundColor?: string;
    readonly shareGroundAndPropsMaterial?: boolean;
  }) {
    const root = new THREE.Group();
    const geom = new THREE.BoxGeometry(1, 1, 1);

    const baseMap = new THREE.Texture();
    baseMap.colorSpace = THREE.NoColorSpace;
    const normalMap = new THREE.Texture();
    const aoMap = new THREE.Texture();
    const roughnessMap = new THREE.Texture();
    const metalnessMap = new THREE.Texture();
    const emissiveMap = new THREE.Texture();
    emissiveMap.colorSpace = THREE.NoColorSpace;

    const specimenMat = new THREE.MeshStandardMaterial({
      name: 'SpecimenOriginal',
      color: '#4a9f7e',
      map: baseMap,
      normalMap,
      aoMap,
      aoMapIntensity: 0.85,
      roughnessMap,
      metalnessMap,
      emissive: new THREE.Color('#ff8844'),
      emissiveMap,
      vertexColors: true,
      envMapIntensity: 0.3,
      side: THREE.DoubleSide,
    });

    const hotspotMat = new THREE.MeshPhysicalMaterial({
      name: 'HotspotOriginal',
      color: '#d48c42',
      map: baseMap,
      normalMap,
      envMapIntensity: 0.25,
    });

    const groundMat = new THREE.MeshStandardMaterial({
      name: 'GroundOriginal',
      color: options?.groundColor ?? '#ffffff',
      map: options?.groundHasMap ? baseMap : null,
      envMapIntensity: 0.4,
    });

    const propsMat = options?.shareGroundAndPropsMaterial
      ? groundMat
      : new THREE.MeshStandardMaterial({
          name: 'PropsOriginal',
          color: '#5c554d',
          envMapIntensity: 0.4,
        });

    const specimenGroup = new THREE.Group();
    specimenGroup.name = 'specimen_main';
    const specimenMesh = new THREE.Mesh(geom, specimenMat);
    specimenGroup.add(specimenMesh);

    const hotspotGroup = new THREE.Group();
    hotspotGroup.name = 'hotspot_test';
    const hotspotMesh = new THREE.Mesh(geom, hotspotMat);
    hotspotGroup.add(hotspotMesh);

    const groundGroup = new THREE.Group();
    groundGroup.name = 'habitat_ground';
    const groundMesh = new THREE.Mesh(geom, groundMat);
    groundGroup.add(groundMesh);

    const propsGroup = new THREE.Group();
    propsGroup.name = 'habitat_props';
    const propsMesh = new THREE.Mesh(geom, propsMat);
    propsGroup.add(propsMesh);

    root.add(specimenGroup, hotspotGroup, groundGroup, propsGroup);

    return {
      root,
      geom,
      textures: { baseMap, normalMap, aoMap, roughnessMap, metalnessMap, emissiveMap },
      meshes: { specimenMesh, hotspotMesh, groundMesh, propsMesh },
      materials: { specimenMat, hotspotMat, groundMat, propsMat },
    };
  }

  it('preserves 100% authentic PBR textures/colors on specimen_main and hotspot_*, enables soft shadows, normalizes sRGB/envMapIntensity, and tints untextured white habitat_ground without mutating shared props material', () => {
    const diorama = buildSampleDiorama({
      groundHasMap: false,
      groundColor: '#ffffff',
      shareGroundAndPropsMaterial: true,
    });
    const textureDisposeSpies = Object.values(diorama.textures).map((tex) =>
      vi.spyOn(tex, 'dispose'),
    );

    const cleanup = preparePbrDioramaMaterials(diorama.root, {
      envMapIntensity: 0.85,
      groundFallbackTint: '#23474D',
    });

    // specimen_main & hotspot_* keep their exact original materials, colors, vertexColors, and all maps
    expect(diorama.meshes.specimenMesh.material).toBe(diorama.materials.specimenMat);
    expect(diorama.meshes.hotspotMesh.material).toBe(diorama.materials.hotspotMat);
    expect(`#${diorama.materials.specimenMat.color.getHexString()}`).toBe('#4a9f7e');
    expect(`#${diorama.materials.hotspotMat.color.getHexString()}`).toBe('#d48c42');
    expect(diorama.materials.specimenMat.map).toBe(diorama.textures.baseMap);
    expect(diorama.materials.specimenMat.normalMap).toBe(diorama.textures.normalMap);
    expect(diorama.materials.specimenMat.roughnessMap).toBe(diorama.textures.roughnessMap);
    expect(diorama.materials.specimenMat.metalnessMap).toBe(diorama.textures.metalnessMap);
    expect(diorama.materials.specimenMat.aoMap).toBe(diorama.textures.aoMap);
    expect(diorama.materials.specimenMat.emissiveMap).toBe(diorama.textures.emissiveMap);
    expect(diorama.materials.specimenMat.vertexColors).toBe(true);
    expect(diorama.materials.hotspotMat.map).toBe(diorama.textures.baseMap);

    // Color textures upgraded to SRGBColorSpace; envMapIntensity elevated for realistic IBL
    expect(diorama.textures.baseMap.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(diorama.textures.emissiveMap.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(diorama.materials.specimenMat.envMapIntensity).toBe(0.85);
    expect(diorama.materials.hotspotMat.envMapIntensity).toBe(0.85);

    // Shadow flags: specimen/hotspot/props cast+receive; habitat_ground receives only
    expect(diorama.meshes.specimenMesh.castShadow).toBe(true);
    expect(diorama.meshes.specimenMesh.receiveShadow).toBe(true);
    expect(diorama.meshes.hotspotMesh.castShadow).toBe(true);
    expect(diorama.meshes.hotspotMesh.receiveShadow).toBe(true);
    expect(diorama.meshes.propsMesh.castShadow).toBe(true);
    expect(diorama.meshes.propsMesh.receiveShadow).toBe(true);
    expect(diorama.meshes.groundMesh.castShadow).toBe(false);
    expect(diorama.meshes.groundMesh.receiveShadow).toBe(true);

    // Untextured near-white habitat_ground receives cloned fallback tint without mutating shared props material
    const tintedGroundMat = diorama.meshes.groundMesh.material as THREE.MeshStandardMaterial;
    expect(tintedGroundMat).not.toBe(diorama.materials.groundMat);
    expect(`#${tintedGroundMat.color.getHexString()}`).toBe('#23474d');
    expect(tintedGroundMat.envMapIntensity).toBe(0.85);
    expect(diorama.meshes.propsMesh.material).toBe(diorama.materials.groundMat);
    expect(`#${diorama.materials.groundMat.color.getHexString()}`).toBe('#ffffff');

    const fallbackDisposeSpy = vi.spyOn(tintedGroundMat, 'dispose');
    cleanup();
    cleanup(); // Idempotent

    // Restores original material references, shadow flags, envMapIntensity, and disposes ONLY cloned fallback material
    expect(diorama.meshes.groundMesh.material).toBe(diorama.materials.groundMat);
    expect(diorama.meshes.specimenMesh.castShadow).toBe(false);
    expect(diorama.meshes.specimenMesh.receiveShadow).toBe(false);
    expect(diorama.meshes.groundMesh.receiveShadow).toBe(false);
    expect(diorama.materials.specimenMat.envMapIntensity).toBe(0.3);
    expect(diorama.materials.hotspotMat.envMapIntensity).toBe(0.25);
    expect(fallbackDisposeSpy).toHaveBeenCalledTimes(1);
    for (const spy of textureDisposeSpies) {
      expect(spy).not.toHaveBeenCalled();
    }

    diorama.geom.dispose();
    diorama.materials.specimenMat.dispose();
    diorama.materials.hotspotMat.dispose();
    diorama.materials.groundMat.dispose();
    Object.values(diorama.textures).forEach((t) => t.dispose());
  });

  it('never overrides habitat_ground when a real PBR map texture or authored non-white albedo is present', () => {
    const textured = buildSampleDiorama({ groundHasMap: true, groundColor: '#ffffff' });
    const cleanupTextured = preparePbrDioramaMaterials(textured.root, {
      envMapIntensity: DEFAULT_PBR_ENV_MAP_INTENSITY,
      groundFallbackTint: '#3A4E34',
    });
    expect(textured.meshes.groundMesh.material).toBe(textured.materials.groundMat);
    expect(`#${textured.materials.groundMat.color.getHexString()}`).toBe('#ffffff');
    cleanupTextured();

    const colored = buildSampleDiorama({ groundHasMap: false, groundColor: '#6b645c' });
    const cleanupColored = preparePbrDioramaMaterials(colored.root, {
      envMapIntensity: DEFAULT_PBR_ENV_MAP_INTENSITY,
      groundFallbackTint: '#3A4E34',
    });
    expect(colored.meshes.groundMesh.material).toBe(colored.materials.groundMat);
    expect(`#${colored.materials.groundMat.color.getHexString()}`).toBe('#6b645c');
    cleanupColored();

    expect(isNearWhiteColor(new THREE.Color('#ffffff'))).toBe(true);
    expect(isNearWhiteColor(new THREE.Color('#f7f7f7'))).toBe(true);
    expect(isNearWhiteColor(new THREE.Color('#6b645c'))).toBe(false);

    textured.geom.dispose();
    Object.values(textured.materials).forEach((m) => m.dispose());
    Object.values(textured.textures).forEach((t) => t.dispose());
    colored.geom.dispose();
    Object.values(colored.materials).forEach((m) => m.dispose());
    Object.values(colored.textures).forEach((t) => t.dispose());
  });

  it('composes cleanly in strict LIFO order with applyStrataWeaveReveal', () => {
    const diorama = buildSampleDiorama({ groundHasMap: false, groundColor: '#ffffff' });

    const restorePbr = preparePbrDioramaMaterials(diorama.root, {
      envMapIntensity: 0.8,
      groundFallbackTint: '#4A3528',
    });
    const steadyGroundMat = diorama.meshes.groundMesh.material;
    expect(steadyGroundMat).not.toBe(diorama.materials.groundMat);

    const sweep = applyStrataWeaveReveal(diorama.root, { accentColor: '#FF9447' });
    expect(diorama.meshes.specimenMesh.material).not.toBe(diorama.materials.specimenMat);
    expect(diorama.meshes.groundMesh.material).not.toBe(steadyGroundMat);

    // Unwind Strata-Weave first -> restores steady-state PBR & tinted ground materials cleanly
    sweep.dispose();
    expect(diorama.meshes.specimenMesh.material).toBe(diorama.materials.specimenMat);
    expect(diorama.meshes.groundMesh.material).toBe(steadyGroundMat);

    // Unwind PBR preparation second -> restores original pristine GLB ground material & flags
    restorePbr();
    expect(diorama.meshes.groundMesh.material).toBe(diorama.materials.groundMat);

    diorama.geom.dispose();
    Object.values(diorama.materials).forEach((m) => m.dispose());
    Object.values(diorama.textures).forEach((t) => t.dispose());
  });
});

describe('Science Museum V4-MS-03 — Procedural Sky Dome Shader & Selective HDR Bloom Policy', () => {
  it('builds a BackSide depthWrite-off fog-off 3-tier gradient Sky Dome shader with anti-banding dither', () => {
    expect(SKY_DOME_VERTEX_SHADER).toContain('vWorldDir');
    expect(SKY_DOME_FRAGMENT_SHADER).toContain('uniform vec3 uZenithColor;');
    expect(SKY_DOME_FRAGMENT_SHADER).toContain('uniform vec3 uHorizonColor;');
    expect(SKY_DOME_FRAGMENT_SHADER).toContain('uniform vec3 uNadirColor;');
    expect(SKY_DOME_FRAGMENT_SHADER).toContain('uniform vec3 uHorizonGlow;');

    const firstStage = HUMAN_STAGES[0]!;
    const material = createSkyDomeMaterial(firstStage.cinematicTheme);

    expect(material).toBeInstanceOf(THREE.ShaderMaterial);
    expect(material.side).toBe(THREE.BackSide);
    expect(material.depthWrite).toBe(false);
    expect(material.fog).toBe(false);

    const zenith = material.uniforms.uZenithColor?.value as THREE.Color;
    const horizon = material.uniforms.uHorizonColor?.value as THREE.Color;
    const nadir = material.uniforms.uNadirColor?.value as THREE.Color;
    const glow = material.uniforms.uHorizonGlow?.value as THREE.Color;

    expect(`#${zenith.getHexString()}`).toBe(firstStage.cinematicTheme.skyZenith.toLowerCase());
    expect(`#${horizon.getHexString()}`).toBe(firstStage.cinematicTheme.skyHorizon.toLowerCase());
    expect(`#${nadir.getHexString()}`).toBe(firstStage.cinematicTheme.skyNadir.toLowerCase());
    expect(`#${glow.getHexString()}`).toBe(firstStage.cinematicTheme.horizonGlow.toLowerCase());

    material.dispose();
  });

  it('enables Selective HDR Bloom on healthy Desktop/Tablet high/medium tiers and bypasses on mobile, low-tier, degraded, reducedMotion, or readingMode', () => {
    const desktopHigh = { kind: 'desktop', tier: 'high', reducedMotion: false } as const;
    const tabletMedium = { kind: 'tablet', tier: 'medium', reducedMotion: false } as const;
    const desktopLow = { kind: 'desktop', tier: 'low', reducedMotion: false } as const;
    const mobileMedium = { kind: 'mobile', tier: 'medium', reducedMotion: false } as const;
    const profileReduced = { kind: 'desktop', tier: 'high', reducedMotion: true } as const;

    expect(shouldEnableCinematicBloom(desktopHigh, false, false, false)).toBe(true);
    expect(shouldEnableCinematicBloom(tabletMedium, false, false, false)).toBe(true);

    // Automatic bypass guards
    expect(shouldEnableCinematicBloom(desktopHigh, true, false, false)).toBe(false);
    expect(shouldEnableCinematicBloom(desktopHigh, false, true, false)).toBe(false);
    expect(shouldEnableCinematicBloom(desktopHigh, false, false, true)).toBe(false);
    expect(shouldEnableCinematicBloom(desktopLow, false, false, false)).toBe(false);
    expect(shouldEnableCinematicBloom(mobileMedium, false, false, false)).toBe(false);
    expect(shouldEnableCinematicBloom(profileReduced, false, false, false)).toBe(false);

    // Optional dev override (still never enables during readingMode)
    expect(shouldEnableCinematicBloom(desktopHigh, false, false, false, false)).toBe(false);
    expect(shouldEnableCinematicBloom(desktopLow, true, false, false, true)).toBe(true);
    expect(shouldEnableCinematicBloom(desktopHigh, false, false, true, true)).toBe(false);

    // Phase-aware bloom preset resolution
    const stage06 = HUMAN_STAGES[5]!;
    expect(resolveCinematicBloomTarget('INTRO_FLYTHROUGH', stage06)).toEqual(COSMIC_BLOOM_PRESET);
    expect(resolveCinematicBloomTarget('OUTRO', stage06)).toEqual(COSMIC_BLOOM_PRESET);
    expect(resolveCinematicBloomTarget('SLIDE_BROWSING', stage06)).toEqual({
      strength: stage06.cinematicTheme.bloomStrength,
      threshold: stage06.cinematicTheme.bloomThreshold,
      radius: stage06.cinematicTheme.bloomRadius,
    });
  });
});

describe('Science Museum MS-06 — AtmosphereFX Budgets & 7-Era Particle Kinematics', () => {
  it('enforces Desktop <= 250, Tablet <= 160, Mobile <= 100, PerformanceMonitor halving, and reduced-motion caps', () => {
    const desktopCount = resolveAtmosphereParticleCount(
      { kind: 'desktop', tier: 'high', reducedMotion: false },
      false,
    );
    const desktopDegraded = resolveAtmosphereParticleCount(
      { kind: 'desktop', tier: 'high', reducedMotion: false },
      true,
    );
    const tabletCount = resolveAtmosphereParticleCount(
      { kind: 'tablet', tier: 'medium', reducedMotion: false },
      false,
    );
    // Mobile defaults to tier: 'medium' in device-profile.ts; must STILL stay <= 100
    const mobileCount = resolveAtmosphereParticleCount(
      { kind: 'mobile', tier: 'medium', reducedMotion: false },
      false,
    );
    const mobileDegraded = resolveAtmosphereParticleCount(
      { kind: 'mobile', tier: 'medium', reducedMotion: false },
      true,
    );
    const reducedCount = resolveAtmosphereParticleCount(
      { kind: 'desktop', tier: 'low', reducedMotion: true },
      false,
    );

    expect(desktopCount).toBeLessThanOrEqual(MAX_ATMOSPHERE_PARTICLES);
    expect(desktopCount).toBeGreaterThan(tabletCount);
    expect(desktopDegraded).toBe(Math.floor(desktopCount / 2));

    expect(tabletCount).toBeLessThanOrEqual(160);
    expect(mobileCount).toBeLessThanOrEqual(100);
    expect(mobileDegraded).toBe(Math.floor(mobileCount / 2));
    expect(reducedCount).toBeLessThanOrEqual(REDUCED_MOTION_PARTICLE_CAP);
  });

  it('steps all 7 ParticleType curves with finite in-bounds positions and distinct era motion', () => {
    const allTypes: readonly ParticleType[] = [
      'bubbles',
      'spores',
      'ash',
      'dust',
      'snow',
      'embers',
      'data',
    ];

    for (const type of allTypes) {
      expect(ATMOSPHERE_PARTICLE_PRESETS[type]).toBeDefined();

      const buffers = seedAtmosphereBuffers(64);
      const initialY0 = buffers.positions[1] ?? 0;

      // Step 20 calm frames
      for (let frame = 0; frame < 20; frame++) {
        stepAtmosphereParticles(buffers.positions, buffers.seeds, 64, type, 0.016, frame * 0.016);
      }

      for (let i = 0; i < 64; i++) {
        const x = buffers.positions[i * 3] ?? Number.NaN;
        const y = buffers.positions[i * 3 + 1] ?? Number.NaN;
        const z = buffers.positions[i * 3 + 2] ?? Number.NaN;

        expect(Number.isFinite(x)).toBe(true);
        expect(Number.isFinite(y)).toBe(true);
        expect(Number.isFinite(z)).toBe(true);
        expect(x).toBeGreaterThanOrEqual(ATMOSPHERE_BOUNDS.minX);
        expect(x).toBeLessThanOrEqual(ATMOSPHERE_BOUNDS.maxX);
        expect(y).toBeGreaterThanOrEqual(ATMOSPHERE_BOUNDS.minY);
        expect(y).toBeLessThanOrEqual(ATMOSPHERE_BOUNDS.maxY);
        expect(z).toBeGreaterThanOrEqual(ATMOSPHERE_BOUNDS.minZ);
        expect(z).toBeLessThanOrEqual(ATMOSPHERE_BOUNDS.maxZ);
      }

      // Ensure at least one particle moved cleanly
      if (type === 'bubbles' || type === 'embers' || type === 'ash' || type === 'snow') {
        expect(buffers.positions[1]).not.toBe(initialY0);
      }
    }
  });

  it('upgrades AtmosphereFX shaders with specular Abzu bubbles, HDR embers, Stage 03 smolder sparks, and depth-softened snow', () => {
    expect(ATMOSPHERE_PARTICLE_PRESETS.bubbles.shapeMode).toBe(1);
    expect(ATMOSPHERE_PARTICLE_PRESETS.embers.shapeMode).toBe(2);
    expect(ATMOSPHERE_PARTICLE_PRESETS.data.shapeMode).toBe(3);
    expect(ATMOSPHERE_PARTICLE_PRESETS.snow.shapeMode).toBe(4);

    expect(ATMOSPHERE_FRAGMENT_SHADER).toContain('uniform float uSmolderRatio;');
    expect(ATMOSPHERE_FRAGMENT_SHADER).toContain('fresnelRim');
    expect(ATMOSPHERE_FRAGMENT_SHADER).toContain('mainGlint');
    expect(ATMOSPHERE_FRAGMENT_SHADER).toContain('hdrCore');
    expect(ATMOSPHERE_FRAGMENT_SHADER).toContain('nearFactor');
    expect(ATMOSPHERE_FRAGMENT_SHADER).toContain('crossArms');
  });
});

describe('Science Museum V4-MS-04 — DioramaAnimator (AnimationMixer + Pivot-Compensated Procedural Life)', () => {
  it('runs subtle aquatic swim and predator stalk motion on Stage 01 within physical bounds and restores exact transforms under reducedMotion', () => {
    const root = new THREE.Group();
    const pikaiaGeo = new THREE.BoxGeometry(0.4, 0.25, 0.9);
    pikaiaGeo.translate(0.05, 0.55, 0.02); // Simulate world-baked .v1.glb vertices with (0,0,0) origin
    const pikaiaMat = new THREE.MeshStandardMaterial({ color: '#8ab8b2' });
    const pikaia = new THREE.Mesh(pikaiaGeo, pikaiaMat);
    pikaia.name = 'specimen_main';

    const anomGeo = new THREE.BoxGeometry(0.35, 0.2, 0.6);
    anomGeo.translate(-0.56, 0.31, 0.5);
    const anom = new THREE.Mesh(anomGeo, pikaiaMat);
    anom.name = 'hotspot_anomalocaris';

    root.add(pikaia, anom);

    const basePikaiaPos = pikaia.position.clone();
    const basePikaiaQuat = pikaia.quaternion.clone();
    const baseAnomPos = anom.position.clone();

    const animator = createDioramaAnimator(root, [], 'stage-01-pikaia');
    expect(animator.hasEmbeddedClips).toBe(false);
    expect(animator.animatedNodeCount).toBe(2);

    animator.setActivityWeight(1);
    animator.update(0.016, 1.1, false);

    // Pikaia swims within safe ±0.03m vertical amplitude and non-zero subtle rotation
    expect(Math.abs(pikaia.position.y - basePikaiaPos.y)).toBeGreaterThan(0.001);
    expect(Math.abs(pikaia.position.y - basePikaiaPos.y)).toBeLessThanOrEqual(0.035);
    expect(pikaia.quaternion.equals(basePikaiaQuat)).toBe(false);
    expect(Math.abs(anom.position.y - baseAnomPos.y)).toBeGreaterThan(0.0005);

    // reducedMotion immediately snaps every node back to exact base transforms
    animator.update(0.016, 1.2, true);
    expect(pikaia.position.distanceTo(basePikaiaPos)).toBeCloseTo(0, 6);
    expect(pikaia.quaternion.angleTo(basePikaiaQuat)).toBeCloseTo(0, 6);
    expect(anom.position.distanceTo(baseAnomPos)).toBeCloseTo(0, 6);

    animator.dispose();
    animator.dispose(); // Idempotent

    pikaiaGeo.dispose();
    anomGeo.dispose();
    pikaiaMat.dispose();
  });

  it('keeps standing terrestrial specimen feet strictly grounded at minY (0.000mm lift) even on world-baked .v1.glb meshes', () => {
    const root = new THREE.Group();
    const homininGeo = new THREE.BoxGeometry(0.45, 1.4, 0.35);
    // Feet rest on plinth top at y = 0.18 while object origin sits at (0, 0, 0)
    homininGeo.translate(0.04, 0.18 + 0.7, -0.02);
    const mat = new THREE.MeshStandardMaterial({ color: '#b97d56' });
    const lucy = new THREE.Mesh(homininGeo, mat);
    lucy.name = 'specimen_main';
    root.add(lucy);

    root.updateWorldMatrix(true, true);
    const initialMinY = new THREE.Box3().setFromObject(lucy).min.y;
    expect(initialMinY).toBeCloseTo(0.18, 4);

    const animator = createDioramaAnimator(root, [], 'stage-04-lucy');
    animator.setActivityWeight(1);

    let maxBreathScaleDelta = 0;
    for (let step = 0; step <= 40; step += 1) {
      const elapsed = step * 0.15;
      animator.update(0.016, elapsed, false);
      root.updateWorldMatrix(true, true);

      const liveBox = new THREE.Box3().setFromObject(lucy);
      // Feet must never lift off or sink below y = 0.18
      expect(Math.abs(liveBox.min.y - initialMinY)).toBeLessThan(1e-4);
      maxBreathScaleDelta = Math.max(maxBreathScaleDelta, Math.abs(lucy.scale.y - 1));
    }

    // Confirm breathing scale actually animated within subtle ±0.008 envelope
    expect(maxBreathScaleDelta).toBeGreaterThan(0.005);
    expect(maxBreathScaleDelta).toBeLessThanOrEqual(0.0085);

    animator.dispose();
    expect(lucy.scale.y).toBeCloseTo(1, 6);
    expect(lucy.position.length()).toBeCloseTo(0, 6);

    homininGeo.dispose();
    mat.dispose();
  });

  it('animates Stage 11 JWST float, anim_turbine_blades rotation, and emissive pulsing without mutating non-emissive terracotta', () => {
    const root = new THREE.Group();
    const geo = new THREE.BoxGeometry(0.3, 0.3, 0.3);

    const jwstMat = new THREE.MeshStandardMaterial({ color: '#d8b44c' });
    const jwst = new THREE.Mesh(geo, jwstMat);
    jwst.name = 'hotspot_rocket_telescope';
    jwst.position.set(-0.57, 0.44, -0.16);

    const blades = new THREE.Mesh(geo, jwstMat);
    blades.name = 'anim_turbine_blades';
    blades.position.set(0.8, 0.9, -0.5);

    const glowingChipMat = new THREE.MeshStandardMaterial({
      color: '#1b2632',
      emissive: new THREE.Color('#38D8FF'),
      emissiveIntensity: 1.4,
    });
    const chip = new THREE.Mesh(geo, glowingChipMat);
    chip.name = 'hotspot_microchip';

    // Non-emissive terracotta material should NOT be tracked or mutated
    const terracottaMat = new THREE.MeshStandardMaterial({
      color: '#b97d56',
      emissive: new THREE.Color('#000000'),
      emissiveIntensity: 1.0,
    });
    const plainProp = new THREE.Mesh(geo, terracottaMat);
    plainProp.name = 'hotspot_green_city';

    root.add(jwst, blades, chip, plainProp);

    const animator = createDioramaAnimator(root, [], 'stage-11-digital');
    expect(animator.animatedNodeCount).toBe(2);
    expect(animator.emissiveNodeCount).toBe(1);

    animator.setActivityWeight(1);
    animator.update(0.033, 1.8, false);

    expect(Math.abs(jwst.position.y - 0.44)).toBeGreaterThan(0.005);
    expect(Math.abs(jwst.position.y - 0.44)).toBeLessThanOrEqual(0.04);
    expect(blades.quaternion.angleTo(new THREE.Quaternion())).toBeGreaterThan(0.01);
    expect(glowingChipMat.emissiveIntensity).not.toBe(1.4);
    expect(terracottaMat.emissiveIntensity).toBe(1.0);

    // Activity weight 0 returns to exact resting state
    animator.setActivityWeight(0);
    animator.update(0.016, 2.0, false);
    expect(jwst.position.y).toBeCloseTo(0.44, 6);
    expect(glowingChipMat.emissiveIntensity).toBeCloseTo(1.4, 6);

    animator.dispose();
    geo.dispose();
    jwstMat.dispose();
    glowingChipMat.dispose();
    terracottaMat.dispose();
  });

  it('spins an asymmetric 3-blade anim_turbine_blades rotor strictly around its authored hub origin with zero eccentric wobble', () => {
    const root = new THREE.Group();
    const hub = new THREE.Group();
    hub.name = 'anim_turbine_blades';
    hub.position.set(0.84, 0.92, -0.46);
    hub.rotation.set(0, Math.PI / 6, 0);

    // 3 asymmetric blades at 90°, 210°, 330° whose bounding-box center is offset +0.25R in Y
    const bladeGeo = new THREE.BoxGeometry(0.02, 0.16, 0.01);
    const bladeMat = new THREE.MeshStandardMaterial({ color: '#eef4f8' });
    for (const deg of [90, 210, 330] as const) {
      const rad = (deg * Math.PI) / 180;
      const blade = new THREE.Mesh(bladeGeo, bladeMat);
      blade.position.set(Math.cos(rad) * 0.08, Math.sin(rad) * 0.08, 0);
      blade.rotation.z = rad - Math.PI / 2;
      hub.add(blade);
    }
    root.add(hub);

    const baseHubPos = hub.position.clone();
    const baseHubQuat = hub.quaternion.clone();
    const animator = createDioramaAnimator(root, [], 'stage-11-digital');
    animator.setActivityWeight(1);

    for (let step = 0; step < 30; step += 1) {
      animator.update(0.04, step * 0.04, false);
      // Authored hub center must stay bit-locked at 0.000mm displacement across full rotation
      expect(hub.position.distanceTo(baseHubPos)).toBeLessThan(1e-6);
    }
    expect(hub.quaternion.angleTo(baseHubQuat)).toBeGreaterThan(0.2);

    // reducedMotion restores exact initial rotation & hub position
    animator.update(0.016, 1.5, true);
    expect(hub.position.distanceTo(baseHubPos)).toBeLessThan(1e-6);
    expect(hub.quaternion.angleTo(baseHubQuat)).toBeLessThan(1e-6);

    animator.dispose();
    bladeGeo.dispose();
    bladeMat.dispose();
  });

  it('plays embedded glTF THREE.AnimationClip via AnimationMixer and cleanly restores & uncaches on dispose', () => {
    const root = new THREE.Group();
    const bone = new THREE.Group();
    bone.name = 'spine_bone';
    bone.position.set(0, 0.5, 0);
    root.add(bone);

    const posTrack = new THREE.VectorKeyframeTrack(
      'spine_bone.position',
      [0, 1],
      [0, 0.5, 0, 0, 0.8, 0],
    );
    const idleClip = new THREE.AnimationClip('idle', 1, [posTrack]);

    const animator = createDioramaAnimator(root, [idleClip], 'stage-06-erectus');
    expect(animator.hasEmbeddedClips).toBe(true);

    animator.setActivityWeight(1);
    animator.update(0.05, 0.05, false);
    animator.update(0.05, 0.1, false);
    expect(bone.position.y).toBeGreaterThan(0.5);

    // reducedMotion resets mixer cleanly
    animator.update(0.016, 0.15, true);
    expect(bone.position.y).toBeCloseTo(0.5, 5);

    expect(() => {
      animator.dispose();
      animator.dispose();
    }).not.toThrow();
  });

  it('runs Stage 03 plunging meteor tremor, slow tumble, and HDR emissive pulse while restoring exact base state under reducedMotion', () => {
    const root = new THREE.Group();
    const meteorGeo = new THREE.BoxGeometry(0.36, 0.42, 0.36);
    meteorGeo.translate(-0.96, 0.86, -0.46);
    const meteorMat = new THREE.MeshStandardMaterial({
      color: '#201815',
      emissive: new THREE.Color('#FF6418'),
      emissiveIntensity: 2.5,
    });
    const meteor = new THREE.Mesh(meteorGeo, meteorMat);
    meteor.name = 'hotspot_meteor';
    root.add(meteor);

    const basePos = meteor.position.clone();
    const baseQuat = meteor.quaternion.clone();
    root.updateWorldMatrix(true, true);
    const baseCenter = new THREE.Box3().setFromObject(meteor).getCenter(new THREE.Vector3());

    const animator = createDioramaAnimator(root, [], 'stage-03-purgatorius');
    expect(animator.animatedNodeCount).toBe(1);
    expect(animator.emissiveNodeCount).toBe(1);

    animator.setActivityWeight(1);
    animator.update(0.016, 1.35, false);
    root.updateWorldMatrix(true, true);
    const liveCenter = new THREE.Box3().setFromObject(meteor).getCenter(new THREE.Vector3());

    // Pivot-compensated atmospheric-entry tremor keeps visual bounding-box center tightly bounded (<= 0.015m)
    const centerDelta = liveCenter.distanceTo(baseCenter);
    expect(centerDelta).toBeGreaterThan(0.0005);
    expect(centerDelta).toBeLessThanOrEqual(0.015);
    expect(meteor.quaternion.angleTo(baseQuat)).toBeGreaterThan(0.001);
    expect(meteorMat.emissiveIntensity).not.toBeCloseTo(2.5, 4);

    // reducedMotion restores bit-exact base transform & emissive intensity
    animator.update(0.016, 1.4, true);
    expect(meteor.position.distanceTo(basePos)).toBeCloseTo(0, 6);
    expect(meteor.quaternion.angleTo(baseQuat)).toBeCloseTo(0, 6);
    expect(meteorMat.emissiveIntensity).toBeCloseTo(2.5, 6);

    animator.dispose();
    meteorGeo.dispose();
    meteorMat.dispose();
  });
});

describe('Science Museum V4-MS-04 — 11 Living Biome GLSL Shaders & Terrain Anchoring', () => {
  it('builds valid living shader biomes for all 11 HUMAN_STAGES within <= 6 draw calls, 0 pointLights, non-blocking raycast, and clean GPU disposal', () => {
    const desktopHigh = { kind: 'desktop', tier: 'high', reducedMotion: false } as const;

    for (const stage of HUMAN_STAGES) {
      const anchors = sampleBiomeSurfaceAnchors(null, null, stage.id);
      const biome = buildBiomeEnvironment(stage.id, anchors, {
        profile: desktopHigh,
        degraded: false,
        reducedMotion: false,
      });

      expect(biome.stageId).toBe(stage.id);
      expect(biome.drawCallCount, `${stage.id} must have >= 1 draw call`).toBeGreaterThanOrEqual(1);
      expect(
        biome.drawCallCount,
        `${stage.id} exceeded max ${MAX_BIOME_DRAW_CALLS} draw calls`,
      ).toBeLessThanOrEqual(MAX_BIOME_DRAW_CALLS);
      expect(biome.materials.length).toBe(biome.drawCallCount);
      expect(biome.geometries.length).toBe(biome.drawCallCount);

      // Verify zero <pointLight> inside BiomeEnvironment (CinematicLightingRig owns the single persistent pointLight)
      let pointLightCount = 0;
      const raycaster = new THREE.Raycaster(
        new THREE.Vector3(0, 2, 4),
        new THREE.Vector3(0, -0.5, -1).normalize(),
      );
      const rayHits: THREE.Intersection[] = [];

      biome.group.traverse((obj) => {
        if (obj instanceof THREE.PointLight) {
          pointLightCount += 1;
        }
        if (obj instanceof THREE.Mesh) {
          obj.raycast(raycaster, rayHits);
        }
      });
      expect(pointLightCount).toBe(0);
      expect(rayHits).toHaveLength(0);

      // Verify non-empty GLSL shaders & live uniform updates
      biome.update(2.4, 0.68);
      for (const mat of biome.materials) {
        expect(mat).toBeInstanceOf(THREE.ShaderMaterial);
        expect(mat.vertexShader.trim().length).toBeGreaterThan(40);
        expect(mat.fragmentShader.trim().length).toBeGreaterThan(40);
        expect((mat.uniforms.uTime as { value: number }).value).toBeCloseTo(2.4, 5);
        expect((mat.uniforms.uReveal as { value: number }).value).toBeCloseTo(0.68, 5);
      }

      const geoSpies = biome.geometries.map((g) => vi.spyOn(g, 'dispose'));
      const matSpies = biome.materials.map((m) => vi.spyOn(m, 'dispose'));

      biome.dispose();
      biome.dispose(); // Strictly idempotent

      for (const spy of geoSpies) {
        expect(spy).toHaveBeenCalledTimes(1);
      }
      for (const spy of matSpies) {
        expect(spy).toHaveBeenCalledTimes(1);
      }
      expect(biome.group.children).toHaveLength(0);
    }
  });

  it('scales InstancedMesh counts adaptively on Mobile, low-tier, degraded GPUs, and reducedMotion', () => {
    const desktop = resolveBiomeInstanceCount(
      192,
      { kind: 'desktop', tier: 'high', reducedMotion: false },
      false,
    );
    const tablet = resolveBiomeInstanceCount(
      192,
      { kind: 'tablet', tier: 'medium', reducedMotion: false },
      false,
    );
    const mobile = resolveBiomeInstanceCount(
      192,
      { kind: 'mobile', tier: 'medium', reducedMotion: false },
      false,
    );
    const mobileDegraded = resolveBiomeInstanceCount(
      192,
      { kind: 'mobile', tier: 'medium', reducedMotion: false },
      true,
    );
    const reduced = resolveBiomeInstanceCount(
      192,
      { kind: 'desktop', tier: 'high', reducedMotion: true },
      false,
      true,
    );

    expect(desktop).toBe(192);
    expect(tablet).toBeLessThan(desktop);
    expect(mobile).toBe(96);
    expect(mobileDegraded).toBe(48);
    expect(reduced).toBeLessThan(desktop);
  });

  it('conforms surface anchors dynamically onto live habitat_ground and hotspot_* Box3 bounds with safe headless fallbacks', () => {
    // 1. Headless fallback
    const fallback = sampleBiomeSurfaceAnchors(null, null, 'stage-06-erectus');
    expect(fallback.rimY).toBeCloseTo(BIOME_DEFAULT_GROUND_Y, 4);
    expect(fallback.groundRadius).toBeCloseTo(BIOME_DEFAULT_GROUND_RADIUS, 4);
    expect(fallback.sampleY(0.3, 0.3)).toBeCloseTo(BIOME_DEFAULT_GROUND_Y, 4);

    // 2. Live Three.js diorama hierarchy
    const root = new THREE.Group();
    const plinthGeo = new THREE.CylinderGeometry(1.4, 1.4, 0.24, 24);
    plinthGeo.translate(0, 0.12, 0); // Top surface at y = 0.24
    const mat = new THREE.MeshStandardMaterial();
    const ground = new THREE.Mesh(plinthGeo, mat);
    ground.name = 'habitat_ground';

    const fireGeo = new THREE.BoxGeometry(0.3, 0.28, 0.3);
    const campfire = new THREE.Mesh(fireGeo, mat);
    campfire.name = 'hotspot_campfire';
    campfire.position.set(-0.62, 0.38, 0.58);

    root.add(ground, campfire);
    const hotspotsMap = new Map<string, THREE.Object3D>([['campfire', campfire]]);

    const live = sampleBiomeSurfaceAnchors(root, hotspotsMap, 'stage-06-erectus');
    expect(live.rimY).toBeCloseTo(0.24, 2);
    expect(live.groundRadius).toBeCloseTo(1.4, 1);
    expect(live.sampleY(0.2, -0.2)).toBeCloseTo(0.24, 2);
    expect(live.hotspots.campfire?.center[0]).toBeCloseTo(-0.62, 2);
    expect(live.hotspots.campfire?.center[2]).toBeCloseTo(0.58, 2);

    plinthGeo.dispose();
    fireGeo.dispose();
    mat.dispose();
  });
});
