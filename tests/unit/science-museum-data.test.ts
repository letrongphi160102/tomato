import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import { humanContentEn } from '@/lib/science-museum/exhibits/human/content/en';
import { humanContentVi } from '@/lib/science-museum/exhibits/human/content/vi';
import { HUMAN_EXHIBIT_MANIFEST } from '@/lib/science-museum/exhibits/human/manifest';
import { HUMAN_MAP_NODES, HUMAN_RELATED_BRANCHES } from '@/lib/science-museum/exhibits/human/map';
import {
  HUMAN_CHAPTER_ORDER,
  HUMAN_STAGES,
  HUMAN_TOTAL_HOTSPOTS,
} from '@/lib/science-museum/exhibits/human/stages';

const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

const CANONICAL_MODEL_PATH_REGEX = /^\/science-museum\/human\/models\/stage-\d{2}-[a-z0-9-]+\.glb$/;
const CANONICAL_POSTER_PATH_REGEX =
  /^\/science-museum\/human\/posters\/stage-\d{2}-[a-z0-9-]+\.webp$/;

// Exact forbidden technical jargon regexes from tests/unit/i18n.test.ts.
const FORBIDDEN_ACRONYMS_REGEX =
  /\b(E2EE|AES-256|AES-GCM|ECDH|ECDSA|HKDF|PBKDF2|DTLS|SRTP|ICE|STUN|TURN|BOLA|IDOR|RLS|JWT|CSRF)\b/;
const FORBIDDEN_JARGON_REGEX =
  /\b(WebRTC|WebGL|WebGL2|Shader|FPS|GPU|DPR|Drizzle|IndexedDB|Vercel Blob|Metered|Cloudflare|Turnstile|Ably|Upstash|Redis|ciphertext|anti-bot|chống bot|Phase\s*[12]|Milestone|Giai đoạn\s*[12]|Cột mốc\s*M\d+)\b/i;

function collectLeafStrings(
  value: unknown,
  prefix = '',
  out: Array<readonly [string, string]> = [],
): Array<readonly [string, string]> {
  if (typeof value === 'string') {
    out.push([prefix, value]);
    return out;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      collectLeafStrings(item, `${prefix}[${index}]`, out);
    });
    return out;
  }
  if (value && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      const nextPrefix = prefix ? `${prefix}.${key}` : key;
      collectLeafStrings(nested, nextPrefix, out);
    }
  }
  return out;
}

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Science Museum — Human Evolution Exhibit Dataset Integrity', () => {
  it('defines exactly 11 stages with sequential indexLabel 01..11, valid assets on disk, and 34 globally unique hotspots', () => {
    expect(HUMAN_STAGES).toHaveLength(11);
    expect(HUMAN_TOTAL_HOTSPOTS).toBe(34);

    const expectedIndices = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11'];
    expect(HUMAN_STAGES.map((stage) => stage.indexLabel)).toEqual(expectedIndices);

    const seenStageIds = new Set<string>();
    const seenHotspotIds = new Set<string>();
    let totalHotspots = 0;

    for (const stage of HUMAN_STAGES) {
      expect(seenStageIds.has(stage.id), `Duplicate stage id: ${stage.id}`).toBe(false);
      seenStageIds.add(stage.id);
      expect(HUMAN_CHAPTER_ORDER).toContain(stage.chapterId);
      expect('castMaterial' in stage).toBe(false);

      const theme = stage.cinematicTheme;
      expect(theme, `Missing cinematicTheme for ${stage.id}`).toBeDefined();
      expect(theme.skyZenith).toMatch(HEX_COLOR_REGEX);
      expect(theme.skyHorizon).toMatch(HEX_COLOR_REGEX);
      expect(theme.skyNadir).toMatch(HEX_COLOR_REGEX);
      expect(theme.horizonGlow).toMatch(HEX_COLOR_REGEX);
      expect(theme.fogColor).toMatch(HEX_COLOR_REGEX);
      expect(theme.groundFallbackTint).toMatch(HEX_COLOR_REGEX);
      expect(theme.keyLight.color).toMatch(HEX_COLOR_REGEX);
      expect(theme.rimLight.color).toMatch(HEX_COLOR_REGEX);
      expect(theme.hemiSkyColor).toMatch(HEX_COLOR_REGEX);
      expect(theme.hemiGroundColor).toMatch(HEX_COLOR_REGEX);
      expect(theme.accentHex).toMatch(HEX_COLOR_REGEX);

      expect(theme.fogDensity).toBeGreaterThan(0);
      expect(theme.fogDensity).toBeLessThanOrEqual(0.12);
      expect(theme.keyLight.intensity).toBeGreaterThan(0);
      expect(theme.keyLight.intensity).toBeLessThanOrEqual(5);
      expect(theme.keyLight.position).toHaveLength(3);
      expect(theme.rimLight.intensity).toBeGreaterThan(0);
      expect(theme.rimLight.intensity).toBeLessThanOrEqual(5);
      expect(theme.rimLight.position).toHaveLength(3);
      expect(theme.hemiIntensity).toBeGreaterThan(0);
      expect(theme.hemiIntensity).toBeLessThanOrEqual(2);
      expect(theme.envIntensity).toBeGreaterThanOrEqual(0.2);
      expect(theme.envIntensity).toBeLessThanOrEqual(1.2);
      expect(theme.bloomStrength).toBeGreaterThanOrEqual(0);
      expect(theme.bloomStrength).toBeLessThanOrEqual(1);
      expect(theme.bloomThreshold).toBeGreaterThanOrEqual(0.85);
      expect(theme.bloomThreshold).toBeLessThanOrEqual(2);
      expect(theme.bloomRadius).toBeGreaterThanOrEqual(0);
      expect(theme.bloomRadius).toBeLessThanOrEqual(1.5);

      if (theme.accentPointLight) {
        expect(theme.accentPointLight.color).toMatch(HEX_COLOR_REGEX);
        expect(theme.accentPointLight.intensity).toBeGreaterThan(0);
        expect(theme.accentPointLight.intensity).toBeLessThanOrEqual(6);
        expect(theme.accentPointLight.distance).toBeGreaterThan(0);
        expect(theme.accentPointLight.position).toHaveLength(3);
      }

      if (stage.modelPath !== null) {
        expect(stage.modelPath, `Invalid canonical modelPath for ${stage.id}`).toMatch(
          CANONICAL_MODEL_PATH_REGEX,
        );
        expect(stage.modelPath, `Mismatched stage slug in modelPath for ${stage.id}`).toContain(
          `/${stage.id}.glb`,
        );
        expect(
          existsSync(join(process.cwd(), 'public', stage.modelPath.replace(/^\//, ''))),
          `Missing GLB file on disk for ${stage.id}`,
        ).toBe(true);
      }
      if (stage.posterPath !== null) {
        expect(stage.posterPath, `Invalid canonical posterPath for ${stage.id}`).toMatch(
          CANONICAL_POSTER_PATH_REGEX,
        );
        expect(stage.posterPath, `Mismatched stage slug in posterPath for ${stage.id}`).toContain(
          `/${stage.id}.webp`,
        );
        expect(
          existsSync(join(process.cwd(), 'public', stage.posterPath.replace(/^\//, ''))),
          `Missing poster file on disk for ${stage.id}`,
        ).toBe(true);
      }

      const expectedHotspotCount = stage.id === 'stage-07-neanderthal' ? 4 : 3;
      expect(stage.hotspots, `Unexpected hotspot count for ${stage.id}`).toHaveLength(
        expectedHotspotCount,
      );

      for (const hotspot of stage.hotspots) {
        expect(hotspot.id, `Invalid hotspot id format: ${hotspot.id}`).toMatch(/^[a-z0-9_]+$/);
        expect(seenHotspotIds.has(hotspot.id), `Duplicate hotspot id: ${hotspot.id}`).toBe(false);
        seenHotspotIds.add(hotspot.id);
        totalHotspots += 1;
      }
    }

    expect(totalHotspots).toBe(34);
  });

  it('maintains 1-to-1 key parity between HUMAN_STAGES, humanContentVi, and humanContentEn with non-empty, markdown-free copy', () => {
    const stageIds = HUMAN_STAGES.map((stage) => stage.id);

    expect(Object.keys(humanContentVi.stages)).toEqual(stageIds);
    expect(Object.keys(humanContentEn.stages)).toEqual(stageIds);
    expect(humanContentVi.intro.beats).toHaveLength(5);
    expect(humanContentEn.intro.beats).toHaveLength(5);

    for (const stage of HUMAN_STAGES) {
      const viStage = humanContentVi.stages[stage.id];
      const enStage = humanContentEn.stages[stage.id];
      expect(viStage, `Missing VI stage content for ${stage.id}`).toBeDefined();
      expect(enStage, `Missing EN stage content for ${stage.id}`).toBeDefined();

      expect(viStage!.watermarkText).toBe(enStage!.watermarkText);
      expect(viStage!.telemetry).toHaveLength(3);
      expect(enStage!.telemetry).toHaveLength(3);

      const expectedHotspotIds = stage.hotspots.map((hotspot) => hotspot.id);
      expect(Object.keys(viStage!.hotspots)).toEqual(expectedHotspotIds);
      expect(Object.keys(enStage!.hotspots)).toEqual(expectedHotspotIds);

      for (const hotspotId of expectedHotspotIds) {
        const viHotspot = viStage!.hotspots[hotspotId];
        const enHotspot = enStage!.hotspots[hotspotId];
        expect(
          viHotspot?.hoverTeaser.trim().length ?? 0,
          `VI hoverTeaser too short for ${stage.id}.${hotspotId}`,
        ).toBeGreaterThanOrEqual(15);
        expect(
          enHotspot?.hoverTeaser.trim().length ?? 0,
          `EN hoverTeaser too short for ${stage.id}.${hotspotId}`,
        ).toBeGreaterThanOrEqual(15);
      }
    }

    // Typographic smart-quote verification for Stage 04 ("Lucy")
    expect(humanContentVi.stages['stage-04-lucy']?.speciesName).toBe(
      'Người vượn phương Nam (“Lucy”)',
    );
    expect(humanContentVi.stages['stage-04-lucy']?.speciesName).not.toContain('”Lucy”');
    expect(humanContentEn.stages['stage-04-lucy']?.speciesName).toBe('Southern ape (“Lucy”)');

    for (const [localeLabel, content] of [
      ['vi', humanContentVi],
      ['en', humanContentEn],
    ] as const) {
      const leaves = collectLeafStrings(content);
      expect(leaves.length).toBeGreaterThan(200);
      for (const [pathKey, text] of leaves) {
        expect(text.trim().length, `Empty string at ${localeLabel}.${pathKey}`).toBeGreaterThan(0);
        expect(
          text.includes('*'),
          `Raw markdown asterisk found at ${localeLabel}.${pathKey}: "${text}"`,
        ).toBe(false);
      }
    }
  });

  it('passes exact forbidden technical jargon regexes from tests/unit/i18n.test.ts in both vi and en', () => {
    for (const [localeLabel, content] of [
      ['vi', humanContentVi],
      ['en', humanContentEn],
    ] as const) {
      for (const [pathKey, text] of collectLeafStrings(content)) {
        expect(
          FORBIDDEN_ACRONYMS_REGEX.test(text),
          `Forbidden acronym found at ${localeLabel}.${pathKey}: "${text}"`,
        ).toBe(false);
        expect(
          FORBIDDEN_JARGON_REGEX.test(text),
          `Forbidden jargon term found at ${localeLabel}.${pathKey}: "${text}"`,
        ).toBe(false);
      }
    }
  });

  it('covers all 11 stages in HUMAN_MAP_NODES and links every related branch to a valid stage and localized entry', () => {
    const stageIdSet = new Set(HUMAN_STAGES.map((stage) => stage.id));
    expect(HUMAN_MAP_NODES.map((node) => node.stageId)).toEqual(HUMAN_STAGES.map((s) => s.id));

    for (const node of HUMAN_MAP_NODES) {
      expect(node.yearsAgo).toBeGreaterThan(0);
      if (node.stageId === 'stage-07-neanderthal') {
        expect(node.lane).toBe('branch');
      } else {
        expect(node.lane).toBe('main');
      }
    }

    expect(HUMAN_RELATED_BRANCHES).toHaveLength(5);
    const branchIds = HUMAN_RELATED_BRANCHES.map((branch) => branch.id);
    expect(branchIds).toEqual([
      'paranthropus',
      'heidelbergensis',
      'naledi',
      'denisovan',
      'floresiensis',
    ]);

    for (const branch of HUMAN_RELATED_BRANCHES) {
      expect(stageIdSet.has(branch.branchesFromStageId)).toBe(true);
      expect(branch.yearsAgoStart).toBeGreaterThan(branch.yearsAgoEnd);
      expect(humanContentVi.map.branches[branch.id]).toBeDefined();
      expect(humanContentEn.map.branches[branch.id]).toBeDefined();
    }

    expect(Object.keys(humanContentVi.map.branches)).toEqual(branchIds);
    expect(Object.keys(humanContentEn.map.branches)).toEqual(branchIds);
  });

  it('lazy-loads localized exhibit content via manifest and never statically imports content/en outside human exhibit manifest', async () => {
    const [loadedVi, loadedEn] = await Promise.all([
      HUMAN_EXHIBIT_MANIFEST.loadContent('vi'),
      HUMAN_EXHIBIT_MANIFEST.loadContent('en'),
    ]);

    expect(loadedVi).toBe(humanContentVi);
    expect(loadedEn).toBe(humanContentEn);

    const srcDir = join(process.cwd(), 'src');
    const offenders: string[] = [];
    const staticEnImportRegex =
      /^\s*import\s+[\s\S]*?from\s+['"][^'"]*exhibits\/human\/content\/en['"]/m;

    for (const filePath of collectSourceFiles(srcDir)) {
      const rel = relative(process.cwd(), filePath).replace(/\\/g, '/');
      const code = readFileSync(filePath, 'utf8');
      if (staticEnImportRegex.test(code)) {
        offenders.push(rel);
      }
    }

    expect(offenders).toEqual([]);
  });
});
