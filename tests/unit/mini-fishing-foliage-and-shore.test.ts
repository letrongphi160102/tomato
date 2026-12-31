import { describe, expect, it } from 'vitest';

import { PALETTES } from '@/games/mini-fishing/config/palettes';
import { QUALITY_PRESETS } from '@/games/mini-fishing/config/quality';
import { sampleAtmosphere } from '@/games/mini-fishing/core/atmosphere';
import {
  computeCameraRigConfig,
  projectWorldPointToScreenPercent,
} from '@/games/mini-fishing/core/cameraProjection';
import {
  computeNormalizedShoreDistance,
  isPointOnShoreLand,
  ROUND_ONE_SAMPLE_LAYOUT,
  sampleShoreHeight,
  sampleShorePoint,
} from '@/games/mini-fishing/core/shorelineCurve';

describe('Mini Fishing Stage 5 Round 1 — Grounded Shoreline, Portrait/Desktop Framing & Low Billboard Mode', () => {
  it('guarantees zero trees, bamboo culms, or lakeside rocks stand on open water', () => {
    // 1. Waterline at dNorm = 0 sits strictly at y = 0; underwater < 0; dry land > 0
    for (let deg = -90; deg <= 90; deg += 15) {
      const ang = (deg * Math.PI) / 180;
      expect(sampleShoreHeight(0, ang)).toBe(0);
      expect(sampleShoreHeight(-0.04, ang)).toBeLessThan(0);
      expect(sampleShoreHeight(0.02, ang)).toBeGreaterThan(0.05);
    }

    // 2. Hero bamboo grove center & every single bamboo stalk sit strictly on dry land
    const bambooCenter = sampleShorePoint(
      ROUND_ONE_SAMPLE_LAYOUT.bambooGroveCenter.angle,
      ROUND_ONE_SAMPLE_LAYOUT.bambooGroveCenter.dNorm,
    );
    expect(isPointOnShoreLand(bambooCenter.x, bambooCenter.z, 0.04)).toBe(true);

    for (const stalk of ROUND_ONE_SAMPLE_LAYOUT.bambooStalks) {
      const pt = sampleShorePoint(stalk.angle, stalk.dNorm);
      const dist = computeNormalizedShoreDistance(pt.x, pt.z);
      expect(dist.dNorm).toBeGreaterThanOrEqual(0.04);
      expect(pt.y).toBeGreaterThan(0.2);
      expect(isPointOnShoreLand(pt.x, pt.z, 0.04)).toBe(true);
    }

    // 3. Hero broadleaf lakeside tree trunk sits strictly on dry land
    const tree = ROUND_ONE_SAMPLE_LAYOUT.broadleafTree;
    const treePt = sampleShorePoint(tree.angle, tree.dNorm);
    const treeDist = computeNormalizedShoreDistance(treePt.x, treePt.z);
    expect(treeDist.dNorm).toBeGreaterThanOrEqual(0.05);
    expect(treePt.y).toBeGreaterThan(0.25);
    expect(isPointOnShoreLand(treePt.x, treePt.z, 0.05)).toBe(true);

    // 4. Every lakeside mossy stone sits strictly on dry bank land (zero floating in lake)
    for (const rock of ROUND_ONE_SAMPLE_LAYOUT.shoreRocks) {
      const pt = sampleShorePoint(rock.angle, rock.dNorm);
      expect(pt.y).toBeGreaterThan(0.06);
      expect(isPointOnShoreLand(pt.x, pt.z, 0.01)).toBe(true);
    }
  });

  it('frames both the sample bamboo grove and broadleaf tree cleanly inside 390x844, 360x800, and 1917x949', () => {
    const bambooPt = sampleShorePoint(
      ROUND_ONE_SAMPLE_LAYOUT.bambooGroveCenter.angle,
      ROUND_ONE_SAMPLE_LAYOUT.bambooGroveCenter.dNorm,
    );
    const treePt = sampleShorePoint(
      ROUND_ONE_SAMPLE_LAYOUT.broadleafTree.angle,
      ROUND_ONE_SAMPLE_LAYOUT.broadleafTree.dNorm,
    );

    const viewports: readonly [number, number][] = [
      [390, 844],
      [360, 800],
      [1917, 949],
    ];

    for (const [w, h] of viewports) {
      const cam = computeCameraRigConfig(w, h);
      const bambooScr = projectWorldPointToScreenPercent(
        { x: bambooPt.x, y: bambooPt.y + 1.5, z: bambooPt.z },
        cam,
      );
      const treeScr = projectWorldPointToScreenPercent(
        { x: treePt.x, y: treePt.y + 1.5, z: treePt.z },
        cam,
      );

      // Both hero sample subjects stay comfortably inside viewport horizontally and above lake center
      expect(bambooScr.xPercent).toBeGreaterThan(8);
      expect(bambooScr.xPercent).toBeLessThan(46);
      expect(bambooScr.yPercent).toBeGreaterThan(18);
      expect(bambooScr.yPercent).toBeLessThan(46);

      expect(treeScr.xPercent).toBeGreaterThan(52);
      expect(treeScr.xPercent).toBeLessThan(88);
      expect(treeScr.yPercent).toBeGreaterThan(18);
      expect(treeScr.yPercent).toBeLessThan(46);
    }
  });

  it('enforces Low tier billboard-only foliage, ~1/3 thinner reeds, and complete 4-period palette interpolation', () => {
    expect(QUALITY_PRESETS.low.foliageBillboardOnly).toBe(true);
    expect(QUALITY_PRESETS.medium.foliageBillboardOnly).toBe(false);
    expect(QUALITY_PRESETS.high.foliageBillboardOnly).toBe(false);

    // Reeds thinned by ~1/3 compared to Stage 4 (38/64/96 -> 25/43/64)
    expect(QUALITY_PRESETS.low.reedCount).toBe(25);
    expect(QUALITY_PRESETS.medium.reedCount).toBe(43);
    expect(QUALITY_PRESETS.high.reedCount).toBe(64);

    // Verify all 4 periods + 07:05 midpoint transition populate new foliage/shore palette colors
    const dawn = sampleAtmosphere(6 * 60);
    const blend = sampleAtmosphere(7 * 60 + 5);
    const day = sampleAtmosphere(12 * 60);
    const dusk = sampleAtmosphere(18 * 60);
    const night = sampleAtmosphere(22 * 60);

    expect(PALETTES.day.foliageSunHighlight).not.toBe(PALETTES.night.foliageSunHighlight);
    expect(blend.transitionProgress).toBeCloseTo(0.5, 4);
    expect(blend.shoreEarth[0]).toBeCloseTo((dawn.shoreEarth[0] + day.shoreEarth[0]) * 0.5, 4);
    expect(dusk.foliageSunHighlight[0]).toBeGreaterThan(night.foliageSunHighlight[0]);
    expect(day.farTreeFar[2]).toBeGreaterThan(day.farTreeFar[0]); // Cool atmospheric blue shift in distance
  });
});
