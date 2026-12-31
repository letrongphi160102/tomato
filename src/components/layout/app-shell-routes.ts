/**
 * Pure route matcher for authenticated dashboard pages that require a true 100dvh
 * full-viewport stage without `AppTopBar`, `<main>` max-width padding, or `FloatingMessagesLauncher`,
 * while preserving `(dashboard)` providers (`CallProvider`, `RealtimePresenceProvider`, `ChatStoreProvider`)
 * so navigating into the game never drops an active WebRTC call.
 */
export function isFullscreenAppRoute(pathname: string | null | undefined): boolean {
  if (!pathname) {
    return false;
  }
  return pathname === '/games/mini-fishing' || pathname.startsWith('/games/mini-fishing/');
}
