import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AUTH_CACHE_CONTROL_HEADER } from '@/core/security/http-response';
import { getLocalizedRouteTitle } from '@/lib/i18n/formatters';
import { enMessages } from '@/lib/i18n/messages/en';
import { viMessages } from '@/lib/i18n/messages/vi';
import {
  classifyDeviceViewport,
  detectWebGlSupport,
  resolveInitialTier,
} from '@/lib/science-museum/device/device-profile';
import { config as proxyConfig, proxy } from '@/proxy';

describe('Science Museum — Device Profile, Viewport Classification & WebGL Detection', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('classifies desktop, tablet, mobile portrait, and mobile landscape viewports accurately', () => {
    expect(classifyDeviceViewport(1440, 900)).toEqual({
      kind: 'desktop',
      orientation: 'landscape',
    });
    expect(classifyDeviceViewport(1024, 768)).toEqual({
      kind: 'desktop',
      orientation: 'landscape',
    });
    expect(classifyDeviceViewport(820, 1180)).toEqual({
      kind: 'tablet',
      orientation: 'portrait',
    });
    expect(classifyDeviceViewport(768, 1024)).toEqual({
      kind: 'tablet',
      orientation: 'portrait',
    });
    expect(classifyDeviceViewport(390, 844)).toEqual({
      kind: 'mobile',
      orientation: 'portrait',
    });
    expect(classifyDeviceViewport(844, 390)).toEqual({
      kind: 'mobile',
      orientation: 'landscape',
    });
    expect(classifyDeviceViewport(0, 0)).toEqual({
      kind: 'mobile',
      orientation: 'portrait',
    });
    expect(classifyDeviceViewport(Number.NaN, -100)).toEqual({
      kind: 'mobile',
      orientation: 'portrait',
    });
  });

  it('resolves initial quality tiers for each device kind with reducedMotion false and true', () => {
    expect(resolveInitialTier('desktop', false)).toBe('high');
    expect(resolveInitialTier('tablet', false)).toBe('medium');
    expect(resolveInitialTier('mobile', false)).toBe('medium');

    expect(resolveInitialTier('desktop', true)).toBe('low');
    expect(resolveInitialTier('tablet', true)).toBe('low');
    expect(resolveInitialTier('mobile', true)).toBe('low');
  });

  it('returns false safely in Node/SSR without throwing', () => {
    expect(detectWebGlSupport()).toBe(false);
  });

  it('probes webgl2 then webgl and releases the probe context via WEBGL_lose_context', () => {
    const loseContextSpy = vi.fn();
    const getContextSpy = vi.fn((type: string) => {
      if (type === 'webgl') {
        return {
          getExtension: vi.fn((name: string) =>
            name === 'WEBGL_lose_context' ? { loseContext: loseContextSpy } : null,
          ),
        };
      }
      return null;
    });

    vi.stubGlobal('document', {
      createElement: vi.fn(() => ({
        getContext: getContextSpy,
      })),
    });

    expect(detectWebGlSupport()).toBe(true);
    expect(getContextSpy).toHaveBeenCalledWith('webgl2');
    expect(getContextSpy).toHaveBeenCalledWith('webgl');
    expect(loseContextSpy).toHaveBeenCalledTimes(1);
  });

  it('returns false safely when canvas context creation throws', () => {
    vi.stubGlobal('document', {
      createElement: vi.fn(() => ({
        getContext: vi.fn(() => {
          throw new Error('Synthetic GPU failure');
        }),
      })),
    });

    expect(detectWebGlSupport()).toBe(false);
  });
});

describe('Science Museum — Route Titles, Proxy Protection & Menu Placement', () => {
  it('resolves localized route titles for /science_museum and /science_museum/human in vi and en', () => {
    expect(getLocalizedRouteTitle('/science_museum', viMessages)).toBe(
      'Bảo tàng Khoa học · Tomato',
    );
    expect(getLocalizedRouteTitle('/science_museum', enMessages)).toBe('Science Museum · Tomato');
    expect(getLocalizedRouteTitle('/science_museum/human', viMessages)).toBe(
      'Tiến hóa loài người · Bảo tàng Tomato',
    );
    expect(getLocalizedRouteTitle('/science_museum/human', enMessages)).toBe(
      'Human Evolution · Tomato Museum',
    );
  });

  it('redirects unauthenticated requests to /science_museum and /science_museum/human with 307 and Cache-Control: no-store', () => {
    const lobbyRes = proxy(new NextRequest('http://localhost:3000/science_museum'));
    expect(lobbyRes.status).toBe(307);
    expect(lobbyRes.headers.get('location')).toBe(
      'http://localhost:3000/login?next=%2Fscience_museum',
    );
    expect(lobbyRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);

    const humanRes = proxy(new NextRequest('http://localhost:3000/science_museum/human'));
    expect(humanRes.status).toBe(307);
    expect(humanRes.headers.get('location')).toBe(
      'http://localhost:3000/login?next=%2Fscience_museum%2Fhuman',
    );
    expect(humanRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
  });

  it('excludes public science-museum/ static assets from proxy matcher and places Science Museum between Diary and Settings in SeeMoreMenu', () => {
    const matcherPattern = proxyConfig.matcher[0] ?? '';
    expect(matcherPattern).toContain('science-museum/');

    const seeMoreSource = readFileSync(
      join(process.cwd(), 'src/components/layout/see-more-menu.tsx'),
      'utf8',
    );
    const diaryIdx = seeMoreSource.indexOf('href="/diary"');
    const museumIdx = seeMoreSource.indexOf('href="/science_museum"');
    const settingsIdx = seeMoreSource.indexOf('href="/settings/privacy"');
    expect(diaryIdx).toBeGreaterThan(-1);
    expect(museumIdx).toBeGreaterThan(diaryIdx);
    expect(settingsIdx).toBeGreaterThan(museumIdx);

    // Cross-CSP boundary entries into /science_museum/** must use full document navigation
    // so the browser acquires the museum's scoped `'wasm-unsafe-eval'` + `connect-src blob:` CSP.
    expect(seeMoreSource).toMatch(/<a\s+[^>]*href="\/science_museum"/);

    const loginFormSource = readFileSync(
      join(process.cwd(), 'src/components/auth/login-form.tsx'),
      'utf8',
    );
    expect(loginFormSource).toContain("'/science_museum'");
    expect(loginFormSource).toContain('window.location.assign(nextPath)');

    const silentGateSource = readFileSync(
      join(process.cwd(), 'src/components/auth/silent-session-gate.tsx'),
      'utf8',
    );
    expect(silentGateSource).toContain("'/science_museum'");
    expect(silentGateSource).toContain('window.location.assign(safeNextPath)');
  });
});
