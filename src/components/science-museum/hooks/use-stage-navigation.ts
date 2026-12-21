import * as React from 'react';

import {
  createWheelAccumulator,
  evaluateVerticalSwipe,
} from '@/lib/science-museum/navigation/input-gestures';
import { useMuseumStore } from '@/lib/science-museum/state/museum-store';

export interface UseStageNavigationOptions {
  readonly containerRef: React.RefObject<HTMLElement | null>;
  readonly enabled: boolean;
}

const WHEEL_LINE_HEIGHT_PX = 32;
const WHEEL_PAGE_HEIGHT_PX = 120;

function normalizeWheelDeltaY(event: WheelEvent): number {
  if (event.deltaMode === 1) {
    return event.deltaY * WHEEL_LINE_HEIGHT_PX;
  }
  if (event.deltaMode === 2) {
    return event.deltaY * WHEEL_PAGE_HEIGHT_PX;
  }
  return event.deltaY;
}

function isInsideScrollableContainer(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  return target.closest('[data-museum-scrollable="true"]') !== null;
}

function isInteractiveTouchOrigin(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  return target.closest('button, a, input, textarea, select, summary, [role="button"]') !== null;
}

function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tagName = target.tagName;
  return tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT';
}

/**
 * Binds Desktop wheel, Mobile vertical swipe, and keyboard (`ArrowUp/Down`, `PageUp/Down`,
 * `Home/End`) exhibit navigation to the museum viewport container.
 * Kept outside `'use client'` modules per the React #441 client-boundary guard.
 */
export function useStageNavigation({ containerRef, enabled }: UseStageNavigationOptions): void {
  React.useEffect(() => {
    const container = containerRef.current;
    if (!enabled || !container || typeof window === 'undefined') {
      return undefined;
    }

    const wheelAccumulator = createWheelAccumulator({
      threshold: 80,
      cooldownMs: 700,
      resetIdleMs: 220,
    });

    let touchStartX: number | null = null;
    let touchStartY: number | null = null;
    let ignoreCurrentTouch = false;

    const resetTouch = () => {
      touchStartX = null;
      touchStartY = null;
      ignoreCurrentTouch = false;
    };

    const isOverlayOrModeLocked = (): boolean => {
      const state = useMuseumStore.getState();
      return state.readingMode || state.mapOpen || state.creditsOpen;
    };

    const dispatchDirection = (direction: -1 | 1) => {
      const state = useMuseumStore.getState();
      if (state.readingMode || state.mapOpen || state.creditsOpen) {
        return;
      }

      if (state.phase === 'SLIDE_BROWSING' || state.phase === 'SLIDE_MATERIALIZING') {
        state.dispatch({ type: direction > 0 ? 'NEXT' : 'PREV' });
        return;
      }

      if (state.phase === 'OUTRO' && direction < 0) {
        state.dispatch({ type: 'PREV' });
      }
    };

    const handleWheel = (event: WheelEvent) => {
      if (isOverlayOrModeLocked() || isInsideScrollableContainer(event.target)) {
        return;
      }

      const state = useMuseumStore.getState();
      if (
        state.phase !== 'SLIDE_BROWSING' &&
        state.phase !== 'SLIDE_MATERIALIZING' &&
        state.phase !== 'OUTRO'
      ) {
        return;
      }

      event.preventDefault();

      const step = wheelAccumulator.push(normalizeWheelDeltaY(event), performance.now());
      if (step !== 0) {
        dispatchDirection(step);
      }
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (
        event.touches.length !== 1 ||
        isOverlayOrModeLocked() ||
        isInsideScrollableContainer(event.target) ||
        isInteractiveTouchOrigin(event.target)
      ) {
        resetTouch();
        ignoreCurrentTouch = true;
        return;
      }

      const firstTouch = event.touches[0];
      if (!firstTouch) {
        resetTouch();
        return;
      }

      ignoreCurrentTouch = false;
      touchStartX = firstTouch.clientX;
      touchStartY = firstTouch.clientY;
    };

    const handleTouchEnd = (event: TouchEvent) => {
      if (ignoreCurrentTouch || touchStartX === null || touchStartY === null) {
        resetTouch();
        return;
      }

      const changedTouch = event.changedTouches[0];
      if (!changedTouch) {
        resetTouch();
        return;
      }

      const deltaX = changedTouch.clientX - touchStartX;
      const deltaY = changedTouch.clientY - touchStartY;
      resetTouch();

      const step = evaluateVerticalSwipe(deltaY, deltaX, 45);
      if (step !== 0) {
        dispatchDirection(step);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isOverlayOrModeLocked() ||
        isEditableKeyboardTarget(event.target)
      ) {
        return;
      }

      const state = useMuseumStore.getState();
      if (
        state.phase !== 'SLIDE_BROWSING' &&
        state.phase !== 'SLIDE_MATERIALIZING' &&
        state.phase !== 'OUTRO'
      ) {
        return;
      }

      switch (event.key) {
        case 'ArrowDown':
        case 'PageDown': {
          if (state.phase === 'SLIDE_BROWSING' || state.phase === 'SLIDE_MATERIALIZING') {
            event.preventDefault();
            state.dispatch({ type: 'NEXT' });
          }
          break;
        }
        case 'ArrowUp':
        case 'PageUp': {
          event.preventDefault();
          state.dispatch({ type: 'PREV' });
          break;
        }
        case 'Home': {
          event.preventDefault();
          state.dispatch({ type: 'GO_TO', stageIndex: 0 });
          break;
        }
        case 'End': {
          if (state.stages.length > 0) {
            event.preventDefault();
            state.dispatch({ type: 'GO_TO', stageIndex: state.stages.length - 1 });
          }
          break;
        }
        default:
          break;
      }
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    container.addEventListener('touchstart', handleTouchStart, { passive: true });
    container.addEventListener('touchend', handleTouchEnd, { passive: true });
    container.addEventListener('touchcancel', resetTouch, { passive: true });
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      wheelAccumulator.reset();
      container.removeEventListener('wheel', handleWheel);
      container.removeEventListener('touchstart', handleTouchStart);
      container.removeEventListener('touchend', handleTouchEnd);
      container.removeEventListener('touchcancel', resetTouch);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [containerRef, enabled]);
}
