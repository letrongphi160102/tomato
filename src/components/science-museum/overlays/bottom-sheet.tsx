'use client';

import * as React from 'react';
import { X } from 'lucide-react';

import { useOverlayFocus } from '@/components/science-museum/hooks/use-overlay-focus';
import { useT } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';

export interface BottomSheetProps {
  readonly open: boolean;
  readonly heightClass: string;
  readonly ariaLabelledBy: string;
  readonly showBackdropBlur?: boolean;
  readonly reducedMotion?: boolean;
  readonly onClose: () => void;
  readonly onArrowLeft?: () => void;
  readonly onArrowRight?: () => void;
  readonly restoreFocusToRef?: React.RefObject<HTMLElement | null>;
  readonly fallbackRestoreRef?: React.RefObject<HTMLElement | null>;
  readonly header?: React.ReactNode;
  readonly footer?: React.ReactNode;
  readonly children: React.ReactNode;
}

const SWIPE_DISMISS_THRESHOLD_PX = 60;

/**
 * Reusable accessible Mobile bottom sheet (`45dvh` for HotspotCard, `82dvh` for DossierModal).
 * Features a `20px` rounded top edge, swipe-down-to-dismiss handle (`> 60px`), isolated scrollable
 * body (`data-museum-scrollable="true"`), >= `44x44px` close button, focus trap, `Escape` handler,
 * and focus restoration.
 */
export function BottomSheet({
  open,
  heightClass,
  ariaLabelledBy,
  showBackdropBlur = false,
  reducedMotion = false,
  onClose,
  onArrowLeft,
  onArrowRight,
  restoreFocusToRef,
  fallbackRestoreRef,
  header,
  footer,
  children,
}: BottomSheetProps) {
  const t = useT();
  const sheetRef = React.useRef<HTMLElement | null>(null);
  const dragStateRef = React.useRef<{
    active: boolean;
    pointerId: number | null;
    startY: number;
    offsetY: number;
  }>({
    active: false,
    pointerId: null,
    startY: 0,
    offsetY: 0,
  });

  useOverlayFocus({
    containerRef: sheetRef,
    open,
    onEscape: onClose,
    onArrowLeft,
    onArrowRight,
    restoreFocusToRef,
    fallbackRestoreRef,
  });

  React.useEffect(() => {
    const sheet = sheetRef.current;
    if (open && sheet) {
      sheet.style.transform = 'translate3d(0, 0, 0)';
    }
    dragStateRef.current.active = false;
    dragStateRef.current.pointerId = null;
    dragStateRef.current.offsetY = 0;
  }, [open]);

  if (!open) {
    return null;
  }

  const handleDragPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') {
      return;
    }
    dragStateRef.current = {
      active: true,
      pointerId: event.pointerId,
      startY: event.clientY,
      offsetY: 0,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture support.
    }
    if (sheetRef.current) {
      sheetRef.current.style.transition = 'none';
    }
  };

  const handleDragPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active || drag.pointerId !== event.pointerId) {
      return;
    }
    const deltaY = Math.max(0, event.clientY - drag.startY);
    drag.offsetY = deltaY;
    if (sheetRef.current) {
      sheetRef.current.style.transform = `translate3d(0, ${deltaY}px, 0)`;
    }
  };

  const finishDrag = (event: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const drag = dragStateRef.current;
    if (!drag.active || drag.pointerId !== event.pointerId) {
      return;
    }
    const finalOffset = drag.offsetY;
    drag.active = false;
    drag.pointerId = null;
    drag.offsetY = 0;

    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore pointer capture release errors.
    }

    if (!cancelled && finalOffset > SWIPE_DISMISS_THRESHOLD_PX) {
      onClose();
      return;
    }

    if (sheetRef.current) {
      sheetRef.current.style.transition = reducedMotion ? 'none' : 'transform 200ms ease-out';
      sheetRef.current.style.transform = 'translate3d(0, 0, 0)';
    }
  };

  return (
    <>
      {showBackdropBlur ? (
        <div
          aria-hidden="true"
          onClick={onClose}
          className="museum-dossier-scrim pointer-events-auto fixed inset-0 z-40"
        />
      ) : null}

      <section
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={ariaLabelledBy}
        tabIndex={-1}
        className={cn(
          'museum-surface pointer-events-auto fixed inset-x-0 bottom-0 z-50 flex flex-col overflow-hidden rounded-t-[20px] border-x-0 border-b-0 pb-[env(safe-area-inset-bottom)] shadow-2xl outline-none',
          heightClass,
        )}
      >
        {/* Drag handle & close header */}
        <div className="shrink-0 border-b border-[var(--evo-border-hairline)]">
          <div
            role="presentation"
            aria-label={t('museum.aria.dragToClose')}
            onPointerDown={handleDragPointerDown}
            onPointerMove={handleDragPointerMove}
            onPointerUp={(event) => finishDrag(event, false)}
            onPointerCancel={(event) => finishDrag(event, true)}
            className="flex min-h-8 cursor-grab touch-none items-center justify-center pt-2.5 pb-1"
          >
            <span
              aria-hidden="true"
              className="h-1 w-10 rounded-full bg-[var(--evo-text-muted)]/45"
            />
          </div>

          <div className="flex items-start justify-between gap-3 px-4 pt-1 pb-3">
            <div className="min-w-0 flex-1">{header}</div>
            <button
              type="button"
              data-autofocus="true"
              onClick={onClose}
              aria-label={t('museum.common.close')}
              className="museum-control inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--evo-accent-primary)]"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scroll-isolated sheet body */}
        <div
          data-museum-scrollable="true"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y px-4 py-4"
        >
          {children}
        </div>

        {footer ? (
          <div className="shrink-0 border-t border-[var(--evo-border-hairline)] px-4 py-3">
            {footer}
          </div>
        ) : null}
      </section>
    </>
  );
}
