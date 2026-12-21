import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  ALLOWED_LICENSES,
  CREDITS_MANIFEST_RELATIVE_PATH,
  creditEntrySchema,
  creditsManifestSchema,
  validateCreditsCoverage,
} from '@/lib/science-museum/assets/credits-schema';
import { ASSET_WEBP_LIMITS } from '@/lib/science-museum/assets/glb-contract';

function collectAllFiles(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectAllFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  results.sort();
  return results;
}

describe('Science Museum — Credits Manifest Schema, Live Coverage & WebP Budgets', () => {
  it('validates live public/science-museum/credits.json schema, 100% file coverage, and WebP byte limits', () => {
    const publicDir = join(process.cwd(), 'public');
    const museumDir = join(publicDir, 'science-museum');
    const creditsPath = join(publicDir, CREDITS_MANIFEST_RELATIVE_PATH);

    expect(existsSync(creditsPath), 'Missing public/science-museum/credits.json').toBe(true);

    const rawJson: unknown = JSON.parse(readFileSync(creditsPath, 'utf8'));
    const parsed = creditsManifestSchema.safeParse(rawJson);
    expect(
      parsed.success,
      parsed.success ? undefined : JSON.stringify(parsed.error.issues, null, 2),
    ).toBe(true);

    if (!parsed.success) {
      return;
    }

    const allFiles = collectAllFiles(museumDir);
    const relativeFiles = allFiles.map((filePath) =>
      relative(publicDir, filePath).replace(/\\/g, '/'),
    );

    const coverage = validateCreditsCoverage(parsed.data, relativeFiles);
    expect(coverage.missingEntries, 'Uncovered files missing from credits.json').toEqual([]);
    expect(
      coverage.staleEntries,
      'Stale entries in credits.json pointing to missing files',
    ).toEqual([]);
    expect(coverage.ok).toBe(true);

    // Enforce poster and texture WebP byte budgets from ASSET_WEBP_LIMITS
    const maxPosterKb = Math.round(ASSET_WEBP_LIMITS.maxPosterBytes / 1024);
    const maxTextureKb = Math.round(ASSET_WEBP_LIMITS.maxTextureBytes / 1024);
    for (const fullPath of allFiles) {
      const rel = relative(publicDir, fullPath).replace(/\\/g, '/');
      if (!rel.toLowerCase().endsWith('.webp')) {
        continue;
      }
      const bytes = statSync(fullPath).size;
      if (rel.includes('/posters/')) {
        expect(bytes, `Poster ${rel} exceeds ${maxPosterKb} KB budget`).toBeLessThanOrEqual(
          ASSET_WEBP_LIMITS.maxPosterBytes,
        );
      } else if (rel.includes('/textures/')) {
        expect(bytes, `Texture ${rel} exceeds ${maxTextureKb} KB budget`).toBeLessThanOrEqual(
          ASSET_WEBP_LIMITS.maxTextureBytes,
        );
      }
    }
  });

  it('requires valid https:// sourceUrl for CC-BY-4.0 entries and accepts all allowlisted licenses', () => {
    const missingSource = creditEntrySchema.safeParse({
      file: 'science-museum/human/models/sample.v1.glb',
      title: 'Sample Fossil',
      author: 'Museum Author',
      license: 'CC-BY-4.0',
    });
    expect(missingSource.success).toBe(false);

    const httpSource = creditEntrySchema.safeParse({
      file: 'science-museum/human/models/sample.v1.glb',
      title: 'Sample Fossil',
      author: 'Museum Author',
      sourceUrl: 'http://example.com/model',
      license: 'CC-BY-4.0',
    });
    expect(httpSource.success).toBe(false);

    const validCcBy = creditEntrySchema.safeParse({
      file: 'science-museum/human/models/sample.v1.glb',
      title: 'Sample Fossil',
      author: 'Museum Author',
      sourceUrl: 'https://example.com/model',
      license: 'CC-BY-4.0',
      modifications: 'Decimated and quantized',
    });
    expect(validCcBy.success).toBe(true);

    for (const license of ALLOWED_LICENSES) {
      const res = creditEntrySchema.safeParse({
        file: `science-museum/human/models/${license.toLowerCase()}.v1.glb`,
        title: `Specimen (${license})`,
        author: 'Tomato Studio',
        sourceUrl: license === 'CC-BY-4.0' ? 'https://example.com/source' : undefined,
        license,
      });
      expect(res.success, `Expected allowlisted license ${license} to pass`).toBe(true);
    }
  });

  it('rejects forbidden licenses, path traversal, and duplicate entries', () => {
    for (const forbidden of ['CC-BY-NC', 'CC-BY-ND', 'Editorial', 'Standard (Sketchfab Store)']) {
      const res = creditEntrySchema.safeParse({
        file: 'science-museum/human/models/test.v1.glb',
        title: 'Disallowed Model',
        author: 'Someone',
        sourceUrl: 'https://example.com/disallowed',
        license: forbidden,
      });
      expect(res.success, `Expected forbidden license "${forbidden}" to fail`).toBe(false);
    }

    const traversal = creditEntrySchema.safeParse({
      file: 'science-museum/../../etc/passwd',
      title: 'Traversal Attempt',
      author: 'Attacker',
      license: 'CC0-1.0',
    });
    expect(traversal.success).toBe(false);

    const leadingSlash = creditEntrySchema.safeParse({
      file: '/science-museum/human/models/test.v1.glb',
      title: 'Absolute Path',
      author: 'Author',
      license: 'CC0-1.0',
    });
    expect(leadingSlash.success).toBe(false);

    const duplicateManifest = creditsManifestSchema.safeParse({
      version: 1,
      entries: [
        {
          file: 'science-museum\\human\\models\\dup.v1.glb',
          title: 'First',
          author: 'Studio',
          license: 'OWN-WORK',
        },
        {
          file: 'science-museum/human/models/dup.v1.glb',
          title: 'Second',
          author: 'Studio',
          license: 'OWN-WORK',
        },
      ],
    });
    expect(duplicateManifest.success).toBe(false);
  });

  it('flags uncovered files on disk and stale entries in credits manifest', () => {
    const manifest = creditsManifestSchema.parse({
      version: 1,
      entries: [
        {
          file: 'science-museum/human/models/stage-01-pikaia.v1.glb',
          title: 'Pikaia',
          author: 'Tomato Studio',
          license: 'OWN-WORK',
        },
        {
          file: 'science-museum/human/models/deleted-model.v1.glb',
          title: 'Old Model',
          author: 'Tomato Studio',
          license: 'OWN-WORK',
        },
      ],
    });

    const coverage = validateCreditsCoverage(manifest, [
      'science-museum/credits.json',
      'science-museum/human/models/stage-01-pikaia.v1.glb',
      'science-museum/human/posters/untracked-poster.v1.webp',
    ]);

    expect(coverage.ok).toBe(false);
    expect(coverage.missingEntries).toEqual([
      'science-museum/human/posters/untracked-poster.v1.webp',
    ]);
    expect(coverage.staleEntries).toEqual(['science-museum/human/models/deleted-model.v1.glb']);
  });
});
