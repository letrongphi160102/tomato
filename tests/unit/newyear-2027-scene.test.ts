import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthenticatedHome } from '@/components/home/authenticated-home';
import {
  ENABLE_NEW_YEAR_2027_SCENE,
  NEW_YEAR_2027_TARGET_UTC_MS,
  NEW_YEAR_BGM_SRC,
} from '@/components/home/newyear-2027/config';
import { DESKTOP_COORDS, MOBILE_COORDS } from '@/components/home/newyear-2027/coords';
import {
  computeCountdownParts,
  formatCountdownUnit,
} from '@/components/home/newyear-2027/countdown';
import {
  computeCoverRect,
  computeImageRect,
  pctToPoint,
} from '@/components/home/newyear-2027/layout-math';
import { LocaleProvider } from '@/components/i18n/locale-provider';
import { enMessages } from '@/lib/i18n/messages/en';
import { viMessages } from '@/lib/i18n/messages/vi';

describe('Unit: New Year 2027 Homepage Countdown Scene', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('computes exact GMT+7 countdown values before, at, and after 00:00:00 01/01/2027', () => {
    // 2027-01-01 00:00:00 GMT+7 === 2026-12-31 17:00:00 UTC
    expect(NEW_YEAR_2027_TARGET_UTC_MS).toBe(Date.UTC(2026, 11, 31, 17, 0, 0));

    // 1 day, 2 hours, 3 minutes, 4 seconds before midnight GMT+7
    const beforeMs = NEW_YEAR_2027_TARGET_UTC_MS - (86_400 + 2 * 3_600 + 3 * 60 + 4) * 1000;
    const before = computeCountdownParts(beforeMs);
    expect(before.isMidnight).toBe(false);
    expect(before.finalCountdownSec).toBeNull();
    expect(before.daysStr).toBe('01');
    expect(before.hoursStr).toBe('02');
    expect(before.minsStr).toBe('03');
    expect(before.secsStr).toBe('04');

    // Final-10-second window boundaries (`Math.ceil(diff / 1000)` -> zero gap before 00:00:00)
    expect(
      computeCountdownParts(NEW_YEAR_2027_TARGET_UTC_MS - 10_001).finalCountdownSec,
    ).toBeNull();
    const tenSecBefore = computeCountdownParts(NEW_YEAR_2027_TARGET_UTC_MS - 10_000);
    expect(tenSecBefore.finalCountdownSec).toBe(10);
    expect(tenSecBefore.secsStr).toBe('10');

    const midSixSec = computeCountdownParts(NEW_YEAR_2027_TARGET_UTC_MS - 6_300);
    expect(midSixSec.finalCountdownSec).toBe(7);
    expect(midSixSec.secsStr).toBe('07');

    // Sub-second right before midnight stays on `1` (never prematurely flashes `00:00:00:00`)
    const subSecBefore = computeCountdownParts(NEW_YEAR_2027_TARGET_UTC_MS - 400);
    expect(subSecBefore.isMidnight).toBe(false);
    expect(subSecBefore.finalCountdownSec).toBe(1);
    expect(subSecBefore.secsStr).toBe('01');

    // 1 second before midnight GMT+7
    const oneSecBefore = computeCountdownParts(NEW_YEAR_2027_TARGET_UTC_MS - 1_000);
    expect(oneSecBefore.isMidnight).toBe(false);
    expect(oneSecBefore.finalCountdownSec).toBe(1);
    expect(oneSecBefore.daysStr).toBe('00');
    expect(oneSecBefore.hoursStr).toBe('00');
    expect(oneSecBefore.minsStr).toBe('00');
    expect(oneSecBefore.secsStr).toBe('01');

    // Exact midnight GMT+7 -> auto-dismisses finalCountdownSec and triggers celebration
    const exactMidnight = computeCountdownParts(NEW_YEAR_2027_TARGET_UTC_MS);
    expect(exactMidnight.isMidnight).toBe(true);
    expect(exactMidnight.finalCountdownSec).toBeNull();
    expect(exactMidnight.daysStr).toBe('00');
    expect(exactMidnight.hoursStr).toBe('00');
    expect(exactMidnight.minsStr).toBe('00');
    expect(exactMidnight.secsStr).toBe('00');
    expect(exactMidnight.remainingMs).toBe(0);

    // 10 minutes after midnight GMT+7 -> stays clamped at 00:00:00:00
    const afterMidnight = computeCountdownParts(NEW_YEAR_2027_TARGET_UTC_MS + 600_000);
    expect(afterMidnight.isMidnight).toBe(true);
    expect(afterMidnight.finalCountdownSec).toBeNull();
    expect(afterMidnight.secsStr).toBe('00');
    expect(formatCountdownUnit(365)).toBe('365');
  });

  it('computes exact object-cover renderedRect and percentage mapping across desktop, ultrawide, and mobile viewports', () => {
    // Exact 16:9 desktop match
    const exact169 = computeCoverRect(1920, 1080, 2688, 1512, 0.5, 0.44);
    expect(exact169.left).toBeCloseTo(0, 4);
    expect(exact169.top).toBeCloseTo(0, 4);
    expect(exact169.width).toBeCloseTo(1920, 4);
    expect(exact169.height).toBeCloseTo(1080, 4);

    // Ultrawide 21:9 (2560x1080) scales by width and crops vertically according to anchorY
    const ultrawide = computeCoverRect(2560, 1080, 2688, 1512, 0.5, 0.44);
    expect(ultrawide.width).toBeCloseTo(2560, 2);
    expect(ultrawide.height).toBeGreaterThan(1080);
    expect(ultrawide.left).toBeCloseTo(0, 2);
    expect(ultrawide.top).toBeLessThan(0);

    // 21:9 desktop asset (3528x1512) with `cover` on standard Chrome 1920x952 (~2.02:1):
    // fills 100% width & height with ZERO vertical zoom/crop (height === 952, top === 0) and ZERO side bars (left < 0)
    const desktopChrome = computeImageRect(
      1920,
      952,
      DESKTOP_COORDS.naturalWidth,
      DESKTOP_COORDS.naturalHeight,
      DESKTOP_COORDS.fitMode,
      DESKTOP_COORDS.anchorX,
      DESKTOP_COORDS.anchorY,
    );
    expect(DESKTOP_COORDS.naturalWidth).toBe(3528);
    expect(DESKTOP_COORDS.naturalHeight).toBe(1512);
    expect(DESKTOP_COORDS.fitMode).toBe('cover');
    expect(MOBILE_COORDS.fitMode).toBe('cover');
    expect(desktopChrome.height).toBeCloseTo(952, 2);
    expect(desktopChrome.top).toBeCloseTo(0, 2);
    expect(desktopChrome.width).toBeGreaterThan(1920);
    expect(desktopChrome.left).toBeLessThan(0);

    // `contain` math helper remains verified for future aspect-fit needs
    const containBox = computeImageRect(1920, 920, 2688, 1512, 'contain', 0.5, 0.5);
    expect(containBox.height).toBeCloseTo(920, 2);
    expect(containBox.width).toBeLessThan(1920);
    expect(containBox.left).toBeGreaterThan(0);
    expect(containBox.top).toBeCloseTo(0, 2);

    // Tall phone 20:9 portrait (390x844) with 9:16 mobile artwork scales by height and centers horizontally
    const tallPhone = computeCoverRect(390, 844, 1512, 2688, 0.5, 0.48);
    expect(tallPhone.height).toBeCloseTo(844, 2);
    expect(tallPhone.width).toBeGreaterThan(390);
    expect(tallPhone.left).toBeLessThan(0);
    expect(tallPhone.top).toBeCloseTo(0, 2);

    const centerPt = pctToPoint(exact169, 50, 50);
    expect(centerPt.x).toBeCloseTo(960, 4);
    expect(centerPt.y).toBeCloseTo(540, 4);

    // Safe zero-size guard
    expect(computeCoverRect(0, 0, 2688, 1512)).toEqual({
      left: 0,
      top: 0,
      width: 0,
      height: 0,
      scale: 1,
    });
  });

  it('verifies every referenced desktop/mobile image, verified cutout sprite, and BGM file exists under public/', () => {
    const publicDir = path.resolve('public');
    const assetPaths = [
      NEW_YEAR_BGM_SRC,
      DESKTOP_COORDS.fullWebpSrc,
      DESKTOP_COORDS.baseWebpSrc,
      DESKTOP_COORDS.fallbackPngSrc,
      ...DESKTOP_COORDS.sprites.map((s) => s.src),
      MOBILE_COORDS.fullWebpSrc,
      MOBILE_COORDS.baseWebpSrc,
      MOBILE_COORDS.fallbackPngSrc,
      ...MOBILE_COORDS.sprites.map((s) => s.src),
    ];

    for (const relUrl of assetPaths) {
      const diskPath = path.join(publicDir, relUrl.replace(/^\//, ''));
      expect(fs.existsSync(diskPath), `Missing public asset: ${relUrl}`).toBe(true);
    }

    expect(DESKTOP_COORDS.slots).toHaveLength(4);
    expect(MOBILE_COORDS.slots).toHaveLength(4);
    // Yellow tomato mascot sparkler removed on both desktop & mobile scenes
    expect(DESKTOP_COORDS.sparklers).toHaveLength(2);
    expect(MOBILE_COORDS.sparklers).toHaveLength(4);
  });

  it('renders NewYear2027Scene cleanly inside AuthenticatedHome with responsive LQIP, no 10s halo ring, bilingual labels, and hides dev test button in production', async () => {
    const renderWithLocale = (
      initialLocale: 'vi' | 'en',
      initialMessages: typeof viMessages | typeof enMessages,
      element: React.ReactElement,
    ) =>
      renderToStaticMarkup(
        React.createElement(
          LocaleProvider,
          { initialLocale, initialMessages } as React.ComponentProps<typeof LocaleProvider>,
          element,
        ),
      );

    const viHtml = renderWithLocale('vi', viMessages, React.createElement(AuthenticatedHome));

    if (ENABLE_NEW_YEAR_2027_SCENE) {
      expect(viHtml).toContain('data-seasonal-scene="newyear-2027"');
      expect(viHtml).toContain('data-scene-lqip="true"');
      expect(viHtml).toContain('bg-mobile-base.webp');
      expect(viHtml).toContain('bg-desktop-base.webp');
      expect(viHtml).not.toContain('ny27-final10-ring');
      expect(viHtml).toContain('Bật âm thanh không khí năm mới');
      expect(viHtml).toContain('aria-pressed="false"');
    }

    const enHtml = renderWithLocale('en', enMessages, React.createElement(AuthenticatedHome));
    if (ENABLE_NEW_YEAR_2027_SCENE) {
      expect(enHtml).toContain('Enable New Year sound');
    }

    // Production guard: dev test toggle must NOT render when NODE_ENV === 'production'
    vi.stubEnv('NODE_ENV', 'production');
    vi.resetModules();
    const { NewYear2027Scene: ProdScene } =
      await import('@/components/home/newyear-2027/newyear-2027-scene');
    const prodHtml = renderWithLocale('vi', viMessages, React.createElement(ProdScene));
    expect(prodHtml).not.toContain('data-dev-newyear-test');
    expect(prodHtml).not.toContain('Test Giao Thừa');
    expect(prodHtml).not.toContain('ny27-final10-ring');
  });
});
