import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { POST as acceptConversationPost } from '@/app/api/v1/conversations/[conversationPublicId]/accept/route';
import { POST as declineConversationPost } from '@/app/api/v1/conversations/[conversationPublicId]/decline/route';
import {
  GET as messagesGet,
  POST as messagesPost,
} from '@/app/api/v1/conversations/[conversationPublicId]/messages/route';
import { POST as readConversationPost } from '@/app/api/v1/conversations/[conversationPublicId]/read/route';
import { GET as conversationDetailGet } from '@/app/api/v1/conversations/[conversationPublicId]/route';
import { POST as directConversationPost } from '@/app/api/v1/conversations/direct/route';
import { GET as conversationsListGet } from '@/app/api/v1/conversations/route';
import { GET as e2eeBackupGet, PUT as e2eeBackupPut } from '@/app/api/v1/e2ee/backup/route';
import { POST as e2eeDevicesPost } from '@/app/api/v1/e2ee/devices/route';
import { GET as e2eeUserKeysGet } from '@/app/api/v1/e2ee/users/[userPublicId]/keys/route';
import { getEnv } from '@/core/config/env';
import { generatePublicId, generateUuidV7 } from '@/core/crypto/id';
import type { DatabaseTransaction } from '@/core/db';
import type {
  ConversationInboxState,
  ConversationParticipantRow,
  ConversationRow,
  MessageRow,
  SessionRow,
  UserE2eeDeviceRow,
  UserE2eeKeyBackupRow,
  UserRow,
} from '@/core/db/schema';
import { InMemoryRealtimeAdapter } from '@/core/realtime';
import { CSRF_HEADER_NAME } from '@/core/security/csrf';
import { AUTH_CACHE_CONTROL_HEADER } from '@/core/security/http-response';
import {
  clearMemoryKeystoreForTesting,
  encryptDirectMessage,
  getOrCreatePrimaryDeviceKeyMaterial,
} from '@/lib/e2ee';
import {
  resetSessionServiceForTesting,
  setSessionServiceForTesting,
  type AuthenticatedPrincipal,
  type SessionService,
} from '@/modules/auth';
import {
  ChatService,
  resetChatServiceForTesting,
  setChatServiceForTesting,
  type ChatRepository,
} from '@/modules/chat';
import type { NotificationService } from '@/modules/notifications';
import type { SocialRelationshipSnapshot } from '@/modules/social/social.policy';
import { proxy } from '@/proxy';

const TEST_CSRF = 'synthetic-csrf-token-for-m9-security-tests';

function getTestOrigin(): string {
  return getEnv().ALLOWED_ORIGINS[0] ?? 'http://localhost:3000';
}

function makeUserRow(overrides: Partial<UserRow> = {}): UserRow {
  const now = new Date('2026-11-23T12:00:00.000Z');
  return {
    id: '0195a000-0000-7000-8000-000000000001',
    publicId: '11111111-1111-4111-8111-111111111111',
    username: 'alice_m9',
    handle: 'alice_m9',
    handleNormalized: 'alice_m9',
    fullName: 'Alice M9',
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
    dateOfBirth: '1999-03-12',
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
    id: '0195a000-0000-7000-8000-000000000090',
    publicId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    userId: user.id,
    familyId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    refreshTokenHash: 'synthetic-hash',
    deviceInfo: 'Chrome on Windows',
    ipAddress: '127.0.0.1',
    lastUsedAt: now,
    expiresAt: new Date(now.getTime() + 86_400_000),
    revokedAt: null,
    revokeReason: null,
    createdAt: now,
  };
  return { user, session };
}

function createAuthHeaders(origin: string, accessToken: string, includeCsrf = true) {
  return {
    origin,
    'sec-fetch-site': 'same-origin',
    cookie: `tomato_at=${accessToken}; tomato_csrf=${TEST_CSRF}`,
    'Content-Type': 'application/json',
    ...(includeCsrf ? { [CSRF_HEADER_NAME]: TEST_CSRF } : {}),
  };
}

afterEach(() => {
  resetSessionServiceForTesting();
  resetChatServiceForTesting();
  clearMemoryKeystoreForTesting();
  vi.restoreAllMocks();
});

describe('Security M9: Ma trận BOLA Nhắn tin 1-1 E2EE, Tin nhắn đang chờ (3 tin, text-only, decline im lặng) & Không đẩy Ciphertext qua Ably', () => {
  const userA = makeUserRow({
    id: '0195a000-0000-7000-8000-000000000001',
    publicId: '11111111-1111-4111-8111-111111111111',
    handle: 'alice_sender',
    handleNormalized: 'alice_sender',
    fullName: 'Alice Sender',
  });
  const userB = makeUserRow({
    id: '0195a000-0000-7000-8000-000000000002',
    publicId: '22222222-2222-4222-8222-222222222222',
    handle: 'bob_recipient',
    handleNormalized: 'bob_recipient',
    fullName: 'Bob Recipient',
  });
  const userC = makeUserRow({
    id: '0195a000-0000-7000-8000-000000000003',
    publicId: '33333333-3333-4333-8333-333333333333',
    handle: 'charlie_blocked',
    handleNormalized: 'charlie_blocked',
    fullName: 'Charlie Blocked',
  });
  const userD = makeUserRow({
    id: '0195a000-0000-7000-8000-000000000004',
    publicId: '44444444-4444-4444-8444-444444444444',
    handle: 'david_outsider',
    handleNormalized: 'david_outsider',
    fullName: 'David Outsider',
  });

  function installSessionLookup(map: Record<string, AuthenticatedPrincipal>) {
    setSessionServiceForTesting({
      authenticateAccessToken: vi.fn(async (token?: string | null) => {
        if (token && map[token]) {
          return map[token];
        }
        const { AuthDomainError } = await import('@/modules/auth/auth.errors');
        throw new AuthDomainError({
          status: 401,
          code: 'UNAUTHORIZED',
          message: 'Phiên đăng nhập không hợp lệ.',
        });
      }),
    } as unknown as SessionService);
  }

  function createInMemoryChatEnvironment(options?: { readonly bobFollowsAlice?: boolean }) {
    const usersById = new Map<string, UserRow>([
      [userA.id, userA],
      [userB.id, userB],
      [userC.id, userC],
      [userD.id, userD],
    ]);
    const devicesByUser = new Map<string, UserE2eeDeviceRow[]>();
    const backupsByUser = new Map<string, UserE2eeKeyBackupRow>();
    const conversationsById = new Map<string, ConversationRow>();
    const participantsByConv = new Map<string, ConversationParticipantRow[]>();
    const messagesByConv = new Map<string, MessageRow[]>();
    let bobFollowsAlice = options?.bobFollowsAlice ?? false;

    const rateLimiter = {
      consume: vi.fn().mockResolvedValue({
        allowed: true,
        limit: 60,
        remaining: 59,
        resetAt: Date.now() + 60_000,
        retryAfterSeconds: 0,
      }),
    };

    const realtime = new InMemoryRealtimeAdapter({ isolated: true });
    const recordedNotifications: Array<{
      readonly recipientId: string;
      readonly actorId: string;
      readonly type: string;
      readonly entityPublicId?: string | null;
    }> = [];

    const mockNotificationService = {
      recordNotificationInTx: vi.fn(
        async (
          _tx: unknown,
          params: {
            readonly recipient: { readonly id: string; readonly publicId: string };
            readonly actor: { readonly id: string; readonly publicId: string };
            readonly type: string;
            readonly entityPublicId?: string | null;
          },
        ) => {
          recordedNotifications.push({
            recipientId: params.recipient.id,
            actorId: params.actor.id,
            type: params.type,
            entityPublicId: params.entityPublicId,
          });
          return {
            recipientPublicId: params.recipient.publicId,
            eventName: 'notification.created' as const,
            payload: {
              notification: {
                public_id: generatePublicId(),
                type: params.type,
                entityPublicId: params.entityPublicId ?? null,
              },
              unreadCount: recordedNotifications.length,
            },
          };
        },
      ),
      removeMessageRequestNotificationsInTx: vi.fn(
        async (
          _tx: unknown,
          params: {
            readonly recipientId: string;
            readonly recipientPublicId: string;
          },
        ) => ({
          recipientPublicId: params.recipientPublicId,
          eventName: 'notification.removed' as const,
          payload: {
            notificationPublicIds: ['removed-notif'],
            unreadCount: 0,
          },
        }),
      ),
      dispatchRealtimeEvents: vi.fn(
        async (
          events: ReadonlyArray<{
            readonly recipientPublicId: string;
            readonly eventName: 'notification.created' | 'notification.removed';
            readonly payload: Record<string, unknown>;
          } | null>,
        ) => {
          for (const ev of events) {
            if (ev) {
              await realtime.publishToUser(ev.recipientPublicId, ev.eventName, ev.payload);
            }
          }
        },
      ),
    } as unknown as NotificationService;

    const repo: Partial<ChatRepository> = {
      runInRlsTx: async <T>(
        _actorId: string,
        fn: (tx: DatabaseTransaction) => Promise<T>,
      ): Promise<T> => fn({} as DatabaseTransaction),
      findUserByPublicId: vi.fn(async (pid: string) => {
        for (const u of usersById.values()) {
          if (u.publicId === pid) return u;
        }
        return null;
      }),
      findUserById: vi.fn(async (uid: string) => usersById.get(uid) ?? null),
      lockUsersInCanonicalOrder: vi.fn(async (uids: readonly string[]) => {
        const m = new Map<string, UserRow>();
        for (const id of uids) {
          const u = usersById.get(id);
          if (u) m.set(id, u);
        }
        return m;
      }),
      getRelationshipSnapshot: vi.fn(
        async (actorId: string, targetId: string): Promise<SocialRelationshipSnapshot> => {
          const isBlocked =
            (actorId === userA.id && targetId === userC.id) ||
            (actorId === userC.id && targetId === userA.id);
          const targetFollows =
            actorId === userA.id && targetId === userB.id && bobFollowsAlice ? 'following' : 'none';
          const actorFollows =
            actorId === userB.id && targetId === userA.id && bobFollowsAlice ? 'following' : 'none';
          return {
            blockedByActor: isBlocked && actorId === userA.id,
            blockedByTarget: isBlocked && targetId === userA.id,
            actorFollowStatus: actorFollows,
            targetFollowStatus: targetFollows,
          };
        },
      ),
      listActiveDevicesForUser: vi.fn(async (uid: string) =>
        (devicesByUser.get(uid) ?? []).filter((d) => d.revokedAt === null),
      ),
      upsertUserE2eeDevice: vi.fn(async (params) => {
        const list = devicesByUser.get(params.userId) ?? [];
        let existing = list.find((d) => d.keyFingerprint === params.keyFingerprint);
        if (existing) {
          existing = {
            ...existing,
            deviceLabel: params.deviceLabel,
            identityPublicKeyJwk: params.identityPublicKeyJwk,
            signingPublicKeyJwk: params.signingPublicKeyJwk,
            isSyncKey: Boolean(params.isSyncKey) || existing.isSyncKey,
            revokedAt: null,
            lastSeenAt: params.now,
          };
          devicesByUser.set(
            params.userId,
            list.map((d) => (d.id === existing!.id ? existing! : d)),
          );
        } else {
          existing = {
            id: generateUuidV7(),
            publicId: generatePublicId(),
            userId: params.userId,
            sessionFamilyId: params.sessionFamilyId,
            deviceLabel: params.deviceLabel,
            identityPublicKeyJwk: params.identityPublicKeyJwk,
            signingPublicKeyJwk: params.signingPublicKeyJwk,
            keyFingerprint: params.keyFingerprint,
            isSyncKey: Boolean(params.isSyncKey),
            revokedAt: null,
            lastSeenAt: params.now,
            createdAt: params.now,
          };
          list.push(existing);
          devicesByUser.set(params.userId, list);
        }

        const active = (devicesByUser.get(params.userId) ?? []).filter((d) => d.revokedAt === null);
        const revokedDevicePublicIds: string[] = [];
        if (active.length > params.maxActiveDevices) {
          const oldest = active[0]!;
          oldest.revokedAt = params.now;
          revokedDevicePublicIds.push(oldest.publicId);
        }

        return { device: existing, revokedDevicePublicIds };
      }),
      findKeyBackupByUserId: vi.fn(async (uid: string) => backupsByUser.get(uid) ?? null),
      upsertKeyBackup: vi.fn(async (params) => {
        const row: UserE2eeKeyBackupRow = {
          userId: params.userId,
          encryptedKeyBlob: params.encryptedKeyBlob,
          kdfSalt: params.kdfSalt,
          kdfParams: params.kdfParams,
          iv: params.iv,
          keyFingerprint: params.keyFingerprint,
          version: params.version,
          updatedAt: params.now,
        };
        backupsByUser.set(params.userId, row);
        return row;
      }),
      insertOrLockDirectConversation: vi.fn(async (pairKey: string, now: Date) => {
        for (const c of conversationsById.values()) {
          if (c.directPairKey === pairKey) {
            return { conversation: c, isNewlyCreated: false };
          }
        }
        const conv: ConversationRow = {
          id: generateUuidV7(),
          publicId: generatePublicId(),
          type: 'direct',
          directPairKey: pairKey,
          lastSeq: 0,
          lastMessageAt: null,
          createdAt: now,
        };
        conversationsById.set(conv.id, conv);
        return { conversation: conv, isNewlyCreated: true };
      }),
      findConversationByPublicId: vi.fn(async (pid: string) => {
        for (const c of conversationsById.values()) {
          if (c.publicId === pid) return c;
        }
        return null;
      }),
      lockConversationByPublicId: vi.fn(async (pid: string) => {
        for (const c of conversationsById.values()) {
          if (c.publicId === pid) return c;
        }
        return null;
      }),
      listConversationParticipants: vi.fn(async (cid: string) => participantsByConv.get(cid) ?? []),
      lockConversationParticipants: vi.fn(async (cid: string) => participantsByConv.get(cid) ?? []),
      insertConversationParticipants: vi.fn(
        async (
          rows: readonly {
            readonly conversationId: string;
            readonly userId: string;
            readonly inboxState: ConversationInboxState;
            readonly pendingMessagesSent: number;
            readonly joinedAt: Date;
          }[],
        ) => {
          const created: ConversationParticipantRow[] = rows.map((r) => ({
            conversationId: r.conversationId,
            userId: r.userId,
            inboxState: r.inboxState,
            pendingMessagesSent: r.pendingMessagesSent,
            lastReadSeq: 0,
            clearedBeforeSeq: 0,
            hiddenAt: null,
            pinnedAt: null,
            mutedAt: null,
            joinedAt: r.joinedAt,
          }));
          if (rows[0]) {
            participantsByConv.set(rows[0].conversationId, created);
          }
          return created;
        },
      ),
      updateParticipantState: vi.fn(async (cid, uid, patch) => {
        const list = participantsByConv.get(cid) ?? [];
        let updated: ConversationParticipantRow | null = null;
        const nextList: ConversationParticipantRow[] = list.map((p) => {
          if (p.userId === uid) {
            const merged: ConversationParticipantRow = { ...p, ...patch };
            updated = merged;
            return merged;
          }
          return p;
        });
        participantsByConv.set(cid, nextList);
        return updated;
      }),
      resetAllParticipantsPendingCount: vi.fn(async (cid) => {
        const list = participantsByConv.get(cid) ?? [];
        participantsByConv.set(
          cid,
          list.map((p) => ({ ...p, pendingMessagesSent: 0 })),
        );
      }),
      advanceParticipantLastReadSeq: vi.fn(async (params) => {
        const list = participantsByConv.get(params.conversationId) ?? [];
        const safeClamped = Math.max(0, Math.min(params.targetSeq, params.conversationLastSeq));
        let updated: ConversationParticipantRow | null = null;
        const nextList = list.map((p) => {
          if (p.userId === params.userId) {
            const merged: ConversationParticipantRow = {
              ...p,
              lastReadSeq: Math.max(Number(p.lastReadSeq), safeClamped),
            };
            updated = merged;
            return merged;
          }
          return p;
        });
        participantsByConv.set(params.conversationId, nextList);
        return updated;
      }),
      countUnreadPrimaryConversationsForUser: vi.fn(async (uid: string) => {
        let count = 0;
        for (const [cid, parts] of participantsByConv.entries()) {
          const conv = conversationsById.get(cid);
          const myPart = parts.find((p) => p.userId === uid);
          const peerPart = parts.find((p) => p.userId !== uid);
          if (
            !conv ||
            conv.lastSeq <= 0 ||
            !myPart ||
            !peerPart ||
            myPart.inboxState !== 'primary' ||
            myPart.hiddenAt !== null
          ) {
            continue;
          }
          const isBlocked =
            (uid === userA.id && peerPart.userId === userC.id) ||
            (uid === userC.id && peerPart.userId === userA.id);
          if (isBlocked) {
            continue;
          }
          const msgs = messagesByConv.get(cid) ?? [];
          let maxOwnSentSeq = 0;
          for (const m of msgs) {
            if (m.senderId === uid && m.seq > maxOwnSentSeq) {
              maxOwnSentSeq = m.seq;
            }
          }
          const effectiveReadFloor = Math.max(
            Number(myPart.lastReadSeq),
            Number(myPart.clearedBeforeSeq),
            maxOwnSentSeq,
          );
          const hasUnreadFromPeer = msgs.some(
            (m) => m.senderId !== uid && m.seq > effectiveReadFloor,
          );
          if (hasUnreadFromPeer) {
            count += 1;
          }
        }
        return count;
      }),
      countPendingConversationsForUser: vi.fn(async (uid: string) => {
        let count = 0;
        for (const [cid, parts] of participantsByConv.entries()) {
          const conv = conversationsById.get(cid);
          const myPart = parts.find((p) => p.userId === uid);
          if (
            conv &&
            conv.lastSeq > 0 &&
            myPart &&
            myPart.inboxState === 'pending' &&
            myPart.hiddenAt === null
          ) {
            count += 1;
          }
        }
        return count;
      }),
      listConversationsForUser: vi.fn(async (params) => {
        const out = [];
        for (const [cid, parts] of participantsByConv.entries()) {
          const conv = conversationsById.get(cid)!;
          const actorParticipant = parts.find((p) => p.userId === params.userId);
          const peerParticipant = parts.find((p) => p.userId !== params.userId);
          if (
            !actorParticipant ||
            !peerParticipant ||
            actorParticipant.inboxState !== params.tab ||
            actorParticipant.hiddenAt !== null
          ) {
            continue;
          }
          if (conv.lastSeq === 0) {
            continue;
          }
          const peerUser = usersById.get(peerParticipant.userId)!;
          const msgs = messagesByConv.get(cid) ?? [];
          const lastMsg = msgs[msgs.length - 1] ?? null;
          out.push({
            conversation: conv,
            actorParticipant,
            peerParticipant,
            peerUser,
            lastMessage: lastMsg
              ? {
                  row: lastMsg,
                  senderPublicId: usersById.get(lastMsg.senderId)!.publicId,
                }
              : null,
          });
        }
        return out;
      }),
      findMessageByClientMsgId: vi.fn(async (cid, sid, clientMsgId) => {
        const list = messagesByConv.get(cid) ?? [];
        return list.find((m) => m.senderId === sid && m.clientMsgId === clientMsgId) ?? null;
      }),
      insertMessageAndIncrementSeq: vi.fn(async (params) => {
        const conv = conversationsById.get(params.conversationId)!;
        conversationsById.set(params.conversationId, {
          ...conv,
          lastSeq: params.nextSeq,
          lastMessageAt: params.now,
        });
        const msg: MessageRow = {
          id: generateUuidV7(),
          publicId: generatePublicId(),
          conversationId: params.conversationId,
          senderId: params.senderId,
          seq: params.nextSeq,
          clientMsgId: params.clientMsgId,
          messageType: params.messageType,
          ciphertext: params.ciphertext,
          cryptoHeader: params.cryptoHeader,
          callEventMeta: null,
          attachmentStorageKey: null,
          replyToMessageId: params.replyToMessageId ?? null,
          isForwarded: params.isForwarded === true,
          editCount: 0,
          editedAt: null,
          recalledAt: null,
          createdAt: params.now,
        };
        const list = messagesByConv.get(params.conversationId) ?? [];
        list.push(msg);
        messagesByConv.set(params.conversationId, list);
        return msg;
      }),
      listMessagesForConversation: vi.fn(async (params) => {
        const minSeq = Math.max(params.clearedBeforeSeq, params.afterSeq ?? 0);
        const list = (messagesByConv.get(params.conversationId) ?? []).filter(
          (m) => m.seq > minSeq && (params.cursorSeq === undefined || m.seq < params.cursorSeq),
        );
        const isForward = params.afterSeq !== undefined && params.cursorSeq === undefined;
        const sorted = isForward
          ? [...list].sort((a, b) => a.seq - b.seq)
          : [...list].sort((a, b) => b.seq - a.seq);
        return sorted.slice(0, params.limit + 1).map((row) => ({
          row,
          senderPublicId: usersById.get(row.senderId)!.publicId,
        }));
      }),
    };

    const service = new ChatService({
      repository: repo as ChatRepository,
      rateLimiter,
      realtimeProvider: realtime,
      notificationService: mockNotificationService,
    });
    setChatServiceForTesting(service);

    return {
      rateLimiter,
      realtime,
      recordedNotifications,
      setBobFollowsAlice: (val: boolean) => {
        bobFollowsAlice = val;
      },
      setUserShowReadReceipts: (uid: string, enabled: boolean) => {
        const u = usersById.get(uid);
        if (u) {
          usersById.set(uid, { ...u, showReadReceipts: enabled });
        }
      },
      forceSetParticipantLastReadSeq: (convPublicId: string, uid: string, seq: number) => {
        for (const [cid, conv] of conversationsById.entries()) {
          if (conv.publicId === convPublicId) {
            const list = participantsByConv.get(cid) ?? [];
            participantsByConv.set(
              cid,
              list.map((p) => (p.userId === uid ? { ...p, lastReadSeq: seq } : p)),
            );
          }
        }
      },
      getParticipantState: (
        convPublicId: string,
        userId: string,
      ): ConversationInboxState | null => {
        for (const [cid, conv] of conversationsById.entries()) {
          if (conv.publicId === convPublicId) {
            return (
              participantsByConv.get(cid)?.find((p) => p.userId === userId)?.inboxState ?? null
            );
          }
        }
        return null;
      },
    };
  }

  it('từ chối ẩn danh (Anon -> 401) + Cache-Control: no-store trên toàn bộ 10 endpoint M9 và proxy()', async () => {
    const origin = getTestOrigin();
    const convId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const validCsrfNoAuth = {
      origin,
      'sec-fetch-site': 'same-origin',
      cookie: `tomato_csrf=${TEST_CSRF}`,
      [CSRF_HEADER_NAME]: TEST_CSRF,
      'Content-Type': 'application/json',
    };

    const responses = await Promise.all([
      e2eeDevicesPost(
        new Request(`${origin}/api/v1/e2ee/devices`, {
          method: 'POST',
          headers: validCsrfNoAuth,
          body: '{}',
        }),
      ),
      e2eeUserKeysGet(new Request(`${origin}/api/v1/e2ee/users/${userB.publicId}/keys`), {
        params: Promise.resolve({ userPublicId: userB.publicId }),
      }),
      e2eeBackupGet(new Request(`${origin}/api/v1/e2ee/backup`)),
      e2eeBackupPut(
        new Request(`${origin}/api/v1/e2ee/backup`, {
          method: 'PUT',
          headers: validCsrfNoAuth,
          body: '{}',
        }),
      ),
      conversationsListGet(new Request(`${origin}/api/v1/conversations`)),
      directConversationPost(
        new Request(`${origin}/api/v1/conversations/direct`, {
          method: 'POST',
          headers: validCsrfNoAuth,
          body: JSON.stringify({ recipientPublicId: userB.publicId }),
        }),
      ),
      conversationDetailGet(new Request(`${origin}/api/v1/conversations/${convId}`), {
        params: Promise.resolve({ conversationPublicId: convId }),
      }),
      acceptConversationPost(
        new Request(`${origin}/api/v1/conversations/${convId}/accept`, {
          method: 'POST',
          headers: validCsrfNoAuth,
        }),
        { params: Promise.resolve({ conversationPublicId: convId }) },
      ),
      declineConversationPost(
        new Request(`${origin}/api/v1/conversations/${convId}/decline`, {
          method: 'POST',
          headers: validCsrfNoAuth,
        }),
        { params: Promise.resolve({ conversationPublicId: convId }) },
      ),
      messagesGet(new Request(`${origin}/api/v1/conversations/${convId}/messages`), {
        params: Promise.resolve({ conversationPublicId: convId }),
      }),
      messagesPost(
        new Request(`${origin}/api/v1/conversations/${convId}/messages`, {
          method: 'POST',
          headers: validCsrfNoAuth,
          body: '{}',
        }),
        { params: Promise.resolve({ conversationPublicId: convId }) },
      ),
      readConversationPost(
        new Request(`${origin}/api/v1/conversations/${convId}/read`, {
          method: 'POST',
          headers: validCsrfNoAuth,
          body: '{}',
        }),
        { params: Promise.resolve({ conversationPublicId: convId }) },
      ),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(res.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
    }

    for (const path of ['/api/v1/e2ee/devices', '/api/v1/conversations', '/messages']) {
      const proxyRes = proxy(new NextRequest(`http://localhost:3000${path}`));
      expect(proxyRes.headers.get('Cache-Control')).toBe(AUTH_CACHE_CONTROL_HEADER);
    }
  });

  it('cưỡng chế CSRF 3 lớp (403) trên mọi endpoint ghi của M9', async () => {
    const origin = getTestOrigin();
    const convId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const noCsrfHeaders = createAuthHeaders(origin, 'tok-a', false);

    const responses = await Promise.all([
      e2eeDevicesPost(
        new Request(`${origin}/api/v1/e2ee/devices`, {
          method: 'POST',
          headers: noCsrfHeaders,
          body: '{}',
        }),
      ),
      e2eeBackupPut(
        new Request(`${origin}/api/v1/e2ee/backup`, {
          method: 'PUT',
          headers: noCsrfHeaders,
          body: '{}',
        }),
      ),
      directConversationPost(
        new Request(`${origin}/api/v1/conversations/direct`, {
          method: 'POST',
          headers: noCsrfHeaders,
          body: JSON.stringify({ recipientPublicId: userB.publicId }),
        }),
      ),
      acceptConversationPost(
        new Request(`${origin}/api/v1/conversations/${convId}/accept`, {
          method: 'POST',
          headers: noCsrfHeaders,
        }),
        { params: Promise.resolve({ conversationPublicId: convId }) },
      ),
      declineConversationPost(
        new Request(`${origin}/api/v1/conversations/${convId}/decline`, {
          method: 'POST',
          headers: noCsrfHeaders,
        }),
        { params: Promise.resolve({ conversationPublicId: convId }) },
      ),
      messagesPost(
        new Request(`${origin}/api/v1/conversations/${convId}/messages`, {
          method: 'POST',
          headers: noCsrfHeaders,
          body: '{}',
        }),
        { params: Promise.resolve({ conversationPublicId: convId }) },
      ),
      readConversationPost(
        new Request(`${origin}/api/v1/conversations/${convId}/read`, {
          method: 'POST',
          headers: noCsrfHeaders,
          body: '{}',
        }),
        { params: Promise.resolve({ conversationPublicId: convId }) },
      ),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(403);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
        'CSRF_VALIDATION_FAILED',
      );
    }
  });

  it('kiểm soát Tin nhắn đang chờ: tối đa 3 tin text, chặn ảnh/voice, idempotent client_msg_id, im lặng tuyệt đối sau khi decline & không đẩy ciphertext qua Ably', async () => {
    const origin = getTestOrigin();
    installSessionLookup({
      'tok-a': makePrincipal(userA),
      'tok-b': makePrincipal(userB),
      'tok-c': makePrincipal(userC),
      'tok-d': makePrincipal(userD),
    });

    const env = createInMemoryChatEnvironment({ bobFollowsAlice: false });

    const aliceDevice = await getOrCreatePrimaryDeviceKeyMaterial(userA.publicId);
    const bobDevice = await getOrCreatePrimaryDeviceKeyMaterial(userB.publicId);

    // 1. Register device keys for Alice and Bob.
    const regAlice = await e2eeDevicesPost(
      new Request(`${origin}/api/v1/e2ee/devices`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-a'),
        body: JSON.stringify({
          identityPublicKeyJwk: aliceDevice.identityPublicKeyJwk,
          signingPublicKeyJwk: aliceDevice.signingPublicKeyJwk,
          keyFingerprint: aliceDevice.keyFingerprint,
        }),
      }),
    );
    expect(regAlice.status).toBe(200);

    const regBob = await e2eeDevicesPost(
      new Request(`${origin}/api/v1/e2ee/devices`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-b'),
        body: JSON.stringify({
          identityPublicKeyJwk: bobDevice.identityPublicKeyJwk,
          signingPublicKeyJwk: bobDevice.signingPublicKeyJwk,
          keyFingerprint: bobDevice.keyFingerprint,
        }),
      }),
    );
    expect(regBob.status).toBe(200);

    // 2. Alice starts a conversation with Bob (Bob does not follow Alice -> Bob's folder is `pending`).
    const createConvRes = await directConversationPost(
      new Request(`${origin}/api/v1/conversations/direct`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-a'),
        body: JSON.stringify({ recipientPublicId: userB.publicId }),
      }),
    );
    expect(createConvRes.status).toBe(201);
    const createConvBody = (await createConvRes.json()) as {
      conversation: { public_id: string; isAwaitingPeerAcceptance: boolean };
    };
    const convPublicId = createConvBody.conversation.public_id;
    expect(createConvBody.conversation.isAwaitingPeerAcceptance).toBe(true);
    expect(env.getParticipantState(convPublicId, userB.id)).toBe('pending');

    async function buildEncryptedPayload(clientMsgId: string, text: string, messageType = 'text') {
      const envelope = await encryptDirectMessage({
        conversationPublicId: convPublicId,
        senderPublicId: userA.publicId,
        clientMsgId,
        plaintext: text,
        senderDevice: aliceDevice,
        recipientDevices: [
          {
            devicePublicId: bobDevice.devicePublicId,
            keyFingerprint: bobDevice.keyFingerprint,
            identityPublicKeyJwk: bobDevice.identityPublicKeyJwk,
            signingPublicKeyJwk: bobDevice.signingPublicKeyJwk,
          },
        ],
      });
      return {
        clientMsgId,
        messageType,
        ciphertext: envelope.ciphertext,
        cryptoHeader: envelope.cryptoHeader,
      };
    }

    // 3. Attempting to send an image or voice message while `pending` is blocked with 403 CHAT_PENDING_TEXT_ONLY.
    const imageInPendingRes = await messagesPost(
      new Request(`${origin}/api/v1/conversations/${convPublicId}/messages`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-a'),
        body: JSON.stringify(await buildEncryptedPayload('msg_img_blocked', 'Ảnh', 'image')),
      }),
      { params: Promise.resolve({ conversationPublicId: convPublicId }) },
    );
    expect(imageInPendingRes.status).toBe(403);
    expect(((await imageInPendingRes.json()) as { error: { code: string } }).error.code).toBe(
      'CHAT_PENDING_TEXT_ONLY',
    );

    // 4. Alice sends her 1st text message -> succeeds (201) and emits a message_request notification.
    env.realtime.clearPublishedEvents();
    const msg1Payload = await buildEncryptedPayload('msg_pending_001', 'Xin chào Bob 1');
    const msg1Res = await messagesPost(
      new Request(`${origin}/api/v1/conversations/${convPublicId}/messages`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-a'),
        body: JSON.stringify(msg1Payload),
      }),
      { params: Promise.resolve({ conversationPublicId: convPublicId }) },
    );
    expect(msg1Res.status).toBe(201);

    // Verify that the Ably `chat.message.created` event NEVER contains ciphertext or cryptoHeader.
    const publishedAfterMsg1 = env.realtime
      .getPublishedEvents()
      .filter((e) => e.event === 'chat.message.created');
    expect(publishedAfterMsg1.length).toBeGreaterThanOrEqual(1);
    for (const ev of publishedAfterMsg1) {
      expect(ev.data).toHaveProperty('conversationPublicId', convPublicId);
      expect(ev.data).toHaveProperty('seq', 1);
      expect(ev.data).not.toHaveProperty('ciphertext');
      expect(ev.data).not.toHaveProperty('cryptoHeader');
      expect(JSON.stringify(ev.data)).not.toContain(msg1Payload.ciphertext);
    }

    // Re-sending with the same `clientMsgId` (idempotent retry) returns 200 with seq still 1 and does not consume a 2nd message slot.
    const msg1RetryRes = await messagesPost(
      new Request(`${origin}/api/v1/conversations/${convPublicId}/messages`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-a'),
        body: JSON.stringify(msg1Payload),
      }),
      { params: Promise.resolve({ conversationPublicId: convPublicId }) },
    );
    expect(msg1RetryRes.status).toBe(200);
    const msg1RetryBody = (await msg1RetryRes.json()) as {
      deduplicated: boolean;
      message: { seq: number };
      conversation: { myState: { pendingMessagesSent: number } };
    };
    expect(msg1RetryBody.deduplicated).toBe(true);
    expect(msg1RetryBody.message.seq).toBe(1);
    expect(msg1RetryBody.conversation.myState.pendingMessagesSent).toBe(1);

    // 5. Bob declines (`decline`) after the 1st message -> Bob's inbox moves to `declined` silently (Alice is not notified).
    env.realtime.clearPublishedEvents();
    const declineRes = await declineConversationPost(
      new Request(`${origin}/api/v1/conversations/${convPublicId}/decline`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-b'),
      }),
      { params: Promise.resolve({ conversationPublicId: convPublicId }) },
    );
    expect(declineRes.status).toBe(200);
    expect(env.getParticipantState(convPublicId, userB.id)).toBe('declined');
    expect(
      env.realtime.getPublishedEvents().some((e) => e.channel === `user:${userA.publicId}`),
    ).toBe(false);

    // 6. After Bob declines, Alice sends her 2nd and 3rd messages:
    //    - The conversation does NOT reappear in Bob's Pending Requests tab (stays `declined`).
    //    - No `message_request` notification or realtime event is sent to Bob.
    const notifCountBeforeMsg2 = env.recordedNotifications.length;
    env.realtime.clearPublishedEvents();

    const msg2Res = await messagesPost(
      new Request(`${origin}/api/v1/conversations/${convPublicId}/messages`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-a'),
        body: JSON.stringify(await buildEncryptedPayload('msg_pending_002', 'Xin chào Bob 2')),
      }),
      { params: Promise.resolve({ conversationPublicId: convPublicId }) },
    );
    expect(msg2Res.status).toBe(201);

    const msg3Res = await messagesPost(
      new Request(`${origin}/api/v1/conversations/${convPublicId}/messages`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-a'),
        body: JSON.stringify(await buildEncryptedPayload('msg_pending_003', 'Xin chào Bob 3')),
      }),
      { params: Promise.resolve({ conversationPublicId: convPublicId }) },
    );
    expect(msg3Res.status).toBe(201);

    expect(env.getParticipantState(convPublicId, userB.id)).toBe('declined');
    expect(env.recordedNotifications).toHaveLength(notifCountBeforeMsg2);
    expect(
      env.realtime.getPublishedEvents().some((e) => e.channel === `user:${userB.publicId}`),
    ).toBe(false);

    const bobPendingListRes = await conversationsListGet(
      new Request(`${origin}/api/v1/conversations?tab=pending`, {
        headers: { cookie: 'tomato_at=tok-b' },
      }),
    );
    const bobPendingList = (await bobPendingListRes.json()) as { items: unknown[] };
    expect(bobPendingList.items).toHaveLength(0);

    // 7. Alice's 4th message is blocked with 403 CHAT_PENDING_LIMIT_REACHED.
    const msg4Res = await messagesPost(
      new Request(`${origin}/api/v1/conversations/${convPublicId}/messages`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-a'),
        body: JSON.stringify(await buildEncryptedPayload('msg_pending_004', 'Tin thứ 4')),
      }),
      { params: Promise.resolve({ conversationPublicId: convPublicId }) },
    );
    expect(msg4Res.status).toBe(403);
    expect(((await msg4Res.json()) as { error: { code: string } }).error.code).toBe(
      'CHAT_PENDING_LIMIT_REACHED',
    );

    // 8. Once Bob accepts (`accept`), the conversation moves to `primary` and lifts the 3-message limit.
    const acceptRes = await acceptConversationPost(
      new Request(`${origin}/api/v1/conversations/${convPublicId}/accept`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-b'),
      }),
      { params: Promise.resolve({ conversationPublicId: convPublicId }) },
    );
    expect(acceptRes.status).toBe(200);
    expect(env.getParticipantState(convPublicId, userB.id)).toBe('primary');

    const msg4AfterAcceptRes = await messagesPost(
      new Request(`${origin}/api/v1/conversations/${convPublicId}/messages`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-a'),
        body: JSON.stringify(await buildEncryptedPayload('msg_after_accept_4', 'Tin thứ 4 hợp lệ')),
      }),
      { params: Promise.resolve({ conversationPublicId: convPublicId }) },
    );
    expect(msg4AfterAcceptRes.status).toBe(201);

    // Delta-sync via `GET /api/v1/conversations/:id/messages?afterSeq=3` returns only message seq=4.
    const deltaRes = await messagesGet(
      new Request(`${origin}/api/v1/conversations/${convPublicId}/messages?afterSeq=3`, {
        headers: { cookie: 'tomato_at=tok-b' },
      }),
      { params: Promise.resolve({ conversationPublicId: convPublicId }) },
    );
    expect(deltaRes.status).toBe(200);
    const deltaBody = (await deltaRes.json()) as {
      items: Array<{ seq: number; clientMsgId: string }>;
    };
    expect(deltaBody.items).toHaveLength(1);
    expect(deltaBody.items[0]?.seq).toBe(4);
    expect(deltaBody.items[0]?.clientMsgId).toBe('msg_after_accept_4');
  });

  it('Ma trận BOLA 5 nhân vật: chặn User C (Blocked -> 404), chặn User D (Outsider -> 404), validate iterations >= 600000 & giới hạn 10 thiết bị', async () => {
    const origin = getTestOrigin();
    installSessionLookup({
      'tok-a': makePrincipal(userA),
      'tok-b': makePrincipal(userB),
      'tok-c': makePrincipal(userC),
      'tok-d': makePrincipal(userD),
    });

    createInMemoryChatEnvironment({ bobFollowsAlice: true });

    // Alice starts a conversation with Bob (Bob already follows Alice -> goes directly to `primary`).
    const createRes = await directConversationPost(
      new Request(`${origin}/api/v1/conversations/direct`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-a'),
        body: JSON.stringify({ recipientPublicId: userB.publicId }),
      }),
    );
    expect(createRes.status).toBe(201);
    const convPublicId = ((await createRes.json()) as { conversation: { public_id: string } })
      .conversation.public_id;

    // 1. User C (blocked by Alice) tries to fetch Alice's E2EE keys or start a conversation with Alice -> uniform 404.
    const blockedKeysRes = await e2eeUserKeysGet(
      new Request(`${origin}/api/v1/e2ee/users/${userA.publicId}/keys`, {
        headers: { cookie: 'tomato_at=tok-c' },
      }),
      { params: Promise.resolve({ userPublicId: userA.publicId }) },
    );
    expect(blockedKeysRes.status).toBe(404);

    const blockedConvRes = await directConversationPost(
      new Request(`${origin}/api/v1/conversations/direct`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-c'),
        body: JSON.stringify({ recipientPublicId: userA.publicId }),
      }),
    );
    expect(blockedConvRes.status).toBe(404);

    // 2. User D (non-participant) attempts to inspect, read, send messages, or accept/decline conversation A-B -> uniform 404.
    const outsiderChecks = await Promise.all([
      conversationDetailGet(
        new Request(`${origin}/api/v1/conversations/${convPublicId}`, {
          headers: { cookie: 'tomato_at=tok-d' },
        }),
        { params: Promise.resolve({ conversationPublicId: convPublicId }) },
      ),
      messagesGet(
        new Request(`${origin}/api/v1/conversations/${convPublicId}/messages`, {
          headers: { cookie: 'tomato_at=tok-d' },
        }),
        { params: Promise.resolve({ conversationPublicId: convPublicId }) },
      ),
      acceptConversationPost(
        new Request(`${origin}/api/v1/conversations/${convPublicId}/accept`, {
          method: 'POST',
          headers: createAuthHeaders(origin, 'tok-d'),
        }),
        { params: Promise.resolve({ conversationPublicId: convPublicId }) },
      ),
      declineConversationPost(
        new Request(`${origin}/api/v1/conversations/${convPublicId}/decline`, {
          method: 'POST',
          headers: createAuthHeaders(origin, 'tok-d'),
        }),
        { params: Promise.resolve({ conversationPublicId: convPublicId }) },
      ),
    ]);

    for (const res of outsiderChecks) {
      expect(res.status).toBe(404);
    }

    // 3. Validate PUT /api/v1/e2ee/backup: reject iterations < 600,000 or unknown extra fields (.strict()).
    const weakBackupRes = await e2eeBackupPut(
      new Request(`${origin}/api/v1/e2ee/backup`, {
        method: 'PUT',
        headers: createAuthHeaders(origin, 'tok-a'),
        body: JSON.stringify({
          encryptedKeyBlob: 'a'.repeat(64),
          kdfSalt: 'b'.repeat(24),
          kdfParams: { alg: 'PBKDF2-SHA256', iterations: 100_000 },
          iv: 'c'.repeat(16),
          keyFingerprint: '0'.repeat(64),
          version: 1,
        }),
      }),
    );
    expect(weakBackupRes.status).toBe(400);

    // 4. Enforce max 10 active E2EE devices per user: registering 12 devices keeps at most 10 active.
    for (let i = 0; i < 12; i += 1) {
      clearMemoryKeystoreForTesting();
      const mat = await getOrCreatePrimaryDeviceKeyMaterial(userA.publicId);
      const regRes = await e2eeDevicesPost(
        new Request(`${origin}/api/v1/e2ee/devices`, {
          method: 'POST',
          headers: createAuthHeaders(origin, 'tok-a'),
          body: JSON.stringify({
            identityPublicKeyJwk: mat.identityPublicKeyJwk,
            signingPublicKeyJwk: mat.signingPublicKeyJwk,
            keyFingerprint: mat.keyFingerprint,
            deviceLabel: `Device #${i + 1}`,
          }),
        }),
      );
      expect(regRes.status).toBe(200);
    }

    const keysBundleRes = await e2eeUserKeysGet(
      new Request(`${origin}/api/v1/e2ee/users/${userA.publicId}/keys`, {
        headers: { cookie: 'tomato_at=tok-a' },
      }),
      { params: Promise.resolve({ userPublicId: userA.publicId }) },
    );
    expect(keysBundleRes.status).toBe(200);
    const keysBundleText = await keysBundleRes.text();
    expect(keysBundleText).not.toContain(userA.id);
    const keysBundle = JSON.parse(keysBundleText) as { devices: unknown[] };
    expect(keysBundle.devices).toHaveLength(10);

    // 5. Verify rate limits (429) on PUT /api/v1/e2ee/backup and the 5-new-strangers/day quota.
    const envForRl = createInMemoryChatEnvironment({ bobFollowsAlice: false });
    envForRl.rateLimiter.consume.mockResolvedValueOnce({
      allowed: false,
      limit: 5,
      remaining: 0,
      resetAt: Date.now() + 60_000,
      retryAfterSeconds: 60,
    });
    const backupRlRes = await e2eeBackupPut(
      new Request(`${origin}/api/v1/e2ee/backup`, {
        method: 'PUT',
        headers: createAuthHeaders(origin, 'tok-a'),
        body: JSON.stringify({
          encryptedKeyBlob: 'a'.repeat(64),
          kdfSalt: 'b'.repeat(24),
          kdfParams: { alg: 'PBKDF2-SHA256', iterations: 600_000 },
          iv: 'c'.repeat(16),
          keyFingerprint: '0'.repeat(64),
          version: 1,
        }),
      }),
    );
    expect(backupRlRes.status).toBe(429);
    expect(backupRlRes.headers.get('Retry-After')).toBe('60');

    // First limiter (createConversationByUser) passes; second limiter (newPendingConversationDailyByUser = 5 strangers/day) blocks with 429.
    envForRl.rateLimiter.consume
      .mockResolvedValueOnce({
        allowed: true,
        limit: 30,
        remaining: 29,
        resetAt: Date.now() + 60_000,
        retryAfterSeconds: 0,
      })
      .mockResolvedValueOnce({
        allowed: false,
        limit: 5,
        remaining: 0,
        resetAt: Date.now() + 3600_000,
        retryAfterSeconds: 3600,
      });

    const sixthStrangerRes = await directConversationPost(
      new Request(`${origin}/api/v1/conversations/direct`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-a'),
        body: JSON.stringify({ recipientPublicId: userB.publicId }),
      }),
    );
    expect(sixthStrangerRes.status).toBe(429);
  });

  it('kiểm chứng unreadConversationsCount (1 người gửi 5 tin = 1; 2 người = 2; bỏ qua pending & M9 cũ đã trả lời), Ma trận Đã xem Đối xứng & Phân trang beforeSeq/afterSeq', async () => {
    const origin = getTestOrigin();
    let currentUserA = makeUserRow({
      id: userA.id,
      publicId: userA.publicId,
      handle: userA.handle,
      handleNormalized: userA.handleNormalized,
      fullName: userA.fullName,
      showReadReceipts: true,
    });
    let currentUserB = makeUserRow({
      id: userB.id,
      publicId: userB.publicId,
      handle: userB.handle,
      handleNormalized: userB.handleNormalized,
      fullName: userB.fullName,
      showReadReceipts: true,
    });

    setSessionServiceForTesting({
      authenticateAccessToken: vi.fn(async (token?: string | null) => {
        if (token === 'tok-a') return makePrincipal(currentUserA);
        if (token === 'tok-b') return makePrincipal(currentUserB);
        if (token === 'tok-c') return makePrincipal(userC);
        if (token === 'tok-d') return makePrincipal(userD);
        const { AuthDomainError } = await import('@/modules/auth/auth.errors');
        throw new AuthDomainError({
          status: 401,
          code: 'UNAUTHORIZED',
          message: 'Phiên đăng nhập không hợp lệ.',
        });
      }),
    } as unknown as SessionService);

    const env = createInMemoryChatEnvironment({ bobFollowsAlice: true });

    const aliceDevice = await getOrCreatePrimaryDeviceKeyMaterial(userA.publicId);
    const bobDevice = await getOrCreatePrimaryDeviceKeyMaterial(userB.publicId);
    const davidDevice = await getOrCreatePrimaryDeviceKeyMaterial(userD.publicId);

    async function sendDummyMessage(
      senderToken: string,
      senderPublicId: string,
      senderDevice: typeof aliceDevice,
      recipientDevice: typeof bobDevice,
      convId: string,
      clientMsgId: string,
      text: string,
    ) {
      const envelope = await encryptDirectMessage({
        conversationPublicId: convId,
        senderPublicId,
        clientMsgId,
        plaintext: text,
        senderDevice,
        recipientDevices: [
          {
            devicePublicId: recipientDevice.devicePublicId,
            keyFingerprint: recipientDevice.keyFingerprint,
            identityPublicKeyJwk: recipientDevice.identityPublicKeyJwk,
            signingPublicKeyJwk: recipientDevice.signingPublicKeyJwk,
          },
        ],
      });
      return messagesPost(
        new Request(`${origin}/api/v1/conversations/${convId}/messages`, {
          method: 'POST',
          headers: createAuthHeaders(origin, senderToken),
          body: JSON.stringify({
            clientMsgId,
            messageType: 'text',
            ciphertext: envelope.ciphertext,
            cryptoHeader: envelope.cryptoHeader,
          }),
        }),
        { params: Promise.resolve({ conversationPublicId: convId }) },
      );
    }

    // 1. Alice starts a conversation with Bob (Bob follows Alice -> both participants are in `primary`).
    const convABRes = await directConversationPost(
      new Request(`${origin}/api/v1/conversations/direct`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-a'),
        body: JSON.stringify({ recipientPublicId: userB.publicId }),
      }),
    );
    expect(convABRes.status).toBe(201);
    const convABId = ((await convABRes.json()) as { conversation: { public_id: string } })
      .conversation.public_id;

    // 2. Alice sends 5 consecutive messages to Bob -> Bob has not read them -> Bob's unreadConversationsCount is 1 (not 5).
    for (let i = 1; i <= 5; i += 1) {
      const res = await sendDummyMessage(
        'tok-a',
        userA.publicId,
        aliceDevice,
        bobDevice,
        convABId,
        `ab_msg_${i}`,
        `Tin nhắn thứ ${i}`,
      );
      expect(res.status).toBe(201);
    }

    const bobList1Res = await conversationsListGet(
      new Request(`${origin}/api/v1/conversations?tab=primary`, {
        headers: { cookie: 'tomato_at=tok-b' },
      }),
    );
    const bobList1 = (await bobList1Res.json()) as {
      unreadConversationsCount: number;
      items: Array<{ public_id: string; lastSeq: number; myState: { lastReadSeq: number } }>;
    };
    expect(bobList1.unreadConversationsCount).toBe(1);

    // 3. David (User D, a stranger not followed by Bob) messages Bob -> lands in Bob's `pending` folder ->
    //    NOT counted toward the `primary` inbox unreadConversationsCount.
    const convDBRes = await directConversationPost(
      new Request(`${origin}/api/v1/conversations/direct`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-d'),
        body: JSON.stringify({ recipientPublicId: userB.publicId }),
      }),
    );
    const convDBId = ((await convDBRes.json()) as { conversation: { public_id: string } })
      .conversation.public_id;

    await sendDummyMessage(
      'tok-d',
      userD.publicId,
      davidDevice,
      bobDevice,
      convDBId,
      'db_pending_1',
      'Tin nhắn chờ từ David',
    );

    const bobListAfterPendingRes = await conversationsListGet(
      new Request(`${origin}/api/v1/conversations?tab=primary`, {
        headers: { cookie: 'tomato_at=tok-b' },
      }),
    );
    const bobListAfterPending = (await bobListAfterPendingRes.json()) as {
      unreadConversationsCount: number;
      pendingCount: number;
    };
    expect(bobListAfterPending.unreadConversationsCount).toBe(1);
    expect(bobListAfterPending.pendingCount).toBe(1);

    // Once Bob accepts David's conversation into `primary` (without reading `db_pending_1`), Bob now has 2 unread conversations.
    await acceptConversationPost(
      new Request(`${origin}/api/v1/conversations/${convDBId}/accept`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-b'),
      }),
      { params: Promise.resolve({ conversationPublicId: convDBId }) },
    );

    const bobListTwoSendersRes = await conversationsListGet(
      new Request(`${origin}/api/v1/conversations?tab=primary`, {
        headers: { cookie: 'tomato_at=tok-b' },
      }),
    );
    expect(
      ((await bobListTwoSendersRes.json()) as { unreadConversationsCount: number })
        .unreadConversationsCount,
    ).toBe(2);

    // 4. BOLA on POST /api/v1/conversations/[id]/read:
    //    - User D (non-participant in A-B) and User C (blocked by Alice) calling /read on convABId -> 404 Not Found.
    const [outsiderReadRes, blockedReadRes] = await Promise.all([
      readConversationPost(
        new Request(`${origin}/api/v1/conversations/${convABId}/read`, {
          method: 'POST',
          headers: createAuthHeaders(origin, 'tok-d'),
          body: JSON.stringify({ lastReadSeq: 5 }),
        }),
        { params: Promise.resolve({ conversationPublicId: convABId }) },
      ),
      readConversationPost(
        new Request(`${origin}/api/v1/conversations/${convABId}/read`, {
          method: 'POST',
          headers: createAuthHeaders(origin, 'tok-c'),
          body: JSON.stringify({ lastReadSeq: 5 }),
        }),
        { params: Promise.resolve({ conversationPublicId: convABId }) },
      ),
    ]);
    expect(outsiderReadRes.status).toBe(404);
    expect(blockedReadRes.status).toBe(404);

    // 5. When both Alice and Bob have `show_read_receipts = true` and the conversation is in `primary`:
    //    Bob calls POST /read with lastReadSeq = 999 (exceeding last_seq = 5) -> clamped to 5,
    //    emits `chat.conversation.read` to Alice, and drops Bob's unreadConversationsCount from 2 to 1.
    env.realtime.clearPublishedEvents();
    const bobReadRes = await readConversationPost(
      new Request(`${origin}/api/v1/conversations/${convABId}/read`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-b'),
        body: JSON.stringify({ lastReadSeq: 999 }),
      }),
      { params: Promise.resolve({ conversationPublicId: convABId }) },
    );
    expect(bobReadRes.status).toBe(200);
    const bobReadBody = (await bobReadRes.json()) as {
      lastReadSeq: number;
      peerLastReadSeq: number | null;
      unreadConversationsCount: number;
    };
    expect(bobReadBody.lastReadSeq).toBe(5);
    expect(bobReadBody.peerLastReadSeq).toBe(5);
    expect(bobReadBody.unreadConversationsCount).toBe(1);

    const readEventsToAlice = env.realtime
      .getPublishedEvents()
      .filter(
        (e) => e.event === 'chat.conversation.read' && e.channel === `user:${userA.publicId}`,
      );
    expect(readEventsToAlice).toHaveLength(1);
    expect(readEventsToAlice[0]?.data).toMatchObject({
      conversationPublicId: convABId,
      readerPublicId: userB.publicId,
      lastReadSeq: 5,
    });

    // Monotonicity: Bob later sends lastReadSeq = 2 (< 5) -> lastReadSeq remains 5.
    const bobReadLowerRes = await readConversationPost(
      new Request(`${origin}/api/v1/conversations/${convABId}/read`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-b'),
        body: JSON.stringify({ lastReadSeq: 2 }),
      }),
      { params: Promise.resolve({ conversationPublicId: convABId }) },
    );
    expect(((await bobReadLowerRes.json()) as { lastReadSeq: number }).lastReadSeq).toBe(5);

    // 6. Strict read-receipt symmetry:
    //    Alice sends a 6th message. Bob disables `show_read_receipts = false` and reads message 6 ->
    //    Server returns `peerLastReadSeq: null` to both Bob and Alice, and does NOT emit `chat.conversation.read` to Alice.
    await sendDummyMessage(
      'tok-a',
      userA.publicId,
      aliceDevice,
      bobDevice,
      convABId,
      'ab_msg_6',
      'Tin nhắn thứ 6',
    );

    currentUserB = { ...currentUserB, showReadReceipts: false };
    env.setUserShowReadReceipts(userB.id, false);
    env.realtime.clearPublishedEvents();

    const bobReadWhileOffRes = await readConversationPost(
      new Request(`${origin}/api/v1/conversations/${convABId}/read`, {
        method: 'POST',
        headers: createAuthHeaders(origin, 'tok-b'),
        body: JSON.stringify({ lastReadSeq: 6 }),
      }),
      { params: Promise.resolve({ conversationPublicId: convABId }) },
    );
    expect(bobReadWhileOffRes.status).toBe(200);
    const bobReadWhileOffBody = (await bobReadWhileOffRes.json()) as {
      lastReadSeq: number;
      peerLastReadSeq: number | null;
    };
    expect(bobReadWhileOffBody.lastReadSeq).toBe(6);
    expect(bobReadWhileOffBody.peerLastReadSeq).toBeNull();

    // No `chat.conversation.read` event is emitted to Alice's channel.
    expect(
      env.realtime
        .getPublishedEvents()
        .some(
          (e) => e.event === 'chat.conversation.read' && e.channel === `user:${userA.publicId}`,
        ),
    ).toBe(false);

    // Alice calling GET /api/v1/conversations/[convABId] also receives `peerLastReadSeq: null` since Bob opted out.
    const aliceDetailWhileBobOffRes = await conversationDetailGet(
      new Request(`${origin}/api/v1/conversations/${convABId}`, {
        headers: { cookie: 'tomato_at=tok-a' },
      }),
      { params: Promise.resolve({ conversationPublicId: convABId }) },
    );
    expect(
      (
        (await aliceDetailWhileBobOffRes.json()) as {
          conversation: { peerLastReadSeq: number | null };
        }
      ).conversation.peerLastReadSeq,
    ).toBeNull();

    // Conversely: Bob re-enables `showReadReceipts = true` while Alice sets `showReadReceipts = false` ->
    // Alice calling GET still receives `peerLastReadSeq: null` (two-way symmetry).
    currentUserB = { ...currentUserB, showReadReceipts: true };
    env.setUserShowReadReceipts(userB.id, true);
    currentUserA = { ...currentUserA, showReadReceipts: false };
    env.setUserShowReadReceipts(userA.id, false);

    const aliceDetailWhileAliceOffRes = await conversationDetailGet(
      new Request(`${origin}/api/v1/conversations/${convABId}`, {
        headers: { cookie: 'tomato_at=tok-a' },
      }),
      { params: Promise.resolve({ conversationPublicId: convABId }) },
    );
    expect(
      (
        (await aliceDetailWhileAliceOffRes.json()) as {
          conversation: { peerLastReadSeq: number | null };
        }
      ).conversation.peerLastReadSeq,
    ).toBeNull();

    // 7. Prevent phantom unread counts on legacy M9 data:
    //    Even if legacy M9 data has `lastReadSeq = 0` for Alice, the latest message (seq = 6) was sent by Alice herself ->
    //    Alice's unreadConversationsCount must be 0.
    env.forceSetParticipantLastReadSeq(convABId, userA.id, 0);
    const aliceListLegacyM9Res = await conversationsListGet(
      new Request(`${origin}/api/v1/conversations?tab=primary`, {
        headers: { cookie: 'tomato_at=tok-a' },
      }),
    );
    const aliceListLegacyM9 = (await aliceListLegacyM9Res.json()) as {
      unreadConversationsCount: number;
      items: Array<{ public_id: string; lastSeq: number; myState: { lastReadSeq: number } }>;
    };
    expect(aliceListLegacyM9.unreadConversationsCount).toBe(0);
    expect(aliceListLegacyM9.items[0]?.myState.lastReadSeq).toBe(6);

    // 8. Test `beforeSeq` pagination (infinite scroll up) and reject passing both `beforeSeq` and `afterSeq` (400):
    const bothCursorsRes = await messagesGet(
      new Request(`${origin}/api/v1/conversations/${convABId}/messages?beforeSeq=5&afterSeq=1`, {
        headers: { cookie: 'tomato_at=tok-a' },
      }),
      { params: Promise.resolve({ conversationPublicId: convABId }) },
    );
    expect(bothCursorsRes.status).toBe(400);

    // Fetch the first page with limit=3 -> returns messages seq [4, 5, 6] and nextCursor = 4.
    const page1Res = await messagesGet(
      new Request(`${origin}/api/v1/conversations/${convABId}/messages?limit=3`, {
        headers: { cookie: 'tomato_at=tok-a' },
      }),
      { params: Promise.resolve({ conversationPublicId: convABId }) },
    );
    expect(page1Res.status).toBe(200);
    const page1Body = (await page1Res.json()) as {
      items: Array<{ seq: number }>;
      nextCursor: number | null;
    };
    expect(page1Body.items.map((m) => m.seq)).toEqual([4, 5, 6]);
    expect(page1Body.nextCursor).toBe(4);

    // Scroll up to fetch older messages via `beforeSeq=4&limit=3` -> returns messages seq [1, 2, 3] and nextCursor = null.
    const page2Res = await messagesGet(
      new Request(`${origin}/api/v1/conversations/${convABId}/messages?beforeSeq=4&limit=3`, {
        headers: { cookie: 'tomato_at=tok-a' },
      }),
      { params: Promise.resolve({ conversationPublicId: convABId }) },
    );
    expect(page2Res.status).toBe(200);
    const page2Body = (await page2Res.json()) as {
      items: Array<{ seq: number }>;
      nextCursor: number | null;
    };
    expect(page2Body.items.map((m) => m.seq)).toEqual([1, 2, 3]);
    expect(page2Body.nextCursor).toBeNull();
  });
});
