/**
 * Lightweight process-wide teardown registry so `CallProvider` (when starting/accepting a 1-on-1 DM call)
 * and logout/session-revocation flows can cleanly tear down any active Cinema Voice Lounge mic session
 * without creating circular React provider dependencies.
 */
type CinemaVoiceTeardownFn = () => void;

let activeTeardownFn: CinemaVoiceTeardownFn | null = null;

export function registerActiveCinemaVoiceTeardown(fn: CinemaVoiceTeardownFn): () => void {
  activeTeardownFn = fn;
  return () => {
    if (activeTeardownFn === fn) {
      activeTeardownFn = null;
    }
  };
}

export function teardownActiveCinemaVoiceSession(): void {
  const fn = activeTeardownFn;
  activeTeardownFn = null;
  if (fn) {
    try {
      fn();
    } catch {
      // Ignore cleanup errors during cross-module teardown.
    }
  }
}

export function hasActiveCinemaVoiceSession(): boolean {
  return activeTeardownFn !== null;
}
