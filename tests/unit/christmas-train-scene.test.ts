import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { AuthenticatedHome } from '@/components/home/authenticated-home';
import {
  CHRISTMAS_MELODIES,
  ChristmasMusicBox,
  resolveNoteFrequency,
} from '@/components/seasonal/christmas-train/christmas-music-box';
import { ChristmasTrainScene } from '@/components/seasonal/christmas-train/christmas-train-scene';
import { getChristmasSceneLabels } from '@/components/seasonal/christmas-train/i18n';
import {
  computeParallaxOffset,
  createPanoramaSnowPool,
  stepPanoramaSnowPool,
} from '@/components/seasonal/christmas-train/winter-panorama-engine';
import { ENABLE_CHRISTMAS_HOME_SCENE } from '@/components/seasonal/config';
import { buildContentSecurityPolicy } from '@/core/security/headers';
import { proxy } from '@/proxy';

const TECHNICAL_JARGON_REGEX =
  /\b(?:E2EE|AES-256|ECDH|WebRTC|BOLA|RLS|CSP|WebGL|WASM|Rive|SVG|Canvas|FPS|CLS|LCP|INP)\b/i;

describe('Seasonal Christmas Train Homepage Scene', () => {
  it('renders cleanly on SSR across the full central area without card borders, feDropShadow GPU killers, or float drift', () => {
    const html = renderToStaticMarkup(React.createElement(ChristmasTrainScene));
    const visibleText = html.replace(/<[^>]+>/g, ' ');
    const ariaAttributes = Array.from(
      html.matchAll(/(?:aria-label|title)="([^"]*)"/g),
      (m) => m[1] ?? '',
    ).join(' ');

    expect(html).toContain('data-seasonal-scene="christmas-train"');
    expect(html).toContain('fixed inset-0');
    expect(html).not.toContain('rounded-t-3xl');
    expect(html).not.toContain('feDropShadow');
    expect(html).not.toContain('mix-blend-mode:overlay');
    expect(html).toContain('data-carriage="1"');
    expect(html).toContain('data-carriage="2"');
    expect(html).toContain('data-carriage="3"');
    expect(html).toContain('data-carriage="4"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('Bật nhạc Giáng Sinh');
    expect(html).not.toContain('Tính năng này sắp có!');
    expect(visibleText.trim()).toBe('');
    expect(ariaAttributes).not.toMatch(TECHNICAL_JARGON_REGEX);
    // Prevent SSR/client hydration mismatches from 1-ULP floating-point drift.
    expect(html).not.toMatch(/\d+\.\d{6,}/);
  });

  it('respects ENABLE_CHRISTMAS_HOME_SCENE inside AuthenticatedHome', () => {
    const html = renderToStaticMarkup(React.createElement(AuthenticatedHome));

    if (ENABLE_CHRISTMAS_HOME_SCENE) {
      expect(html).toContain('data-seasonal-scene="christmas-train"');
      expect(html).not.toContain('Tính năng này sắp có!');
    } else {
      expect(html).toContain('Tính năng này sắp có!');
      expect(html).not.toContain('data-seasonal-scene="christmas-train"');
    }
  });

  it('provides natural, jargon-free VI and EN accessibility labels', () => {
    for (const locale of ['vi', 'en'] as const) {
      const labels = getChristmasSceneLabels(locale);
      for (const value of Object.values(labels)) {
        expect(value.trim().length).toBeGreaterThan(0);
        expect(value).not.toMatch(TECHNICAL_JARGON_REGEX);
      }
    }
  });

  it('maintains bounded 3-depth panorama snowfall & seamless parallax wrap math', () => {
    const pool = createPanoramaSnowPool(66, 1280, 720);
    expect(pool).toHaveLength(66);

    const depths = new Set(pool.map((flake) => flake.depth));
    expect(depths).toEqual(new Set([0, 1, 2]));

    for (let frame = 0; frame < 180; frame += 1) {
      stepPanoramaSnowPool(pool, 1 / 60, frame / 60, 1280, 720);
    }

    for (const flake of pool) {
      expect(Number.isFinite(flake.x)).toBe(true);
      expect(Number.isFinite(flake.y)).toBe(true);
      expect(flake.x).toBeGreaterThanOrEqual(-20);
      expect(flake.x).toBeLessThanOrEqual(1300);
      expect(flake.y).toBeGreaterThanOrEqual(-20);
      expect(flake.y).toBeLessThanOrEqual(740);
    }

    expect(computeParallaxOffset(0, 30, 1200)).toBe(0);
    expect(computeParallaxOffset(40, 30, 1200)).toBe(0);
    expect(computeParallaxOffset(10, 30, 1200)).toBe(300);
    expect(computeParallaxOffset(-5, 30, 1200)).toBe(1050);
  });

  it('defines 4 valid public-domain Christmas music-box melodies and safely runs in Node/SSR', () => {
    expect(CHRISTMAS_MELODIES).toHaveLength(4);

    for (const melody of CHRISTMAS_MELODIES) {
      expect(melody.bpm).toBeGreaterThanOrEqual(80);
      expect(melody.steps.length).toBeGreaterThan(15);

      for (const step of melody.steps) {
        expect(step.beats).toBeGreaterThan(0);
        if (step.note !== null) {
          const freq = resolveNoteFrequency(step.note);
          expect(freq, `Missing frequency for note ${step.note}`).not.toBeNull();
          expect(freq ?? 0).toBeGreaterThan(100);
        }
        if (step.harmony) {
          const harmonyFreq = resolveNoteFrequency(step.harmony);
          expect(harmonyFreq, `Missing frequency for harmony ${step.harmony}`).not.toBeNull();
          expect(harmonyFreq ?? 0).toBeGreaterThan(100);
        }
      }
    }

    const box = new ChristmasMusicBox();
    expect(box.isEnabled()).toBe(false);
    box.setEnabled(true);
    expect(box.isEnabled()).toBe(true);
    box.setPaused(true);
    box.setPaused(false);
    box.setEnabled(false);
    expect(box.isEnabled()).toBe(false);
    box.destroy();
  });

  it('stays cleanly isolated from globals.css, app-shell.tsx, and CSP headers for effortless removal', () => {
    const globalsCss = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
    const appShell = readFileSync(
      join(process.cwd(), 'src/components/layout/app-shell.tsx'),
      'utf8',
    );
    const headersTs = readFileSync(join(process.cwd(), 'src/core/security/headers.ts'), 'utf8');

    expect(globalsCss).not.toContain('ct-stage');
    expect(appShell).not.toContain('ChristmasTrain');
    expect(headersTs).not.toContain('christmas-train');

    // Homepage seasonal scene must never require 'wasm-unsafe-eval' in default or '/' CSP.
    const defaultProdCsp = buildContentSecurityPolicy({
      nonce: 'christmas-home-nonce',
      isProduction: true,
      isHttps: true,
      isApiRoute: false,
    });
    expect(defaultProdCsp).not.toContain('wasm-unsafe-eval');

    const homeRes = proxy(
      new NextRequest('http://localhost:3000/', { headers: { cookie: 'tomato_at=synthetic-at' } }),
    );
    expect(homeRes.headers.get('Content-Security-Policy') ?? '').not.toContain('wasm-unsafe-eval');
  });
});
