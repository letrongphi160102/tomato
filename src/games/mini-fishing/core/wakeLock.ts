import type { FishingEffect } from '@/games/mini-fishing/core/types';

interface WakeLockSentinelLike {
  readonly released?: boolean;
  release(): Promise<void>;
  addEventListener?(type: 'release', listener: () => void): void;
  removeEventListener?(type: 'release', listener: () => void): void;
}

interface NavigatorWithWakeLock {
  readonly wakeLock?: {
    request(type: 'screen'): Promise<WakeLockSentinelLike>;
  };
}

/**
 * Screen Wake Lock lifecycle manager (`B2`, `02-gameplay.md` Section 9):
 * - Acquires a screen wake lock when casting begins (`CASTING`).
 * - Automatically re-acquires when tab returns to `visible` while still fishing.
 * - Releases cleanly when returning to `IDLE` or unmounting.
 * - Silently no-ops on unsupported browsers or rejected requests (zero `console.*`).
 */
export class ScreenWakeLockController {
  private sentinel: WakeLockSentinelLike | null = null;
  private wantLock = false;
  private disposed = false;
  private readonly onSentinelRelease = (): void => {
    this.sentinel = null;
  };

  public acquire(): void {
    if (this.disposed) {
      return;
    }
    this.wantLock = true;
    void this.requestSentinel();
  }

  public release(): void {
    this.wantLock = false;
    const current = this.sentinel;
    this.sentinel = null;
    if (!current) {
      return;
    }
    try {
      current.removeEventListener?.('release', this.onSentinelRelease);
      void current.release().catch(() => undefined);
    } catch {
      // Ignore release errors on detached tabs
    }
  }

  public handleVisibilityChange(visible: boolean): void {
    if (this.disposed) {
      return;
    }
    if (!visible) {
      // Per spec, browsers auto-release wake lock on hidden tab; clear stale ref
      if (this.sentinel) {
        try {
          this.sentinel.removeEventListener?.('release', this.onSentinelRelease);
        } catch {
          // Ignore cleanup failure
        }
        this.sentinel = null;
      }
      return;
    }

    if (this.wantLock && !this.sentinel) {
      void this.requestSentinel();
    }
  }

  public handleEffects(effects: readonly FishingEffect[]): void {
    for (const eff of effects) {
      if (eff.type === 'cast_started') {
        this.acquire();
      } else if (eff.type === 'retrieve_completed' || eff.type === 'show_completed') {
        this.release();
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.release();
  }

  private async requestSentinel(): Promise<void> {
    if (
      this.disposed ||
      !this.wantLock ||
      this.sentinel !== null ||
      typeof navigator === 'undefined' ||
      typeof document === 'undefined' ||
      document.visibilityState !== 'visible'
    ) {
      return;
    }

    const nav = navigator as unknown as NavigatorWithWakeLock;
    if (!nav.wakeLock || typeof nav.wakeLock.request !== 'function') {
      return;
    }

    try {
      const acquired = await nav.wakeLock.request('screen');
      if (this.disposed || !this.wantLock) {
        void acquired.release().catch(() => undefined);
        return;
      }
      acquired.addEventListener?.('release', this.onSentinelRelease);
      this.sentinel = acquired;
    } catch {
      // Silently ignore rejected Wake Lock (e.g., low-power mode or policy block)
    }
  }
}
