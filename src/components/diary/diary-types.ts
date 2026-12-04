import type { DiaryDecryptedImageMeta } from '@/lib/diary/diary-cipher';
import type { DiaryEntryDto } from '@/modules/diary/diary.service';

export interface DecryptedDiaryEntryView {
  readonly dto: DiaryEntryDto;
  readonly text: string;
  readonly images: readonly DiaryDecryptedImageMeta[];
  readonly decryptionFailed: boolean;
}

export interface DiaryPhotoDisplayItem {
  readonly imagePublicId: string;
  readonly width: number;
  readonly height: number;
  readonly mimeType: 'image/webp' | 'image/jpeg';
  readonly thumbDataUrl: string | null;
  readonly objectUrl: string | null;
  readonly loading: boolean;
  readonly failed: boolean;
}

/**
 * Formats an entry's logical calendar date (`YYYY-MM-DD`) as `dd/MM/yyyy` (matching the Diary UI cards).
 */
export function formatDiaryDateDdMmYyyy(entryDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(entryDate.trim());
  if (!match) {
    return entryDate;
  }
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function buildSafeDiaryPhotoDownloadName(
  entryDate: string,
  index: number,
  mimeType?: string,
): string {
  const safeDate = entryDate.replace(/[^0-9]/g, '').slice(0, 8) || 'photo';
  const ext = mimeType === 'image/jpeg' ? 'jpg' : 'webp';
  return `tomato-diary-${safeDate}-${index + 1}.${ext}`;
}
