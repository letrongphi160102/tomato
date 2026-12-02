import { describe, expect, it } from 'vitest';

import { FlappyOrbsAudioSynth } from '@/lib/flappy-orbs/audio';
import { BIOME_MANIFESTS, SKIN_MANIFESTS } from '@/lib/flappy-orbs/biomes';
import { FLAPPY_ORBS_MAPS, FLAPPY_ORBS_SKINS } from '@/lib/flappy-orbs/catalog';

describe('Flappy Orbs 11 Biome Manifests & 10 Skin Manifests', () => {
  it('defines complete, valid visual & atmospheric manifests for all 11 maps', () => {
    for (const mapId of FLAPPY_ORBS_MAPS) {
      const biome = BIOME_MANIFESTS[mapId];
      expect(biome, `Missing biome manifest for ${mapId}`).toBeDefined();
      expect(biome.id).toBe(mapId);
      expect(biome.previewGradient.length).toBeGreaterThan(10);
      expect(biome.scenicPieces.length).toBeGreaterThanOrEqual(8);
      expect(biome.scenicPieces.length).toBeLessThanOrEqual(12);
    }

    // All 11 maps have distinct themed obstacle patterns
    const obstaclePatterns = new Set(
      FLAPPY_ORBS_MAPS.map((id) => BIOME_MANIFESTS[id].obstacle.pattern),
    );
    expect(obstaclePatterns.size).toBe(11);
  });

  it('validates scenic piece weights and sky cycle RGB bounds for all 11 maps', () => {
    for (const mapId of FLAPPY_ORBS_MAPS) {
      const biome = BIOME_MANIFESTS[mapId];

      const farCount = biome.scenicPieces.filter((p) => p.layer === 'far').length;
      const midCount = biome.scenicPieces.filter((p) => p.layer === 'mid').length;
      expect(farCount).toBeGreaterThanOrEqual(3);
      expect(midCount).toBeGreaterThanOrEqual(4);

      for (const piece of biome.scenicPieces) {
        expect(piece.weight).toBeGreaterThan(0);
      }

      for (const phase of [
        biome.skyCycle.dawn,
        biome.skyCycle.day,
        biome.skyCycle.sunset,
        biome.skyCycle.night,
      ]) {
        for (const rgb of [
          phase.zenith,
          phase.horizon,
          phase.cloudRim,
          phase.sunColor,
          phase.fog,
        ]) {
          expect(rgb).toHaveLength(3);
          for (const channel of rgb) {
            expect(channel).toBeGreaterThanOrEqual(0);
            expect(channel).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it('defines bijective shader IDs 0..9 and swatch gradients for all 10 orb skins', () => {
    const seenShaderIds = new Set<number>();

    for (const skinId of FLAPPY_ORBS_SKINS) {
      const skin = SKIN_MANIFESTS[skinId];
      expect(skin, `Missing skin manifest for ${skinId}`).toBeDefined();
      expect(skin.id).toBe(skinId);
      expect(Number.isInteger(skin.shaderId)).toBe(true);
      expect(skin.shaderId).toBeGreaterThanOrEqual(0);
      expect(skin.shaderId).toBeLessThan(10);
      seenShaderIds.add(skin.shaderId);

      expect(skin.swatchGradient.length).toBeGreaterThan(10);
      for (const rgb of [skin.primaryRgb, skin.secondaryRgb, skin.glowRgb, skin.trailRgb]) {
        expect(rgb).toHaveLength(3);
        for (const ch of rgb) {
          expect(ch).toBeGreaterThanOrEqual(0);
          expect(ch).toBeLessThanOrEqual(1);
        }
      }
    }

    expect(seenShaderIds.size).toBe(10);
  });
});

describe('FlappyOrbsAudioSynth (Node/SSR-safe Web Audio synthesizer)', () => {
  it('safely handles all SFX, biome switches, muting, and disposal without AudioContext', () => {
    const audio = new FlappyOrbsAudioSynth();
    expect(audio.isMuted()).toBe(false);

    audio.unlock();
    audio.playFlap();
    audio.playObstaclePoint(1);
    audio.playObstaclePoint(15);
    audio.playStarPickup(3);
    audio.playCrash();
    audio.playNewBest();

    for (const mapId of FLAPPY_ORBS_MAPS) {
      audio.setBiomeAmbience(mapId);
    }
    audio.setAmbienceActive(true);
    audio.setMuted(true);
    expect(audio.isMuted()).toBe(true);
    audio.playFlap();
    audio.setAmbienceActive(false);
    audio.dispose();
  });
});
