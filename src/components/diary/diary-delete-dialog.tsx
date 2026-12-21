'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';

import { formatDiaryDateDdMmYyyy } from '@/components/diary/diary-types';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/lib/i18n/locale-context';

export interface DiaryDeleteDialogProps {
  readonly open: boolean;
  readonly entryDate: string;
  readonly isToday: boolean;
  readonly deleting: boolean;
  readonly errorMessage: string | null;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

const emptySubscribe = () => () => {};

export function DiaryDeleteDialog({
  open,
  entryDate,
  isToday,
  deleting,
  errorMessage,
  onCancel,
  onConfirm,
}: DiaryDeleteDialogProps) {
  const { t } = useI18n();
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  React.useEffect(() => {
    if (!open || deleting) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleting, onCancel, open]);

  if (!open || !mounted) {
    return null;
  }

  const displayDate = formatDiaryDateDdMmYyyy(entryDate);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="diary-delete-dialog-title"
      onClick={() => {
        if (!deleting) {
          onCancel();
        }
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs animate-in fade-in-0 duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="hud-popover w-full max-w-md rounded-3xl border border-border/90 bg-popover/95 p-6 text-popover-foreground backdrop-blur-xl animate-in zoom-in-95 duration-150"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
              <AlertTriangle className="size-5" aria-hidden="true" />
            </span>
            <h2 id="diary-delete-dialog-title" className="text-base font-semibold text-foreground">
              {t('diary.deleteDialog.title')}
            </h2>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={deleting}
            aria-label={t('common.actions.closeDialog')}
            onClick={onCancel}
            className="size-8 rounded-full text-muted-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {isToday
            ? t('diary.deleteDialog.descriptionToday', { date: displayDate })
            : t('diary.deleteDialog.descriptionPast', { date: displayDate })}
        </p>

        {errorMessage ? (
          <p
            role="alert"
            className="mt-3 rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {errorMessage}
          </p>
        ) : null}

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <Button
            type="button"
            variant="outline"
            disabled={deleting}
            onClick={onCancel}
            className="rounded-xl"
          >
            {t('common.actions.cancel')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={deleting}
            onClick={onConfirm}
            className="gap-1.5 rounded-xl"
          >
            {deleting ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="size-4" aria-hidden="true" />
            )}
            <span>
              {deleting ? t('diary.deleteDialog.deleting') : t('diary.deleteDialog.confirmDelete')}
            </span>
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
