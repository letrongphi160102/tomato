import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  buildMessageDecryptCacheKey,
  canAutoMarkConversationRead,
  clearChatRamMemorySingleton,
  getOrInitUserChatRamCache,
  MAX_LRU_CACHED_CONVERSATION_THREADS,
  putLruConversationThreadCache,
  putLruDecryptedMessageCache,
  shouldRenderFloatingMessagesWidget,
  type CachedConversationThreadState,
} from '@/components/messages/chat-store-context';
import {
  canDeleteMessageForMe,
  canEditMessage,
  canRecallMessage,
  getConversationPreviewText,
  RECALLED_MESSAGE_PLACEHOLDER,
} from '@/components/messages/message-actions';
import {
  buildClusteredMessageEntries,
  formatExactMessageTooltipTimeVi,
  formatMessageTimeDividerVi,
  isConversationUnread,
  shouldInsertTimeDivider,
  type GroupableMessageItem,
} from '@/components/messages/message-grouping';
import {
  clearE2eeClientBootstrapState,
  clearMemoryKeystoreForTesting,
  ensureE2eeDeviceRegisteredSingleton,
  fetchServerKeyBackupLazySingleton,
  getOrCreatePrimaryDeviceKeyMaterial,
} from '@/lib/e2ee';
import {
  connectUserRealtime,
  disconnectAllRealtimeConnections,
  REALTIME_MULTIPLEX_GRACE_MS,
} from '@/lib/realtime-client';
import type { ChatMessageDto, ConversationSummaryDto } from '@/modules/chat';

function makeMessageItem(overrides: {
  readonly seq: number;
  readonly clientMsgId?: string;
  readonly senderPublicId?: string;
  readonly isOwnMessage?: boolean;
  readonly createdAt: string;
  readonly plaintext?: string;
  readonly sending?: boolean;
  readonly sendError?: string | null;
  readonly recalledAt?: string | null;
}): GroupableMessageItem {
  const isOwn = overrides.isOwnMessage ?? true;
  const senderId =
    overrides.senderPublicId ??
    (isOwn ? '11111111-1111-4111-8111-111111111111' : '22222222-2222-4222-8222-222222222222');
  const dto: ChatMessageDto = {
    public_id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(overrides.seq).padStart(12, '0')}`,
    conversationPublicId: '99999999-9999-4999-8999-999999999999',
    senderPublicId: senderId,
    isOwnMessage: isOwn,
    seq: overrides.seq,
    clientMsgId: overrides.clientMsgId ?? `msg_${overrides.seq}`,
    messageType: 'text',
    ciphertext: 'cipher',
    cryptoHeader: null,
    editCount: 0,
    editedAt: null,
    recalledAt: overrides.recalledAt ?? null,
    createdAt: overrides.createdAt,
  };

  return {
    dto,
    plaintext: overrides.plaintext ?? `Tin nhắn #${overrides.seq}`,
    decryptionFailed: false,
    sending: overrides.sending,
    sendError: overrides.sendError ?? null,
  };
}

describe('Unit: Singleton E2EE Bootstrap (Chống spam 429), Gom cụm bong bóng tin nhắn, Time Divider, Đã xem & Cache RAM LRU', () => {
  const userAPublicId = '11111111-1111-4111-8111-111111111111';

  beforeEach(() => {
    clearMemoryKeystoreForTesting();
    clearE2eeClientBootstrapState();
    clearChatRamMemorySingleton();
  });

  afterEach(() => {
    clearMemoryKeystoreForTesting();
    clearE2eeClientBootstrapState();
    clearChatRamMemorySingleton();
    vi.restoreAllMocks();
  });

  it('Singleton E2EE Bootstrap: gọi 10 lần song song & tuần tự chỉ bắn POST /api/v1/e2ee/devices đúng 1 lần duy nhất cho mỗi (userPublicId, keyFingerprint)', async () => {
    const material = await getOrCreatePrimaryDeviceKeyMaterial(userAPublicId);

    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          device: {
            devicePublicId: material.devicePublicId,
            keyFingerprint: material.keyFingerprint,
          },
          message: 'Đã đồng bộ thiết bị nhắn tin.',
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    });

    // Simulate React StrictMode plus multiple components invoking bootstrap concurrently on mount.
    const concurrentResults = await Promise.all(
      Array.from({ length: 6 }, () =>
        ensureE2eeDeviceRegisteredSingleton(userAPublicId, { fetchFn: fetchMock }),
      ),
    );
    expect(concurrentResults.every(Boolean)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Simulate the user navigating back and forth multiple times within the same session.
    for (let i = 0; i < 4; i += 1) {
      const ok = await ensureE2eeDeviceRegisteredSingleton(userAPublicId, {
        fetchFn: fetchMock,
      });
      expect(ok).toBe(true);
    }

    // Total POST /api/v1/e2ee/devices requests must remain exactly 1.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('Singleton E2EE Bootstrap & Lazy Backup: tôn trọng Retry-After khi gặp 429 (không gây vòng lặp retry) và không gọi GET /api/v1/e2ee/backup khi tài khoản chưa có backup', async () => {
    let currentTimeMs = 1_700_000_000_000;
    const now = () => currentTimeMs;

    const rateLimitedFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          error: {
            code: 'RATE_LIMITED',
            message: 'Bạn thao tác quá nhanh.',
            retryAfterSeconds: 45,
          },
        }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': '45',
          },
        },
      );
    });

    const firstAttempt = await ensureE2eeDeviceRegisteredSingleton(userAPublicId, {
      fetchFn: rateLimitedFetch,
      now,
    });
    expect(firstAttempt).toBe(false);
    expect(rateLimitedFetch).toHaveBeenCalledTimes(1);

    // Consecutive retries within the 45s cooldown are blocked client-side without hitting the server.
    currentTimeMs += 15_000;
    const secondAttempt = await ensureE2eeDeviceRegisteredSingleton(userAPublicId, {
      fetchFn: rateLimitedFetch,
      now,
    });
    expect(secondAttempt).toBe(false);
    expect(rateLimitedFetch).toHaveBeenCalledTimes(1);

    // Verify lazy backup: when `hasKeyBackupOnServer === false`, skip GET /api/v1/e2ee/backup.
    const backupFetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ backup: null }), { status: 200 });
    });

    const noBackupResult = await fetchServerKeyBackupLazySingleton(userAPublicId, {
      hasKeyBackupOnServer: false,
      fetchFn: backupFetchMock,
      now,
    });
    expect(noBackupResult).toBeNull();
    expect(backupFetchMock).not.toHaveBeenCalled();

    // When `hasKeyBackupOnServer === true` (first time), fetch at most once even across repeated calls.
    clearE2eeClientBootstrapState();
    const validBackupFetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          backup: {
            encryptedKeyBlob: 'a'.repeat(64),
            kdfSalt: 'b'.repeat(24),
            kdfParams: { alg: 'PBKDF2-SHA256', iterations: 600_000 },
            iv: 'c'.repeat(16),
            keyFingerprint: 'f'.repeat(64),
            version: 1,
            updatedAt: '2026-11-24T00:00:00.000Z',
          },
        }),
        { status: 200 },
      );
    });

    const [b1, b2, b3] = await Promise.all([
      fetchServerKeyBackupLazySingleton(userAPublicId, {
        hasKeyBackupOnServer: true,
        fetchFn: validBackupFetchMock,
        now,
      }),
      fetchServerKeyBackupLazySingleton(userAPublicId, {
        hasKeyBackupOnServer: true,
        fetchFn: validBackupFetchMock,
        now,
      }),
      fetchServerKeyBackupLazySingleton(userAPublicId, {
        hasKeyBackupOnServer: true,
        fetchFn: validBackupFetchMock,
        now,
      }),
    ]);

    expect(b1?.keyFingerprint).toBe('f'.repeat(64));
    expect(b2?.keyFingerprint).toBe('f'.repeat(64));
    expect(b3?.keyFingerprint).toBe('f'.repeat(64));
    expect(validBackupFetchMock).toHaveBeenCalledTimes(1);
  });

  it('Gom cụm bong bóng tin nhắn (< 3 phút), chèn Time Divider (>= 15 phút / qua ngày mới) và xác định đúng tin nhắn hiển thị "Đã xem"', () => {
    const now = new Date('2026-11-24T15:00:00.000Z');
    const items: GroupableMessageItem[] = [
      // Cluster 1 (peer): 3 consecutive messages spaced 1 minute apart (< 3 min)
      makeMessageItem({
        seq: 1,
        isOwnMessage: false,
        createdAt: '2026-11-24T10:00:00.000Z',
      }),
      makeMessageItem({
        seq: 2,
        isOwnMessage: false,
        createdAt: '2026-11-24T10:01:00.000Z',
      }),
      makeMessageItem({
        seq: 3,
        isOwnMessage: false,
        createdAt: '2026-11-24T10:02:10.000Z',
      }),
      // Cluster 2 (self): reply after 30s (different sender starts a new cluster, but < 15 min so no Time Divider)
      makeMessageItem({
        seq: 4,
        isOwnMessage: true,
        createdAt: '2026-11-24T10:02:40.000Z',
      }),
      makeMessageItem({
        seq: 5,
        isOwnMessage: true,
        createdAt: '2026-11-24T10:03:20.000Z',
      }),
      // Cluster 3 (self): 20 minutes after seq=5 (>= 15 min) -> inserts a Time Divider and starts a new cluster
      makeMessageItem({
        seq: 6,
        isOwnMessage: true,
        createdAt: '2026-11-24T10:23:20.000Z',
      }),
    ];

    // Assume peer has read up to seq = 5 (newly sent seq = 6 is unread).
    const clustered = buildClusteredMessageEntries(items, 5, now);
    expect(clustered).toHaveLength(6);

    // Peer messages 1, 2, 3 form a cluster: first -> middle -> last; only message 3 (last) shows the peer avatar.
    expect(clustered[0]?.clusterPosition).toBe('first');
    expect(clustered[0]?.showPeerAvatar).toBe(false);
    expect(clustered[0]?.timeDividerLabel).not.toBeNull(); // start of conversation always has a Time Divider

    expect(clustered[1]?.clusterPosition).toBe('middle');
    expect(clustered[1]?.showPeerAvatar).toBe(false);
    expect(clustered[1]?.timeDividerLabel).toBeNull();

    expect(clustered[2]?.clusterPosition).toBe('last');
    expect(clustered[2]?.showPeerAvatar).toBe(true);
    expect(clustered[2]?.timeDividerLabel).toBeNull();

    // Own messages 4 and 5 form a cluster: first -> last.
    // Because newer message 6 is at the tail, message 5 no longer shows "Seen" (avoids stale "Seen" while message 6 is unread).
    expect(clustered[3]?.clusterPosition).toBe('first');
    expect(clustered[3]?.timeDividerLabel).toBeNull();
    expect(clustered[3]?.isLastReadByPeer).toBe(false);
    expect(clustered[3]?.isLatestOwnSentUnread).toBe(false);

    expect(clustered[4]?.clusterPosition).toBe('last');
    expect(clustered[4]?.isLastReadByPeer).toBe(false);
    expect(clustered[4]?.isLatestOwnSentUnread).toBe(false);

    // Message 6 is the latest message in the conversation (seq 6 > peerLastReadSeq 5) -> shows "Sent" (`isLatestOwnSentUnread = true`).
    expect(clustered[5]?.timeDividerLabel).not.toBeNull();
    expect(clustered[5]?.clusterPosition).toBe('single');
    expect(clustered[5]?.isLastReadByPeer).toBe(false);
    expect(clustered[5]?.isLatestOwnSentUnread).toBe(true);

    // Once the peer reads message 6 (`peerLastReadSeq = 6`), message 6 transitions cleanly from "Sent" to "Seen".
    const clusteredAfterPeerRead = buildClusteredMessageEntries(items, 6, now);
    expect(clusteredAfterPeerRead[5]?.isLastReadByPeer).toBe(true);
    expect(clusteredAfterPeerRead[5]?.isLatestOwnSentUnread).toBe(false);

    // When the peer replies with message 7 (conversation tail belongs to peer) -> hide both "Sent" and "Seen" on own message 6.
    const itemsWithPeerReply: GroupableMessageItem[] = [
      ...items,
      makeMessageItem({
        seq: 7,
        isOwnMessage: false,
        createdAt: '2026-11-24T10:24:00.000Z',
      }),
    ];
    const clusteredAfterPeerReply = buildClusteredMessageEntries(itemsWithPeerReply, 6, now);
    expect(clusteredAfterPeerReply.some((e) => e.isLastReadByPeer)).toBe(false);
    expect(clusteredAfterPeerReply.some((e) => e.isLatestOwnSentUnread)).toBe(false);

    // When read receipts are disabled (peerLastReadSeq = null) -> latest own message only shows "Sent", and no message shows "Seen".
    const clusteredNoReceipt = buildClusteredMessageEntries(items, null, now);
    expect(clusteredNoReceipt.some((e) => e.isLastReadByPeer)).toBe(false);
    expect(clusteredNoReceipt[5]?.isLatestOwnSentUnread).toBe(true);
  });

  it('kiểm tra định dạng Time Divider, Tooltip thời gian chi tiết, trạng thái chưa đọc và giới hạn LRU 10 hội thoại trong RAM', () => {
    expect(shouldInsertTimeDivider(null, '2026-11-24T10:00:00.000Z')).toBe(true);
    expect(shouldInsertTimeDivider('2026-11-24T10:00:00.000Z', '2026-11-24T10:14:59.000Z')).toBe(
      false,
    );
    expect(shouldInsertTimeDivider('2026-11-24T10:00:00.000Z', '2026-11-24T10:15:00.000Z')).toBe(
      true,
    );

    const tooltip = formatExactMessageTooltipTimeVi('2026-11-24T16:54:00.000Z');
    expect(tooltip).toContain('•');
    expect(tooltip).toContain('2026');

    const dividerLabel = formatMessageTimeDividerVi(
      '2026-11-20T09:15:00.000Z',
      new Date('2026-11-24T16:54:00.000Z'),
    );
    expect(dividerLabel).toContain('thg 11');

    // Verify isConversationUnread excludes messages sent by the current user.
    const sampleConvBase: ConversationSummaryDto = {
      public_id: '99999999-9999-4999-8999-999999999999',
      type: 'direct',
      lastSeq: 5,
      lastMessageAt: '2026-11-24T10:00:00.000Z',
      createdAt: '2026-11-24T09:00:00.000Z',
      peer: {
        public_id: '22222222-2222-4222-8222-222222222222',
        handle: 'bob',
        fullName: 'Bob',
        avatarUrl: null,
        isPrivate: false,
      },
      myState: {
        inboxState: 'primary',
        pendingMessagesSent: 0,
        pendingMessagesRemaining: 3,
        lastReadSeq: 3,
      },
      isAwaitingPeerAcceptance: false,
      canSendMedia: true,
      canSendMoreMessages: true,
      peerLastReadSeq: 5,
      lastMessage: makeMessageItem({
        seq: 5,
        isOwnMessage: false,
        createdAt: '2026-11-24T10:00:00.000Z',
      }).dto,
    };

    expect(isConversationUnread(sampleConvBase)).toBe(true);
    expect(
      isConversationUnread({
        ...sampleConvBase,
        myState: { ...sampleConvBase.myState, lastReadSeq: 5 },
      }),
    ).toBe(false);
    expect(
      isConversationUnread({
        ...sampleConvBase,
        lastMessage: { ...sampleConvBase.lastMessage!, isOwnMessage: true },
      }),
    ).toBe(false);

    // Verify LRU eviction caps the in-memory cache at exactly 10 conversation threads.
    const ram = getOrInitUserChatRamCache(userAPublicId);
    for (let i = 1; i <= 14; i += 1) {
      const convId = `conv-${i}`;
      const state: CachedConversationThreadState = {
        conversationPublicId: convId,
        items: [],
        nextBeforeSeq: null,
        highestSeq: i,
        hasInitialized: true,
        loadingInitial: false,
        loadingOlder: false,
        lastAccessedAt: 1000 + i,
      };
      putLruConversationThreadCache(ram.threadsByConvId, convId, state);
    }

    expect(ram.threadsByConvId.size).toBe(MAX_LRU_CACHED_CONVERSATION_THREADS);
    expect(ram.threadsByConvId.has('conv-1')).toBe(false);
    expect(ram.threadsByConvId.has('conv-4')).toBe(false);
    expect(ram.threadsByConvId.has('conv-5')).toBe(true);
    expect(ram.threadsByConvId.has('conv-14')).toBe(true);

    // Verify decryption cache keying by (public_id, editedAt, recalledAt).
    const keyV1 = buildMessageDecryptCacheKey({
      public_id: 'msg-1',
      editedAt: null,
      recalledAt: null,
    });
    const keyV2 = buildMessageDecryptCacheKey({
      public_id: 'msg-1',
      editedAt: '2026-11-24T10:05:00.000Z',
      recalledAt: null,
    });
    expect(keyV1).not.toBe(keyV2);
    putLruDecryptedMessageCache(ram.decryptedMessagesByCacheKey, keyV1, {
      plaintext: 'Bản gốc',
      decryptionFailed: false,
    });
    expect(ram.decryptedMessagesByCacheKey.get(keyV1)?.plaintext).toBe('Bản gốc');

    // Clearing the in-memory cache on logout removes all cached entries.
    clearChatRamMemorySingleton();
    const freshRam = getOrInitUserChatRamCache(userAPublicId);
    expect(freshRam.threadsByConvId.size).toBe(0);
    expect(freshRam.decryptedMessagesByCacheKey.size).toBe(0);
    expect(freshRam.unreadPrimaryConvIds.size).toBe(0);
  });

  it('Hồi quy Lỗi (2): canAutoMarkConversationRead chặn tuyệt đối việc tự động bắn POST .../read khi người nhận đang ở Trang chủ (/) hoặc ẩn tab', () => {
    const convId = '99999999-9999-4999-8999-999999999999';
    const selectedPrimaryConv: ConversationSummaryDto = {
      public_id: convId,
      type: 'direct',
      lastSeq: 10,
      lastMessageAt: '2026-11-24T10:00:00.000Z',
      createdAt: '2026-11-24T09:00:00.000Z',
      peer: {
        public_id: '22222222-2222-4222-8222-222222222222',
        handle: 'bob',
        fullName: 'Bob',
        avatarUrl: null,
        isPrivate: false,
      },
      myState: {
        inboxState: 'primary',
        pendingMessagesSent: 0,
        pendingMessagesRemaining: 3,
        lastReadSeq: 9,
      },
      isAwaitingPeerAcceptance: false,
      canSendMedia: true,
      canSendMoreMessages: true,
      peerLastReadSeq: 9,
      lastMessage: null,
    };

    // 1. User B navigated away from `/messages` to Home (`/`) -> must return `false` even if `selectedConversation` remains in RAM.
    expect(
      canAutoMarkConversationRead({
        pathname: '/',
        isMessagesViewportActive: false,
        selectedConversation: selectedPrimaryConv,
        targetConversationPublicId: convId,
        targetSeq: 10,
        documentVisibilityState: 'visible',
        windowHasFocus: true,
      }),
    ).toBe(false);

    // 2. Pathname is still `/messages` but `<MessagesView>` has unmounted (`isMessagesViewportActive = false`) -> `false`.
    expect(
      canAutoMarkConversationRead({
        pathname: '/messages',
        isMessagesViewportActive: false,
        selectedConversation: selectedPrimaryConv,
        targetConversationPublicId: convId,
        targetSeq: 10,
        documentVisibilityState: 'visible',
        windowHasFocus: true,
      }),
    ).toBe(false);

    // 3. On `/messages` but viewing a different conversation -> `false`.
    expect(
      canAutoMarkConversationRead({
        pathname: '/messages',
        isMessagesViewportActive: true,
        selectedConversation: selectedPrimaryConv,
        targetConversationPublicId: '88888888-8888-4888-8888-888888888888',
        targetSeq: 10,
        documentVisibilityState: 'visible',
        windowHasFocus: true,
      }),
    ).toBe(false);

    // 4. Viewing the target conversation on `/messages`, but browser tab is `hidden` or window is unfocused -> `false`.
    expect(
      canAutoMarkConversationRead({
        pathname: '/messages',
        isMessagesViewportActive: true,
        selectedConversation: selectedPrimaryConv,
        targetConversationPublicId: convId,
        targetSeq: 10,
        documentVisibilityState: 'hidden',
        windowHasFocus: true,
      }),
    ).toBe(false);

    expect(
      canAutoMarkConversationRead({
        pathname: '/messages',
        isMessagesViewportActive: true,
        selectedConversation: selectedPrimaryConv,
        targetConversationPublicId: convId,
        targetSeq: 10,
        documentVisibilityState: 'visible',
        windowHasFocus: false,
      }),
    ).toBe(false);

    // 5. User B returns to `/messages`, chat pane is open, tab is visible & focused, and `targetSeq (10) > lastReadSeq (9)` -> `true`.
    expect(
      canAutoMarkConversationRead({
        pathname: '/messages',
        isMessagesViewportActive: true,
        selectedConversation: selectedPrimaryConv,
        targetConversationPublicId: convId,
        targetSeq: 10,
        documentVisibilityState: 'visible',
        windowHasFocus: true,
      }),
    ).toBe(true);

    // 6. Verify Floating Mini-Chat visibility by pathname:
    //    Visible on `/`, `/u/[handle]`, `/games`, and `/games/sudoku`; hidden on `/messages` and `/settings/*`.
    expect(shouldRenderFloatingMessagesWidget('/')).toBe(true);
    expect(shouldRenderFloatingMessagesWidget('/u/letrongphi02')).toBe(true);
    expect(shouldRenderFloatingMessagesWidget('/games')).toBe(true);
    expect(shouldRenderFloatingMessagesWidget('/games/sudoku')).toBe(true);
    expect(shouldRenderFloatingMessagesWidget('/games/flappy-orbs')).toBe(false);
    expect(shouldRenderFloatingMessagesWidget('/games/flappy-orbs/play')).toBe(false);
    expect(shouldRenderFloatingMessagesWidget('/messages')).toBe(false);
    expect(shouldRenderFloatingMessagesWidget('/settings')).toBe(false);
    expect(shouldRenderFloatingMessagesWidget('/settings/privacy')).toBe(false);
    expect(shouldRenderFloatingMessagesWidget('/settings/security')).toBe(false);
    expect(shouldRenderFloatingMessagesWidget('/settings/profile')).toBe(false);

    // 7. On `/` or `/u/[handle]` with the target conversation open directly in the floating mini-chat -> `true`.
    expect(
      canAutoMarkConversationRead({
        pathname: '/',
        isMessagesViewportActive: false,
        selectedConversation: selectedPrimaryConv,
        floatingActiveConversationPublicId: convId,
        floatingConversation: selectedPrimaryConv,
        targetConversationPublicId: convId,
        targetSeq: 10,
        documentVisibilityState: 'visible',
        windowHasFocus: true,
      }),
    ).toBe(true);

    expect(
      canAutoMarkConversationRead({
        pathname: '/u/letrongphi02',
        isMessagesViewportActive: false,
        selectedConversation: null,
        floatingActiveConversationPublicId: convId,
        floatingConversation: selectedPrimaryConv,
        targetConversationPublicId: convId,
        targetSeq: 10,
        documentVisibilityState: 'visible',
        windowHasFocus: true,
      }),
    ).toBe(true);

    // 8. On `/` with the floating mini-chat closed (`null`), navigated back to the list (`null`), or showing another thread -> `false`.
    expect(
      canAutoMarkConversationRead({
        pathname: '/',
        isMessagesViewportActive: false,
        selectedConversation: selectedPrimaryConv,
        floatingActiveConversationPublicId: null,
        floatingConversation: null,
        targetConversationPublicId: convId,
        targetSeq: 10,
        documentVisibilityState: 'visible',
        windowHasFocus: true,
      }),
    ).toBe(false);

    expect(
      canAutoMarkConversationRead({
        pathname: '/',
        isMessagesViewportActive: false,
        selectedConversation: selectedPrimaryConv,
        floatingActiveConversationPublicId: '77777777-7777-4777-8777-777777777777',
        floatingConversation: selectedPrimaryConv,
        targetConversationPublicId: convId,
        targetSeq: 10,
        documentVisibilityState: 'visible',
        windowHasFocus: true,
      }),
    ).toBe(false);

    // 9. On `/settings/privacy` (where floating mini-chat is disabled), returns `false` even if stale state remains.
    expect(
      canAutoMarkConversationRead({
        pathname: '/settings/privacy',
        isMessagesViewportActive: false,
        selectedConversation: selectedPrimaryConv,
        floatingActiveConversationPublicId: convId,
        floatingConversation: selectedPrimaryConv,
        targetConversationPublicId: convId,
        targetSeq: 10,
        documentVisibilityState: 'visible',
        windowHasFocus: true,
      }),
    ).toBe(false);
  });

  it('Hồi quy Shared Realtime Multiplexer: giữ nguyên kết nối khi chuyển route (/) <-> (/messages) cùng tài khoản và đóng tức thì khi đổi userPublicId hoặc đăng xuất', async () => {
    vi.useFakeTimers();
    try {
      const userBPublicId = '22222222-2222-4222-8222-222222222222';
      const tokenRequestMock = vi.fn(async () => null);

      const onEventPage1 = vi.fn();
      const onEventPage2 = vi.fn();

      // 1. Mount on `/messages` -> opens physical connection #1.
      const conn1 = connectUserRealtime({
        userPublicId: userAPublicId,
        onEvent: onEventPage1,
        requestTokenFn: tokenRequestMock,
      });
      await Promise.resolve();
      expect(tokenRequestMock).toHaveBeenCalledTimes(1);

      // 2. Navigate from `/messages` to Home `/` (unmount conn1 then mount conn2 within < 1500ms):
      //    Multiplexer reuses the active connection without calling `/api/v1/realtime/token` again.
      conn1.disconnect();
      vi.advanceTimersByTime(200);
      const conn2 = connectUserRealtime({
        userPublicId: userAPublicId,
        onEvent: onEventPage2,
        requestTokenFn: tokenRequestMock,
      });
      await Promise.resolve();
      expect(tokenRequestMock).toHaveBeenCalledTimes(1);

      // 3. Switching to another account (`userBPublicId`) immediately closes User A's connection (bypassing the 1500ms grace timeout) and opens a new one for User B.
      const connUserB = connectUserRealtime({
        userPublicId: userBPublicId,
        onEvent: vi.fn(),
        requestTokenFn: tokenRequestMock,
      });
      await Promise.resolve();
      expect(tokenRequestMock).toHaveBeenCalledTimes(2);

      // 4. On logout (`disconnectAllRealtimeConnections`) -> closes all connections immediately; subsequent connects must fetch a fresh token.
      conn2.disconnect();
      connUserB.disconnect();
      disconnectAllRealtimeConnections();
      vi.advanceTimersByTime(REALTIME_MULTIPLEX_GRACE_MS + 100);

      const connAfterRelogin = connectUserRealtime({
        userPublicId: userAPublicId,
        onEvent: vi.fn(),
        requestTokenFn: tokenRequestMock,
      });
      await Promise.resolve();
      expect(tokenRequestMock).toHaveBeenCalledTimes(3);
      connAfterRelogin.disconnect();
      disconnectAllRealtimeConnections();
    } finally {
      vi.useRealTimers();
    }
  });

  it('M10: kiểm tra cửa sổ 5 phút cho Sửa/Thu hồi, giới hạn 5 lần sửa, preview thu hồi, nhãn Đã xem khi tin cuối thu hồi/xóa 1 phía & clearedBeforeSeq không gây lộ Đã xem giả', () => {
    const createdAt = '2026-11-24T10:00:00.000Z';
    const createdAtMs = Date.parse(createdAt);

    const ownMsg = makeMessageItem({
      seq: 5,
      isOwnMessage: true,
      createdAt,
    });
    const peerMsg = makeMessageItem({
      seq: 6,
      isOwnMessage: false,
      createdAt,
    });

    // At 4m59s (299s) -> allow edit & recall on own messages, disallow on peer messages.
    expect(canEditMessage(ownMsg, createdAtMs + 299_000)).toBe(true);
    expect(canRecallMessage(ownMsg, createdAtMs + 299_000)).toBe(true);
    expect(canEditMessage(peerMsg, createdAtMs + 299_000)).toBe(false);
    expect(canRecallMessage(peerMsg, createdAtMs + 299_000)).toBe(false);

    // At 5m01s (301s) -> automatically hide both edit and recall.
    expect(canEditMessage(ownMsg, createdAtMs + 301_000)).toBe(false);
    expect(canRecallMessage(ownMsg, createdAtMs + 301_000)).toBe(false);

    // Edited 5 times -> hide edit button, but still allow recall within the 5-minute window.
    const editedFiveTimes: GroupableMessageItem = {
      ...ownMsg,
      dto: { ...ownMsg.dto, editCount: 5, editedAt: '2026-11-24T10:03:00.000Z' },
    };
    expect(canEditMessage(editedFiveTimes, createdAtMs + 200_000)).toBe(false);
    expect(canRecallMessage(editedFiveTimes, createdAtMs + 200_000)).toBe(true);

    // Recalled message -> hide edit & recall, while always allowing "Delete for me".
    const recalledMsg = makeMessageItem({
      seq: 7,
      isOwnMessage: true,
      createdAt,
      recalledAt: '2026-11-24T10:02:00.000Z',
    });
    expect(canEditMessage(recalledMsg, createdAtMs + 150_000)).toBe(false);
    expect(canRecallMessage(recalledMsg, createdAtMs + 150_000)).toBe(false);
    expect(canDeleteMessageForMe(recalledMsg)).toBe(true);
    expect(canDeleteMessageForMe(peerMsg)).toBe(true);
    expect(getConversationPreviewText(recalledMsg.dto)).toBe(RECALLED_MESSAGE_PLACEHOLDER);
    expect(getConversationPreviewText(null)).toBe('Bắt đầu cuộc trò chuyện');

    // When the latest own message is recalled -> buildClusteredMessageEntries must not attach a "Seen" / "Sent" label.
    const clusteredWithRecalledLast = buildClusteredMessageEntries([ownMsg, recalledMsg], 7);
    expect(clusteredWithRecalledLast.some((e) => e.isLastReadByPeer)).toBe(false);
    expect(clusteredWithRecalledLast.some((e) => e.isLatestOwnSentUnread)).toBe(false);

    // After deleting that recalled message locally -> remaining list is [ownMsg] -> cleanly shows "Seen" on ownMsg.
    const clusteredAfterDeleteLast = buildClusteredMessageEntries([ownMsg], 7);
    expect(clusteredAfterDeleteLast[0]?.isLastReadByPeer).toBe(true);

    // Adjustment (2): A conversation cleared while unread (`lastSeq = 5, clearedBeforeSeq = 5, lastReadSeq = 2`)
    // must not be treated as unread (`isConversationUnread = false`) and must not trigger POST `/read` (`canAutoMarkConversationRead = false`).
    const clearedConv: ConversationSummaryDto = {
      public_id: '99999999-9999-4999-8999-999999999999',
      type: 'direct',
      lastSeq: 5,
      lastMessageAt: createdAt,
      createdAt,
      peer: {
        public_id: '22222222-2222-4222-8222-222222222222',
        handle: 'bob',
        fullName: 'Bob',
        avatarUrl: null,
        isPrivate: false,
      },
      myState: {
        inboxState: 'primary',
        pendingMessagesSent: 0,
        pendingMessagesRemaining: 3,
        lastReadSeq: 2,
        clearedBeforeSeq: 5,
      },
      isAwaitingPeerAcceptance: false,
      canSendMedia: true,
      canSendMoreMessages: true,
      peerLastReadSeq: 2,
      lastMessage: null,
    };

    expect(isConversationUnread(clearedConv)).toBe(false);
    expect(
      canAutoMarkConversationRead({
        pathname: '/messages',
        isMessagesViewportActive: true,
        selectedConversation: clearedConv,
        targetConversationPublicId: clearedConv.public_id,
        targetSeq: 5,
        documentVisibilityState: 'visible',
        windowHasFocus: true,
      }),
    ).toBe(false);

    // Once a new message `seq = 6` arrives past `clearedBeforeSeq = 5` -> becomes unread again and allows mark-as-read on open.
    const reopenedWithNewMsg: ConversationSummaryDto = {
      ...clearedConv,
      lastSeq: 6,
      lastMessage: peerMsg.dto,
    };
    expect(isConversationUnread(reopenedWithNewMsg)).toBe(true);
    expect(
      canAutoMarkConversationRead({
        pathname: '/messages',
        isMessagesViewportActive: true,
        selectedConversation: reopenedWithNewMsg,
        targetConversationPublicId: reopenedWithNewMsg.public_id,
        targetSeq: 6,
        documentVisibilityState: 'visible',
        windowHasFocus: true,
      }),
    ).toBe(true);
  });
});
