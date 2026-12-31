import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { isFullscreenAppRoute } from '@/components/layout/app-shell-routes';
import { shouldRenderFloatingMessagesWidget } from '@/components/messages/chat-store-context';
import {
  isDevHarnessEnabled,
  parseMiniFishingDebugParams,
  shouldAllowMiniFishingDebug,
} from '@/games/mini-fishing/core/debugGate';
import { config as proxyConfig } from '@/proxy';

describe('Mini Fishing Stage 0 — Debug Gate, Dev Harness, Fullscreen Shell & Proxy Matcher', () => {
  it('vô hiệu hoàn toàn tham số debug ở production và chỉ bật ở dev hoặc Vercel Preview', () => {
    expect(shouldAllowMiniFishingDebug({ NODE_ENV: 'development' })).toBe(true);
    expect(shouldAllowMiniFishingDebug({ NODE_ENV: 'test' })).toBe(true);
    expect(shouldAllowMiniFishingDebug({ NODE_ENV: 'production', VERCEL_ENV: 'preview' })).toBe(
      true,
    );

    // Fail-closed in Production and standalone production builds.
    expect(shouldAllowMiniFishingDebug({ NODE_ENV: 'production', VERCEL_ENV: 'production' })).toBe(
      false,
    );
    expect(shouldAllowMiniFishingDebug({ NODE_ENV: 'production' })).toBe(false);
    expect(shouldAllowMiniFishingDebug({ NODE_ENV: 'production', VERCEL_ENV: 'development' })).toBe(
      false,
    );
  });

  it('bỏ qua mọi tham số mf_* khi allowDebug=false và parse an toàn khi allowDebug=true', () => {
    const fullQuery =
      '?mf_time=19:30&mf_bite=0.5&mf_seed=42&mf_species=ca_chep&mf_quality=low&mf_debug=1&mf_gallery=1';

    expect(parseMiniFishingDebugParams(fullQuery, false)).toEqual({
      enabled: false,
      timeMinutes: null,
      biteChance: null,
      seed: null,
      speciesId: null,
      qualityTier: null,
      showDebugHud: false,
      showGallery: false,
    });

    expect(parseMiniFishingDebugParams(fullQuery, true)).toEqual({
      enabled: true,
      timeMinutes: 19 * 60 + 30,
      biteChance: 0.5,
      seed: 42,
      speciesId: 'ca_chep',
      qualityTier: 'low',
      showDebugHud: true,
      showGallery: true,
    });

    expect(
      parseMiniFishingDebugParams(
        '?mf_time=25:99&mf_bite=1.5&mf_seed=abc&mf_species=../bad&mf_quality=ultra&mf_debug=0&mf_gallery=2',
        true,
      ),
    ).toEqual({
      enabled: false,
      timeMinutes: null,
      biteChance: null,
      seed: null,
      speciesId: null,
      qualityTier: null,
      showDebugHud: false,
      showGallery: false,
    });
  });

  it('khóa cứng route harness /dev/mini-fishing-harness ở Preview và Production (404)', () => {
    expect(isDevHarnessEnabled('development')).toBe(true);
    expect(isDevHarnessEnabled('production')).toBe(false);
    expect(isDevHarnessEnabled('test')).toBe(false);
    expect(isDevHarnessEnabled(undefined)).toBe(false);

    const harnessSource = readFileSync(
      join(process.cwd(), 'src/app/dev/mini-fishing-harness/page.tsx'),
      'utf8',
    );
    expect(harnessSource).toContain('isDevHarnessEnabled(process.env.NODE_ENV)');
    expect(harnessSource).toContain('notFound()');
  });

  it('bật toàn màn hình không header/chat nổi trên /games/mini-fishing và giữ nguyên các route khác', () => {
    expect(isFullscreenAppRoute('/games/mini-fishing')).toBe(true);
    expect(isFullscreenAppRoute('/games/mini-fishing/sub')).toBe(true);
    expect(isFullscreenAppRoute('/games')).toBe(false);
    expect(isFullscreenAppRoute('/games/flappy-orbs')).toBe(false);
    expect(isFullscreenAppRoute('/games/sudoku')).toBe(false);
    expect(isFullscreenAppRoute('/')).toBe(false);
    expect(isFullscreenAppRoute(null)).toBe(false);

    expect(shouldRenderFloatingMessagesWidget('/games/mini-fishing')).toBe(false);
    expect(shouldRenderFloatingMessagesWidget('/games')).toBe(true);
    expect(shouldRenderFloatingMessagesWidget('/games/sudoku')).toBe(true);
    expect(shouldRenderFloatingMessagesWidget('/games/flappy-orbs')).toBe(false);
  });

  it('proxy matcher giữ CSP cho trang /games/mini-fishing nhưng bỏ qua tài sản tĩnh bên dưới nó', () => {
    const rawPattern = proxyConfig.matcher[0];
    expect(rawPattern).toBeDefined();
    const matcherRegex = new RegExp(`^${rawPattern}$`);

    // Page route MUST match proxy so it receives CSP nonce and security headers.
    expect(matcherRegex.test('/games/mini-fishing')).toBe(true);
    expect(matcherRegex.test('/games')).toBe(true);

    // Static assets under public/games/mini-fishing/ MUST skip proxy.
    for (const staticPath of [
      '/games/mini-fishing/audio/amb_water.mp3',
      '/games/mini-fishing/audio/amb_night.m4a',
      '/games/mini-fishing/models/rod.glb',
      '/games/mini-fishing/textures/water.webp',
      '/games/mini-fishing/CREDITS.md',
    ]) {
      expect(matcherRegex.test(staticPath), `Expected proxy to skip ${staticPath}`).toBe(false);
    }
  });

  it('đặt NeutralToneMapping tường minh trong canvas 3D (AV-12) và giữ page.tsx xác thực server', () => {
    const canvasSource = readFileSync(
      join(process.cwd(), 'src/games/mini-fishing/scene/FishingCanvas.tsx'),
      'utf8',
    );
    expect(canvasSource).toContain('NeutralToneMapping');

    const pageSource = readFileSync(
      join(process.cwd(), 'src/app/(dashboard)/games/mini-fishing/page.tsx'),
      'utf8',
    );
    expect(pageSource).toContain('resolveServerAuthState()');
    expect(pageSource).toContain("redirect('/login?next=%2Fgames%2Fmini-fishing')");
    expect(pageSource).toContain('authState.user.public_id');
  });
});
