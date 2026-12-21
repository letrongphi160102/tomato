import '@/core/validation/zod-config';
import { z } from 'zod';

export const ALLOWED_LICENSES = [
  'CC0-1.0',
  'CC-BY-4.0',
  'PUBLIC-DOMAIN',
  'OWN-WORK',
  'AI-GENERATED',
] as const;

export type CreditLicense = (typeof ALLOWED_LICENSES)[number];

export const CREDITS_MANIFEST_RELATIVE_PATH = 'science-museum/credits.json';

export function normalizePublicRelativePath(rawPath: string): string {
  return rawPath.trim().replace(/\\/g, '/').replace(/^\.\//, '');
}

function isSafeRelativeAssetPath(normalizedPath: string): boolean {
  if (normalizedPath.length === 0) {
    return false;
  }
  if (normalizedPath.startsWith('/') || /^[a-zA-Z]:/.test(normalizedPath)) {
    return false;
  }
  if (/[\u0000-\u001f\u007f]/.test(normalizedPath)) {
    return false;
  }
  const segments = normalizedPath.split('/');
  if (segments.some((segment) => segment.length === 0 || segment === '.' || segment === '..')) {
    return false;
  }
  return true;
}

function isValidHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export const creditEntrySchema = z
  .object({
    file: z
      .string()
      .transform((value) => normalizePublicRelativePath(value))
      .refine((value) => isSafeRelativeAssetPath(value), {
        message: 'Asset file path must be a safe relative path without ".." or leading slashes.',
      }),
    title: z.string().trim().min(1, 'Title is required.'),
    author: z.string().trim().min(1, 'Author is required.'),
    sourceUrl: z
      .string()
      .trim()
      .refine((value) => isValidHttpsUrl(value), {
        message: 'sourceUrl must be a valid https:// URL.',
      })
      .optional(),
    license: z.enum(ALLOWED_LICENSES),
    modifications: z.string().trim().min(1).optional(),
  })
  .superRefine((entry, ctx) => {
    if (entry.license === 'CC-BY-4.0' && !entry.sourceUrl) {
      ctx.addIssue({
        code: 'custom',
        path: ['sourceUrl'],
        message: 'CC-BY-4.0 entries must include a valid https:// sourceUrl.',
      });
    }
  });

export type CreditEntry = z.infer<typeof creditEntrySchema>;

export const creditsManifestSchema = z
  .object({
    version: z.literal(1),
    entries: z.array(creditEntrySchema),
  })
  .superRefine((manifest, ctx) => {
    const seen = new Set<string>();
    manifest.entries.forEach((entry, index) => {
      if (seen.has(entry.file)) {
        ctx.addIssue({
          code: 'custom',
          path: ['entries', index, 'file'],
          message: `Duplicate credit entry for "${entry.file}".`,
        });
      }
      seen.add(entry.file);
    });
  });

export type CreditsManifest = z.infer<typeof creditsManifestSchema>;

export interface CreditsCoverageResult {
  readonly ok: boolean;
  readonly missingEntries: readonly string[];
  readonly staleEntries: readonly string[];
}

export function validateCreditsCoverage(
  manifest: CreditsManifest,
  actualPublicRelativeFiles: readonly string[],
): CreditsCoverageResult {
  const actualSet = new Set<string>();
  for (const rawFile of actualPublicRelativeFiles) {
    const normalized = normalizePublicRelativePath(rawFile);
    if (normalized.length === 0 || normalized === CREDITS_MANIFEST_RELATIVE_PATH) {
      continue;
    }
    actualSet.add(normalized);
  }

  const manifestSet = new Set(manifest.entries.map((entry) => entry.file));

  const missingEntries: string[] = [];
  for (const actualFile of actualSet) {
    if (!manifestSet.has(actualFile)) {
      missingEntries.push(actualFile);
    }
  }

  const staleEntries: string[] = [];
  for (const manifestFile of manifestSet) {
    if (!actualSet.has(manifestFile)) {
      staleEntries.push(manifestFile);
    }
  }

  missingEntries.sort();
  staleEntries.sort();

  return {
    ok: missingEntries.length === 0 && staleEntries.length === 0,
    missingEntries,
    staleEntries,
  };
}
