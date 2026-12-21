export type DeviceKind = 'desktop' | 'tablet' | 'mobile';
export type DeviceOrientation = 'portrait' | 'landscape';
export type QualityTier = 'high' | 'medium' | 'low';

export interface DeviceProfile {
  readonly kind: DeviceKind;
  readonly orientation: DeviceOrientation;
  readonly tier: QualityTier;
  readonly webglSupported: boolean;
  readonly reducedMotion: boolean;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
}

const MOBILE_MAX_WIDTH = 768;
const MOBILE_LANDSCAPE_MAX_HEIGHT = 500;
const DESKTOP_MIN_WIDTH = 1024;

function sanitizeViewportDimension(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    return 0;
  }
  return value;
}

/**
 * Classifies viewport dimensions into device kind and orientation.
 * - `mobile`: `width < 768` OR phone landscape (`width < 1024 && height < 500`)
 * - `tablet`: `768 <= width < 1024` (with `height >= 500`)
 * - `desktop`: `width >= 1024`
 * - `orientation`: `'landscape'` when `width > height`, otherwise `'portrait'` (matches CSS media queries)
 */
export function classifyDeviceViewport(
  width: number,
  height: number,
): { readonly kind: DeviceKind; readonly orientation: DeviceOrientation } {
  const safeWidth = sanitizeViewportDimension(width);
  const safeHeight = sanitizeViewportDimension(height);
  const orientation: DeviceOrientation = safeWidth > safeHeight ? 'landscape' : 'portrait';

  if (
    safeWidth < MOBILE_MAX_WIDTH ||
    (safeWidth < DESKTOP_MIN_WIDTH && safeHeight < MOBILE_LANDSCAPE_MAX_HEIGHT)
  ) {
    return { kind: 'mobile', orientation };
  }

  if (safeWidth < DESKTOP_MIN_WIDTH) {
    return { kind: 'tablet', orientation };
  }

  return { kind: 'desktop', orientation };
}

/**
 * Resolves the initial 3D quality tier from device class and reduced-motion preference.
 * `reducedMotion` always caps to `'low'`; otherwise desktop starts at `'high'` while
 * tablet and mobile start at `'medium'` so adaptive monitoring retains `'low'` as step-down.
 */
export function resolveInitialTier(kind: DeviceKind, reducedMotion: boolean): QualityTier {
  if (reducedMotion) {
    return 'low';
  }
  if (kind === 'desktop') {
    return 'high';
  }
  return 'medium';
}

interface LoseContextExtension {
  loseContext?: () => void;
}

function tryCreateProbeContext(
  canvas: HTMLCanvasElement,
  contextId: 'webgl2' | 'webgl',
): WebGLRenderingContext | WebGL2RenderingContext | null {
  try {
    const ctx = canvas.getContext(contextId);
    if (ctx && typeof ctx === 'object' && 'getExtension' in ctx) {
      return ctx as WebGLRenderingContext | WebGL2RenderingContext;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Safely probes browser WebGL2 / WebGL capability using a throwaway offscreen canvas
 * and immediately releases the probe context via `WEBGL_lose_context`.
 * Always returns `false` during SSR or when context creation fails.
 */
export function detectWebGlSupport(): boolean {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return false;
  }

  try {
    const canvas = document.createElement('canvas');
    if (!canvas || typeof canvas.getContext !== 'function') {
      return false;
    }

    const context =
      tryCreateProbeContext(canvas, 'webgl2') ?? tryCreateProbeContext(canvas, 'webgl');

    if (!context) {
      return false;
    }

    try {
      const loseContextExt = context.getExtension(
        'WEBGL_lose_context',
      ) as LoseContextExtension | null;
      loseContextExt?.loseContext?.();
    } catch {
      // Ignore extension cleanup errors; context support was already confirmed.
    }

    return true;
  } catch {
    return false;
  }
}
