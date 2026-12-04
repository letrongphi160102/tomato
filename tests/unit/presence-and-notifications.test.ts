import { describe, expect, it } from 'vitest';

import type { SessionRow, UserRow } from '@/core/db/schema';
import type { AuthenticatedPrincipal } from '@/modules/auth/auth.policy';
import {
  authorizeNotificationAction,
  deleteNotificationQuerySchema,
  markNotificationsReadInputSchema,
  notificationListQuerySchema,
  notificationPublicIdParamSchema,
} from '@/modules/notifications';
import {
  PRESENCE_ONLINE_THRESHOLD_MS,
  canViewTargetPresence,
  formatCoarsePresenceStatus,
  presenceHeartbeatInputSchema,
  presenceQueryInputSchema,
} from '@/modules/presence';
import { EMPTY_SOCIAL_RELATIONSHIP } from '@/modules/social/social.policy';
import { updatePrivacyInputSchema } from '@/modules/social/social.schemas';

function makeUser(overrides: Partial<UserRow> = {}): UserRow {
  const now = new Date('2026-11-23T12:00:00.000Z');
  return {
    id: '0195a000-0000-7000-8000-000000000001',
    publicId: '11111111-1111-4111-8111-111111111111',
    username: 'alice',
    handle: 'alice',
    handleNormalized: 'alice',
    fullName: 'Alice',
    bio: '',
    avatarUrl: null,
    avatarStorageKey: null,
    isPrivate: false,
    showActiveStatus: true,
    showReadReceipts: true,
    followersCount: 0,
    followingCount: 0,
    handleChangedAt: null,
    timezone: null,
    timezoneChangedAt: null,
    gender: 'female',
    dateOfBirth: '1999-01-01',
    status: 'active',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    ...overrides,
  };
}

function makePrincipal(user: UserRow): AuthenticatedPrincipal {
  const now = new Date('2026-11-23T12:00:00.000Z');
  const session: SessionRow = {
    id: '0195a000-0000-7000-8000-000000000099',
    publicId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    userId: user.id,
    familyId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    refreshTokenHash: 'synthetic-hash',
    deviceInfo: 'Chrome',
    ipAddress: '127.0.0.1',
    lastUsedAt: now,
    expiresAt: new Date(now.getTime() + 86_400_000),
    revokedAt: null,
    revokeReason: null,
    createdAt: now,
  };
  return { user, session };
}

describe('Presence: làm tròn thời gian thô & Policy đối xứng', () => {
  const NOW = 1_760_000_000_000;

  it('làm tròn mốc thời gian thô đúng ngưỡng 105 giây và không lộ timestamp chính xác từng giây', () => {
    expect(PRESENCE_ONLINE_THRESHOLD_MS).toBe(105_000);

    // Within the 105-second threshold -> online.
    const activeNow = formatCoarsePresenceStatus(NOW - 60_000, NOW);
    expect(activeNow).toEqual({
      isOnline: true,
      bucket: 'active_now',
      label: 'Đang hoạt động',
    });
    expect(Object.keys(activeNow ?? {}).sort()).toEqual(['bucket', 'isOnline', 'label']);

    // Exactly at the 105-second boundary -> still online.
    expect(formatCoarsePresenceStatus(NOW - 105_000, NOW)?.isOnline).toBe(true);

    // Over 105 seconds and under 5 minutes -> "a few minutes ago".
    expect(formatCoarsePresenceStatus(NOW - 106_000, NOW)).toEqual({
      isOnline: false,
      bucket: 'few_minutes',
      label: 'Hoạt động vài phút trước',
    });

    // 5 minutes .. 59 minutes -> floor to the nearest 5-minute multiple.
    expect(formatCoarsePresenceStatus(NOW - 9 * 60_000 - 59_000, NOW)).toEqual({
      isOnline: false,
      bucket: 'minutes',
      label: 'Hoạt động 5 phút trước',
    });
    expect(formatCoarsePresenceStatus(NOW - 14 * 60_000, NOW)).toEqual({
      isOnline: false,
      bucket: 'minutes',
      label: 'Hoạt động 10 phút trước',
    });
    expect(formatCoarsePresenceStatus(NOW - 59 * 60_000, NOW)).toEqual({
      isOnline: false,
      bucket: 'minutes',
      label: 'Hoạt động 55 phút trước',
    });

    // 1 hour .. 23 hours -> floor to whole hours.
    expect(formatCoarsePresenceStatus(NOW - 65 * 60_000, NOW)).toEqual({
      isOnline: false,
      bucket: 'hours',
      label: 'Hoạt động 1 giờ trước',
    });
    expect(formatCoarsePresenceStatus(NOW - 23 * 3600_000 - 120_000, NOW)).toEqual({
      isOnline: false,
      bucket: 'hours',
      label: 'Hoạt động 23 giờ trước',
    });

    // 1 .. 7 days -> floor to whole days; > 7 days -> null.
    expect(formatCoarsePresenceStatus(NOW - 2 * 86_400_000 - 300_000, NOW)).toEqual({
      isOnline: false,
      bucket: 'days',
      label: 'Hoạt động 2 ngày trước',
    });
    expect(formatCoarsePresenceStatus(NOW - 7 * 86_400_000, NOW)).toEqual({
      isOnline: false,
      bucket: 'days',
      label: 'Hoạt động 7 ngày trước',
    });
    expect(formatCoarsePresenceStatus(NOW - 7 * 86_400_000 - 1, NOW)).toBeNull();
  });

  it('cưỡng chế đối xứng & chỉ hiển thị cho mutual follow hoặc hội thoại chính, chặn khi Block', () => {
    const viewer = makeUser({ id: '0195a000-0000-7000-8000-000000000001', showActiveStatus: true });
    const target = makeUser({ id: '0195a000-0000-7000-8000-000000000002', showActiveStatus: true });

    expect(
      canViewTargetPresence({
        viewer,
        target,
        isBidirectionallyBlocked: false,
        isMutualFollow: true,
        hasPrimaryConversation: false,
      }),
    ).toBe(true);

    expect(
      canViewTargetPresence({
        viewer,
        target,
        isBidirectionallyBlocked: false,
        isMutualFollow: false,
        hasPrimaryConversation: true,
      }),
    ).toBe(true);

    // Disabled by the viewer -> symmetric deny.
    expect(
      canViewTargetPresence({
        viewer: { ...viewer, showActiveStatus: false },
        target,
        isBidirectionallyBlocked: false,
        isMutualFollow: true,
        hasPrimaryConversation: true,
      }),
    ).toBe(false);

    // Disabled by the target user -> symmetric deny.
    expect(
      canViewTargetPresence({
        viewer,
        target: { ...target, showActiveStatus: false },
        isBidirectionallyBlocked: false,
        isMutualFollow: true,
        hasPrimaryConversation: true,
      }),
    ).toBe(false);

    // Bidirectional block -> unconditional deny.
    expect(
      canViewTargetPresence({
        viewer,
        target,
        isBidirectionallyBlocked: true,
        isMutualFollow: true,
        hasPrimaryConversation: true,
      }),
    ).toBe(false);

    // Neither mutual followers nor an existing primary conversation -> deny.
    expect(
      canViewTargetPresence({
        viewer,
        target,
        isBidirectionallyBlocked: false,
        isMutualFollow: false,
        hasPrimaryConversation: false,
      }),
    ).toBe(false);

    // Never return presence for oneself.
    expect(
      canViewTargetPresence({
        viewer,
        target: viewer,
        isBidirectionallyBlocked: false,
        isMutualFollow: true,
        hasPrimaryConversation: true,
      }),
    ).toBe(false);
  });
});

describe('Notifications Policy & Strict Zod Schemas (M8)', () => {
  it('authorizeNotificationAction từ chối fail-closed khi bị chặn, tự gửi hoặc tài khoản không hoạt động', () => {
    const alice = makeUser({ id: '0195a000-0000-7000-8000-000000000001' });
    const bob = makeUser({ id: '0195a000-0000-7000-8000-000000000002' });
    const principalA = makePrincipal(alice);

    expect(authorizeNotificationAction(principalA, 'notification:list')).toBe(true);
    expect(authorizeNotificationAction(principalA, 'notification:mark_read')).toBe(true);
    expect(authorizeNotificationAction(principalA, 'notification:delete')).toBe(true);
    expect(
      authorizeNotificationAction(principalA, 'notification:delete', {
        notificationRecipientId: alice.id,
      }),
    ).toBe(true);
    expect(
      authorizeNotificationAction(principalA, 'notification:delete', {
        notificationRecipientId: bob.id,
      }),
    ).toBe(false);
    expect(
      authorizeNotificationAction(principalA, 'notification:delete', {
        notificationRecipientId: null,
      }),
    ).toBe(false);
    expect(
      authorizeNotificationAction(principalA, 'notification:emit', {
        recipientUser: bob,
        relationship: EMPTY_SOCIAL_RELATIONSHIP,
      }),
    ).toBe(true);
    expect(
      authorizeNotificationAction(principalA, 'notification:emit', {
        recipientUser: bob,
        relationship: { ...EMPTY_SOCIAL_RELATIONSHIP, blockedByTarget: true },
      }),
    ).toBe(false);
    expect(
      authorizeNotificationAction(principalA, 'notification:emit', {
        recipientUser: alice,
        relationship: EMPTY_SOCIAL_RELATIONSHIP,
      }),
    ).toBe(false);
  });

  it('Zod .strict() từ chối trường lạ trên toàn bộ schema M8', () => {
    expect(notificationListQuerySchema.safeParse({ limit: '20', extra: '1' }).success).toBe(false);
    expect(markNotificationsReadInputSchema.safeParse({}).success).toBe(false);
    expect(
      markNotificationsReadInputSchema.safeParse({
        markAll: true,
        notificationPublicIds: ['11111111-1111-4111-8111-111111111111'],
      }).success,
    ).toBe(false);
    expect(
      markNotificationsReadInputSchema.safeParse({ markAll: true, userId: 'hack' }).success,
    ).toBe(false);
    expect(markNotificationsReadInputSchema.safeParse({ markAll: true }).success).toBe(true);

    // Single-notification delete schema: accepts only a valid UUIDv4 and an empty query (.strict()).
    expect(
      notificationPublicIdParamSchema.safeParse('11111111-1111-4111-8111-111111111111').success,
    ).toBe(true);
    expect(
      notificationPublicIdParamSchema.safeParse('0195a000-0000-7000-8000-000000000001').success,
    ).toBe(false);
    expect(notificationPublicIdParamSchema.safeParse('not-a-uuid').success).toBe(false);
    expect(deleteNotificationQuerySchema.safeParse({}).success).toBe(true);
    expect(deleteNotificationQuerySchema.safeParse({ userId: 'hack' }).success).toBe(false);

    expect(presenceHeartbeatInputSchema.safeParse({ timestamp: 123 }).success).toBe(false);
    expect(presenceHeartbeatInputSchema.safeParse({}).success).toBe(true);

    expect(
      presenceQueryInputSchema.safeParse({
        userPublicIds: ['11111111-1111-4111-8111-111111111111'],
        extra: true,
      }).success,
    ).toBe(false);
    expect(
      presenceQueryInputSchema.safeParse({
        userPublicIds: ['0195a000-0000-7000-8000-000000000001'], // UUIDv7 is rejected
      }).success,
    ).toBe(false);

    // Privacy PATCH: allows updating individual flags while rejecting empty payloads or unknown fields.
    expect(updatePrivacyInputSchema.safeParse({}).success).toBe(false);
    expect(updatePrivacyInputSchema.safeParse({ showActiveStatus: false }).success).toBe(true);
    expect(updatePrivacyInputSchema.safeParse({ showReadReceipts: false }).success).toBe(true);
    expect(updatePrivacyInputSchema.safeParse({ acceptPendingRequests: true }).success).toBe(false);
    expect(
      updatePrivacyInputSchema.safeParse({ showActiveStatus: true, unknownField: 1 }).success,
    ).toBe(false);
  });
});
