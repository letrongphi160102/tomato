import { sanitizeDiaryPlaintext } from '@/lib/diary/diary-cipher';

export interface SearchableDiaryEntry {
  readonly entryPublicId: string;
  readonly entryDate: string;
  readonly plainText: string;
}

export interface DiarySearchMatch {
  readonly entryPublicId: string;
  readonly entryDate: string;
  readonly snippet: string;
}

/**
 * Normalizes Vietnamese diacritics (`NFD` + strip combining marks + `đ/Đ -> d`) and case
 * so users searching "binh yen" match "Bình yên" instantaneously.
 */
export function normalizeDiarySearchText(input: string): string {
  return sanitizeDiaryPlaintext(input)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
}

function buildPlainTextSnippet(rawText: string, matchStart: number, matchLength: number): string {
  const safe = sanitizeDiaryPlaintext(rawText).replace(/\s+/g, ' ').trim();
  if (safe.length <= 140) {
    return safe;
  }
  const start = Math.max(0, matchStart - 45);
  const end = Math.min(safe.length, matchStart + matchLength + 75);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < safe.length ? '…' : '';
  return `${prefix}${safe.slice(start, end).trim()}${suffix}`;
}

/**
 * Runs fast (< 10ms) diacritic-insensitive client-side keyword search over decrypted entries.
 * Never returns HTML; snippets are sanitized plain text stripped of BiDi override controls.
 */
export function searchDecryptedDiaryEntries(
  entries: readonly SearchableDiaryEntry[],
  rawQuery: string,
): DiarySearchMatch[] {
  const normalizedQuery = normalizeDiarySearchText(rawQuery).trim();
  if (normalizedQuery.length < 2) {
    return [];
  }

  const tokens = normalizedQuery.split(/\s+/).filter((t) => t.length > 0);
  if (tokens.length === 0) {
    return [];
  }

  const matches: DiarySearchMatch[] = [];
  for (const entry of entries) {
    const collapsedPlain = sanitizeDiaryPlaintext(entry.plainText).replace(/\s+/g, ' ').trim();
    if (!collapsedPlain) {
      continue;
    }
    const normalizedText = normalizeDiarySearchText(collapsedPlain);
    let firstIdx = -1;
    let allMatched = true;
    for (const token of tokens) {
      const idx = normalizedText.indexOf(token);
      if (idx === -1) {
        allMatched = false;
        break;
      }
      if (firstIdx === -1 || idx < firstIdx) {
        firstIdx = idx;
      }
    }
    if (!allMatched) {
      continue;
    }
    matches.push({
      entryPublicId: entry.entryPublicId,
      entryDate: entry.entryDate,
      snippet: buildPlainTextSnippet(collapsedPlain, Math.max(0, firstIdx), tokens[0]?.length ?? 2),
    });
  }

  return matches.sort((a, b) => b.entryDate.localeCompare(a.entryDate));
}
