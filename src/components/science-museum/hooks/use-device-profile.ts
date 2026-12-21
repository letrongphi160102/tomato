import * as React from 'react';

import {
  classifyDeviceViewport,
  detectWebGlSupport,
  resolveInitialTier,
  type DeviceProfile,
} from '@/lib/science-museum/device/device-profile';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function readReducedMotionPreference(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia(REDUCED_MOTION_QUERY).matches;
  } catch {
    return false;
  }
}

function buildProfileSnapshot(webglSupported: boolean): DeviceProfile {
  if (typeof window === 'undefined') {
    return {
      kind: 'desktop',
      orientation: 'landscape',
      tier: 'high',
      webglSupported: false,
      reducedMotion: false,
      viewportWidth: 1280,
      viewportHeight: 800,
    };
  }

  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const { kind, orientation } = classifyDeviceViewport(viewportWidth, viewportHeight);
  const reducedMotion = readReducedMotionPreference();
  const tier = resolveInitialTier(kind, reducedMotion);

  return {
    kind,
    orientation,
    tier,
    webglSupported,
    reducedMotion,
    viewportWidth,
    viewportHeight,
  };
}

function isSameProfile(a: DeviceProfile, b: DeviceProfile): boolean {
  return (
    a.kind === b.kind &&
    a.orientation === b.orientation &&
    a.tier === b.tier &&
    a.webglSupported === b.webglSupported &&
    a.reducedMotion === b.reducedMotion &&
    a.viewportWidth === b.viewportWidth &&
    a.viewportHeight === b.viewportHeight
  );
}

/**
 * Responsive museum device profile hook (kept outside `'use client'` files per React #441 guard).
 * Subscribes to viewport resize and `prefers-reduced-motion: reduce`, and probes WebGL support once on mount.
 */
export function useDeviceProfile(): DeviceProfile {
  const [profile, setProfile] = React.useState<DeviceProfile>(() =>
    buildProfileSnapshot(typeof window !== 'undefined' ? detectWebGlSupport() : false),
  );
  const webglSupportedRef = React.useRef<boolean>(profile.webglSupported);

  React.useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined;
    }

    const syncViewportAndMotion = () => {
      const next = buildProfileSnapshot(webglSupportedRef.current);
      setProfile((prev) => (isSameProfile(prev, next) ? prev : next));
    };

    window.addEventListener('resize', syncViewportAndMotion, { passive: true });

    let mediaQuery: MediaQueryList | null = null;
    try {
      if (typeof window.matchMedia === 'function') {
        mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
        if (typeof mediaQuery.addEventListener === 'function') {
          mediaQuery.addEventListener('change', syncViewportAndMotion);
        } else if (typeof mediaQuery.addListener === 'function') {
          mediaQuery.addListener(syncViewportAndMotion);
        }
      }
    } catch {
      mediaQuery = null;
    }

    return () => {
      window.removeEventListener('resize', syncViewportAndMotion);
      if (mediaQuery) {
        if (typeof mediaQuery.removeEventListener === 'function') {
          mediaQuery.removeEventListener('change', syncViewportAndMotion);
        } else if (typeof mediaQuery.removeListener === 'function') {
          mediaQuery.removeListener(syncViewportAndMotion);
        }
      }
    };
  }, []);

  return profile;
}
