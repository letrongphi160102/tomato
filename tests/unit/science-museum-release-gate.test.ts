import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import { enMuseum } from '@/lib/i18n/messages/en/museum';
import { viMuseum } from '@/lib/i18n/messages/vi/museum';
import {
  CREDITS_MANIFEST_RELATIVE_PATH,
  creditsManifestSchema,
  validateCreditsCoverage,
} from '@/lib/science-museum/assets/credits-schema';
import {
  ASSET_WEBP_LIMITS,
  FORBIDDEN_GLTF_EXTENSIONS,
  GLB_CONTRACT_LIMITS,
  validateGlbContract,
} from '@/lib/science-museum/assets/glb-contract';
import { humanContentEn } from '@/lib/science-museum/exhibits/human/content/en';
import { humanContentVi } from '@/lib/science-museum/exhibits/human/content/vi';
import { HUMAN_STAGES, HUMAN_TOTAL_HOTSPOTS } from '@/lib/science-museum/exhibits/human/stages';

const PUBLIC_DIR = join(process.cwd(), 'public');
const MUSEUM_PUBLIC_DIR = join(PUBLIC_DIR, 'science-museum');
const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.flac', '.aac']);

const FORBIDDEN_ACRONYMS_REGEX =
  /\b(E2EE|AES-256|AES-GCM|ECDH|ECDSA|HKDF|PBKDF2|DTLS|SRTP|ICE|STUN|TURN|BOLA|IDOR|RLS|JWT|CSRF|DRACO|KTX2|WASM|GLB)\b/;
const FORBIDDEN_JARGON_REGEX =
  /\b(WebRTC|WebGL|WebGL2|Shader|FPS|GPU|DPR|Three\.js|Meshopt|Drizzle|IndexedDB|Vercel Blob|Metered|Cloudflare|Turnstile|Ably|Upstash|Redis|ciphertext|anti-bot|chống bot|Phase\s*[12]|Milestone|Giai đoạn\s*[12]|Cột mốc\s*M\d+|DOMException)\b/i;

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

function parseHexColor(hex: string): readonly [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length !== 6) {
    throw new Error(`Expected 6-digit hex color, got "${hex}"`);
  }
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function parseRgbaColor(rgba: string): readonly [number, number, number, number] {
  const match = /rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9.]+)\s*\)/i.exec(rgba);
  if (!match) {
    throw new Error(`Expected rgba(...) color, got "${rgba}"`);
  }
  return [
    Number.parseInt(match[1]!, 10),
    Number.parseInt(match[2]!, 10),
    Number.parseInt(match[3]!, 10),
    Number.parseFloat(match[4]!),
  ];
}

function alphaComposite(
  fg: readonly [number, number, number, number],
  bg: readonly [number, number, number],
): readonly [number, number, number] {
  const alpha = fg[3];
  return [
    fg[0] * alpha + bg[0] * (1 - alpha),
    fg[1] * alpha + bg[1] * (1 - alpha),
    fg[2] * alpha + bg[2] * (1 - alpha),
  ];
}

function relativeLuminance(rgb: readonly [number, number, number]): number {
  const linearize = (channel: number): number => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linearize(rgb[0]) + 0.7152 * linearize(rgb[1]) + 0.0722 * linearize(rgb[2]);
}

function contrastRatio(
  c1: readonly [number, number, number],
  c2: readonly [number, number, number],
): number {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractCssVar(cssBlock: string, tokenName: string): string {
  const match = new RegExp(`${tokenName}:\\s*([^;]+);`).exec(cssBlock);
  if (!match?.[1]) {
    throw new Error(`Missing CSS token ${tokenName}`);
  }
  return match[1].trim();
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

describe('Science Museum — Permanent Production Release Gate', () => {
  it(`enforces 11/11 real validated GLB exhibits and WebP posters <= ${Math.round(ASSET_WEBP_LIMITS.maxPosterBytes / 1024)} KB on disk (zero placeholders)`, () => {
    expect(HUMAN_STAGES).toHaveLength(11);
    expect(HUMAN_TOTAL_HOTSPOTS).toBe(34);

    for (const stage of HUMAN_STAGES) {
      expect(
        stage.modelPath,
        `${stage.id} must have a non-null production modelPath`,
      ).not.toBeNull();
      expect(
        stage.posterPath,
        `${stage.id} must have a non-null production posterPath`,
      ).not.toBeNull();

      const modelFilePath = join(PUBLIC_DIR, stage.modelPath!.replace(/^\//, ''));
      const posterFilePath = join(PUBLIC_DIR, stage.posterPath!.replace(/^\//, ''));

      expect(existsSync(modelFilePath), `Missing GLB asset on disk: ${stage.modelPath}`).toBe(true);
      expect(existsSync(posterFilePath), `Missing poster asset on disk: ${stage.posterPath}`).toBe(
        true,
      );

      const posterSize = statSync(posterFilePath).size;
      expect(posterSize, `Poster ${stage.posterPath} is empty`).toBeGreaterThan(0);
      expect(
        posterSize,
        `Poster ${stage.posterPath} (${posterSize} B) exceeds ${Math.round(ASSET_WEBP_LIMITS.maxPosterBytes / 1024)} KB budget`,
      ).toBeLessThanOrEqual(ASSET_WEBP_LIMITS.maxPosterBytes);

      const glbBytes = readFileSync(modelFilePath);
      const expectedHotspotIds = stage.hotspots.map((hotspot) => hotspot.id);
      const validation = validateGlbContract(glbBytes, { expectedHotspotIds });

      expect(
        validation.ok,
        `GLB contract failed for ${stage.id}:\n${validation.errors.join('\n')}`,
      ).toBe(true);
      expect(validation.errors).toEqual([]);
      expect(validation.stats.bytes).toBeLessThanOrEqual(GLB_CONTRACT_LIMITS.maxBytes);
      expect(validation.stats.triangles).toBeLessThanOrEqual(GLB_CONTRACT_LIMITS.maxTriangles);
      expect(validation.stats.primitives).toBeLessThanOrEqual(GLB_CONTRACT_LIMITS.maxPrimitives);
      expect(validation.stats.boundingBox).not.toBeNull();

      for (const forbiddenExt of FORBIDDEN_GLTF_EXTENSIONS) {
        expect(validation.stats.extensionsUsed).not.toContain(forbiddenExt);
        expect(validation.stats.extensionsRequired).not.toContain(forbiddenExt);
      }
    }
  });

  it('enforces valid credits.json with 100% public/science-museum coverage and zero audio files (100% procedural Web Audio)', () => {
    const creditsPath = join(PUBLIC_DIR, CREDITS_MANIFEST_RELATIVE_PATH);
    expect(existsSync(creditsPath), 'Missing public/science-museum/credits.json').toBe(true);

    const parsed = creditsManifestSchema.safeParse(JSON.parse(readFileSync(creditsPath, 'utf8')));
    expect(
      parsed.success,
      parsed.success ? undefined : JSON.stringify(parsed.error.issues, null, 2),
    ).toBe(true);

    if (!parsed.success) {
      return;
    }

    const allFiles = collectAllFiles(MUSEUM_PUBLIC_DIR);
    const relativeFiles = allFiles.map((filePath) =>
      relative(PUBLIC_DIR, filePath).replace(/\\/g, '/'),
    );

    const coverage = validateCreditsCoverage(parsed.data, relativeFiles);
    expect(coverage.ok).toBe(true);
    expect(coverage.missingEntries).toEqual([]);
    expect(coverage.staleEntries).toEqual([]);

    const forbiddenAudioFiles = relativeFiles.filter((relPath) =>
      AUDIO_EXTENSIONS.has(extname(relPath).toLowerCase()),
    );
    expect(
      forbiddenAudioFiles,
      'Static audio files are forbidden (audio is 100% procedural Web Audio)',
    ).toEqual([]);
  });

  it('enforces 0% forbidden technical jargon across humanContentVi, humanContentEn, viMuseum, and enMuseum', () => {
    const corpora = [
      ['humanContentVi', humanContentVi],
      ['humanContentEn', humanContentEn],
      ['viMuseum', viMuseum],
      ['enMuseum', enMuseum],
    ] as const;

    for (const [label, dataset] of corpora) {
      const leaves = collectLeafStrings(dataset);
      expect(leaves.length, `${label} must not be empty`).toBeGreaterThan(50);

      for (const [keyPath, text] of leaves) {
        expect(text.trim().length, `Empty text at ${label}.${keyPath}`).toBeGreaterThan(0);
        expect(
          FORBIDDEN_ACRONYMS_REGEX.test(text),
          `Forbidden acronym at ${label}.${keyPath}: "${text}"`,
        ).toBe(false);
        expect(
          FORBIDDEN_JARGON_REGEX.test(text),
          `Forbidden jargon at ${label}.${keyPath}: "${text}"`,
        ).toBe(false);
      }
    }
  });

  it('guarantees WCAG 2.1 AA (>= 4.5:1) contrast for Daylight, Nocturnal, Cosmic, and Cinematic HUD text tokens in museum.css', () => {
    const css = readFileSync(join(process.cwd(), 'src/app/(museum)/museum.css'), 'utf8');
    const lightBlock = /\.museum-root\s*\{([\s\S]*?)\n\}/.exec(css)?.[1];
    const darkBlock = /\.dark\s+\.museum-root\s*\{([\s\S]*?)\n\}/.exec(css)?.[1];
    const cosmicBlock = /\.museum-root\s+\.museum-cosmic-hud\s*\{([\s\S]*?)\n\}/.exec(css)?.[1];
    const cinematicBlock = /\.museum-root\s+\.museum-cinematic-hud\s*\{([\s\S]*?)\n\}/.exec(
      css,
    )?.[1];

    expect(lightBlock).toBeTruthy();
    expect(darkBlock).toBeTruthy();
    expect(cosmicBlock).toBeTruthy();
    expect(cinematicBlock).toBeTruthy();

    const themes = [
      { name: 'Daylight Museum', block: lightBlock! },
      { name: 'Nocturnal Vault', block: darkBlock! },
      { name: 'Cosmic HUD', block: cosmicBlock! },
      { name: 'Cinematic HUD', block: cinematicBlock! },
    ] as const;

    for (const theme of themes) {
      const baseRgb = parseHexColor(extractCssVar(theme.block, '--evo-bg-base'));
      const surfaceRgb = alphaComposite(
        parseRgbaColor(extractCssVar(theme.block, '--evo-bg-surface')),
        baseRgb,
      );

      for (const textToken of [
        '--evo-text-primary',
        '--evo-text-muted',
        '--evo-accent-text',
        '--evo-tag-ecology-text',
        '--evo-tag-hazard-text',
        '--evo-tag-intellect-text',
      ]) {
        const fgRgb = parseHexColor(extractCssVar(theme.block, textToken));
        const ratioOnBase = contrastRatio(fgRgb, baseRgb);
        const ratioOnSurface = contrastRatio(fgRgb, surfaceRgb);

        expect(
          ratioOnBase,
          `${theme.name}: ${textToken} on --evo-bg-base (${ratioOnBase.toFixed(2)}:1) < 4.5:1`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          ratioOnSurface,
          `${theme.name}: ${textToken} on --evo-bg-surface (${ratioOnSurface.toFixed(2)}:1) < 4.5:1`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps non-WebGL museum shells & overlays free of static three/@react-three/gsap/maath/load-museum-gltf imports', () => {
    const nonWebGlFiles = [
      'src/components/science-museum/lobby/museum-lobby-view.tsx',
      'src/components/science-museum/experience/human-museum-loader.tsx',
      'src/components/science-museum/experience/human-museum-experience.tsx',
      'src/components/science-museum/reading/reading-mode-view.tsx',
      'src/components/science-museum/overlays/evolution-map-modal.tsx',
      'src/components/science-museum/overlays/credits-dialog.tsx',
      'src/components/science-museum/hud/museum-tooltip.tsx',
      'src/components/science-museum/scene/hotspot-markers.tsx',
    ];

    const static3dImportRegex =
      /^\s*import\s+(?!type\b)[\s\S]*?from\s+['"](?:three(?:\/[^'"]*)?|@react-three\/[^'"]+|gsap(?:\/[^'"]*)?|maath(?:\/[^'"]*)?|@\/lib\/science-museum\/assets\/load-museum-gltf)['"]/m;

    for (const relPath of nonWebGlFiles) {
      const code = stripComments(readFileSync(join(process.cwd(), relPath), 'utf8'));
      expect(
        static3dImportRegex.test(code),
        `${relPath} must not statically import 3D/WebGL dependencies`,
      ).toBe(false);
    }
  });
});
