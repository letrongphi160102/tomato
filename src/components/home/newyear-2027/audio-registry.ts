let activeTeardown: (() => void) | null = null;

/**
 * Registers the active New Year 2027 audio teardown callback so logout flows
 * (`SeeMoreMenu` & `SecuritySessionsPanel`) immediately silence BGM/SFX without
 * tight coupling to the homepage component.
 */
export function registerNewYearAudioTeardown(teardown: (() => void) | null): void {
  activeTeardown = teardown;
}

export function teardownActiveNewYearAudio(): void {
  if (activeTeardown) {
    try {
      activeTeardown();
    } catch {
      // Ignore audio teardown errors during navigation/logout
    }
    activeTeardown = null;
  }
}
