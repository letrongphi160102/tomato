'use client';

import * as React from 'react';
import { Loader2, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n/locale-context';

export interface ConfirmDialogProps {
  readonly open: boolean;
  readonly title: string;
  readonly description: string;
  readonly confirmLabel: string;
  readonly cancelLabel?: string;
  readonly destructive?: boolean;
  readonly loading?: boolean;
  readonly errorMessage?: string | null;
  readonly children?: React.ReactNode;
  readonly onClose: () => void;
  readonly onConfirm: () => Promise<void> | void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = false,
  loading = false,
  errorMessage = null,
  children,
  onClose,
  onConfirm,
}: ConfirmDialogProps) {
  const t = useT();
  const titleId = React.useId();
  const resolvedCancelLabel = cancelLabel ?? t('common.actions.cancel');

  React.useEffect(() => {
    if (!open) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !loading) {
        onClose();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, loading, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[3px] animate-in fade-in-0 duration-150"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !loading) {
          onClose();
        }
      }}
    >
      <div className="hud-popover max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-border/85 bg-popover/98 text-popover-foreground backdrop-blur-md animate-in zoom-in-95 duration-150">
        <div className="flex items-start justify-between gap-4 px-5 pt-5">
          <div className="space-y-1.5">
            <h2 id={titleId} className="text-base font-semibold tracking-tight text-foreground">
              {title}
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('common.actions.closeDialog')}
            disabled={loading}
            onClick={onClose}
            className="size-9 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        {children ? <div className="px-5 pt-4">{children}</div> : null}

        {errorMessage ? (
          <p role="alert" className="px-5 pt-3 text-sm font-medium text-destructive">
            {errorMessage}
          </p>
        ) : null}

        <div className="mt-5 flex items-center justify-end gap-2.5 border-t border-border/70 bg-muted/35 px-5 py-3.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={onClose}
            className="min-h-9 px-4"
          >
            {resolvedCancelLabel}
          </Button>
          <Button
            type="button"
            variant={destructive ? 'destructive' : 'default'}
            size="sm"
            disabled={loading}
            onClick={() => void onConfirm()}
            className="min-h-9 px-4"
          >
            {loading ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>{t('common.actions.processing')}</span>
              </>
            ) : (
              <span>{confirmLabel}</span>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
