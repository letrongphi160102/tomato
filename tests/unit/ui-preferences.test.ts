import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import { shouldRenderFloatingMessagesWidget } from '@/components/messages/chat-store-context';
import { viMessages } from '@/lib/i18n/messages/vi';
import {
  DEFAULT_UI_PREFERENCES,
  UI_PREFS_COOKIE_NAME,
  buildUiPreferencesSetCookieString,
  parseUiPreferencesCookie,
  readUiPreferencesFromCookieHeader,
  serializeUiPreferencesCookie,
} from '@/lib/ui-preferences';
import { proxy } from '@/proxy';

describe('UI Preferences Cookie — Mặc định Sáng, kiểm chứng chặt enum & tương thích ngược', () => {
  it('mặc định ban đầu là Sáng (light) khi chưa có cookie', () => {
    expect(DEFAULT_UI_PREFERENCES).toEqual({
      theme: 'light',
    });
    expect(parseUiPreferencesCookie(undefined)).toEqual(DEFAULT_UI_PREFERENCES);
    expect(parseUiPreferencesCookie(null)).toEqual(DEFAULT_UI_PREFERENCES);
    expect(parseUiPreferencesCookie('')).toEqual(DEFAULT_UI_PREFERENCES);
  });

  it('tuần tự hóa và giải mã chính xác light | dark | system (kèm tương thích ngược định dạng cũ)', () => {
    for (const mode of ['light', 'dark', 'system'] as const) {
      const prefs = { theme: mode };
      const encoded = serializeUiPreferencesCookie(prefs);
      expect(encoded).toBe(mode);
      expect(parseUiPreferencesCookie(encoded)).toEqual(prefs);

      const header = `other_cookie=1; ${UI_PREFS_COOKIE_NAME}=${encodeURIComponent(encoded)}; foo=bar`;
      expect(readUiPreferencesFromCookieHeader(header)).toEqual(prefs);
    }

    // Preserve user theme selection for browsers holding the legacy `<theme>.<0|1>.<0|1>` format.
    expect(parseUiPreferencesCookie('dark.0.1')).toEqual({ theme: 'dark' });
    expect(parseUiPreferencesCookie('system.1.0')).toEqual({ theme: 'system' });
    expect(parseUiPreferencesCookie('light.0.0')).toEqual({ theme: 'light' });
    expect(parseUiPreferencesCookie(encodeURIComponent('dark.0.1'))).toEqual({ theme: 'dark' });

    const setCookieHttps = buildUiPreferencesSetCookieString({ theme: 'dark' }, { isHttps: true });
    expect(setCookieHttps).toContain(`${UI_PREFS_COOKIE_NAME}=dark`);
    expect(setCookieHttps).toContain('Path=/');
    expect(setCookieHttps).toContain('SameSite=Lax');
    expect(setCookieHttps).toContain('Secure');
    expect(setCookieHttps).not.toContain('Domain=');

    const setCookieHttp = buildUiPreferencesSetCookieString(
      { theme: 'system' },
      { isHttps: false },
    );
    expect(setCookieHttp).toContain(`${UI_PREFS_COOKIE_NAME}=system`);
    expect(setCookieHttp).not.toContain('Secure');
  });

  it('từ chối mọi chuỗi sai định dạng hoặc chứa mã độc về DEFAULT_UI_PREFERENCES', () => {
    const invalidInputs = [
      'auto',
      'midnight',
      'dark.2.1',
      'dark.0.1.0',
      '"><script>alert(1)</script>',
      '__proto__',
      'dark; evil=1',
      '%E0%A4%A',
      'x'.repeat(64),
    ];

    for (const raw of invalidInputs) {
      expect(parseUiPreferencesCookie(raw)).toEqual(DEFAULT_UI_PREFERENCES);
    }
  });
});

describe('Display Settings Route, Zero-FOUC Dark Variant & Clean Vietnamese Copy', () => {
  it('bảo vệ route /settings/display, giữ Zero-FOUC dark variant và 0% thuật ngữ kỹ thuật', () => {
    expect(shouldRenderFloatingMessagesWidget('/settings/display')).toBe(false);

    const anonDisplayReq = new NextRequest('http://localhost:3000/settings/display');
    const anonDisplayRes = proxy(anonDisplayReq);
    expect(anonDisplayRes.status).toBe(307);
    expect(anonDisplayRes.headers.get('location')).toContain('/login?next=%2Fsettings%2Fdisplay');

    const globalsCss = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
    expect(globalsCss).toContain('@custom-variant dark');
    expect(globalsCss).toContain("[data-theme='system']:not(.light)");

    const displayPanelSource = readFileSync(
      join(process.cwd(), 'src/components/settings/display-settings-panel.tsx'),
      'utf8',
    );
    expect(viMessages.settings.display.themeTitle).toBe('Giao diện');
    expect(displayPanelSource).toContain("t('settings.display.themeTitle')");
    expect(displayPanelSource).toContain("t('settings.display.languageTitle')");
    expect(displayPanelSource).not.toContain('Trợ năng và hiệu ứng');
    expect(displayPanelSource).not.toContain('Giảm chuyển động');
    expect(displayPanelSource).not.toContain('Hiển thị không gian trang chủ theo sự kiện');

    const bannedJargon = [
      'Canvas',
      'FPS',
      'WebP',
      'CSP',
      'FOUC',
      'Dark Mode',
      'Reduced Motion',
      'Perlin',
      'Parallax',
    ];
    for (const term of bannedJargon) {
      expect(displayPanelSource).not.toContain(term);
    }
  });
});
