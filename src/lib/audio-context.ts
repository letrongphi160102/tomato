/**
 * Normalized helper returning the browser `AudioContext` constructor (including legacy Safari `webkitAudioContext`)
 * without repeating `unknown` casts across call sites.
 */
interface WindowWithWebkitAudioContext extends Window {
  readonly webkitAudioContext?: typeof AudioContext;
}

export function getBrowserAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return window.AudioContext ?? (window as WindowWithWebkitAudioContext).webkitAudioContext ?? null;
}
