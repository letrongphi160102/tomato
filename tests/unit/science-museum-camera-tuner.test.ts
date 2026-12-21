import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { ASSET_WEBP_LIMITS } from '@/lib/science-museum/assets/glb-contract';
import {
  formatStageCameraSnippet,
  isCameraTunerQueryEnabled,
  listStageTunerSlots,
  resolveSlotPose,
  roundCoord,
} from '@/lib/science-museum/dev/camera-tuner-helpers';
import { HUMAN_STAGES } from '@/lib/science-museum/exhibits/human/stages';
import {
  clearDevTunerCameraOverride,
  createMuseumSceneBridge,
  setDevTunerCameraOverride,
} from '@/lib/science-museum/render/scene-registry';

describe('Science Museum MS-09 — Dev Camera Tuner Helpers & Poster Preparation CLI', () => {
  const firstStage = HUMAN_STAGES[0];
  if (!firstStage) {
    throw new Error('Expected HUMAN_STAGES[0] to exist');
  }

  it('activates only when ?tune=1 is explicitly set in the URL search string', () => {
    expect(isCameraTunerQueryEnabled('?tune=1')).toBe(true);
    expect(isCameraTunerQueryEnabled('?lang=en&tune=1&foo=bar')).toBe(true);
    expect(isCameraTunerQueryEnabled('')).toBe(false);
    expect(isCameraTunerQueryEnabled('?tune=0')).toBe(false);
    expect(isCameraTunerQueryEnabled('?tune=true')).toBe(false);
    expect(isCameraTunerQueryEnabled('?other=1')).toBe(false);
  });

  it('rounds coordinates cleanly without negative zero and enumerates all stage/hotspot slots', () => {
    expect(roundCoord(-0.0001)).toBe(0);
    expect(Object.is(roundCoord(-0.0001), -0)).toBe(false);
    expect(roundCoord(1.236)).toBe(1.24);
    expect(roundCoord(Number.NaN)).toBe(0);

    const slots = listStageTunerSlots(firstStage);
    const slotIds = slots.map((slot) => slot.id);
    expect(slotIds).toContain('desktopIdle');
    expect(slotIds).toContain('desktopInspect');
    expect(slotIds).toContain('mobileIdle');
    expect(slotIds).toContain('mobileInspect');
    for (const hotspot of firstStage.hotspots) {
      expect(slotIds).toContain(`hotspot:${hotspot.id}`);
      expect(slotIds).toContain(`hotspotMobile:${hotspot.id}`);
    }
    expect(slots).toHaveLength(4 + firstStage.hotspots.length * 2);
  });

  it('resolves slot overrides with precedence and formats paste-ready stages.ts snippets', () => {
    const firstHotspot = firstStage.hotspots[0];
    if (!firstHotspot) {
      throw new Error('Expected firstStage to have hotspots');
    }

    const overrides = {
      desktopIdle: {
        position: [0.001, 1.554, 3.889] as const,
        target: [-0.0001, 0.42, 0] as const,
        fov: 41,
      },
      [`hotspot:${firstHotspot.id}` as const]: {
        position: [-2.126, 1.044, 2.311] as const,
        target: [-0.451, 0.312, 0.449] as const,
        fov: 38,
      },
    };

    const resolvedIdle = resolveSlotPose(firstStage, 'desktopIdle', overrides);
    expect(resolvedIdle).toEqual({
      position: [0, 1.55, 3.89],
      target: [0, 0.42, 0],
      fov: 41,
    });

    const snippet = formatStageCameraSnippet(firstStage, overrides);
    expect(snippet).toContain(`// ${firstStage.id}`);
    expect(snippet).toContain(
      'desktopIdle: { position: [0, 1.55, 3.89], target: [0, 0.42, 0], fov: 41 },',
    );
    expect(snippet).toContain(`id: '${firstHotspot.id}',`);
    expect(snippet).toContain(
      'focusCamera: { position: [-2.13, 1.04, 2.31], target: [-0.45, 0.31, 0.45], fov: 38 },',
    );
    expect(snippet).not.toContain('-0,');
  });

  it('mutates and clears the devTuner camera override channel on MuseumSceneBridge cleanly', () => {
    const bridge = createMuseumSceneBridge();
    expect(bridge.devTuner.cameraOverride.active).toBe(false);

    setDevTunerCameraOverride(bridge, [1.2, 2.3, 3.4], [0.1, 0.5, -0.2], 37);
    expect(bridge.devTuner.cameraOverride.active).toBe(true);
    expect(bridge.devTuner.cameraOverride.position).toEqual([1.2, 2.3, 3.4]);
    expect(bridge.devTuner.cameraOverride.target).toEqual([0.1, 0.5, -0.2]);
    expect(bridge.devTuner.cameraOverride.fov).toBe(37);

    clearDevTunerCameraOverride(bridge);
    expect(bridge.devTuner.cameraOverride.active).toBe(false);
  });

  it('converts a captured PNG to a 1600x900 WebP <= 180 KB via scripts/science-museum/prepare-poster.mjs', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'tomato-poster-test-'));
    const inputPng = join(tempDir, 'capture-raw.png');
    const outputWebp = join(tempDir, 'stage-01-pikaia.v1.webp');

    try {
      await sharp({
        create: {
          width: 1920,
          height: 1080,
          channels: 4,
          background: { r: 234, g: 229, b: 220, alpha: 1 },
        },
      })
        .png()
        .toFile(inputPng);

      const scriptPath = join(process.cwd(), 'scripts', 'science-museum', 'prepare-poster.mjs');
      execFileSync(process.execPath, [scriptPath, '--in', inputPng, '--out', outputWebp], {
        stdio: 'pipe',
      });

      expect(existsSync(outputWebp)).toBe(true);
      const sizeBytes = statSync(outputWebp).size;
      expect(sizeBytes).toBeGreaterThan(0);
      expect(sizeBytes).toBeLessThanOrEqual(ASSET_WEBP_LIMITS.maxPosterBytes);

      const metadata = await sharp(readFileSync(outputWebp)).metadata();
      expect(metadata.format).toBe('webp');
      expect(metadata.width).toBe(1600);
      expect(metadata.height).toBe(900);
    } finally {
      rmSync(tempDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
    }
  });
});
