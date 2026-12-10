'use client';

import * as React from 'react';
import { Calendar, ImagePlus, Loader2, Lock, Pencil, Trash2 } from 'lucide-react';

import {
  formatDiaryDateDdMmYyyy,
  type DecryptedDiaryEntryView,
  type DiaryPhotoDisplayItem,
} from '@/components/diary/diary-types';
import { MAX_DIARY_IMAGES } from '@/lib/diary/diary-cipher';
import { snapshotAndClearFileInput } from '@/lib/diary/diary-image-processor';
import { useI18n } from '@/lib/i18n/locale-context';

export interface DiaryEntryViewerProps {
  readonly entry: DecryptedDiaryEntryView;
  readonly isTodayEntry: boolean;
  readonly photos: readonly DiaryPhotoDisplayItem[];
  readonly onEdit?: () => void;
  readonly onQuickAddPhotos?: (files: readonly File[]) => void;
  readonly onRequestDelete: () => void;
  readonly onOpenLightbox: (index: number) => void;
}

export function DiaryEntryViewer({
  entry,
  isTodayEntry,
  photos,
  onEdit,
  onQuickAddPhotos,
  onRequestDelete,
  onOpenLightbox,
}: DiaryEntryViewerProps) {
  const { t } = useI18n();
  const quickFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const displayDate = formatDiaryDateDdMmYyyy(entry.dto.entryDate);
  const canEdit = !entry.decryptionFailed && Boolean(onEdit);
  const showTrailingAddPhoto =
    canEdit && Boolean(onQuickAddPhotos) && photos.length < MAX_DIARY_IMAGES;

  function handleQuickFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const pickedFiles = snapshotAndClearFileInput(event.target);
    if (pickedFiles.length > 0) {
      onQuickAddPhotos?.(pickedFiles);
    }
  }

  return (
    <article className="hud-card flex flex-col rounded-3xl border border-border/80 bg-card/96 p-6 backdrop-blur-xs sm:p-7">
      {/* Card Header: Date + Conditional Same-Day Edit Pill + Subtle Delete Action */}
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 font-mono text-sm font-semibold text-foreground sm:text-base">
          <Calendar className="size-4 text-primary" aria-hidden="true" />
          <span>{displayDate}</span>
        </div>

        <div className="flex items-center gap-2">
          {canEdit ? (
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary/10 px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Pencil className="size-3.5" aria-hidden="true" />
              <span>{t('diary.viewer.editButton')}</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={onRequestDelete}
            aria-label={t('diary.viewer.deleteButtonAria')}
            title={t('diary.viewer.deleteButtonLabel')}
            className="inline-flex size-8 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Undecryptable Entry Fallback (Post-Forgot-PIN Recovery — Delete Always Available) */}
      {entry.decryptionFailed ? (
        <div className="mt-6 flex flex-col items-center rounded-2xl border border-border/70 bg-muted/35 px-6 py-10 text-center">
          <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Lock className="size-5" aria-hidden="true" />
          </span>
          <h3 className="mt-3.5 text-sm font-semibold text-foreground">
            {t('diary.viewer.undecryptableTitle')}
          </h3>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
            {t('diary.viewer.undecryptableDescription')}
          </p>
          {isTodayEntry ? (
            <p className="mt-2 max-w-md text-xs font-medium text-foreground/85">
              {t('diary.viewer.undecryptableTodayHint')}
            </p>
          ) : null}
        </div>
      ) : (
        <>
          {/* Safe Plain-Text Prose Body (Zero Raw HTML) */}
          {entry.text.trim().length > 0 ? (
            <div className="mt-5 max-w-[68ch] whitespace-pre-wrap break-words text-[15px] leading-7 text-foreground/90">
              {entry.text}
            </div>
          ) : null}

          {/* Photo Grid + Optional Same-Day Quick-Add Tile (Mockup 2) */}
          {photos.length > 0 || showTrailingAddPhoto ? (
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {photos.map((photo, index) => {
                const src = photo.objectUrl ?? photo.thumbDataUrl;
                return (
                  <button
                    key={photo.imagePublicId}
                    type="button"
                    onClick={() => onOpenLightbox(index)}
                    aria-label={t('diary.viewer.openPhotoAria', { index: index + 1 })}
                    className="group relative aspect-[4/3] overflow-hidden rounded-2xl bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {src ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={src}
                        alt={t('diary.viewer.photoAlt', { index: index + 1 })}
                        className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                    ) : null}

                    {photo.loading && !photo.objectUrl ? (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/15">
                        <Loader2 className="size-5 animate-spin text-white" aria-hidden="true" />
                      </span>
                    ) : null}
                  </button>
                );
              })}

              {showTrailingAddPhoto ? (
                <>
                  <input
                    ref={quickFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    onChange={handleQuickFileChange}
                    className="sr-only"
                    aria-label={t('diary.composer.addPhotoAria')}
                  />
                  <button
                    type="button"
                    onClick={() => quickFileInputRef.current?.click()}
                    className="flex aspect-[4/3] flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-primary/25 bg-primary/[0.025] text-primary/70 transition-colors hover:border-primary/45 hover:bg-primary/[0.06] hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ImagePlus className="size-5" aria-hidden="true" />
                    <span className="text-xs font-medium">{t('diary.composer.addPhoto')}</span>
                  </button>
                </>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </article>
  );
}
