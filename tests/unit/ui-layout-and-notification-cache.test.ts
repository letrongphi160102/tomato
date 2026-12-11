import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  clearRealtimeNotificationRamCache,
  getOrInitUserRealtimeNotificationRamCache,
} from '@/components/realtime/realtime-presence-context';
import type { NotificationItemDto } from '@/modules/notifications/notification.service';

function makeSampleNotification(id: string): NotificationItemDto {
  return {
    public_id: id,
    type: 'new_follower',
    entityPublicId: null,
    readAt: null,
    createdAt: '2026-11-24T12:00:00.000Z',
    actor: {
      public_id: '22222222-2222-4222-8222-222222222222',
      handle: 'bob',
      fullName: 'Bob Nguyen',
      avatarUrl: null,
      isPrivate: false,
    },
    followRequestPending: false,
  };
}

describe('RealtimePresence RAM Cache — chống nhấp nháy huy hiệu thông báo khi chuyển "/" <-> Dashboard', () => {
  afterEach(() => {
    clearRealtimeNotificationRamCache();
  });

  it('giữ nguyên unreadCount và danh sách thông báo trong RAM khi provider unmount/remount cho cùng một tài khoản', () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    const cache = getOrInitUserRealtimeNotificationRamCache(userId);
    expect(cache.unreadCount).toBe(0);
    expect(cache.hasLoadedInitial).toBe(false);

    const sampleItem = makeSampleNotification('33333333-3333-4333-8333-333333333333');
    cache.notifications = [sampleItem];
    cache.unreadCount = 1;
    cache.nextCursor = 'cursor-page-2';
    cache.hasLoadedInitial = true;
    cache.e2eeReady = true;
    cache.lastHeartbeatAtMs = 1_760_000_000_000;

    // Simulate a fresh RealtimePresenceProvider mount when navigating from "/" to "/messages" or "/settings".
    const rehydrated = getOrInitUserRealtimeNotificationRamCache(`  ${userId.toUpperCase()}  `);
    expect(rehydrated).toBe(cache);
    expect(rehydrated.unreadCount).toBe(1);
    expect(rehydrated.notifications).toEqual([sampleItem]);
    expect(rehydrated.nextCursor).toBe('cursor-page-2');
    expect(rehydrated.hasLoadedInitial).toBe(true);
    expect(rehydrated.e2eeReady).toBe(true);
    expect(rehydrated.lastHeartbeatAtMs).toBe(1_760_000_000_000);
  });

  it('cô lập hoàn toàn giữa các tài khoản khác nhau và xóa sạch RAM khi đăng xuất', () => {
    const userA = '11111111-1111-4111-8111-111111111111';
    const userB = '99999999-9999-4999-8999-999999999999';

    const cacheA = getOrInitUserRealtimeNotificationRamCache(userA);
    cacheA.notifications = [makeSampleNotification('33333333-3333-4333-8333-333333333333')];
    cacheA.unreadCount = 3;
    cacheA.hasLoadedInitial = true;

    // Switching to account B must never inherit account A's cached data.
    const cacheB = getOrInitUserRealtimeNotificationRamCache(userB);
    expect(cacheB).not.toBe(cacheA);
    expect(cacheB.unreadCount).toBe(0);
    expect(cacheB.notifications).toEqual([]);
    expect(cacheB.hasLoadedInitial).toBe(false);

    // Calling clearRealtimeNotificationRamCache() on logout must clear the cache completely.
    cacheB.unreadCount = 5;
    clearRealtimeNotificationRamCache();

    const afterLogout = getOrInitUserRealtimeNotificationRamCache(userB);
    expect(afterLogout.unreadCount).toBe(0);
    expect(afterLogout.notifications).toEqual([]);
    expect(afterLogout.hasLoadedInitial).toBe(false);
    expect(afterLogout.e2eeReady).toBe(false);
    expect(afterLogout.lastHeartbeatAtMs).toBe(0);
  });

  it('không lưu singleton khi userPublicId rỗng hoặc undefined', () => {
    const emptyA = getOrInitUserRealtimeNotificationRamCache(undefined);
    emptyA.unreadCount = 9;
    const emptyB = getOrInitUserRealtimeNotificationRamCache('');
    expect(emptyB.unreadCount).toBe(0);
    expect(emptyB).not.toBe(emptyA);
  });
});

describe('Auth UI Regression Guard — chống tràn nút w-full trong container sm:flex-row', () => {
  it('không còn biểu mẫu xác thực nào đặt nút w-full bên trong flex-row gây tràn khỏi Card', () => {
    const authDir = join(process.cwd(), 'src/components/auth');
    const authFiles = readdirSync(authDir).filter((file) => file.endsWith('.tsx'));
    expect(authFiles.length).toBeGreaterThan(0);

    for (const fileName of authFiles) {
      const content = readFileSync(join(authDir, fileName), 'utf8');
      expect(content, `${fileName} không được dùng sm:flex-row cho cụm nút w-full`).not.toContain(
        'sm:flex-row',
      );
    }

    const verifySource = readFileSync(join(authDir, 'verify-email-form.tsx'), 'utf8');
    const forgotSource = readFileSync(join(authDir, 'forgot-password-form.tsx'), 'utf8');
    const resetSource = readFileSync(join(authDir, 'reset-password-form.tsx'), 'utf8');

    expect(verifySource).toContain('grid grid-cols-1 gap-2 sm:grid-cols-2');
    expect(forgotSource).toContain('grid grid-cols-1 gap-2 sm:grid-cols-2');
    expect(resetSource).toContain('grid grid-cols-1 gap-2 sm:grid-cols-2');
  });
});

describe('Navigation Restructure & Unified Header Menu Regression Guard', () => {
  it('đưa Tin nhắn, Phòng chiếu chung, Trò chơi, Nhật ký, Cài đặt theo đúng thứ tự và Đăng xuất vào SeeMoreMenu an toàn CSP (modal={false})', () => {
    const seeMoreSource = readFileSync(
      join(process.cwd(), 'src/components/layout/see-more-menu.tsx'),
      'utf8',
    );
    expect(seeMoreSource).toContain('<DropdownMenu modal={false}');
    const messagesIdx = seeMoreSource.indexOf('href="/messages"');
    const cinemaIdx = seeMoreSource.indexOf('href="/cinema"');
    const gamesIdx = seeMoreSource.indexOf('href="/games"');
    const diaryIdx = seeMoreSource.indexOf('href="/diary"');
    const settingsIdx = seeMoreSource.indexOf('href="/settings/privacy"');
    expect(messagesIdx).toBeGreaterThan(-1);
    expect(cinemaIdx).toBeGreaterThan(messagesIdx);
    expect(gamesIdx).toBeGreaterThan(cinemaIdx);
    expect(diaryIdx).toBeGreaterThan(gamesIdx);
    expect(settingsIdx).toBeGreaterThan(diaryIdx);
    expect(seeMoreSource).not.toContain('href="/"');
    expect(seeMoreSource).toContain('<DropdownMenuSeparator');
    expect(seeMoreSource).toContain("'/api/v1/auth/logout'");
  });

  it('xóa thanh điều hướng bên trái và nút Trang chủ — AppShell không còn mount AppLeftSidebar hay khoảng đệm 72px', () => {
    expect(existsSync(join(process.cwd(), 'src/components/layout/app-left-sidebar.tsx'))).toBe(
      false,
    );
    const appShellSource = readFileSync(
      join(process.cwd(), 'src/components/layout/app-shell.tsx'),
      'utf8',
    );
    expect(appShellSource).not.toContain('AppLeftSidebar');
    expect(appShellSource).not.toContain('w-[72px]');
  });

  it('top bar đặt logo Tomato trỏ về "/" bên trái và cụm pill Thông báo, Hồ sơ, MENU (SeeMoreMenu) bên phải', () => {
    const topBarSource = readFileSync(
      join(process.cwd(), 'src/components/layout/app-top-bar.tsx'),
      'utf8',
    );
    const homeHrefIdx = topBarSource.indexOf('href="/"');
    const logoIdx = topBarSource.indexOf('<TomatoLogo');
    const bellIdx = topBarSource.indexOf('<NotificationBell');
    const seeMoreIdx = topBarSource.indexOf('<SeeMoreMenu variant="header" />');
    expect(homeHrefIdx).toBeGreaterThan(-1);
    expect(logoIdx).toBeGreaterThan(homeHrefIdx);
    expect(bellIdx).toBeGreaterThan(logoIdx);
    expect(seeMoreIdx).toBeGreaterThan(bellIdx);
  });

  it('nút nổi Tin nhắn ẩn chữ trên màn hình di động (hidden md:inline)', () => {
    const launcherSource = readFileSync(
      join(process.cwd(), 'src/components/messages/floating-messages-launcher.tsx'),
      'utf8',
    );
    const widgetSource = readFileSync(
      join(process.cwd(), 'src/components/messages/floating-messages-widget.tsx'),
      'utf8',
    );
    expect(launcherSource).toContain(
      '<span className="hidden md:inline">{t(\'messages.launcher.label\')}</span>',
    );
    expect(widgetSource).toContain(
      '<span className="hidden md:inline">{t(\'messages.launcher.label\')}</span>',
    );
  });

  it('ChatInfoDrawer dùng bố cục slide-over chống bóp luồng chat desktop, chống lộ nền mobile và thu gọn Mã an toàn mặc định', () => {
    const messagesViewSource = readFileSync(
      join(process.cwd(), 'src/components/messages/messages-view.tsx'),
      'utf8',
    );
    const infoDrawerSource = readFileSync(
      join(process.cwd(), 'src/components/messages/chat-info-drawer.tsx'),
      'utf8',
    );

    expect(messagesViewSource).toContain(
      '<div className="relative flex min-h-0 flex-1 overflow-hidden">',
    );
    expect(infoDrawerSource).toContain('className="absolute inset-0 z-20 flex justify-end"');
    expect(infoDrawerSource).toContain('bg-card');
    expect(infoDrawerSource).toContain('sm:w-[320px]');
    expect(infoDrawerSource).toContain('aria-expanded={safetyOpen}');
    expect(infoDrawerSource).not.toMatch(/\bactive:/);
  });
});
