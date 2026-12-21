import * as React from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export interface UseOverlayFocusOptions {
  readonly containerRef: React.RefObject<HTMLElement | null>;
  readonly open: boolean;
  readonly onEscape: () => void;
  readonly onArrowLeft?: () => void;
  readonly onArrowRight?: () => void;
  readonly restoreFocusToRef?: React.RefObject<HTMLElement | null>;
  readonly fallbackRestoreRef?: React.RefObject<HTMLElement | null>;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return candidates.filter((el) => {
    if (el.hasAttribute('disabled') || el.getAttribute('aria-hidden') === 'true') {
      return false;
    }
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/**
 * Accessible focus trap, `Escape` dismissal, optional `ArrowLeft/Right` navigation, and focus
 * restoration hook for museum modals, hotspot cards, and mobile bottom sheets.
 * Kept outside `'use client'` modules per the React #441 client-boundary guard.
 */
export function useOverlayFocus({
  containerRef,
  open,
  onEscape,
  onArrowLeft,
  onArrowRight,
  restoreFocusToRef,
  fallbackRestoreRef,
}: UseOverlayFocusOptions): void {
  const callbacksRef = React.useRef({
    onEscape,
    onArrowLeft,
    onArrowRight,
    restoreFocusToRef,
    fallbackRestoreRef,
  });
  React.useEffect(() => {
    callbacksRef.current = {
      onEscape,
      onArrowLeft,
      onArrowRight,
      restoreFocusToRef,
      fallbackRestoreRef,
    };
  }, [fallbackRestoreRef, onArrowLeft, onArrowRight, onEscape, restoreFocusToRef]);

  React.useEffect(() => {
    if (!open || typeof document === 'undefined') {
      return undefined;
    }

    const capturedTrigger =
      callbacksRef.current.restoreFocusToRef?.current ??
      (document.activeElement instanceof HTMLElement ? document.activeElement : null);

    let cancelled = false;
    const rafId = window.requestAnimationFrame(() => {
      if (cancelled) {
        return;
      }
      const container = containerRef.current;
      if (!container) {
        return;
      }
      const explicitTarget = container.querySelector<HTMLElement>('[data-autofocus="true"]');
      if (explicitTarget && !explicitTarget.hasAttribute('disabled')) {
        explicitTarget.focus({ preventScroll: true });
        return;
      }
      const focusables = getFocusableElements(container);
      const first = focusables[0];
      if (first) {
        first.focus({ preventScroll: true });
      } else {
        container.focus({ preventScroll: true });
      }
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      const container = containerRef.current;
      if (!container) {
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        callbacksRef.current.onEscape();
        return;
      }

      if (!event.metaKey && !event.ctrlKey && !event.altKey && !isEditableElement(event.target)) {
        if (event.key === 'ArrowLeft' && callbacksRef.current.onArrowLeft) {
          event.preventDefault();
          event.stopPropagation();
          callbacksRef.current.onArrowLeft();
          return;
        }
        if (event.key === 'ArrowRight' && callbacksRef.current.onArrowRight) {
          event.preventDefault();
          event.stopPropagation();
          callbacksRef.current.onArrowRight();
          return;
        }
      }

      if (event.key !== 'Tab') {
        return;
      }

      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        event.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) {
        return;
      }

      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !container.contains(active)) {
          event.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (active === last || !container.contains(active)) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('keydown', handleKeyDown, true);

      window.requestAnimationFrame(() => {
        const fallbackCandidate = callbacksRef.current.fallbackRestoreRef?.current ?? null;
        const targetToRestore =
          capturedTrigger && capturedTrigger.isConnected && capturedTrigger !== document.body
            ? capturedTrigger
            : fallbackCandidate && fallbackCandidate.isConnected
              ? fallbackCandidate
              : null;

        if (targetToRestore) {
          targetToRestore.focus({ preventScroll: true });
        }
      });
    };
  }, [containerRef, open]);
}
