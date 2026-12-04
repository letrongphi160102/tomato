'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react';

import {
  buildSafeDiaryPhotoDownloadName,
  type DiaryPhotoDisplayItem,
} from '@/components/diary/diary-types';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/lib/i18n/locale-context';

export interface DiaryPhotoLightboxProps {
  readonly open: boolean;
  readonly entryDate: string;
  readonly photos: readonly DiaryPhotoDisplayItem[];
  readonly activeIndex: number;
  readonly onChangeIndex: (nextIndex: number) => void;
  readonly onClose: () => void;
}

const emptySubscribe = () => () => {};

export function DiaryPhotoLightbox({
  open,
  entryDate,
  photos,
  activeIndex,
  onChangeIndex,
  onClose,
}: DiaryPhotoLightboxProps) {
  const { t } = useI18n();
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  React.useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowLeft' && photos.length > 1) {
        event.preventDefault();
        onChangeIndex((activeIndex - 1 + photos.length) % photos.length);
      } else if (event.key === 'ArrowRight' && photos.length > 1) {
        event.preventDefault();
        onChangeIndex((activeIndex + 1) % photos.length);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, onChangeIndex, onClose, open, photos.length]);

  if (!open || !mounted || photos.length === 0) {
    return null;
  }

  const safeIndex = Math.max(0, Math.min(photos.length - 1, activeIndex));
  const current = photos[safeIndex];
  if (!current) {
    return null;
  }

  const displaySrc = current.objectUrl ?? current.thumbDataUrl;

  function handleDownload() {
    if (!current?.objectUrl) {
      return;
    }
    const link = document.createElement('a');
    link.href = current.objectUrl;
    link.download = buildSafeDiaryPhotoDownloadName(entryDate, safeIndex, current.mimeType);
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('diary.lightbox.dialogAria')}
      onClick={onClose}
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black/85 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-4xl items-center justify-between pb-3 text-white"
      >
        <span className="text-sm font-medium text-white/80">
          {t('diary.lightbox.counter', { current: safeIndex + 1, total: photos.length })}
        </span>
        <div className="flex items-center gap-2">
          {current.objectUrl ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleDownload}
              className="gap-1.5 rounded-full text-white hover:bg-white/15 hover:text-white"
            >
              <Download className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t('diary.lightbox.download')}</span>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('common.actions.close')}
            onClick={onClose}
            className="size-9 rounded-full text-white hover:bg-white/15 hover:text-white"
          >
            <X className="size-5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[82vh] w-full max-w-5xl items-center justify-center"
      >
        {photos.length > 1 ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('diary.lightbox.prevAria')}
            onClick={() => onChangeIndex((safeIndex - 1 + photos.length) % photos.length)}
            className="absolute left-1 z-10 size-10 rounded-full bg-black/45 text-white hover:bg-black/70 hover:text-white sm:left-3"
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </Button>
        ) : null}

        {displaySrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={displaySrc}
            alt={t('diary.viewer.photoAlt', { index: safeIndex + 1 })}
            className="max-h-[80vh] max-w-full rounded-2xl object-contain shadow-2xl select-none"
          />
        ) : null}

        {photos.length > 1 ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('diary.lightbox.nextAria')}
            onClick={() => onChangeIndex((safeIndex + 1) % photos.length)}
            className="absolute right-1 z-10 size-10 rounded-full bg-black/45 text-white hover:bg-black/70 hover:text-white sm:right-3"
          >
            <ChevronRight className="size-5" aria-hidden="true" />
          </Button>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
