'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';

import {
  buildMessageDecryptCacheKey,
  canAutoMarkConversationRead,
  ChatLogoutActionsContext,
  ChatStoreContext,
  ChatUnreadContext,
  clearChatRamMemorySingleton,
  computeHighestVisibleMessageSeq,
  DEFAULT_MESSAGES_PAGE_LIMIT,
  getChatRamCacheEpoch,
  getOrInitUserChatRamCache,
  PEER_KEY_BUNDLE_CACHE_TTL_MS,
  purgeDecryptedMessageCacheByPublicId,
  putLruConversationThreadCache,
  putLruDecryptedMessageCache,
  putLruMediaObjectUrlCache,
  resolvePinSyncState,
  revokeMediaObjectUrlByMessageId,
  revokeMediaObjectUrlsByConversationId,
  revokeThreadLocalPreviewUrls,
  shouldRenderFloatingMessagesWidget,
  type CachedConversationThreadState,
  type CachedPinnedMessagesState,
  type ChatStoreContextValue,
  type DecryptedMessageViewItem,
  type DecryptedPinnedMessageViewItem,
  type ForwardMessageBatchResult,
  type ForwardRecipientOutcome,
  type JumpToMessageResult,
  type PinMessageOutcome,
  type PinSyncState,
} from '@/components/messages/chat-store-context';
import {
  formatCallEventLabel,
  getConversationPreviewText,
  MAX_FORWARD_RECIPIENTS,
  MAX_JUMP_LOAD_PAGES,
  MAX_PINNED_MESSAGES,
} from '@/components/messages/message-actions';
import {
  isConversationUnread,
  isConversationUnreadForBadge,
  sortPrimaryConversationsWithPins,
} from '@/components/messages/message-grouping';
import { useRealtimePresence } from '@/components/realtime/realtime-presence-context';
import { authFetch } from '@/lib/auth-client';
import { clearDiaryClientMemoryCache } from '@/lib/diary/diary-cipher';
import {
  decryptDirectMessage,
  encryptDirectMessage,
  reEncryptEditedDirectMessage,
} from '@/lib/e2ee/cipher';
import {
  clearE2eeClientBootstrapState,
  ensureE2eeDeviceRegisteredSingleton,
  fetchServerKeyBackupLazySingleton,
  setCachedServerKeyBackupInSession,
} from '@/lib/e2ee/client-bootstrap';
import {
  getBackupDeviceKeyMaterial,
  getOrCreatePrimaryDeviceKeyMaterial,
  listLocalDeviceKeyMaterials,
} from '@/lib/e2ee/keystore';
import {
  decryptMediaBinary,
  encryptMediaBinary,
  isBrowserFileReadError,
  normalizeWaveformBars,
  prepareHdImageForEncryption,
  validateVoiceBinaryInput,
  type PreparedHdImageResult,
} from '@/lib/e2ee/media-cipher';
import {
  E2eeCryptoError,
  type DecryptedMessageMediaPayload,
  type DecryptedMessageReplyPayload,
  type E2eeTargetDevicePublicKey,
} from '@/lib/e2ee/types';
import { translateApiError, translateE2eeError } from '@/lib/i18n/error-translator';
import { useLocale } from '@/lib/i18n/locale-context';
import { getMessageByKey, interpolateTemplate } from '@/lib/i18n/translate';
import type { I18nKey, I18nMessages } from '@/lib/i18n/types';
import type {
  ChatMessageDto,
  ConversationListResult,
  ConversationPreferencesResult,
  ConversationSummaryDto,
  CreateAttachmentUploadTokenResult,
  DeleteConversationForMeResult,
  DeleteMessageForMeResult,
  E2eeKeyBackupDto,
  ForwardTargetDto,
  MarkConversationReadResult,
  MessageAttachmentDownloadGrantDto,
  MessageListResult,
  MessagePinMutationResult,
  MessageReactionDto,
  MessageReactionMutationResult,
  PinnedMessagesListResult,
  SendMessageResult,
  UserE2eeKeyBundleDto,
} from '@/modules/chat';
import type { PresenceStatusDto } from '@/modules/presence/presence.service';

const PEER_SYNC_KEY_REFRESH_COOLDOWN_MS = 15_000;

interface ConversationPreviewSource {
  readonly dto: ChatMessageDto | null;
  readonly plaintext: string;
  readonly decryptionFailed: boolean;
}

async function parseAndTranslateChatApiError(
  response: Response,
  messages: I18nMessages,
  fallbackKey: I18nKey,
): Promise<string> {
  const errBody = (await response.json().catch(() => null)) as {
    readonly error?: {
      readonly code?: string;
      readonly message?: string;
      readonly retryAfterSeconds?: number;
    };
  } | null;
  return translateApiError(
    {
      code: errBody?.error?.code,
      message: errBody?.error?.message,
      retryAfterSeconds: errBody?.error?.retryAfterSeconds,
      fallbackKey,
    },
    messages,
  );
}

function formatChatThrownError(
  error: unknown,
  messages: I18nMessages,
  fallbackKey: I18nKey,
): string {
  if (
    error instanceof E2eeCryptoError ||
    isBrowserFileReadError(error) ||
    (typeof DOMException !== 'undefined' && error instanceof DOMException)
  ) {
    return translateE2eeError(error, messages, fallbackKey);
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return getMessageByKey(messages, fallbackKey);
}

function buildVerificationDevices(
  bundle: UserE2eeKeyBundleDto | null | undefined,
): readonly E2eeTargetDevicePublicKey[] | undefined {
  if (!bundle) {
    return undefined;
  }
  const combined: E2eeTargetDevicePublicKey[] = [...bundle.devices];
  const seen = new Set(combined.map((d) => d.keyFingerprint));
  for (const hist of bundle.historicalSigningKeys ?? []) {
    if (!seen.has(hist.keyFingerprint)) {
      seen.add(hist.keyFingerprint);
      combined.push({
        devicePublicId: hist.keyFingerprint,
        keyFingerprint: hist.keyFingerprint,
        identityPublicKeyJwk: hist.identityPublicKeyJwk,
        signingPublicKeyJwk: hist.signingPublicKeyJwk,
      });
    }
  }
  return combined.length > 0 ? combined : undefined;
}

export interface ChatStoreProviderProps {
  readonly currentUserPublicId: string;
  readonly children: React.ReactNode;
}

export function ChatStoreProvider({ currentUserPublicId, children }: ChatStoreProviderProps) {
  const { messages: i18nMessages } = useLocale();
  const i18nMessagesRef = React.useRef(i18nMessages);
  React.useEffect(() => {
    i18nMessagesRef.current = i18nMessages;
  }, [i18nMessages]);

  const pathname = usePathname();
  const realtime = useRealtimePresence();
  const activeStatusEnabled = realtime?.activeStatusEnabled ?? true;
  const readReceiptsEnabled = realtime?.readReceiptsEnabled ?? true;
  const e2eeReady = realtime?.e2eeReady ?? false;
  const subscribeChatEvents = realtime?.subscribeChatEvents;

  const [activeTab, setActiveTabState] = React.useState<'primary' | 'pending'>(
    () => getOrInitUserChatRamCache(currentUserPublicId).activeTab,
  );
  const [primaryConversations, setPrimaryConversationsState] = React.useState<
    readonly ConversationSummaryDto[]
  >(() => getOrInitUserChatRamCache(currentUserPublicId).primaryConversations);
  const [pendingConversations, setPendingConversationsState] = React.useState<
    readonly ConversationSummaryDto[]
  >(() => getOrInitUserChatRamCache(currentUserPublicId).pendingConversations);
  const [hasLoadedPrimary, setHasLoadedPrimaryState] = React.useState(
    () => getOrInitUserChatRamCache(currentUserPublicId).hasLoadedPrimary,
  );
  const [hasLoadedPending, setHasLoadedPendingState] = React.useState(
    () => getOrInitUserChatRamCache(currentUserPublicId).hasLoadedPending,
  );
  const [loadingConversationsByTab, setLoadingConversationsByTab] = React.useState<{
    readonly primary: boolean;
    readonly pending: boolean;
  }>({ primary: false, pending: false });
  const loadingConversations = loadingConversationsByTab[activeTab];
  const [unreadConversationsCount, setUnreadConversationsCountState] = React.useState(
    () => getOrInitUserChatRamCache(currentUserPublicId).unreadConversationsCount,
  );
  const [pendingCount, setPendingCountState] = React.useState(
    () => getOrInitUserChatRamCache(currentUserPublicId).pendingCount,
  );
  const [selectedConversation, setSelectedConversationState] =
    React.useState<ConversationSummaryDto | null>(
      () => getOrInitUserChatRamCache(currentUserPublicId).selectedConversation,
    );
  const [previewsByConvId, setPreviewsByConvIdState] = React.useState<
    Readonly<Record<string, string>>
  >(() => getOrInitUserChatRamCache(currentUserPublicId).previewsByConvId);
  const [presences, setPresencesState] = React.useState<
    Readonly<Record<string, PresenceStatusDto | null>>
  >(() => getOrInitUserChatRamCache(currentUserPublicId).presences);
  const [ownKeyBundle, setOwnKeyBundleState] = React.useState<UserE2eeKeyBundleDto | null>(
    () => getOrInitUserChatRamCache(currentUserPublicId).ownKeyBundle,
  );
  const [serverKeyBackup, setServerKeyBackupState] = React.useState<E2eeKeyBackupDto | null>(
    () => getOrInitUserChatRamCache(currentUserPublicId).serverKeyBackup,
  );
  const [hasLocalRestoredBackup, setHasLocalRestoredBackupState] = React.useState(
    () => getOrInitUserChatRamCache(currentUserPublicId).hasLocalRestoredBackup,
  );
  const [threadVersion, setThreadVersion] = React.useState(0);

  const pinSyncState: PinSyncState = resolvePinSyncState(ownKeyBundle, hasLocalRestoredBackup);

  const pathnameRef = React.useRef<string | null>(pathname);
  const isMessagesViewportActiveRef = React.useRef<boolean>(false);
  const floatingActiveConvIdRef = React.useRef<string | null>(null);
  const selectedConvRef = React.useRef<ConversationSummaryDto | null>(selectedConversation);
  const primaryConvsRef = React.useRef<readonly ConversationSummaryDto[]>(primaryConversations);
  const pendingConvsRef = React.useRef<readonly ConversationSummaryDto[]>(pendingConversations);
  const ownKeyBundleRef = React.useRef<UserE2eeKeyBundleDto | null>(ownKeyBundle);
  const pinSyncStateRef = React.useRef<PinSyncState>(pinSyncState);
  const previewSourceByConvIdRef = React.useRef<Map<string, ConversationPreviewSource>>(new Map());
  const peerSyncKeyRefreshAtRef = React.useRef<Map<string, number>>(new Map());
  const inFlightPeerKeysRef = React.useRef<Map<string, Promise<UserE2eeKeyBundleDto | null>>>(
    new Map(),
  );
  const inFlightThreadLoadByConvRef = React.useRef<Map<string, Promise<void>>>(new Map());
  const inFlightSingleMsgSyncRef = React.useRef<Map<string, Promise<void>>>(new Map());
  const inFlightMediaDownloadsRef = React.useRef<Map<string, Promise<string | null>>>(new Map());
  const inFlightPinsLoadRef = React.useRef<Map<string, Promise<CachedPinnedMessagesState | null>>>(
    new Map(),
  );
  const inFlightReadReqRef = React.useRef<Map<string, Promise<void>>>(new Map());
  const inFlightOwnStatusRef = React.useRef<Promise<UserE2eeKeyBundleDto | null> | null>(null);
  const activeThreadOpenAbortRef = React.useRef<{
    readonly convId: string;
    readonly controller: AbortController;
  } | null>(null);
  const prevReadReceiptsEnabledRef = React.useRef<boolean | undefined>(
    realtime?.readReceiptsEnabled,
  );

  React.useEffect(() => {
    pathnameRef.current = pathname;
    if (!pathname || !pathname.startsWith('/messages')) {
      isMessagesViewportActiveRef.current = false;
    }
    if (!shouldRenderFloatingMessagesWidget(pathname)) {
      floatingActiveConvIdRef.current = null;
    }
  }, [pathname]);

  React.useEffect(() => {
    selectedConvRef.current = selectedConversation;
  }, [selectedConversation]);

  React.useEffect(() => {
    primaryConvsRef.current = primaryConversations;
  }, [primaryConversations]);

  React.useEffect(() => {
    pendingConvsRef.current = pendingConversations;
  }, [pendingConversations]);

  React.useEffect(() => {
    ownKeyBundleRef.current = ownKeyBundle;
  }, [ownKeyBundle]);

  const setPreviewsByConvId = React.useCallback(
    (updater: (prev: Readonly<Record<string, string>>) => Record<string, string>) => {
      setPreviewsByConvIdState((prev) => {
        const next = updater(prev);
        const store = getOrInitUserChatRamCache(currentUserPublicId);
        store.previewsByConvId = next;
        return next;
      });
    },
    [currentUserPublicId],
  );

  React.useEffect(() => {
    pinSyncStateRef.current = pinSyncState;
    const needsPinSyncNow = pinSyncState === 'needs_restore';
    const allConvs = [...primaryConvsRef.current, ...pendingConvsRef.current];
    const sourceMap = previewSourceByConvIdRef.current;
    if (sourceMap.size === 0 && allConvs.length === 0) {
      return;
    }

    const store = getOrInitUserChatRamCache(currentUserPublicId);
    setPreviewsByConvId((prev) => {
      let changed = false;
      const next = { ...prev };

      for (const [convId, source] of sourceMap.entries()) {
        const updatedLabel = getConversationPreviewText(
          source.dto,
          source.plaintext,
          source.decryptionFailed,
          { needsPinSync: needsPinSyncNow, messages: i18nMessages },
        );
        if (next[convId] !== updatedLabel) {
          next[convId] = updatedLabel;
          changed = true;
        }
      }

      for (const conv of allConvs) {
        if (sourceMap.has(conv.public_id)) {
          continue;
        }
        if (!conv.lastMessage) {
          const updatedLabel = getConversationPreviewText(null, undefined, undefined, {
            messages: i18nMessages,
          });
          if (next[conv.public_id] !== updatedLabel) {
            next[conv.public_id] = updatedLabel;
            changed = true;
          }
          continue;
        }
        if (conv.lastMessage.recalledAt !== null || conv.lastMessage.messageType === 'call_event') {
          const updatedLabel = getConversationPreviewText(conv.lastMessage, '', false, {
            messages: i18nMessages,
          });
          if (next[conv.public_id] !== updatedLabel) {
            next[conv.public_id] = updatedLabel;
            changed = true;
          }
          continue;
        }
        const cachedDec = store.decryptedMessagesByCacheKey.get(
          buildMessageDecryptCacheKey(conv.lastMessage),
        );
        if (cachedDec) {
          const updatedLabel = getConversationPreviewText(
            conv.lastMessage,
            cachedDec.plaintext,
            cachedDec.decryptionFailed,
            { needsPinSync: needsPinSyncNow, messages: i18nMessages },
          );
          if (next[conv.public_id] !== updatedLabel) {
            next[conv.public_id] = updatedLabel;
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
  }, [currentUserPublicId, i18nMessages, pinSyncState, setPreviewsByConvId]);

  const bumpThreadVersion = React.useCallback(() => {
    setThreadVersion((v) => v + 1);
  }, []);

  const setActiveTab = React.useCallback(
    (tab: 'primary' | 'pending') => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      store.activeTab = tab;
      setActiveTabState(tab);
    },
    [currentUserPublicId],
  );

  const setPrimaryConversations = React.useCallback(
    (
      updater:
        | readonly ConversationSummaryDto[]
        | ((prev: readonly ConversationSummaryDto[]) => readonly ConversationSummaryDto[]),
    ) => {
      setPrimaryConversationsState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        const store = getOrInitUserChatRamCache(currentUserPublicId);
        store.primaryConversations = next;
        primaryConvsRef.current = next;
        return next;
      });
    },
    [currentUserPublicId],
  );

  const setPendingConversations = React.useCallback(
    (
      updater:
        | readonly ConversationSummaryDto[]
        | ((prev: readonly ConversationSummaryDto[]) => readonly ConversationSummaryDto[]),
    ) => {
      setPendingConversationsState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        const store = getOrInitUserChatRamCache(currentUserPublicId);
        store.pendingConversations = next;
        pendingConvsRef.current = next;
        return next;
      });
    },
    [currentUserPublicId],
  );

  const setUnreadConversationsCount = React.useCallback(
    (updater: number | ((prev: number) => number)) => {
      setUnreadConversationsCountState((prev) => {
        const raw = typeof updater === 'function' ? updater(prev) : updater;
        const next = Math.max(0, raw);
        const store = getOrInitUserChatRamCache(currentUserPublicId);
        store.unreadConversationsCount = next;
        return next;
      });
    },
    [currentUserPublicId],
  );

  const setPendingCount = React.useCallback(
    (updater: number | ((prev: number) => number)) => {
      setPendingCountState((prev) => {
        const raw = typeof updater === 'function' ? updater(prev) : updater;
        const next = Math.max(0, raw);
        const store = getOrInitUserChatRamCache(currentUserPublicId);
        store.pendingCount = next;
        return next;
      });
    },
    [currentUserPublicId],
  );

  const selectConversation = React.useCallback(
    (conv: ConversationSummaryDto | null) => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      store.selectedConversation = conv;
      selectedConvRef.current = conv;
      setSelectedConversationState(conv);
    },
    [currentUserPublicId],
  );

  const setPresences = React.useCallback(
    (
      updater:
        | Readonly<Record<string, PresenceStatusDto | null>>
        | ((
            prev: Readonly<Record<string, PresenceStatusDto | null>>,
          ) => Record<string, PresenceStatusDto | null>),
    ) => {
      setPresencesState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : { ...updater };
        const store = getOrInitUserChatRamCache(currentUserPublicId);
        store.presences = next;
        return next;
      });
    },
    [currentUserPublicId],
  );

  const getThreadState = React.useCallback(
    (conversationPublicId: string): CachedConversationThreadState | null => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      return store.threadsByConvId.get(conversationPublicId) ?? null;
    },
    [currentUserPublicId],
  );

  const updateThreadState = React.useCallback(
    (
      conversationPublicId: string,
      updater: (prev: CachedConversationThreadState | null) => CachedConversationThreadState,
    ) => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const prev = store.threadsByConvId.get(conversationPublicId) ?? null;
      const next = updater(prev);
      putLruConversationThreadCache(
        store.threadsByConvId,
        conversationPublicId,
        next,
        store.mediaObjectUrlsByMsgId,
      );
      bumpThreadVersion();
    },
    [bumpThreadVersion, currentUserPublicId],
  );

  const getCachedPeerKeyBundle = React.useCallback(
    (peerPublicId: string): UserE2eeKeyBundleDto | null => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const norm = peerPublicId.trim().toLowerCase();
      const entry = store.peerKeyBundlesByUserId.get(norm);
      if (!entry) {
        return null;
      }
      if (Date.now() > entry.expiresAt) {
        store.peerKeyBundlesByUserId.delete(norm);
        return null;
      }
      return entry.bundle;
    },
    [currentUserPublicId],
  );

  const ensurePeerKeyBundle = React.useCallback(
    async (
      peerPublicId: string,
      options?: { readonly forceRefresh?: boolean },
    ): Promise<UserE2eeKeyBundleDto | null> => {
      const norm = peerPublicId.trim().toLowerCase();
      if (!options?.forceRefresh) {
        const cached = getCachedPeerKeyBundle(norm);
        if (cached) {
          return cached;
        }
      }

      const existingPromise = inFlightPeerKeysRef.current.get(norm);
      if (existingPromise) {
        return existingPromise;
      }

      const promise = (async (): Promise<UserE2eeKeyBundleDto | null> => {
        const store = getOrInitUserChatRamCache(currentUserPublicId);
        try {
          const res = await authFetch(
            `/api/v1/e2ee/users/${encodeURIComponent(peerPublicId)}/keys`,
          );
          if (!res.ok) {
            return store.peerKeyBundlesByUserId.get(norm)?.bundle ?? null;
          }
          const bundle = (await res.json()) as UserE2eeKeyBundleDto;
          store.peerKeyBundlesByUserId.set(norm, {
            bundle,
            expiresAt: Date.now() + PEER_KEY_BUNDLE_CACHE_TTL_MS,
          });
          bumpThreadVersion();
          return bundle;
        } catch {
          return store.peerKeyBundlesByUserId.get(norm)?.bundle ?? null;
        } finally {
          inFlightPeerKeysRef.current.delete(norm);
        }
      })();

      inFlightPeerKeysRef.current.set(norm, promise);
      return promise;
    },
    [bumpThreadVersion, currentUserPublicId, getCachedPeerKeyBundle],
  );

  /**
   * Load own public key bundle and lazily check PIN key backup status:
   * - Uses the E2EE Bootstrap singleton to avoid duplicate `POST /api/v1/e2ee/devices` calls.
   * - Only calls `GET /api/v1/e2ee/backup` when `bundle.hasKeyBackup === true` and this device has not restored that backup yet (or when `forceBackupFetch` is set).
   */
  const refreshOwnE2eeStatus = React.useCallback(
    async (options?: {
      readonly forceBackupFetch?: boolean;
      readonly forceRefresh?: boolean;
    }): Promise<UserE2eeKeyBundleDto | null> => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const mustFetch = Boolean(options?.forceRefresh || options?.forceBackupFetch);
      if (!mustFetch && store.ownKeyBundle !== null) {
        return store.ownKeyBundle;
      }
      if (inFlightOwnStatusRef.current && !mustFetch) {
        return inFlightOwnStatusRef.current;
      }

      const task = (async (): Promise<UserE2eeKeyBundleDto | null> => {
        const startEpoch = getChatRamCacheEpoch();
        const targetStore = getOrInitUserChatRamCache(currentUserPublicId);
        await ensureE2eeDeviceRegisteredSingleton(currentUserPublicId);
        try {
          const [keysRes, localBackup] = await Promise.all([
            authFetch(`/api/v1/e2ee/users/${encodeURIComponent(currentUserPublicId)}/keys`),
            getBackupDeviceKeyMaterial(currentUserPublicId),
          ]);

          if (getChatRamCacheEpoch() !== startEpoch) {
            return null;
          }
          if (!keysRes.ok) {
            return targetStore.ownKeyBundle;
          }

          const bundle = (await keysRes.json()) as UserE2eeKeyBundleDto;
          if (getChatRamCacheEpoch() !== startEpoch) {
            return null;
          }
          const prevPinSyncState = pinSyncStateRef.current;
          targetStore.ownKeyBundle = bundle;
          ownKeyBundleRef.current = bundle;
          setOwnKeyBundleState(bundle);

          const alreadyRestoredLocally = Boolean(
            localBackup &&
            bundle.backupKeyFingerprint &&
            localBackup.keyFingerprint.toLowerCase() === bundle.backupKeyFingerprint.toLowerCase(),
          );
          targetStore.hasLocalRestoredBackup = alreadyRestoredLocally;
          setHasLocalRestoredBackupState(alreadyRestoredLocally);
          const nextPinSyncState = resolvePinSyncState(bundle, alreadyRestoredLocally);
          pinSyncStateRef.current = nextPinSyncState;

          // If `loadConversations` finished before `needs_restore` was known, immediately update preview labels to prompt for the PIN.
          if (nextPinSyncState === 'needs_restore' && prevPinSyncState !== 'needs_restore') {
            const allLoadedConvs = [...primaryConvsRef.current, ...pendingConvsRef.current];
            const patchedPreviews: Array<readonly [string, string]> = [];
            for (const conv of allLoadedConvs) {
              if (!conv.lastMessage || conv.lastMessage.recalledAt !== null) {
                continue;
              }
              const trackedSource = previewSourceByConvIdRef.current.get(conv.public_id);
              const cachedDec = targetStore.decryptedMessagesByCacheKey.get(
                buildMessageDecryptCacheKey(conv.lastMessage),
              );
              if (trackedSource?.decryptionFailed || cachedDec?.decryptionFailed) {
                const plaintext = trackedSource?.plaintext ?? cachedDec?.plaintext ?? '';
                previewSourceByConvIdRef.current.set(conv.public_id, {
                  dto: conv.lastMessage,
                  plaintext,
                  decryptionFailed: true,
                });
                patchedPreviews.push([
                  conv.public_id,
                  getConversationPreviewText(conv.lastMessage, plaintext, true, {
                    needsPinSync: true,
                    messages: i18nMessagesRef.current,
                  }),
                ]);
              }
            }
            if (patchedPreviews.length > 0) {
              setPreviewsByConvId((prev) => {
                const next = { ...prev };
                for (const [cid, text] of patchedPreviews) {
                  next[cid] = text;
                }
                return next;
              });
            }
          }

          if (!bundle.hasKeyBackup) {
            targetStore.serverKeyBackup = null;
            setServerKeyBackupState(null);
            return bundle;
          }

          if (!alreadyRestoredLocally || options?.forceBackupFetch) {
            const backup = await fetchServerKeyBackupLazySingleton(currentUserPublicId, {
              hasKeyBackupOnServer: bundle.hasKeyBackup,
              expectedBackupFingerprint: bundle.backupKeyFingerprint,
              forceRefresh: options?.forceBackupFetch,
            });
            if (getChatRamCacheEpoch() !== startEpoch) {
              return null;
            }
            targetStore.serverKeyBackup = backup;
            setServerKeyBackupState(backup);
          }

          return bundle;
        } catch {
          return getChatRamCacheEpoch() === startEpoch ? targetStore.ownKeyBundle : null;
        }
      })();

      inFlightOwnStatusRef.current = task;
      try {
        return await task;
      } finally {
        if (inFlightOwnStatusRef.current === task) {
          inFlightOwnStatusRef.current = null;
        }
      }
    },
    [currentUserPublicId, setPreviewsByConvId],
  );

  /**
   * Lightly refresh the peer's key bundle when sending/editing a message if no Sync Key (`isSyncKey === true`) is cached,
   * preventing missed Sync Keys newly configured by the peer (with a 15s per-peer cooldown to avoid API spam).
   */
  const ensureFreshPeerKeyBundleForEncryption = React.useCallback(
    async (peerPublicId: string): Promise<UserE2eeKeyBundleDto | null> => {
      const initial = await ensurePeerKeyBundle(peerPublicId);
      if (initial && initial.devices.some((d) => d.isSyncKey)) {
        return initial;
      }
      const norm = peerPublicId.trim().toLowerCase();
      const lastRefreshAt = peerSyncKeyRefreshAtRef.current.get(norm) ?? 0;
      const nowMs = Date.now();
      if (nowMs - lastRefreshAt < PEER_SYNC_KEY_REFRESH_COOLDOWN_MS) {
        return initial;
      }
      peerSyncKeyRefreshAtRef.current.set(norm, nowMs);
      return (await ensurePeerKeyBundle(peerPublicId, { forceRefresh: true })) ?? initial;
    },
    [ensurePeerKeyBundle],
  );

  /**
   * Collect all other devices and the sender's own Sync Key for key wrapping (`wrappedKeys`),
   * ensuring 100% of sent/edited messages can be unlocked after PIN sync on another device.
   */
  const buildOwnSenderOtherDevices = React.useCallback(
    async (ownBundle: UserE2eeKeyBundleDto | null): Promise<E2eeTargetDevicePublicKey[]> => {
      const result: E2eeTargetDevicePublicKey[] = [...(ownBundle?.devices ?? [])];
      const seen = new Set(result.map((d) => d.keyFingerprint));
      const localBackup = await getBackupDeviceKeyMaterial(currentUserPublicId);
      if (localBackup && !seen.has(localBackup.keyFingerprint)) {
        result.unshift({
          devicePublicId: localBackup.devicePublicId,
          keyFingerprint: localBackup.keyFingerprint,
          isSyncKey: true,
          identityPublicKeyJwk: localBackup.identityPublicKeyJwk,
          signingPublicKeyJwk: localBackup.signingPublicKeyJwk,
        });
      }
      return result;
    },
    [currentUserPublicId],
  );

  /**
   * Decrypt a single E2EE message with memoization keyed by `(messagePublicId, editedAt, recalledAt)`:
   * - Verifies the ECDSA signature against both active devices and the sender's registered `historicalSigningKeys`.
   * - Attempts decryption using all valid private keys in IndexedDB (device key, PIN sync key, and bootstrap key).
   * - On `UNTRUSTED_SIGNING_KEY` caused by a stale key cache, refreshes the sender's key bundle once and retries.
   */
  const decryptSingleMessageCached = React.useCallback(
    async (
      dto: ChatMessageDto,
      senderBundleOrDevices?: UserE2eeKeyBundleDto | readonly E2eeTargetDevicePublicKey[] | null,
    ): Promise<DecryptedMessageViewItem> => {
      if (dto.recalledAt) {
        return {
          dto,
          plaintext: i18nMessagesRef.current.messages.previews.recalled,
          decryptionFailed: false,
        };
      }
      if (dto.messageType === 'call_event') {
        return {
          dto,
          plaintext: formatCallEventLabel(dto.callEventMeta, i18nMessagesRef.current),
          decryptionFailed: false,
        };
      }
      if (!dto.ciphertext || !dto.cryptoHeader) {
        return {
          dto,
          plaintext: i18nMessagesRef.current.messages.previews.unavailable,
          decryptionFailed: false,
        };
      }

      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const cacheKey = buildMessageDecryptCacheKey(dto);
      const cached = store.decryptedMessagesByCacheKey.get(cacheKey);
      if (cached && !cached.decryptionFailed) {
        return {
          dto,
          plaintext: cached.plaintext,
          ...(cached.media ? { media: cached.media } : {}),
          ...(cached.replyTo ? { replyTo: cached.replyTo } : {}),
          ...(cached.forwarded ? { forwarded: true } : {}),
          decryptionFailed: false,
        };
      }

      const expectedSenderDevices = Array.isArray(senderBundleOrDevices)
        ? senderBundleOrDevices
        : buildVerificationDevices(
            senderBundleOrDevices as UserE2eeKeyBundleDto | null | undefined,
          );

      const attemptDecrypt = async (
        devicesForVerify: readonly E2eeTargetDevicePublicKey[] | undefined,
      ) => {
        await getOrCreatePrimaryDeviceKeyMaterial(currentUserPublicId);
        const localMaterials = await listLocalDeviceKeyMaterials(currentUserPublicId);
        return decryptDirectMessage({
          conversationPublicId: dto.conversationPublicId,
          senderPublicId: dto.senderPublicId,
          clientMsgId: dto.clientMsgId,
          ciphertext: dto.ciphertext!,
          cryptoHeader: dto.cryptoHeader!,
          receiverKeyMaterials: localMaterials,
          expectedSenderDevices: devicesForVerify,
        });
      };

      try {
        let decrypted;
        try {
          decrypted = await attemptDecrypt(expectedSenderDevices);
        } catch (firstError) {
          if (
            firstError instanceof E2eeCryptoError &&
            firstError.code === 'UNTRUSTED_SIGNING_KEY'
          ) {
            const refreshedBundle = dto.isOwnMessage
              ? await refreshOwnE2eeStatus({ forceRefresh: true })
              : await ensurePeerKeyBundle(dto.senderPublicId, { forceRefresh: true });
            const refreshedDevices = buildVerificationDevices(refreshedBundle);
            decrypted = await attemptDecrypt(refreshedDevices);
          } else {
            throw firstError;
          }
        }

        putLruDecryptedMessageCache(store.decryptedMessagesByCacheKey, cacheKey, {
          plaintext: decrypted.text,
          ...(decrypted.media ? { media: decrypted.media } : {}),
          ...(decrypted.replyTo ? { replyTo: decrypted.replyTo } : {}),
          ...(decrypted.forwarded ? { forwarded: true } : {}),
          decryptionFailed: false,
        });

        return {
          dto,
          plaintext: decrypted.text,
          ...(decrypted.media ? { media: decrypted.media } : {}),
          ...(decrypted.replyTo ? { replyTo: decrypted.replyTo } : {}),
          ...(decrypted.forwarded ? { forwarded: true } : {}),
          decryptionFailed: false,
        };
      } catch {
        return {
          dto,
          plaintext: i18nMessagesRef.current.messages.thread.pinRestoreBanner,
          decryptionFailed: true,
        };
      }
    },
    [currentUserPublicId, ensurePeerKeyBundle, refreshOwnE2eeStatus],
  );

  const resolveConversationById = React.useCallback(
    (conversationPublicId: string): ConversationSummaryDto | null => {
      if (selectedConvRef.current?.public_id === conversationPublicId) {
        return selectedConvRef.current;
      }
      return (
        primaryConvsRef.current.find((c) => c.public_id === conversationPublicId) ??
        pendingConvsRef.current.find((c) => c.public_id === conversationPublicId) ??
        null
      );
    },
    [],
  );

  const checkCanAutoMarkRead = React.useCallback(
    (conversationPublicId: string, targetSeq: number): boolean => {
      const visibilityState = typeof document !== 'undefined' ? document.visibilityState : 'hidden';
      const windowHasFocus =
        typeof document !== 'undefined' && typeof document.hasFocus === 'function'
          ? document.hasFocus()
          : true;
      return canAutoMarkConversationRead({
        pathname: pathnameRef.current,
        isMessagesViewportActive: isMessagesViewportActiveRef.current,
        selectedConversation: selectedConvRef.current,
        floatingActiveConversationPublicId: floatingActiveConvIdRef.current,
        floatingConversation: resolveConversationById(conversationPublicId),
        targetConversationPublicId: conversationPublicId,
        targetSeq,
        documentVisibilityState: visibilityState,
        windowHasFocus,
      });
    },
    [resolveConversationById],
  );

  /**
   * Mark a conversation as read with instant Optimistic UI (0ms):
   * - Immediately clears the unread dot in the left sidebar and decrements the TopBar badge.
   * - Fires `POST /api/v1/conversations/[id]/read` in the background (deduplicated by `(convId, targetSeq)`).
   */
  const markConversationReadOptimistic = React.useCallback(
    async (conversationPublicId: string, explicitTargetSeq?: number) => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const targetConv =
        primaryConvsRef.current.find((c) => c.public_id === conversationPublicId) ??
        (selectedConvRef.current?.public_id === conversationPublicId
          ? selectedConvRef.current
          : null);

      const targetSeq = explicitTargetSeq ?? targetConv?.lastSeq ?? 0;
      if (targetSeq <= 0) {
        return;
      }

      if (targetConv && targetConv.myState.inboxState !== 'primary') {
        return;
      }

      const currentMyReadSeq = targetConv?.myState.lastReadSeq ?? 0;
      const currentClearedBeforeSeq = targetConv?.myState.clearedBeforeSeq ?? 0;
      const effectiveReadFloor = Math.max(currentMyReadSeq, currentClearedBeforeSeq);
      const wasTrackedUnread = store.unreadPrimaryConvIds.has(conversationPublicId);
      const wasUnread = wasTrackedUnread || (targetConv ? isConversationUnread(targetConv) : false);

      // Do not auto-send `/read` for messages at or below `clearedBeforeSeq` to avoid leaking false read receipts.
      if (targetSeq <= effectiveReadFloor && !wasUnread) {
        return;
      }

      if (targetSeq > effectiveReadFloor || wasUnread) {
        const nextReadSeq = Math.max(currentMyReadSeq, targetSeq);
        store.unreadPrimaryConvIds.delete(conversationPublicId);

        setPrimaryConversations((prev) =>
          prev.map((c) =>
            c.public_id === conversationPublicId
              ? {
                  ...c,
                  myState: {
                    ...c.myState,
                    lastReadSeq: Math.max(c.myState.lastReadSeq, nextReadSeq),
                  },
                }
              : c,
          ),
        );

        if (selectedConvRef.current?.public_id === conversationPublicId) {
          selectConversation({
            ...selectedConvRef.current,
            myState: {
              ...selectedConvRef.current.myState,
              lastReadSeq: Math.max(selectedConvRef.current.myState.lastReadSeq, nextReadSeq),
            },
          });
        }

        if (wasUnread) {
          setUnreadConversationsCount((count) =>
            Math.min(Math.max(0, count - 1), store.unreadPrimaryConvIds.size),
          );
        }
      }

      const lastSentSeq = store.lastSentReadSeqByConvId.get(conversationPublicId) ?? 0;
      if (targetSeq <= lastSentSeq) {
        return;
      }

      const existingReq = inFlightReadReqRef.current.get(conversationPublicId);
      if (existingReq) {
        return existingReq;
      }

      store.lastSentReadSeqByConvId.set(conversationPublicId, targetSeq);

      const reqPromise = (async () => {
        const targetStore = getOrInitUserChatRamCache(currentUserPublicId);
        try {
          const res = await authFetch(
            `/api/v1/conversations/${encodeURIComponent(conversationPublicId)}/read`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ lastReadSeq: targetSeq }),
            },
          );
          if (!res.ok) {
            return;
          }
          const data = (await res.json()) as MarkConversationReadResult;
          targetStore.lastSentReadSeqByConvId.set(
            conversationPublicId,
            Math.max(lastSentSeq, data.lastReadSeq),
          );

          if (typeof data.unreadConversationsCount === 'number') {
            setUnreadConversationsCount(data.unreadConversationsCount);
          }

          setPrimaryConversations((prev) =>
            prev.map((c) =>
              c.public_id === conversationPublicId
                ? {
                    ...c,
                    myState: {
                      ...c.myState,
                      lastReadSeq: Math.max(c.myState.lastReadSeq, data.lastReadSeq),
                    },
                    peerLastReadSeq: data.peerLastReadSeq,
                  }
                : c,
            ),
          );

          if (selectedConvRef.current?.public_id === conversationPublicId) {
            selectConversation({
              ...selectedConvRef.current,
              myState: {
                ...selectedConvRef.current.myState,
                lastReadSeq: Math.max(
                  selectedConvRef.current.myState.lastReadSeq,
                  data.lastReadSeq,
                ),
              },
              peerLastReadSeq: data.peerLastReadSeq,
            });
          }
        } catch {
          // Keep optimistic UI state.
        } finally {
          inFlightReadReqRef.current.delete(conversationPublicId);
        }
      })();

      inFlightReadReqRef.current.set(conversationPublicId, reqPromise);
      return reqPromise;
    },
    [currentUserPublicId, selectConversation, setPrimaryConversations, setUnreadConversationsCount],
  );

  const loadConversations = React.useCallback(
    async (tabToLoad: 'primary' | 'pending', options?: { readonly background?: boolean }) => {
      const startEpoch = getChatRamCacheEpoch();
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const alreadyLoaded =
        tabToLoad === 'primary' ? store.hasLoadedPrimary : store.hasLoadedPending;
      if (!options?.background && !alreadyLoaded) {
        setLoadingConversationsByTab((prev) => ({ ...prev, [tabToLoad]: true }));
      }

      try {
        const response = await authFetch(`/api/v1/conversations?tab=${tabToLoad}&limit=30`);
        if (!response.ok || getChatRamCacheEpoch() !== startEpoch) {
          return;
        }
        const data = (await response.json()) as ConversationListResult;
        if (getChatRamCacheEpoch() !== startEpoch) {
          return;
        }
        const targetStore = getOrInitUserChatRamCache(currentUserPublicId);

        let normalizedItems: readonly ConversationSummaryDto[] = data.items;
        if (tabToLoad === 'primary') {
          normalizedItems = data.items.map((item) => {
            const locallyReadSeq = targetStore.lastSentReadSeqByConvId.get(item.public_id) ?? 0;
            if (locallyReadSeq > item.myState.lastReadSeq) {
              return {
                ...item,
                myState: {
                  ...item.myState,
                  lastReadSeq: locallyReadSeq,
                },
              };
            }
            return item;
          });

          targetStore.hasLoadedPrimary = true;
          setHasLoadedPrimaryState(true);
          const sortedPrimary = sortPrimaryConversationsWithPins(normalizedItems);
          setPrimaryConversations(sortedPrimary);

          targetStore.unreadPrimaryConvIds.clear();
          for (const convItem of sortedPrimary) {
            if (isConversationUnreadForBadge(convItem)) {
              targetStore.unreadPrimaryConvIds.add(convItem.public_id);
            }
          }
        } else {
          targetStore.hasLoadedPending = true;
          setHasLoadedPendingState(true);
          setPendingConversations(data.items);
        }

        setPendingCount(data.pendingCount);
        if (typeof data.unreadConversationsCount === 'number') {
          if (tabToLoad === 'primary' && inFlightReadReqRef.current.size > 0) {
            setUnreadConversationsCount(targetStore.unreadPrimaryConvIds.size);
          } else {
            setUnreadConversationsCount(
              Math.max(data.unreadConversationsCount, targetStore.unreadPrimaryConvIds.size),
            );
          }
        }

        // Resync `selectedConversation` if an active conversation is present in the newly fetched list.
        const currentSelected = selectedConvRef.current;
        if (currentSelected) {
          const updatedSelected = normalizedItems.find(
            (c) => c.public_id === currentSelected.public_id,
          );
          if (updatedSelected) {
            selectConversation(updatedSelected);
          }
        }

        const needsPinSyncNow = pinSyncStateRef.current === 'needs_restore';
        const activeMessages = i18nMessagesRef.current;
        const previewEntries = await Promise.all(
          data.items.map(async (conv) => {
            if (!conv.lastMessage) {
              previewSourceByConvIdRef.current.set(conv.public_id, {
                dto: null,
                plaintext: '',
                decryptionFailed: false,
              });
              return [
                conv.public_id,
                getConversationPreviewText(null, undefined, undefined, {
                  messages: activeMessages,
                }),
              ] as const;
            }
            if (conv.lastMessage.recalledAt !== null) {
              previewSourceByConvIdRef.current.set(conv.public_id, {
                dto: conv.lastMessage,
                plaintext: '',
                decryptionFailed: false,
              });
              return [
                conv.public_id,
                getConversationPreviewText(conv.lastMessage, '', false, {
                  messages: activeMessages,
                }),
              ] as const;
            }
            const cachedPeer = !conv.lastMessage.isOwnMessage
              ? getCachedPeerKeyBundle(conv.peer.public_id)
              : null;
            const dec = await decryptSingleMessageCached(
              conv.lastMessage,
              conv.lastMessage.isOwnMessage ? ownKeyBundleRef.current : cachedPeer,
            );
            previewSourceByConvIdRef.current.set(conv.public_id, {
              dto: conv.lastMessage,
              plaintext: dec.plaintext,
              decryptionFailed: dec.decryptionFailed,
            });
            return [
              conv.public_id,
              getConversationPreviewText(conv.lastMessage, dec.plaintext, dec.decryptionFailed, {
                needsPinSync: needsPinSyncNow,
                messages: i18nMessagesRef.current,
              }),
            ] as const;
          }),
        );

        if (getChatRamCacheEpoch() !== startEpoch) {
          return;
        }
        setPreviewsByConvId((prev) => {
          const next = { ...prev };
          for (const [cid, text] of previewEntries) {
            next[cid] = text;
          }
          return next;
        });

        if (tabToLoad === 'primary' && data.items.length > 0 && activeStatusEnabled) {
          const peerIds = data.items
            .filter(
              (item) => !item.isAwaitingPeerAcceptance && item.myState.inboxState === 'primary',
            )
            .map((item) => item.peer.public_id);

          if (peerIds.length > 0) {
            const presRes = await authFetch('/api/v1/presence/query', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ userPublicIds: peerIds }),
            });
            if (presRes.ok && getChatRamCacheEpoch() === startEpoch) {
              const presData = (await presRes.json()) as {
                readonly presences?: Record<string, PresenceStatusDto | null>;
              };
              if (presData.presences && getChatRamCacheEpoch() === startEpoch) {
                setPresences((prev) => ({
                  ...prev,
                  ...presData.presences,
                }));
              }
            }
          }
        }
      } catch {
        // Ignore transient network errors; retain data in the in-memory cache.
      } finally {
        setLoadingConversationsByTab((prev) => ({ ...prev, [tabToLoad]: false }));
      }
    },
    [
      activeStatusEnabled,
      currentUserPublicId,
      decryptSingleMessageCached,
      getCachedPeerKeyBundle,
      selectConversation,
      setPendingConversations,
      setPendingCount,
      setPresences,
      setPreviewsByConvId,
      setPrimaryConversations,
      setUnreadConversationsCount,
    ],
  );

  /**
   * Delta-sync new messages (`?afterSeq=...`) in the background WITHOUT triggering full-thread loading state.
   */
  const deltaSyncConversationThread = React.useCallback(
    async (conversationPublicId: string, peerPublicId?: string) => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const existingThread = store.threadsByConvId.get(conversationPublicId);
      if (!existingThread || !existingThread.hasInitialized) {
        return;
      }

      const lastKnownSeq = existingThread.highestSeq;
      const startEpoch = getChatRamCacheEpoch();
      try {
        const [msgRes, peerBundle] = await Promise.all([
          authFetch(
            `/api/v1/conversations/${encodeURIComponent(conversationPublicId)}/messages?afterSeq=${lastKnownSeq}&limit=50`,
          ),
          peerPublicId ? ensurePeerKeyBundle(peerPublicId) : Promise.resolve(null),
        ]);

        if (getChatRamCacheEpoch() !== startEpoch || !msgRes.ok) {
          return;
        }
        const data = (await msgRes.json()) as MessageListResult;
        if (getChatRamCacheEpoch() !== startEpoch || data.items.length === 0) {
          return;
        }

        const decryptedNew = await Promise.all(
          data.items.map((item) => {
            const senderBundle = item.isOwnMessage ? ownKeyBundleRef.current : peerBundle;
            return decryptSingleMessageCached(item, senderBundle);
          }),
        );
        if (getChatRamCacheEpoch() !== startEpoch) {
          return;
        }

        let nextHighestSeq = lastKnownSeq;
        for (const item of data.items) {
          if (item.seq > nextHighestSeq) {
            nextHighestSeq = item.seq;
          }
        }

        updateThreadState(conversationPublicId, (prev) => {
          const baseItems = prev?.items ?? [];
          const byClientMsgId = new Map(baseItems.map((m) => [m.dto.clientMsgId, m]));
          for (const incoming of decryptedNew) {
            byClientMsgId.set(incoming.dto.clientMsgId, incoming);
          }
          const merged = Array.from(byClientMsgId.values()).sort((a, b) => a.dto.seq - b.dto.seq);
          return {
            conversationPublicId,
            items: merged,
            nextBeforeSeq: prev?.nextBeforeSeq ?? null,
            highestSeq: Math.max(prev?.highestSeq ?? 0, nextHighestSeq),
            hasInitialized: true,
            loadingInitial: false,
            loadingOlder: prev?.loadingOlder ?? false,
            lastAccessedAt: Date.now(),
          };
        });

        const latest = decryptedNew[decryptedNew.length - 1];
        if (latest) {
          previewSourceByConvIdRef.current.set(conversationPublicId, {
            dto: latest.dto,
            plaintext: latest.plaintext,
            decryptionFailed: latest.decryptionFailed,
          });
          setPreviewsByConvId((prev) => ({
            ...prev,
            [conversationPublicId]: getConversationPreviewText(
              latest.dto,
              latest.plaintext,
              latest.decryptionFailed,
              {
                needsPinSync: pinSyncStateRef.current === 'needs_restore',
                messages: i18nMessagesRef.current,
              },
            ),
          }));

          // Only auto-mark messages as read if they can ACTUALLY BE DISPLAYED on screen
          // (preserves read-receipt semantics: never mark messages hidden behind a pending PIN restore as read).
          const highestVisibleNewSeq = computeHighestVisibleMessageSeq(decryptedNew);
          if (
            !latest.dto.isOwnMessage &&
            highestVisibleNewSeq > 0 &&
            checkCanAutoMarkRead(conversationPublicId, highestVisibleNewSeq)
          ) {
            void markConversationReadOptimistic(conversationPublicId, highestVisibleNewSeq);
          }
        }
      } catch {
        // Ignore transient network errors.
      }
    },
    [
      checkCanAutoMarkRead,
      currentUserPublicId,
      decryptSingleMessageCached,
      ensurePeerKeyBundle,
      markConversationReadOptimistic,
      setPreviewsByConvId,
      updateThreadState,
    ],
  );

  /**
   * Open a conversation message thread:
   * - If already in the in-memory cache (`hasInitialized === true`): render INSTANTLY (0ms, no loading spinner)
   *   and run `deltaSyncConversationThread` silently in the background.
   * - On first open: wait for `ensureE2eeDeviceRegisteredSingleton`, fetch the latest page (`limit = 25`), and decrypt.
   * - Deduplicates concurrent loads via `inFlightThreadLoadByConvRef` and guarantees `loadingInitial: false` in `finally`.
   */
  const resolveSafeAutoReadSeq = React.useCallback(
    (
      conv: ConversationSummaryDto,
      threadItems?: readonly DecryptedMessageViewItem[] | null,
    ): number => {
      const needsPin = pinSyncStateRef.current === 'needs_restore';
      if (needsPin) {
        // New browser session before PIN entry: ONLY mark messages as read up to the latest message actually renderable on screen.
        return threadItems && threadItems.length > 0
          ? computeHighestVisibleMessageSeq(threadItems)
          : 0;
      }
      if (threadItems && threadItems.some((m) => m.decryptionFailed)) {
        return computeHighestVisibleMessageSeq(threadItems);
      }
      return threadItems && threadItems.length > 0
        ? computeHighestVisibleMessageSeq(threadItems)
        : conv.lastSeq;
    },
    [],
  );

  const getPinnedState = React.useCallback(
    (conversationPublicId: string): CachedPinnedMessagesState | null => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      return store.pinnedByConvId.get(conversationPublicId) ?? null;
    },
    [currentUserPublicId],
  );

  const loadPinnedMessages = React.useCallback(
    async (
      conversationPublicId: string,
      options?: { readonly force?: boolean },
    ): Promise<CachedPinnedMessagesState | null> => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const cached = store.pinnedByConvId.get(conversationPublicId) ?? null;
      if (cached && cached.hasLoaded && !options?.force) {
        return cached;
      }

      const existing = inFlightPinsLoadRef.current.get(conversationPublicId);
      if (existing && !options?.force) {
        return existing;
      }

      const conv = resolveConversationById(conversationPublicId);
      if (conv && (conv.myState.inboxState !== 'primary' || conv.isAwaitingPeerAcceptance)) {
        const emptyState: CachedPinnedMessagesState = {
          conversationPublicId,
          items: [],
          totalPinnedCount: 0,
          hiddenPinnedCount: 0,
          maxPinnedMessages: MAX_PINNED_MESSAGES,
          loading: false,
          hasLoaded: true,
        };
        store.pinnedByConvId.set(conversationPublicId, emptyState);
        bumpThreadVersion();
        return emptyState;
      }

      store.pinnedByConvId.set(conversationPublicId, {
        conversationPublicId,
        items: cached?.items ?? [],
        totalPinnedCount: cached?.totalPinnedCount ?? 0,
        hiddenPinnedCount: cached?.hiddenPinnedCount ?? 0,
        maxPinnedMessages: MAX_PINNED_MESSAGES,
        loading: true,
        hasLoaded: cached?.hasLoaded ?? false,
      });
      bumpThreadVersion();

      const task = (async (): Promise<CachedPinnedMessagesState | null> => {
        try {
          const peerId = resolveConversationById(conversationPublicId)?.peer.public_id;
          const [res, peerBundle] = await Promise.all([
            authFetch(`/api/v1/conversations/${encodeURIComponent(conversationPublicId)}/pins`),
            peerId ? ensurePeerKeyBundle(peerId) : Promise.resolve(null),
          ]);
          if (!res.ok) {
            return store.pinnedByConvId.get(conversationPublicId) ?? null;
          }
          const data = (await res.json()) as PinnedMessagesListResult;
          const decryptedItems: DecryptedPinnedMessageViewItem[] = await Promise.all(
            data.items.map(async (entry) => {
              const senderBundle = entry.message.isOwnMessage
                ? ownKeyBundleRef.current
                : peerBundle;
              const dec = await decryptSingleMessageCached(entry.message, senderBundle);
              return {
                message: dec,
                pinnedAt: entry.pinnedAt,
                pinnedByPublicId: entry.pinnedByPublicId,
              };
            }),
          );

          const nextState: CachedPinnedMessagesState = {
            conversationPublicId,
            items: decryptedItems,
            totalPinnedCount: data.totalPinnedCount,
            hiddenPinnedCount: data.hiddenPinnedCount,
            maxPinnedMessages: data.maxPinnedMessages,
            loading: false,
            hasLoaded: true,
          };
          getOrInitUserChatRamCache(currentUserPublicId).pinnedByConvId.set(
            conversationPublicId,
            nextState,
          );
          bumpThreadVersion();
          return nextState;
        } catch {
          const fallback =
            getOrInitUserChatRamCache(currentUserPublicId).pinnedByConvId.get(conversationPublicId);
          if (fallback) {
            getOrInitUserChatRamCache(currentUserPublicId).pinnedByConvId.set(
              conversationPublicId,
              { ...fallback, loading: false },
            );
            bumpThreadVersion();
          }
          return fallback ?? null;
        } finally {
          inFlightPinsLoadRef.current.delete(conversationPublicId);
        }
      })();

      inFlightPinsLoadRef.current.set(conversationPublicId, task);
      return task;
    },
    [
      bumpThreadVersion,
      currentUserPublicId,
      decryptSingleMessageCached,
      ensurePeerKeyBundle,
      resolveConversationById,
    ],
  );

  const openConversationThread = React.useCallback(
    async (conv: ConversationSummaryDto, options?: { readonly forceReload?: boolean }) => {
      selectConversation(conv);
      if (conv.myState.inboxState === 'primary' && !conv.isAwaitingPeerAcceptance) {
        void loadPinnedMessages(conv.public_id, { force: options?.forceReload });
      }

      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const cachedThread = store.threadsByConvId.get(conv.public_id);

      // While PIN sync is pending (`needs_restore`), DO NOT auto-mark as read using raw `conv.lastSeq` before decryption finishes.
      const preDecryptSafeSeq = resolveSafeAutoReadSeq(
        conv,
        cachedThread?.hasInitialized ? cachedThread.items : null,
      );
      if (
        conv.myState.inboxState === 'primary' &&
        preDecryptSafeSeq > 0 &&
        (isConversationUnread(conv) || checkCanAutoMarkRead(conv.public_id, preDecryptSafeSeq))
      ) {
        void markConversationReadOptimistic(conv.public_id, preDecryptSafeSeq);
      }
      if (
        cachedThread &&
        cachedThread.hasInitialized &&
        !cachedThread.errorMessage &&
        !options?.forceReload
      ) {
        updateThreadState(conv.public_id, (prev) => ({
          ...(prev ?? cachedThread),
          loadingInitial: false,
          errorMessage: null,
          lastAccessedAt: Date.now(),
        }));
        void ensurePeerKeyBundle(conv.peer.public_id);
        void deltaSyncConversationThread(conv.public_id, conv.peer.public_id);
        return;
      }

      const existingLoad = inFlightThreadLoadByConvRef.current.get(conv.public_id);
      if (existingLoad && !options?.forceReload) {
        return existingLoad;
      }

      if (
        activeThreadOpenAbortRef.current &&
        activeThreadOpenAbortRef.current.convId !== conv.public_id
      ) {
        activeThreadOpenAbortRef.current.controller.abort();
        activeThreadOpenAbortRef.current = null;
      }
      const abortController = new AbortController();
      activeThreadOpenAbortRef.current = {
        convId: conv.public_id,
        controller: abortController,
      };
      const startEpoch = getChatRamCacheEpoch();

      updateThreadState(conv.public_id, (prev) => ({
        conversationPublicId: conv.public_id,
        items: prev?.items ?? [],
        nextBeforeSeq: prev?.nextBeforeSeq ?? null,
        highestSeq: prev?.highestSeq ?? 0,
        hasInitialized: prev?.hasInitialized ?? false,
        loadingInitial: (prev?.items.length ?? 0) === 0,
        loadingOlder: false,
        errorMessage: null,
        lastAccessedAt: Date.now(),
      }));

      const loadPromise = (async () => {
        try {
          await ensureE2eeDeviceRegisteredSingleton(currentUserPublicId);
          if (abortController.signal.aborted || getChatRamCacheEpoch() !== startEpoch) {
            return;
          }
          const [msgRes, currentPeerBundle] = await Promise.all([
            authFetch(
              `/api/v1/conversations/${encodeURIComponent(conv.public_id)}/messages?limit=${DEFAULT_MESSAGES_PAGE_LIMIT}`,
              { signal: abortController.signal },
            ),
            ensurePeerKeyBundle(conv.peer.public_id),
            ownKeyBundleRef.current
              ? Promise.resolve(ownKeyBundleRef.current)
              : refreshOwnE2eeStatus(),
          ]);

          if (abortController.signal.aborted || getChatRamCacheEpoch() !== startEpoch) {
            return;
          }

          if (!msgRes.ok) {
            updateThreadState(conv.public_id, (prev) => ({
              conversationPublicId: conv.public_id,
              items: prev?.items ?? [],
              nextBeforeSeq: prev?.nextBeforeSeq ?? null,
              highestSeq: prev?.highestSeq ?? 0,
              hasInitialized: (prev?.items.length ?? 0) > 0,
              loadingInitial: false,
              loadingOlder: false,
              errorMessage: i18nMessagesRef.current.messages.errors.loadConversation,
              lastAccessedAt: Date.now(),
            }));
            return;
          }

          const msgData = (await msgRes.json()) as MessageListResult;
          if (abortController.signal.aborted || getChatRamCacheEpoch() !== startEpoch) {
            return;
          }
          const decryptedItems = await Promise.all(
            msgData.items.map((item) => {
              const senderBundle = item.isOwnMessage ? ownKeyBundleRef.current : currentPeerBundle;
              return decryptSingleMessageCached(item, senderBundle);
            }),
          );
          if (abortController.signal.aborted || getChatRamCacheEpoch() !== startEpoch) {
            return;
          }

          let highestSeq = conv.lastSeq;
          for (const item of msgData.items) {
            if (item.seq > highestSeq) {
              highestSeq = item.seq;
            }
          }
          const highestVisibleSeq = computeHighestVisibleMessageSeq(decryptedItems);

          updateThreadState(conv.public_id, () => ({
            conversationPublicId: conv.public_id,
            items: decryptedItems,
            nextBeforeSeq: msgData.nextCursor,
            highestSeq,
            hasInitialized: true,
            loadingInitial: false,
            loadingOlder: false,
            errorMessage: null,
            lastAccessedAt: Date.now(),
          }));

          const effectiveReadFloor = Math.max(
            conv.myState.lastReadSeq,
            conv.myState.clearedBeforeSeq ?? 0,
          );
          if (
            conv.myState.inboxState === 'primary' &&
            highestVisibleSeq > effectiveReadFloor &&
            checkCanAutoMarkRead(conv.public_id, highestVisibleSeq)
          ) {
            void markConversationReadOptimistic(conv.public_id, highestVisibleSeq);
          }
        } catch {
          if (abortController.signal.aborted || getChatRamCacheEpoch() !== startEpoch) {
            return;
          }
          updateThreadState(conv.public_id, (prev) => ({
            conversationPublicId: conv.public_id,
            items: prev?.items ?? [],
            nextBeforeSeq: prev?.nextBeforeSeq ?? null,
            highestSeq: prev?.highestSeq ?? 0,
            hasInitialized: (prev?.items.length ?? 0) > 0,
            loadingInitial: false,
            loadingOlder: false,
            errorMessage: i18nMessagesRef.current.messages.errors.loadConversation,
            lastAccessedAt: Date.now(),
          }));
        } finally {
          inFlightThreadLoadByConvRef.current.delete(conv.public_id);
          if (activeThreadOpenAbortRef.current?.controller === abortController) {
            activeThreadOpenAbortRef.current = null;
          }
          if (getChatRamCacheEpoch() === startEpoch) {
            updateThreadState(conv.public_id, (prev) => {
              if (!prev || !prev.loadingInitial) {
                return (
                  prev ?? {
                    conversationPublicId: conv.public_id,
                    items: [],
                    nextBeforeSeq: null,
                    highestSeq: 0,
                    hasInitialized: false,
                    loadingInitial: false,
                    loadingOlder: false,
                    errorMessage: null,
                    lastAccessedAt: Date.now(),
                  }
                );
              }
              return {
                ...prev,
                loadingInitial: false,
              };
            });
          }
        }
      })();

      inFlightThreadLoadByConvRef.current.set(conv.public_id, loadPromise);
      return loadPromise;
    },
    [
      checkCanAutoMarkRead,
      currentUserPublicId,
      decryptSingleMessageCached,
      deltaSyncConversationThread,
      ensurePeerKeyBundle,
      loadPinnedMessages,
      markConversationReadOptimistic,
      refreshOwnE2eeStatus,
      resolveSafeAutoReadSeq,
      selectConversation,
      updateThreadState,
    ],
  );

  /**
   * Load older message pages (`beforeSeq`, `limit = 25`) when the user scrolls to the top of the chat pane.
   */
  const loadOlderMessages = React.useCallback(
    async (conversationPublicId: string): Promise<boolean> => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const currentThread = store.threadsByConvId.get(conversationPublicId);
      if (
        !currentThread ||
        !currentThread.hasInitialized ||
        currentThread.loadingOlder ||
        currentThread.nextBeforeSeq === null
      ) {
        return false;
      }

      const cursorToFetch = currentThread.nextBeforeSeq;
      const peerId =
        selectedConvRef.current?.public_id === conversationPublicId
          ? selectedConvRef.current.peer.public_id
          : primaryConvsRef.current.find((c) => c.public_id === conversationPublicId)?.peer
              .public_id;

      updateThreadState(conversationPublicId, (prev) => ({
        ...(prev ?? currentThread),
        loadingOlder: true,
        lastAccessedAt: Date.now(),
      }));

      try {
        const [msgRes, peerBundle] = await Promise.all([
          authFetch(
            `/api/v1/conversations/${encodeURIComponent(conversationPublicId)}/messages?beforeSeq=${cursorToFetch}&limit=${DEFAULT_MESSAGES_PAGE_LIMIT}`,
          ),
          peerId ? ensurePeerKeyBundle(peerId) : Promise.resolve(null),
        ]);

        if (!msgRes.ok) {
          updateThreadState(conversationPublicId, (prev) => ({
            ...(prev ?? currentThread),
            loadingOlder: false,
          }));
          return false;
        }

        const msgData = (await msgRes.json()) as MessageListResult;
        const decryptedOlder = await Promise.all(
          msgData.items.map((item) => {
            const senderBundle = item.isOwnMessage ? ownKeyBundleRef.current : peerBundle;
            return decryptSingleMessageCached(item, senderBundle);
          }),
        );

        let addedCount = 0;
        updateThreadState(conversationPublicId, (prev) => {
          const base = prev ?? currentThread;
          const existingClientMsgIds = new Set(base.items.map((m) => m.dto.clientMsgId));
          const uniqueOlder = decryptedOlder.filter(
            (m) => !existingClientMsgIds.has(m.dto.clientMsgId),
          );
          addedCount = uniqueOlder.length;
          const merged = [...uniqueOlder, ...base.items].sort((a, b) => a.dto.seq - b.dto.seq);
          return {
            ...base,
            items: merged,
            nextBeforeSeq: msgData.nextCursor,
            loadingOlder: false,
            lastAccessedAt: Date.now(),
          };
        });

        return addedCount > 0;
      } catch {
        updateThreadState(conversationPublicId, (prev) => ({
          ...(prev ?? currentThread),
          loadingOlder: false,
        }));
        return false;
      }
    },
    [currentUserPublicId, decryptSingleMessageCached, ensurePeerKeyBundle, updateThreadState],
  );

  /**
   * Send a text message with instant Optimistic UI (0ms) and retry support on network failure:
   * - Renders the message bubble immediately from in-memory plaintext without waiting for a round-trip or re-decryption.
   * - On 201 response: updates `public_id` and `seq` in place and populates `decryptedMessagesByCacheKey`.
   */
  const sendOptimisticTextMessage = React.useCallback(
    async (params: {
      readonly conversation: ConversationSummaryDto;
      readonly plaintext: string;
      readonly replyTo?: DecryptedMessageReplyPayload | null;
      readonly retryClientMsgId?: string;
    }) => {
      const trimmed = params.plaintext.trim();
      if (!trimmed) {
        return;
      }

      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const convId = params.conversation.public_id;
      const peerPublicId = params.conversation.peer.public_id;
      const clientMsgId =
        params.retryClientMsgId ??
        `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      const nowIso = new Date().toISOString();
      const replyToPayload = params.replyTo ?? undefined;

      const currentThread = store.threadsByConvId.get(convId);
      const optimisticSeq =
        Math.max(currentThread?.highestSeq ?? 0, params.conversation.lastSeq) + 1;

      const optimisticItem: DecryptedMessageViewItem = {
        dto: {
          public_id: clientMsgId,
          conversationPublicId: convId,
          senderPublicId: currentUserPublicId,
          isOwnMessage: true,
          seq: optimisticSeq,
          clientMsgId,
          messageType: 'text',
          ciphertext: null,
          cryptoHeader: null,
          reactions: [],
          replyToMeta: replyToPayload
            ? {
                messagePublicId: replyToPayload.messagePublicId,
                senderPublicId: replyToPayload.senderPublicId,
                seq: 0,
                messageType: replyToPayload.messageType,
                recalledAt: null,
                deletedForViewer: false,
              }
            : null,
          isPinned: false,
          editCount: 0,
          editedAt: null,
          recalledAt: null,
          createdAt: nowIso,
        },
        plaintext: trimmed,
        ...(replyToPayload ? { replyTo: replyToPayload } : {}),
        decryptionFailed: false,
        sending: true,
        sendError: null,
      };

      updateThreadState(convId, (prev) => {
        const baseItems = prev?.items ?? [];
        const exists = baseItems.some((m) => m.dto.clientMsgId === clientMsgId);
        const nextItems = exists
          ? baseItems.map((m) => (m.dto.clientMsgId === clientMsgId ? optimisticItem : m))
          : [...baseItems, optimisticItem];

        return {
          conversationPublicId: convId,
          items: nextItems,
          nextBeforeSeq: prev?.nextBeforeSeq ?? null,
          highestSeq: Math.max(prev?.highestSeq ?? 0, optimisticSeq),
          hasInitialized: true,
          loadingInitial: false,
          loadingOlder: prev?.loadingOlder ?? false,
          lastAccessedAt: Date.now(),
        };
      });

      previewSourceByConvIdRef.current.set(convId, {
        dto: optimisticItem.dto,
        plaintext: trimmed,
        decryptionFailed: false,
      });
      setPreviewsByConvId((prev) => ({
        ...prev,
        [convId]: getConversationPreviewText(optimisticItem.dto, trimmed, false, {
          messages: i18nMessagesRef.current,
        }),
      }));

      try {
        await ensureE2eeDeviceRegisteredSingleton(currentUserPublicId);
        const [senderDevice, peerKeyBundle, ownBundle] = await Promise.all([
          getOrCreatePrimaryDeviceKeyMaterial(currentUserPublicId),
          ensureFreshPeerKeyBundleForEncryption(peerPublicId),
          ownKeyBundleRef.current
            ? Promise.resolve(ownKeyBundleRef.current)
            : refreshOwnE2eeStatus({ forceRefresh: true }),
        ]);

        if (!peerKeyBundle || peerKeyBundle.devices.length === 0) {
          throw new Error(
            interpolateTemplate(i18nMessagesRef.current.messages.thread.recipientNotReadyCompact, {
              handle: params.conversation.peer.handle,
            }),
          );
        }

        const senderOtherDevices = await buildOwnSenderOtherDevices(ownBundle);

        const envelope = await encryptDirectMessage({
          conversationPublicId: convId,
          senderPublicId: currentUserPublicId,
          clientMsgId,
          plaintext: trimmed,
          ...(replyToPayload ? { replyTo: replyToPayload } : {}),
          senderDevice,
          recipientDevices: peerKeyBundle.devices,
          senderOtherDevices,
          sentAt: nowIso,
        });

        const response = await authFetch(
          `/api/v1/conversations/${encodeURIComponent(convId)}/messages`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              clientMsgId,
              messageType: 'text',
              ciphertext: envelope.ciphertext,
              cryptoHeader: envelope.cryptoHeader,
              ...(replyToPayload ? { replyToMessagePublicId: replyToPayload.messagePublicId } : {}),
            }),
          },
        );

        if (!response.ok) {
          throw new Error(
            await parseAndTranslateChatApiError(
              response,
              i18nMessagesRef.current,
              'messages.errors.sendMessage',
            ),
          );
        }

        const data = (await response.json()) as SendMessageResult;
        const targetStore = getOrInitUserChatRamCache(currentUserPublicId);

        // Pre-populate the decryption cache under the canonical server `public_id` so we never re-decrypt our own message.
        putLruDecryptedMessageCache(
          targetStore.decryptedMessagesByCacheKey,
          buildMessageDecryptCacheKey(data.message),
          {
            plaintext: trimmed,
            ...(replyToPayload ? { replyTo: replyToPayload } : {}),
            decryptionFailed: false,
          },
        );

        targetStore.lastSentReadSeqByConvId.set(
          convId,
          Math.max(targetStore.lastSentReadSeqByConvId.get(convId) ?? 0, data.message.seq),
        );

        updateThreadState(convId, (prev) => {
          const baseItems = prev?.items ?? [];
          const updatedItems = baseItems
            .map((item) =>
              item.dto.clientMsgId === clientMsgId
                ? {
                    dto: data.message,
                    plaintext: trimmed,
                    ...(replyToPayload ? { replyTo: replyToPayload } : {}),
                    decryptionFailed: false,
                    sending: false,
                    sendError: null,
                  }
                : item,
            )
            .sort((a, b) => a.dto.seq - b.dto.seq);

          return {
            conversationPublicId: convId,
            items: updatedItems,
            nextBeforeSeq: prev?.nextBeforeSeq ?? null,
            highestSeq: Math.max(prev?.highestSeq ?? 0, data.message.seq),
            hasInitialized: true,
            loadingInitial: false,
            loadingOlder: prev?.loadingOlder ?? false,
            lastAccessedAt: Date.now(),
          };
        });

        if (selectedConvRef.current?.public_id === convId) {
          selectConversation(data.conversation);
        }

        setPrimaryConversations((prev) => {
          const filtered = prev.filter((c) => c.public_id !== convId);
          return sortPrimaryConversationsWithPins([data.conversation, ...filtered]);
        });
      } catch (error) {
        const message = formatChatThrownError(
          error,
          i18nMessagesRef.current,
          'messages.errors.sendMessageRetry',
        );
        updateThreadState(convId, (prev) => {
          const baseItems = prev?.items ?? [];
          return {
            conversationPublicId: convId,
            items: baseItems.map((item) =>
              item.dto.clientMsgId === clientMsgId
                ? {
                    ...item,
                    sending: false,
                    sendError: message,
                  }
                : item,
            ),
            nextBeforeSeq: prev?.nextBeforeSeq ?? null,
            highestSeq: prev?.highestSeq ?? 0,
            hasInitialized: true,
            loadingInitial: false,
            loadingOlder: prev?.loadingOlder ?? false,
            lastAccessedAt: Date.now(),
          };
        });
        throw error instanceof E2eeCryptoError ? new Error(message) : error;
      }
    },
    [
      buildOwnSenderOtherDevices,
      currentUserPublicId,
      ensureFreshPeerKeyBundleForEncryption,
      refreshOwnE2eeStatus,
      selectConversation,
      setPreviewsByConvId,
      setPrimaryConversations,
      updateThreadState,
    ],
  );

  const getCachedMediaObjectUrl = React.useCallback(
    (messagePublicId: string): string | null => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      return store.mediaObjectUrlsByMsgId.get(messagePublicId)?.objectUrl ?? null;
    },
    [currentUserPublicId],
  );

  /**
   * Download attachment ciphertext through the BOLA-protected gateway, verify SHA-256 cross-check fail-closed,
   * decrypt AES-256-GCM in memory, and return a temporary ObjectURL (LRU-evicted at max 60 URLs).
   * Never makes network requests for recalled messages or messages still locked behind a PIN (`decryptionFailed`).
   */
  const resolveMessageMediaObjectUrl = React.useCallback(
    async (message: DecryptedMessageViewItem): Promise<string | null> => {
      const media = message.media;
      if (
        !media ||
        message.decryptionFailed ||
        message.dto.recalledAt !== null ||
        message.sending ||
        message.dto.seq <= 0
      ) {
        return null;
      }

      const msgId = message.dto.public_id;
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const cached = store.mediaObjectUrlsByMsgId.get(msgId);
      if (cached) {
        return cached.objectUrl;
      }

      const existing = inFlightMediaDownloadsRef.current.get(msgId);
      if (existing) {
        return existing;
      }

      const startEpoch = getChatRamCacheEpoch();
      const task = (async (): Promise<string | null> => {
        try {
          const grantRes = await authFetch(
            `/api/v1/messages/${encodeURIComponent(msgId)}/attachment`,
          );
          if (!grantRes.ok || getChatRamCacheEpoch() !== startEpoch) {
            return null;
          }
          const grant = (await grantRes.json()) as MessageAttachmentDownloadGrantDto;

          // Cross-verify SHA-256 between E2EE-signed metadata and the server record (fail-closed).
          if (grant.ciphertextSha256.toLowerCase() !== media.ciphertextSha256.toLowerCase()) {
            return null;
          }

          const binaryRes = grant.downloadUrl.startsWith('/')
            ? await authFetch(grant.downloadUrl)
            : await fetch(grant.downloadUrl, { credentials: 'omit' });
          if (!binaryRes.ok || getChatRamCacheEpoch() !== startEpoch) {
            return null;
          }

          const ciphertextBytes = new Uint8Array(await binaryRes.arrayBuffer());
          const plainBytes = await decryptMediaBinary({
            ciphertextBytes,
            fileKey: media.fileKey,
            fileIv: media.fileIv,
            expectedSha256: media.ciphertextSha256,
            conversationPublicId: message.dto.conversationPublicId,
            senderPublicId: message.dto.senderPublicId,
            clientMsgId: message.dto.clientMsgId,
            mediaKind: media.kind,
          });
          if (getChatRamCacheEpoch() !== startEpoch) {
            return null;
          }

          const decryptedBlob = new Blob([plainBytes], { type: media.mimeType });
          const objectUrl = URL.createObjectURL(decryptedBlob);

          if (getChatRamCacheEpoch() !== startEpoch) {
            try {
              URL.revokeObjectURL(objectUrl);
            } catch {
              // noop
            }
            return null;
          }

          const targetStore = getOrInitUserChatRamCache(currentUserPublicId);
          putLruMediaObjectUrlCache(targetStore.mediaObjectUrlsByMsgId, {
            messagePublicId: msgId,
            conversationPublicId: message.dto.conversationPublicId,
            objectUrl,
            mimeType: media.mimeType,
          });
          return objectUrl;
        } catch {
          return null;
        } finally {
          inFlightMediaDownloadsRef.current.delete(msgId);
        }
      })();

      inFlightMediaDownloadsRef.current.set(msgId, task);
      return task;
    },
    [currentUserPublicId],
  );

  const uploadEncryptedAttachmentBinary = React.useCallback(
    async (
      grant: CreateAttachmentUploadTokenResult,
      ciphertextBytes: Uint8Array<ArrayBuffer>,
    ): Promise<void> => {
      const payloadBlob = new Blob([ciphertextBytes], { type: 'application/octet-stream' });

      if (grant.uploadMode === 'vercel_blob') {
        if (!grant.clientToken) {
          throw new Error(i18nMessagesRef.current.messages.errors.initAttachmentUpload);
        }
        const { put: putVercelBlobClient } = await import('@vercel/blob/client');
        await putVercelBlobClient(grant.pathname, payloadBlob, {
          access: 'public',
          token: grant.clientToken,
          contentType: 'application/octet-stream',
          multipart: ciphertextBytes.byteLength > 4 * 1024 * 1024,
        });
        return;
      }

      if (!grant.uploadUrl) {
        throw new Error(i18nMessagesRef.current.messages.errors.initAttachmentUpload);
      }

      const uploadRes = await authFetch(grant.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: payloadBlob,
      });
      if (!uploadRes.ok) {
        throw new Error(
          await parseAndTranslateChatApiError(
            uploadRes,
            i18nMessagesRef.current,
            'messages.errors.uploadAttachment',
          ),
        );
      }
    },
    [],
  );

  /**
   * Send an E2EE HD image with instant Optimistic UI:
   * - Normalizes to HD (<= 2048px, EXIF/GPS stripped) and encrypts with AES-256-GCM in the browser.
   * - Requests an upload token -> uploads ciphertext directly to storage -> wraps the file key in the E2EE envelope (including the PIN Sync Key).
   */
  const sendOptimisticImageMessage = React.useCallback(
    async (params: {
      readonly conversation: ConversationSummaryDto;
      readonly file: File | Blob;
      readonly prepared?: PreparedHdImageResult;
      readonly replyTo?: DecryptedMessageReplyPayload | null;
    }) => {
      if (!params.conversation.canSendMedia) {
        throw new Error(i18nMessagesRef.current.messages.errors.pendingImageForbidden);
      }

      const startEpoch = getChatRamCacheEpoch();
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const convId = params.conversation.public_id;
      const peerPublicId = params.conversation.peer.public_id;
      const clientMsgId = `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      const nowIso = new Date().toISOString();
      const replyToPayload = params.replyTo ?? undefined;

      let prepared: PreparedHdImageResult;
      if (params.prepared) {
        prepared = params.prepared;
      } else {
        try {
          prepared = await prepareHdImageForEncryption(params.file);
        } catch (error) {
          throw new Error(
            formatChatThrownError(
              error,
              i18nMessagesRef.current,
              'messages.composer.sendImageFallbackError',
            ),
          );
        }
      }
      if (getChatRamCacheEpoch() !== startEpoch) {
        return;
      }
      const tempPreviewUrl = URL.createObjectURL(
        new Blob([prepared.plainBytes], { type: prepared.mimeType }),
      );

      const currentThread = store.threadsByConvId.get(convId);
      const optimisticSeq =
        Math.max(currentThread?.highestSeq ?? 0, params.conversation.lastSeq) + 1;

      const optimisticItem: DecryptedMessageViewItem = {
        dto: {
          public_id: clientMsgId,
          conversationPublicId: convId,
          senderPublicId: currentUserPublicId,
          isOwnMessage: true,
          seq: optimisticSeq,
          clientMsgId,
          messageType: 'image',
          ciphertext: null,
          cryptoHeader: null,
          reactions: [],
          replyToMeta: replyToPayload
            ? {
                messagePublicId: replyToPayload.messagePublicId,
                senderPublicId: replyToPayload.senderPublicId,
                seq: 0,
                messageType: replyToPayload.messageType,
                recalledAt: null,
                deletedForViewer: false,
              }
            : null,
          isPinned: false,
          editCount: 0,
          editedAt: null,
          recalledAt: null,
          createdAt: nowIso,
        },
        plaintext: '',
        media: {
          kind: 'image',
          attachmentPublicId: '00000000-0000-4000-8000-000000000000',
          fileKey: '',
          fileIv: '',
          ciphertextSha256: '',
          mimeType: prepared.mimeType,
          sizeBytes: prepared.sizeBytes,
          width: prepared.width,
          height: prepared.height,
          ...(prepared.thumbnailDataUrl ? { thumbnailDataUrl: prepared.thumbnailDataUrl } : {}),
        },
        ...(replyToPayload ? { replyTo: replyToPayload } : {}),
        localPreviewUrl: tempPreviewUrl,
        decryptionFailed: false,
        sending: true,
        sendError: null,
      };

      updateThreadState(convId, (prev) => ({
        conversationPublicId: convId,
        items: [...(prev?.items ?? []), optimisticItem],
        nextBeforeSeq: prev?.nextBeforeSeq ?? null,
        highestSeq: Math.max(prev?.highestSeq ?? 0, optimisticSeq),
        hasInitialized: true,
        loadingInitial: false,
        loadingOlder: prev?.loadingOlder ?? false,
        lastAccessedAt: Date.now(),
      }));

      previewSourceByConvIdRef.current.set(convId, {
        dto: optimisticItem.dto,
        plaintext: '',
        decryptionFailed: false,
      });
      setPreviewsByConvId((prev) => ({
        ...prev,
        [convId]: getConversationPreviewText(optimisticItem.dto, '', false, {
          messages: i18nMessagesRef.current,
        }),
      }));

      try {
        const encryptedBinary = await encryptMediaBinary({
          plainBytes: prepared.plainBytes,
          conversationPublicId: convId,
          senderPublicId: currentUserPublicId,
          clientMsgId,
          mediaKind: 'image',
        });

        const tokenRes = await authFetch(
          `/api/v1/conversations/${encodeURIComponent(convId)}/attachments/upload-token`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mediaKind: 'image',
              ciphertextSizeBytes: encryptedBinary.ciphertextSizeBytes,
              ciphertextSha256: encryptedBinary.ciphertextSha256,
            }),
          },
        );
        if (!tokenRes.ok) {
          throw new Error(
            await parseAndTranslateChatApiError(
              tokenRes,
              i18nMessagesRef.current,
              'messages.composer.sendImageFallbackError',
            ),
          );
        }

        const uploadGrant = (await tokenRes.json()) as CreateAttachmentUploadTokenResult;
        await uploadEncryptedAttachmentBinary(uploadGrant, encryptedBinary.ciphertextBytes);

        await ensureE2eeDeviceRegisteredSingleton(currentUserPublicId);
        const [senderDevice, peerKeyBundle, ownBundle] = await Promise.all([
          getOrCreatePrimaryDeviceKeyMaterial(currentUserPublicId),
          ensureFreshPeerKeyBundleForEncryption(peerPublicId),
          ownKeyBundleRef.current
            ? Promise.resolve(ownKeyBundleRef.current)
            : refreshOwnE2eeStatus({ forceRefresh: true }),
        ]);

        if (!peerKeyBundle || peerKeyBundle.devices.length === 0) {
          throw new Error(
            interpolateTemplate(i18nMessagesRef.current.messages.thread.recipientNotReadyCompact, {
              handle: params.conversation.peer.handle,
            }),
          );
        }

        const senderOtherDevices = await buildOwnSenderOtherDevices(ownBundle);
        const mediaPayload: DecryptedMessageMediaPayload = {
          kind: 'image',
          attachmentPublicId: uploadGrant.attachmentPublicId,
          fileKey: encryptedBinary.fileKey,
          fileIv: encryptedBinary.fileIv,
          ciphertextSha256: encryptedBinary.ciphertextSha256,
          mimeType: prepared.mimeType,
          sizeBytes: prepared.sizeBytes,
          width: prepared.width,
          height: prepared.height,
          ...(prepared.thumbnailDataUrl ? { thumbnailDataUrl: prepared.thumbnailDataUrl } : {}),
        };

        const envelope = await encryptDirectMessage({
          conversationPublicId: convId,
          senderPublicId: currentUserPublicId,
          clientMsgId,
          plaintext: '',
          media: mediaPayload,
          ...(replyToPayload ? { replyTo: replyToPayload } : {}),
          senderDevice,
          recipientDevices: peerKeyBundle.devices,
          senderOtherDevices,
          sentAt: nowIso,
        });

        const response = await authFetch(
          `/api/v1/conversations/${encodeURIComponent(convId)}/messages`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              clientMsgId,
              messageType: 'image',
              attachmentPublicId: uploadGrant.attachmentPublicId,
              ciphertext: envelope.ciphertext,
              cryptoHeader: envelope.cryptoHeader,
              ...(replyToPayload ? { replyToMessagePublicId: replyToPayload.messagePublicId } : {}),
            }),
          },
        );
        if (!response.ok) {
          throw new Error(
            await parseAndTranslateChatApiError(
              response,
              i18nMessagesRef.current,
              'messages.composer.sendImageFallbackError',
            ),
          );
        }

        const data = (await response.json()) as SendMessageResult;
        const targetStore = getOrInitUserChatRamCache(currentUserPublicId);

        putLruDecryptedMessageCache(
          targetStore.decryptedMessagesByCacheKey,
          buildMessageDecryptCacheKey(data.message),
          {
            plaintext: '',
            media: mediaPayload,
            ...(replyToPayload ? { replyTo: replyToPayload } : {}),
            decryptionFailed: false,
          },
        );

        // Transfer ObjectURL ownership to the canonical LRU cache keyed by `message.public_id`.
        putLruMediaObjectUrlCache(targetStore.mediaObjectUrlsByMsgId, {
          messagePublicId: data.message.public_id,
          conversationPublicId: convId,
          objectUrl: tempPreviewUrl,
          mimeType: prepared.mimeType,
        });

        targetStore.lastSentReadSeqByConvId.set(
          convId,
          Math.max(targetStore.lastSentReadSeqByConvId.get(convId) ?? 0, data.message.seq),
        );

        updateThreadState(convId, (prev) => {
          const baseItems = prev?.items ?? [];
          const updatedItems = baseItems
            .map((item) =>
              item.dto.clientMsgId === clientMsgId
                ? {
                    dto: data.message,
                    plaintext: '',
                    media: mediaPayload,
                    ...(replyToPayload ? { replyTo: replyToPayload } : {}),
                    decryptionFailed: false,
                    sending: false,
                    sendError: null,
                  }
                : item,
            )
            .sort((a, b) => a.dto.seq - b.dto.seq);

          return {
            conversationPublicId: convId,
            items: updatedItems,
            nextBeforeSeq: prev?.nextBeforeSeq ?? null,
            highestSeq: Math.max(prev?.highestSeq ?? 0, data.message.seq),
            hasInitialized: true,
            loadingInitial: false,
            loadingOlder: prev?.loadingOlder ?? false,
            lastAccessedAt: Date.now(),
          };
        });

        if (selectedConvRef.current?.public_id === convId) {
          selectConversation(data.conversation);
        }

        setPrimaryConversations((prev) => {
          const filtered = prev.filter((c) => c.public_id !== convId);
          return sortPrimaryConversationsWithPins([data.conversation, ...filtered]);
        });
      } catch (error) {
        try {
          URL.revokeObjectURL(tempPreviewUrl);
        } catch {
          // Ignore if already revoked.
        }
        if (getChatRamCacheEpoch() !== startEpoch) {
          throw error;
        }
        const message = formatChatThrownError(
          error,
          i18nMessagesRef.current,
          'messages.composer.sendImageFallbackError',
        );
        updateThreadState(convId, (prev) => ({
          conversationPublicId: convId,
          items: (prev?.items ?? []).map((item) =>
            item.dto.clientMsgId === clientMsgId
              ? {
                  ...item,
                  localPreviewUrl: undefined,
                  sending: false,
                  sendError: message,
                }
              : item,
          ),
          nextBeforeSeq: prev?.nextBeforeSeq ?? null,
          highestSeq: prev?.highestSeq ?? 0,
          hasInitialized: true,
          loadingInitial: false,
          loadingOlder: prev?.loadingOlder ?? false,
          lastAccessedAt: Date.now(),
        }));
        throw error instanceof E2eeCryptoError ? new Error(message) : error;
      }
    },
    [
      buildOwnSenderOtherDevices,
      currentUserPublicId,
      ensureFreshPeerKeyBundleForEncryption,
      refreshOwnE2eeStatus,
      selectConversation,
      setPreviewsByConvId,
      setPrimaryConversations,
      updateThreadState,
      uploadEncryptedAttachmentBinary,
    ],
  );

  /**
   * Send an E2EE voice message with instant Optimistic UI.
   */
  const sendOptimisticVoiceMessage = React.useCallback(
    async (params: {
      readonly conversation: ConversationSummaryDto;
      readonly audioBlob: Blob;
      readonly mimeType: string;
      readonly durationMs: number;
      readonly waveform: readonly number[];
      readonly replyTo?: DecryptedMessageReplyPayload | null;
    }) => {
      if (!params.conversation.canSendMedia) {
        throw new Error(i18nMessagesRef.current.messages.errors.pendingVoiceForbidden);
      }

      const rawBytes = new Uint8Array(await params.audioBlob.arrayBuffer());
      let validated;
      try {
        validated = validateVoiceBinaryInput({
          bytes: rawBytes,
          mimeType: params.mimeType,
          durationMs: params.durationMs,
        });
      } catch (error) {
        throw new Error(
          formatChatThrownError(
            error,
            i18nMessagesRef.current,
            'messages.composer.sendVoiceFallbackError',
          ),
        );
      }
      const normalizedWaveform = normalizeWaveformBars(params.waveform);

      const startEpochVoice = getChatRamCacheEpoch();
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const convId = params.conversation.public_id;
      const peerPublicId = params.conversation.peer.public_id;
      const clientMsgId = `voc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      const nowIso = new Date().toISOString();
      const replyToPayload = params.replyTo ?? undefined;
      if (getChatRamCacheEpoch() !== startEpochVoice) {
        return;
      }
      const tempAudioUrl = URL.createObjectURL(new Blob([rawBytes], { type: validated.mimeType }));

      const currentThread = store.threadsByConvId.get(convId);
      const optimisticSeq =
        Math.max(currentThread?.highestSeq ?? 0, params.conversation.lastSeq) + 1;

      const optimisticItem: DecryptedMessageViewItem = {
        dto: {
          public_id: clientMsgId,
          conversationPublicId: convId,
          senderPublicId: currentUserPublicId,
          isOwnMessage: true,
          seq: optimisticSeq,
          clientMsgId,
          messageType: 'voice',
          ciphertext: null,
          cryptoHeader: null,
          reactions: [],
          replyToMeta: replyToPayload
            ? {
                messagePublicId: replyToPayload.messagePublicId,
                senderPublicId: replyToPayload.senderPublicId,
                seq: 0,
                messageType: replyToPayload.messageType,
                recalledAt: null,
                deletedForViewer: false,
              }
            : null,
          isPinned: false,
          editCount: 0,
          editedAt: null,
          recalledAt: null,
          createdAt: nowIso,
        },
        plaintext: '',
        media: {
          kind: 'voice',
          attachmentPublicId: '00000000-0000-4000-8000-000000000000',
          fileKey: '',
          fileIv: '',
          ciphertextSha256: '',
          mimeType: validated.mimeType,
          sizeBytes: rawBytes.byteLength,
          durationMs: validated.durationMs,
          waveform: normalizedWaveform,
        },
        ...(replyToPayload ? { replyTo: replyToPayload } : {}),
        localPreviewUrl: tempAudioUrl,
        decryptionFailed: false,
        sending: true,
        sendError: null,
      };

      updateThreadState(convId, (prev) => ({
        conversationPublicId: convId,
        items: [...(prev?.items ?? []), optimisticItem],
        nextBeforeSeq: prev?.nextBeforeSeq ?? null,
        highestSeq: Math.max(prev?.highestSeq ?? 0, optimisticSeq),
        hasInitialized: true,
        loadingInitial: false,
        loadingOlder: prev?.loadingOlder ?? false,
        lastAccessedAt: Date.now(),
      }));

      previewSourceByConvIdRef.current.set(convId, {
        dto: optimisticItem.dto,
        plaintext: '',
        decryptionFailed: false,
      });
      setPreviewsByConvId((prev) => ({
        ...prev,
        [convId]: getConversationPreviewText(optimisticItem.dto, '', false, {
          messages: i18nMessagesRef.current,
        }),
      }));

      try {
        const encryptedBinary = await encryptMediaBinary({
          plainBytes: rawBytes,
          conversationPublicId: convId,
          senderPublicId: currentUserPublicId,
          clientMsgId,
          mediaKind: 'voice',
        });

        const tokenRes = await authFetch(
          `/api/v1/conversations/${encodeURIComponent(convId)}/attachments/upload-token`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mediaKind: 'voice',
              ciphertextSizeBytes: encryptedBinary.ciphertextSizeBytes,
              ciphertextSha256: encryptedBinary.ciphertextSha256,
            }),
          },
        );
        if (!tokenRes.ok) {
          throw new Error(
            await parseAndTranslateChatApiError(
              tokenRes,
              i18nMessagesRef.current,
              'messages.composer.sendVoiceFallbackError',
            ),
          );
        }

        const uploadGrant = (await tokenRes.json()) as CreateAttachmentUploadTokenResult;
        await uploadEncryptedAttachmentBinary(uploadGrant, encryptedBinary.ciphertextBytes);

        await ensureE2eeDeviceRegisteredSingleton(currentUserPublicId);
        const [senderDevice, peerKeyBundle, ownBundle] = await Promise.all([
          getOrCreatePrimaryDeviceKeyMaterial(currentUserPublicId),
          ensureFreshPeerKeyBundleForEncryption(peerPublicId),
          ownKeyBundleRef.current
            ? Promise.resolve(ownKeyBundleRef.current)
            : refreshOwnE2eeStatus({ forceRefresh: true }),
        ]);

        if (!peerKeyBundle || peerKeyBundle.devices.length === 0) {
          throw new Error(
            interpolateTemplate(i18nMessagesRef.current.messages.thread.recipientNotReadyCompact, {
              handle: params.conversation.peer.handle,
            }),
          );
        }

        const senderOtherDevices = await buildOwnSenderOtherDevices(ownBundle);
        const mediaPayload: DecryptedMessageMediaPayload = {
          kind: 'voice',
          attachmentPublicId: uploadGrant.attachmentPublicId,
          fileKey: encryptedBinary.fileKey,
          fileIv: encryptedBinary.fileIv,
          ciphertextSha256: encryptedBinary.ciphertextSha256,
          mimeType: validated.mimeType,
          sizeBytes: rawBytes.byteLength,
          durationMs: validated.durationMs,
          waveform: normalizedWaveform,
        };

        const envelope = await encryptDirectMessage({
          conversationPublicId: convId,
          senderPublicId: currentUserPublicId,
          clientMsgId,
          plaintext: '',
          media: mediaPayload,
          ...(replyToPayload ? { replyTo: replyToPayload } : {}),
          senderDevice,
          recipientDevices: peerKeyBundle.devices,
          senderOtherDevices,
          sentAt: nowIso,
        });

        const response = await authFetch(
          `/api/v1/conversations/${encodeURIComponent(convId)}/messages`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              clientMsgId,
              messageType: 'voice',
              attachmentPublicId: uploadGrant.attachmentPublicId,
              ciphertext: envelope.ciphertext,
              cryptoHeader: envelope.cryptoHeader,
              ...(replyToPayload ? { replyToMessagePublicId: replyToPayload.messagePublicId } : {}),
            }),
          },
        );
        if (!response.ok) {
          throw new Error(
            await parseAndTranslateChatApiError(
              response,
              i18nMessagesRef.current,
              'messages.composer.sendVoiceFallbackError',
            ),
          );
        }

        const data = (await response.json()) as SendMessageResult;
        const targetStore = getOrInitUserChatRamCache(currentUserPublicId);

        putLruDecryptedMessageCache(
          targetStore.decryptedMessagesByCacheKey,
          buildMessageDecryptCacheKey(data.message),
          {
            plaintext: '',
            media: mediaPayload,
            ...(replyToPayload ? { replyTo: replyToPayload } : {}),
            decryptionFailed: false,
          },
        );

        putLruMediaObjectUrlCache(targetStore.mediaObjectUrlsByMsgId, {
          messagePublicId: data.message.public_id,
          conversationPublicId: convId,
          objectUrl: tempAudioUrl,
          mimeType: validated.mimeType,
        });

        targetStore.lastSentReadSeqByConvId.set(
          convId,
          Math.max(targetStore.lastSentReadSeqByConvId.get(convId) ?? 0, data.message.seq),
        );

        updateThreadState(convId, (prev) => {
          const baseItems = prev?.items ?? [];
          const updatedItems = baseItems
            .map((item) =>
              item.dto.clientMsgId === clientMsgId
                ? {
                    dto: data.message,
                    plaintext: '',
                    media: mediaPayload,
                    ...(replyToPayload ? { replyTo: replyToPayload } : {}),
                    decryptionFailed: false,
                    sending: false,
                    sendError: null,
                  }
                : item,
            )
            .sort((a, b) => a.dto.seq - b.dto.seq);

          return {
            conversationPublicId: convId,
            items: updatedItems,
            nextBeforeSeq: prev?.nextBeforeSeq ?? null,
            highestSeq: Math.max(prev?.highestSeq ?? 0, data.message.seq),
            hasInitialized: true,
            loadingInitial: false,
            loadingOlder: prev?.loadingOlder ?? false,
            lastAccessedAt: Date.now(),
          };
        });

        if (selectedConvRef.current?.public_id === convId) {
          selectConversation(data.conversation);
        }

        setPrimaryConversations((prev) => {
          const filtered = prev.filter((c) => c.public_id !== convId);
          return sortPrimaryConversationsWithPins([data.conversation, ...filtered]);
        });
      } catch (error) {
        try {
          URL.revokeObjectURL(tempAudioUrl);
        } catch {
          // Ignore if already revoked.
        }
        if (getChatRamCacheEpoch() !== startEpochVoice) {
          throw error;
        }
        const message = formatChatThrownError(
          error,
          i18nMessagesRef.current,
          'messages.composer.sendVoiceFallbackError',
        );
        updateThreadState(convId, (prev) => ({
          conversationPublicId: convId,
          items: (prev?.items ?? []).map((item) =>
            item.dto.clientMsgId === clientMsgId
              ? {
                  ...item,
                  localPreviewUrl: undefined,
                  sending: false,
                  sendError: message,
                }
              : item,
          ),
          nextBeforeSeq: prev?.nextBeforeSeq ?? null,
          highestSeq: prev?.highestSeq ?? 0,
          hasInitialized: true,
          loadingInitial: false,
          loadingOlder: prev?.loadingOlder ?? false,
          lastAccessedAt: Date.now(),
        }));
        throw error instanceof E2eeCryptoError ? new Error(message) : error;
      }
    },
    [
      buildOwnSenderOtherDevices,
      currentUserPublicId,
      ensureFreshPeerKeyBundleForEncryption,
      refreshOwnE2eeStatus,
      selectConversation,
      setPreviewsByConvId,
      setPrimaryConversations,
      updateThreadState,
      uploadEncryptedAttachmentBinary,
    ],
  );

  /**
   * Fetch a single edited message record via `GET /api/v1/messages/[messagePublicId]`
   * and re-decrypt it in place in memory (without reloading the entire thread).
   */
  const syncSingleUpdatedMessageFromServer = React.useCallback(
    async (conversationPublicId: string, messagePublicId: string) => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const thread = store.threadsByConvId.get(conversationPublicId);
      const convSummary = resolveConversationById(conversationPublicId);
      const isInLoadedThread = Boolean(
        thread?.items.some((m) => m.dto.public_id === messagePublicId),
      );
      const isConversationPreviewMsg = convSummary?.lastMessage?.public_id === messagePublicId;

      if (!isInLoadedThread && !isConversationPreviewMsg) {
        return;
      }

      const existingReq = inFlightSingleMsgSyncRef.current.get(messagePublicId);
      if (existingReq) {
        return existingReq;
      }

      const task = (async () => {
        try {
          const peerPublicId = convSummary?.peer.public_id;
          const [res, peerBundle] = await Promise.all([
            authFetch(`/api/v1/messages/${encodeURIComponent(messagePublicId)}`),
            peerPublicId ? ensurePeerKeyBundle(peerPublicId) : Promise.resolve(null),
          ]);
          if (!res.ok) {
            return;
          }
          const body = (await res.json()) as { readonly message: ChatMessageDto };
          const updatedDto = body.message;
          const senderBundle = updatedDto.isOwnMessage ? ownKeyBundleRef.current : peerBundle;

          const decrypted = await decryptSingleMessageCached(updatedDto, senderBundle);

          if (store.threadsByConvId.has(conversationPublicId)) {
            updateThreadState(conversationPublicId, (prev) => {
              if (!prev) {
                return {
                  conversationPublicId,
                  items: [decrypted],
                  nextBeforeSeq: null,
                  highestSeq: updatedDto.seq,
                  hasInitialized: true,
                  loadingInitial: false,
                  loadingOlder: false,
                  lastAccessedAt: Date.now(),
                };
              }
              const nextItems = prev.items.map((item) =>
                item.dto.public_id === updatedDto.public_id ||
                item.dto.clientMsgId === updatedDto.clientMsgId
                  ? decrypted
                  : item,
              );
              return {
                ...prev,
                items: nextItems,
                lastAccessedAt: Date.now(),
              };
            });
          }

          const patchSummaryLastMessage = (c: ConversationSummaryDto): ConversationSummaryDto => {
            if (c.public_id !== conversationPublicId) {
              return c;
            }
            if (c.lastMessage?.public_id === updatedDto.public_id || updatedDto.seq >= c.lastSeq) {
              return {
                ...c,
                lastMessage: updatedDto,
              };
            }
            return c;
          };

          setPrimaryConversations((prev) => prev.map(patchSummaryLastMessage));
          setPendingConversations((prev) => prev.map(patchSummaryLastMessage));
          if (selectedConvRef.current?.public_id === conversationPublicId) {
            selectConversation(patchSummaryLastMessage(selectedConvRef.current));
          }

          const latestConv = resolveConversationById(conversationPublicId);
          if (
            !latestConv ||
            latestConv.lastMessage?.public_id === updatedDto.public_id ||
            updatedDto.seq >= latestConv.lastSeq
          ) {
            previewSourceByConvIdRef.current.set(conversationPublicId, {
              dto: updatedDto,
              plaintext: decrypted.plaintext,
              decryptionFailed: decrypted.decryptionFailed,
            });
            setPreviewsByConvId((prev) => ({
              ...prev,
              [conversationPublicId]: getConversationPreviewText(
                updatedDto,
                decrypted.plaintext,
                decrypted.decryptionFailed,
                {
                  needsPinSync: pinSyncStateRef.current === 'needs_restore',
                  messages: i18nMessagesRef.current,
                },
              ),
            }));
          }
        } catch {
          // Ignore transient network errors.
        } finally {
          inFlightSingleMsgSyncRef.current.delete(messagePublicId);
        }
      })();

      inFlightSingleMsgSyncRef.current.set(messagePublicId, task);
      return task;
    },
    [
      currentUserPublicId,
      decryptSingleMessageCached,
      ensurePeerKeyBundle,
      resolveConversationById,
      selectConversation,
      setPendingConversations,
      setPreviewsByConvId,
      setPrimaryConversations,
      updateThreadState,
    ],
  );

  const applyRecalledMessageLocally = React.useCallback(
    (
      conversationPublicId: string,
      messagePublicId: string,
      seq: number | null,
      recalledAt: string,
    ) => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      purgeDecryptedMessageCacheByPublicId(store.decryptedMessagesByCacheKey, messagePublicId);
      revokeMediaObjectUrlByMessageId(store.mediaObjectUrlsByMsgId, messagePublicId);

      if (store.threadsByConvId.has(conversationPublicId)) {
        updateThreadState(conversationPublicId, (prev) => {
          if (!prev) {
            return {
              conversationPublicId,
              items: [],
              nextBeforeSeq: null,
              highestSeq: seq ?? 0,
              hasInitialized: false,
              loadingInitial: false,
              loadingOlder: false,
              lastAccessedAt: Date.now(),
            };
          }
          return {
            ...prev,
            items: prev.items.map((item) => {
              if (item.dto.public_id === messagePublicId) {
                if (item.localPreviewUrl) {
                  try {
                    URL.revokeObjectURL(item.localPreviewUrl);
                  } catch {
                    // Ignore if already revoked.
                  }
                }
                return {
                  ...item,
                  dto: {
                    ...item.dto,
                    ciphertext: null,
                    cryptoHeader: null,
                    reactions: [],
                    isPinned: false,
                    recalledAt,
                  },
                  plaintext: i18nMessagesRef.current.messages.previews.recalled,
                  media: undefined,
                  localPreviewUrl: undefined,
                  decryptionFailed: false,
                };
              }

              // Immediately update reply quotes referencing the recalled message without a page reload.
              const repliesToRecalled =
                item.dto.replyToMeta?.messagePublicId === messagePublicId ||
                item.replyTo?.messagePublicId === messagePublicId;
              if (repliesToRecalled) {
                return {
                  ...item,
                  dto: {
                    ...item.dto,
                    replyToMeta: {
                      messagePublicId,
                      senderPublicId:
                        item.dto.replyToMeta?.senderPublicId ?? item.replyTo?.senderPublicId ?? '',
                      seq: item.dto.replyToMeta?.seq ?? seq ?? 0,
                      messageType:
                        item.dto.replyToMeta?.messageType ?? item.replyTo?.messageType ?? 'text',
                      recalledAt,
                      deletedForViewer: item.dto.replyToMeta?.deletedForViewer ?? false,
                    },
                  },
                };
              }

              return item;
            }),
            lastAccessedAt: Date.now(),
          };
        });
      }

      // Remove the recalled message from the in-memory pinned messages list (if present).
      const cachedPins = store.pinnedByConvId.get(conversationPublicId);
      if (cachedPins && cachedPins.items.some((p) => p.message.dto.public_id === messagePublicId)) {
        const nextItems = cachedPins.items.filter(
          (p) => p.message.dto.public_id !== messagePublicId,
        );
        store.pinnedByConvId.set(conversationPublicId, {
          ...cachedPins,
          items: nextItems,
          totalPinnedCount: Math.max(nextItems.length, cachedPins.totalPinnedCount - 1),
        });
      }

      const isMatchingLast = (c: ConversationSummaryDto): boolean => {
        if (c.public_id !== conversationPublicId) {
          return false;
        }
        if (c.lastMessage?.public_id === messagePublicId) {
          return true;
        }
        return seq !== null && c.lastSeq === seq;
      };

      let affectedPreview = false;
      const patchSummary = (c: ConversationSummaryDto): ConversationSummaryDto => {
        if (!isMatchingLast(c)) {
          return c;
        }
        affectedPreview = true;
        return {
          ...c,
          lastMessage: c.lastMessage
            ? {
                ...c.lastMessage,
                ciphertext: null,
                cryptoHeader: null,
                recalledAt,
              }
            : null,
        };
      };

      setPrimaryConversations((prev) => prev.map(patchSummary));
      setPendingConversations((prev) => prev.map(patchSummary));
      if (selectedConvRef.current && isMatchingLast(selectedConvRef.current)) {
        selectConversation(patchSummary(selectedConvRef.current));
      }

      if (affectedPreview) {
        const existingSource = previewSourceByConvIdRef.current.get(conversationPublicId);
        if (existingSource?.dto) {
          previewSourceByConvIdRef.current.set(conversationPublicId, {
            dto: {
              ...existingSource.dto,
              ciphertext: null,
              cryptoHeader: null,
              recalledAt,
            },
            plaintext: '',
            decryptionFailed: false,
          });
        }
        setPreviewsByConvId((prev) => ({
          ...prev,
          [conversationPublicId]: i18nMessagesRef.current.messages.previews.recalled,
        }));
      }
      bumpThreadVersion();
    },
    [
      bumpThreadVersion,
      currentUserPublicId,
      selectConversation,
      setPendingConversations,
      setPreviewsByConvId,
      setPrimaryConversations,
      updateThreadState,
    ],
  );

  const applyDeletedConversationLocally = React.useCallback(
    (
      conversationPublicId: string,
      serverCounts?: {
        readonly unreadConversationsCount?: number;
        readonly pendingCount?: number;
      },
    ) => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const wasUnreadPrimary =
        store.unreadPrimaryConvIds.has(conversationPublicId) ||
        primaryConvsRef.current.some(
          (c) => c.public_id === conversationPublicId && isConversationUnread(c),
        );
      const wasPending = pendingConvsRef.current.some((c) => c.public_id === conversationPublicId);

      const prevThreadToClear = store.threadsByConvId.get(conversationPublicId);
      if (prevThreadToClear) {
        for (const item of prevThreadToClear.items) {
          if (item.localPreviewUrl) {
            try {
              URL.revokeObjectURL(item.localPreviewUrl);
            } catch {
              // Ignore if already revoked.
            }
          }
        }
      }
      revokeMediaObjectUrlsByConversationId(store.mediaObjectUrlsByMsgId, conversationPublicId);
      store.threadsByConvId.delete(conversationPublicId);
      store.pinnedByConvId.delete(conversationPublicId);
      store.unreadPrimaryConvIds.delete(conversationPublicId);
      store.lastSentReadSeqByConvId.delete(conversationPublicId);
      previewSourceByConvIdRef.current.delete(conversationPublicId);

      if (selectedConvRef.current?.public_id === conversationPublicId) {
        selectConversation(null);
      }
      if (floatingActiveConvIdRef.current === conversationPublicId) {
        floatingActiveConvIdRef.current = null;
      }

      setPrimaryConversations((prev) => prev.filter((c) => c.public_id !== conversationPublicId));
      setPendingConversations((prev) => prev.filter((c) => c.public_id !== conversationPublicId));
      setPreviewsByConvId((prev) => {
        if (!(conversationPublicId in prev)) {
          return { ...prev };
        }
        const next = { ...prev };
        delete next[conversationPublicId];
        return next;
      });

      if (typeof serverCounts?.unreadConversationsCount === 'number') {
        setUnreadConversationsCount(serverCounts.unreadConversationsCount);
      } else if (wasUnreadPrimary) {
        setUnreadConversationsCount((count) =>
          Math.min(Math.max(0, count - 1), store.unreadPrimaryConvIds.size),
        );
      }

      if (typeof serverCounts?.pendingCount === 'number') {
        setPendingCount(serverCounts.pendingCount);
      } else if (wasPending) {
        setPendingCount((count) => Math.max(0, count - 1));
      }

      bumpThreadVersion();
    },
    [
      bumpThreadVersion,
      currentUserPublicId,
      selectConversation,
      setPendingConversations,
      setPendingCount,
      setPreviewsByConvId,
      setPrimaryConversations,
      setUnreadConversationsCount,
    ],
  );

  /**
   * Edit a text message within the 5-minute window (M10):
   * Generates a fresh 256-bit `contentKey`, fresh 96-bit IV, and ECDSA P-256 signature over the original AAD,
   * sends PATCH to the server, and immediately updates the in-memory cache and conversation preview.
   */
  const editTextMessage = React.useCallback(
    async (params: {
      readonly conversation: ConversationSummaryDto;
      readonly message: DecryptedMessageViewItem;
      readonly newPlaintext: string;
    }) => {
      const trimmed = params.newPlaintext.trim();
      if (!trimmed) {
        return;
      }

      const convId = params.conversation.public_id;
      const peerPublicId = params.conversation.peer.public_id;
      const targetMsgId = params.message.dto.public_id;

      await ensureE2eeDeviceRegisteredSingleton(currentUserPublicId);
      const [senderDevice, peerKeyBundle, ownBundle] = await Promise.all([
        getOrCreatePrimaryDeviceKeyMaterial(currentUserPublicId),
        ensureFreshPeerKeyBundleForEncryption(peerPublicId),
        ownKeyBundleRef.current
          ? Promise.resolve(ownKeyBundleRef.current)
          : refreshOwnE2eeStatus({ forceRefresh: true }),
      ]);

      if (!peerKeyBundle || peerKeyBundle.devices.length === 0) {
        throw new Error(
          interpolateTemplate(i18nMessagesRef.current.messages.thread.recipientNotReadyCompact, {
            handle: params.conversation.peer.handle,
          }),
        );
      }

      const senderOtherDevices = await buildOwnSenderOtherDevices(ownBundle);

      let envelope;
      try {
        envelope = await reEncryptEditedDirectMessage({
          conversationPublicId: convId,
          senderPublicId: currentUserPublicId,
          clientMsgId: params.message.dto.clientMsgId,
          plaintext: trimmed,
          ...(params.message.replyTo ? { replyTo: params.message.replyTo } : {}),
          ...(params.message.forwarded ? { forwarded: true } : {}),
          senderDevice,
          recipientDevices: peerKeyBundle.devices,
          senderOtherDevices,
          sentAt: params.message.dto.createdAt,
          previousIv: params.message.dto.cryptoHeader?.iv ?? null,
        });
      } catch (error) {
        throw new Error(
          formatChatThrownError(error, i18nMessagesRef.current, 'messages.errors.editMessage'),
        );
      }

      const response = await authFetch(`/api/v1/messages/${encodeURIComponent(targetMsgId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ciphertext: envelope.ciphertext,
          cryptoHeader: envelope.cryptoHeader,
        }),
      });

      if (!response.ok) {
        throw new Error(
          await parseAndTranslateChatApiError(
            response,
            i18nMessagesRef.current,
            'messages.errors.editMessage',
          ),
        );
      }

      const data = (await response.json()) as { readonly message: ChatMessageDto };
      const updatedDto = data.message;
      const store = getOrInitUserChatRamCache(currentUserPublicId);

      purgeDecryptedMessageCacheByPublicId(store.decryptedMessagesByCacheKey, updatedDto.public_id);
      putLruDecryptedMessageCache(
        store.decryptedMessagesByCacheKey,
        buildMessageDecryptCacheKey(updatedDto),
        {
          plaintext: trimmed,
          ...(params.message.replyTo ? { replyTo: params.message.replyTo } : {}),
          ...(params.message.forwarded ? { forwarded: true } : {}),
          decryptionFailed: false,
        },
      );

      if (store.threadsByConvId.has(convId)) {
        updateThreadState(convId, (prev) => {
          if (!prev) {
            return {
              conversationPublicId: convId,
              items: [
                {
                  dto: updatedDto,
                  plaintext: trimmed,
                  decryptionFailed: false,
                },
              ],
              nextBeforeSeq: null,
              highestSeq: updatedDto.seq,
              hasInitialized: true,
              loadingInitial: false,
              loadingOlder: false,
              lastAccessedAt: Date.now(),
            };
          }
          return {
            ...prev,
            items: prev.items.map((item) =>
              item.dto.public_id === updatedDto.public_id
                ? {
                    ...item,
                    dto: updatedDto,
                    plaintext: trimmed,
                    decryptionFailed: false,
                  }
                : item,
            ),
            lastAccessedAt: Date.now(),
          };
        });
      }

      const patchLastMsg = (c: ConversationSummaryDto): ConversationSummaryDto => {
        if (c.public_id !== convId) {
          return c;
        }
        if (c.lastMessage?.public_id === updatedDto.public_id || updatedDto.seq >= c.lastSeq) {
          return {
            ...c,
            lastMessage: updatedDto,
          };
        }
        return c;
      };
      setPrimaryConversations((prev) => prev.map(patchLastMsg));
      setPendingConversations((prev) => prev.map(patchLastMsg));
      if (selectedConvRef.current?.public_id === convId) {
        selectConversation(patchLastMsg(selectedConvRef.current));
      }

      const latestConv = resolveConversationById(convId);
      if (
        !latestConv ||
        latestConv.lastMessage?.public_id === updatedDto.public_id ||
        updatedDto.seq >= latestConv.lastSeq
      ) {
        previewSourceByConvIdRef.current.set(convId, {
          dto: updatedDto,
          plaintext: trimmed,
          decryptionFailed: false,
        });
        setPreviewsByConvId((prev) => ({
          ...prev,
          [convId]: getConversationPreviewText(updatedDto, trimmed, false, {
            messages: i18nMessagesRef.current,
          }),
        }));
      }
    },
    [
      buildOwnSenderOtherDevices,
      currentUserPublicId,
      ensureFreshPeerKeyBundleForEncryption,
      refreshOwnE2eeStatus,
      resolveConversationById,
      selectConversation,
      setPendingConversations,
      setPreviewsByConvId,
      setPrimaryConversations,
      updateThreadState,
    ],
  );

  /**
   * Recall a message within the 5-minute window (M10).
   */
  const recallMessage = React.useCallback(
    async (params: { readonly conversationPublicId: string; readonly messagePublicId: string }) => {
      const response = await authFetch(
        `/api/v1/messages/${encodeURIComponent(params.messagePublicId)}/recall`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        },
      );

      if (!response.ok) {
        throw new Error(
          await parseAndTranslateChatApiError(
            response,
            i18nMessagesRef.current,
            'messages.errors.recallMessage',
          ),
        );
      }

      const data = (await response.json()) as { readonly message: ChatMessageDto };
      applyRecalledMessageLocally(
        params.conversationPublicId,
        data.message.public_id,
        data.message.seq,
        data.message.recalledAt ?? new Date().toISOString(),
      );
    },
    [applyRecalledMessageLocally],
  );

  /**
   * Delete a single message for self only (Optimistic UI with safe rollback on error).
   */
  const deleteMessageForMe = React.useCallback(
    async (params: { readonly conversationPublicId: string; readonly messagePublicId: string }) => {
      const convId = params.conversationPublicId;
      const msgId = params.messagePublicId;
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const prevThread = store.threadsByConvId.get(convId) ?? null;
      const removedItem = prevThread?.items.find((m) => m.dto.public_id === msgId) ?? null;
      const removedIndex = prevThread?.items.findIndex((m) => m.dto.public_id === msgId) ?? -1;

      // Optimistic removal from the active chat thread.
      if (prevThread && removedItem) {
        updateThreadState(convId, (prev) => {
          if (!prev) {
            return prevThread;
          }
          return {
            ...prev,
            items: prev.items.filter((m) => m.dto.public_id !== msgId),
            lastAccessedAt: Date.now(),
          };
        });
      }

      try {
        const response = await authFetch(`/api/v1/messages/${encodeURIComponent(msgId)}/for-me`, {
          method: 'DELETE',
        });

        if (response.status === 404) {
          purgeDecryptedMessageCacheByPublicId(store.decryptedMessagesByCacheKey, msgId);
          revokeMediaObjectUrlByMessageId(store.mediaObjectUrlsByMsgId, msgId);
          if (removedItem?.localPreviewUrl) {
            try {
              URL.revokeObjectURL(removedItem.localPreviewUrl);
            } catch {
              // Ignore if already revoked.
            }
          }
          return;
        }

        if (!response.ok) {
          throw new Error(
            await parseAndTranslateChatApiError(
              response,
              i18nMessagesRef.current,
              'messages.errors.deleteMessage',
            ),
          );
        }

        const data = (await response.json()) as DeleteMessageForMeResult;
        purgeDecryptedMessageCacheByPublicId(store.decryptedMessagesByCacheKey, msgId);
        revokeMediaObjectUrlByMessageId(store.mediaObjectUrlsByMsgId, msgId);
        const cachedPinsOnDelete = store.pinnedByConvId.get(convId);
        if (
          cachedPinsOnDelete &&
          cachedPinsOnDelete.items.some((p) => p.message.dto.public_id === msgId)
        ) {
          store.pinnedByConvId.set(convId, {
            ...cachedPinsOnDelete,
            items: cachedPinsOnDelete.items.filter((p) => p.message.dto.public_id !== msgId),
          });
          bumpThreadVersion();
        }
        if (removedItem?.localPreviewUrl) {
          try {
            URL.revokeObjectURL(removedItem.localPreviewUrl);
          } catch {
            // Ignore if already revoked.
          }
        }

        if (typeof data.unreadConversationsCount === 'number') {
          setUnreadConversationsCount(data.unreadConversationsCount);
        }

        const nextLast = data.nextLastMessage;
        let nextPreviewText = getConversationPreviewText(null, undefined, undefined, {
          messages: i18nMessagesRef.current,
        });
        if (!nextLast) {
          previewSourceByConvIdRef.current.set(convId, {
            dto: null,
            plaintext: '',
            decryptionFailed: false,
          });
        } else if (nextLast.recalledAt !== null) {
          previewSourceByConvIdRef.current.set(convId, {
            dto: nextLast,
            plaintext: '',
            decryptionFailed: false,
          });
          nextPreviewText = i18nMessagesRef.current.messages.previews.recalled;
        } else {
          const conv = resolveConversationById(convId);
          const peerBundle =
            !nextLast.isOwnMessage && conv ? await ensurePeerKeyBundle(conv.peer.public_id) : null;
          const senderBundle = nextLast.isOwnMessage ? ownKeyBundleRef.current : peerBundle;
          const dec = await decryptSingleMessageCached(nextLast, senderBundle);
          previewSourceByConvIdRef.current.set(convId, {
            dto: nextLast,
            plaintext: dec.plaintext,
            decryptionFailed: dec.decryptionFailed,
          });
          nextPreviewText = getConversationPreviewText(
            nextLast,
            dec.plaintext,
            dec.decryptionFailed,
            {
              needsPinSync: pinSyncStateRef.current === 'needs_restore',
              messages: i18nMessagesRef.current,
            },
          );
        }

        const patchLastMessage = (c: ConversationSummaryDto): ConversationSummaryDto =>
          c.public_id === convId ? { ...c, lastMessage: nextLast } : c;

        setPrimaryConversations((prev) => prev.map(patchLastMessage));
        setPendingConversations((prev) => prev.map(patchLastMessage));
        if (selectedConvRef.current?.public_id === convId) {
          selectConversation(patchLastMessage(selectedConvRef.current));
        }

        setPreviewsByConvId((prev) => ({
          ...prev,
          [convId]: nextPreviewText,
        }));
      } catch (error) {
        // Roll back the failed message row if the API request fails.
        if (removedItem && removedIndex >= 0) {
          updateThreadState(convId, (prev) => {
            if (!prev) {
              return prevThread!;
            }
            if (prev.items.some((m) => m.dto.public_id === msgId)) {
              return prev;
            }
            const restored = [...prev.items, removedItem].sort((a, b) => a.dto.seq - b.dto.seq);
            return {
              ...prev,
              items: restored,
              lastAccessedAt: Date.now(),
            };
          });
        }
        throw error;
      }
    },
    [
      bumpThreadVersion,
      currentUserPublicId,
      decryptSingleMessageCached,
      ensurePeerKeyBundle,
      resolveConversationById,
      selectConversation,
      setPendingConversations,
      setPreviewsByConvId,
      setPrimaryConversations,
      setUnreadConversationsCount,
      updateThreadState,
    ],
  );

  /**
   * Delete a conversation for self (M10):
   * Removes it from the in-memory list, synchronously updates `unreadConversationsCount`,
   * and closes the active chat on both `/messages` and `FloatingMessagesWidget`.
   */
  const deleteConversationForMe = React.useCallback(
    async (conversationPublicId: string) => {
      const response = await authFetch(
        `/api/v1/conversations/${encodeURIComponent(conversationPublicId)}`,
        { method: 'DELETE' },
      );

      if (response.status === 404) {
        applyDeletedConversationLocally(conversationPublicId);
        return;
      }

      if (!response.ok) {
        throw new Error(
          await parseAndTranslateChatApiError(
            response,
            i18nMessagesRef.current,
            'messages.errors.deleteConversation',
          ),
        );
      }

      const data = (await response.json()) as DeleteConversationForMeResult;
      applyDeletedConversationLocally(conversationPublicId, {
        unreadConversationsCount: data.unreadConversationsCount,
        pendingCount: data.pendingCount,
      });
    },
    [applyDeletedConversationLocally],
  );

  /**
   * Decrypt an image/voice attachment directly into an in-memory `Uint8Array` for forwarding to another conversation
   * (never calls `fetch(blobUrl)`, which would be blocked by CSP `connect-src`).
   */
  const decryptMessageMediaToRawBytes = React.useCallback(
    async (
      message: DecryptedMessageViewItem,
    ): Promise<{
      readonly plainBytes: Uint8Array<ArrayBuffer>;
      readonly mimeType: string;
    } | null> => {
      const media = message.media;
      if (
        !media ||
        message.decryptionFailed ||
        message.dto.recalledAt !== null ||
        message.sending ||
        message.dto.seq <= 0
      ) {
        return null;
      }

      const grantRes = await authFetch(
        `/api/v1/messages/${encodeURIComponent(message.dto.public_id)}/attachment`,
      );
      if (!grantRes.ok) {
        return null;
      }
      const grant = (await grantRes.json()) as MessageAttachmentDownloadGrantDto;
      if (grant.ciphertextSha256.toLowerCase() !== media.ciphertextSha256.toLowerCase()) {
        return null;
      }

      const binaryRes = grant.downloadUrl.startsWith('/')
        ? await authFetch(grant.downloadUrl)
        : await fetch(grant.downloadUrl, { credentials: 'omit' });
      if (!binaryRes.ok) {
        return null;
      }

      const ciphertextBytes = new Uint8Array(await binaryRes.arrayBuffer());
      const plainBytes = await decryptMediaBinary({
        ciphertextBytes,
        fileKey: media.fileKey,
        fileIv: media.fileIv,
        expectedSha256: media.ciphertextSha256,
        conversationPublicId: message.dto.conversationPublicId,
        senderPublicId: message.dto.senderPublicId,
        clientMsgId: message.dto.clientMsgId,
        mediaKind: media.kind,
      });

      return {
        plainBytes,
        mimeType: media.mimeType,
      };
    },
    [],
  );

  /**
   * Add, change, or remove a message reaction (standard REST: PUT to set/update emoji, DELETE to remove).
   */
  const reactToMessage = React.useCallback(
    async (params: {
      readonly conversationPublicId: string;
      readonly messagePublicId: string;
      readonly emoji: string | null;
    }) => {
      const { conversationPublicId, messagePublicId, emoji } = params;
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      const prevThread = store.threadsByConvId.get(conversationPublicId);
      const prevReactions =
        prevThread?.items.find((m) => m.dto.public_id === messagePublicId)?.dto.reactions ?? [];

      const applyReactionsToThread = (nextReactions: readonly MessageReactionDto[]) => {
        if (!store.threadsByConvId.has(conversationPublicId)) {
          return;
        }
        updateThreadState(conversationPublicId, (prev) => {
          if (!prev) {
            return {
              conversationPublicId,
              items: [],
              nextBeforeSeq: null,
              highestSeq: 0,
              hasInitialized: false,
              loadingInitial: false,
              loadingOlder: false,
              lastAccessedAt: Date.now(),
            };
          }
          return {
            ...prev,
            items: prev.items.map((item) =>
              item.dto.public_id === messagePublicId
                ? {
                    ...item,
                    dto: {
                      ...item.dto,
                      reactions: nextReactions,
                    },
                  }
                : item,
            ),
            lastAccessedAt: Date.now(),
          };
        });
      };

      const optimisticReactions: MessageReactionDto[] = prevReactions.filter(
        (r) => r.userPublicId.toLowerCase() !== currentUserPublicId.toLowerCase(),
      );
      if (emoji !== null) {
        optimisticReactions.push({
          userPublicId: currentUserPublicId,
          emoji,
          updatedAt: new Date().toISOString(),
        });
      }
      applyReactionsToThread(optimisticReactions);

      try {
        const res =
          emoji !== null
            ? await authFetch(`/api/v1/messages/${encodeURIComponent(messagePublicId)}/reaction`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ emoji }),
              })
            : await authFetch(`/api/v1/messages/${encodeURIComponent(messagePublicId)}/reaction`, {
                method: 'DELETE',
              });

        if (!res.ok) {
          throw new Error(
            await parseAndTranslateChatApiError(
              res,
              i18nMessagesRef.current,
              'messages.errors.reactMessage',
            ),
          );
        }

        const data = (await res.json()) as MessageReactionMutationResult;
        applyReactionsToThread(data.reactions);
      } catch (error) {
        applyReactionsToThread(prevReactions);
        throw error;
      }
    },
    [currentUserPublicId, updateThreadState],
  );

  /**
   * Pin a message (up to 5 per conversation; supports unpinning an older self-deleted pin when full).
   */
  const pinMessage = React.useCallback(
    async (params: {
      readonly conversationPublicId: string;
      readonly messagePublicId: string;
      readonly unpinOldestHiddenIfFull?: boolean;
    }): Promise<PinMessageOutcome> => {
      const res = await authFetch(
        `/api/v1/messages/${encodeURIComponent(params.messagePublicId)}/pin`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            params.unpinOldestHiddenIfFull ? { unpinOldestHiddenIfFull: true } : {},
          ),
        },
      );

      if (res.status === 409) {
        const errBody = (await res.json().catch(() => null)) as {
          readonly error?: {
            readonly code?: string;
            readonly message?: string;
            readonly retryAfterSeconds?: number;
            readonly details?: ReadonlyArray<{
              readonly field?: string;
              readonly message?: string;
            }>;
          };
        } | null;
        const hiddenDetail = errBody?.error?.details?.find((d) => d.field === 'hiddenPinnedCount');
        const hiddenPinnedCount = hiddenDetail
          ? Number.parseInt(hiddenDetail.message ?? '0', 10) || 0
          : 0;
        return {
          ok: false,
          limitReached: errBody?.error?.code === 'CHAT_PINNED_MESSAGES_LIMIT_REACHED',
          hiddenPinnedCount,
          message: translateApiError(
            {
              code: errBody?.error?.code,
              message: errBody?.error?.message,
              retryAfterSeconds: errBody?.error?.retryAfterSeconds,
              fallbackKey: 'messages.errors.pinnedLimitDefault',
            },
            i18nMessagesRef.current,
          ),
        };
      }

      if (!res.ok) {
        return {
          ok: false,
          limitReached: false,
          hiddenPinnedCount: 0,
          message: await parseAndTranslateChatApiError(
            res,
            i18nMessagesRef.current,
            'messages.errors.pinMessage',
          ),
        };
      }

      const data = (await res.json()) as MessagePinMutationResult;
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      if (store.threadsByConvId.has(params.conversationPublicId)) {
        updateThreadState(params.conversationPublicId, (prev) => {
          if (!prev) {
            return {
              conversationPublicId: params.conversationPublicId,
              items: [],
              nextBeforeSeq: null,
              highestSeq: 0,
              hasInitialized: false,
              loadingInitial: false,
              loadingOlder: false,
              lastAccessedAt: Date.now(),
            };
          }
          return {
            ...prev,
            items: prev.items.map((item) =>
              item.dto.public_id === params.messagePublicId
                ? { ...item, dto: { ...item.dto, isPinned: true } }
                : item,
            ),
            lastAccessedAt: Date.now(),
          };
        });
      }

      void loadPinnedMessages(params.conversationPublicId, { force: true });
      return { ok: true, totalPinnedCount: data.totalPinnedCount };
    },
    [currentUserPublicId, loadPinnedMessages, updateThreadState],
  );

  const unpinMessage = React.useCallback(
    async (params: { readonly conversationPublicId: string; readonly messagePublicId: string }) => {
      const res = await authFetch(
        `/api/v1/messages/${encodeURIComponent(params.messagePublicId)}/pin`,
        { method: 'DELETE' },
      );

      if (!res.ok && res.status !== 404) {
        throw new Error(
          await parseAndTranslateChatApiError(
            res,
            i18nMessagesRef.current,
            'messages.errors.unpinMessage',
          ),
        );
      }

      const store = getOrInitUserChatRamCache(currentUserPublicId);
      if (store.threadsByConvId.has(params.conversationPublicId)) {
        updateThreadState(params.conversationPublicId, (prev) => {
          if (!prev) {
            return {
              conversationPublicId: params.conversationPublicId,
              items: [],
              nextBeforeSeq: null,
              highestSeq: 0,
              hasInitialized: false,
              loadingInitial: false,
              loadingOlder: false,
              lastAccessedAt: Date.now(),
            };
          }
          return {
            ...prev,
            items: prev.items.map((item) =>
              item.dto.public_id === params.messagePublicId
                ? { ...item, dto: { ...item.dto, isPinned: false } }
                : item,
            ),
            lastAccessedAt: Date.now(),
          };
        });
      }

      void loadPinnedMessages(params.conversationPublicId, { force: true });
    },
    [currentUserPublicId, loadPinnedMessages, updateThreadState],
  );

  /**
   * Pin/unpin a conversation (up to 3) and mute/unmute conversation notifications (per-account private state).
   */
  const updateConversationPreferences = React.useCallback(
    async (params: {
      readonly conversationPublicId: string;
      readonly pinned?: boolean;
      readonly muted?: boolean;
    }): Promise<ConversationPreferencesResult> => {
      const res = await authFetch(
        `/api/v1/conversations/${encodeURIComponent(params.conversationPublicId)}/preferences`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(params.pinned !== undefined ? { pinned: params.pinned } : {}),
            ...(params.muted !== undefined ? { muted: params.muted } : {}),
          }),
        },
      );

      if (!res.ok) {
        throw new Error(
          await parseAndTranslateChatApiError(
            res,
            i18nMessagesRef.current,
            'messages.errors.updatePreferences',
          ),
        );
      }

      const data = (await res.json()) as ConversationPreferencesResult;
      const store = getOrInitUserChatRamCache(currentUserPublicId);

      const patchConv = (c: ConversationSummaryDto): ConversationSummaryDto =>
        c.public_id === data.conversationPublicId
          ? {
              ...c,
              myState: {
                ...c.myState,
                pinnedAt: data.pinnedAt,
                mutedAt: data.mutedAt,
                isPinned: data.isPinned,
                isMuted: data.isMuted,
              },
            }
          : c;

      setPrimaryConversations((prev) => {
        const updated = sortPrimaryConversationsWithPins(prev.map(patchConv));
        store.unreadPrimaryConvIds.clear();
        for (const item of updated) {
          if (isConversationUnreadForBadge(item)) {
            store.unreadPrimaryConvIds.add(item.public_id);
          }
        }
        return updated;
      });
      setPendingConversations((prev) => prev.map(patchConv));
      if (selectedConvRef.current?.public_id === data.conversationPublicId) {
        selectConversation(patchConv(selectedConvRef.current));
      }
      setUnreadConversationsCount(data.unreadConversationsCount);

      return data;
    },
    [
      currentUserPublicId,
      selectConversation,
      setPendingConversations,
      setPrimaryConversations,
      setUnreadConversationsCount,
    ],
  );

  /**
   * Forward a message (text, image, or voice) to up to 5 eligible recipients
   * (mutual follow or prior conversation). Re-encrypts independently per recipient (fresh keys and AAD)
   * and isolates per-recipient errors so a single failure does not abort valid recipients.
   */
  const forwardMessageToRecipients = React.useCallback(
    async (params: {
      readonly sourceMessage: DecryptedMessageViewItem;
      readonly recipients: readonly ForwardTargetDto[];
    }): Promise<ForwardMessageBatchResult> => {
      const uniqueTargets = params.recipients.slice(0, MAX_FORWARD_RECIPIENTS);
      const succeeded: ForwardRecipientOutcome[] = [];
      const failed: ForwardRecipientOutcome[] = [];

      if (uniqueTargets.length === 0) {
        return { succeeded, failed };
      }

      const sourceType = params.sourceMessage.dto.messageType;
      if (
        sourceType === 'call_event' ||
        params.sourceMessage.dto.recalledAt !== null ||
        params.sourceMessage.decryptionFailed
      ) {
        for (const target of uniqueTargets) {
          failed.push({
            target,
            ok: false,
            errorMessage: i18nMessagesRef.current.messages.errors.forwardNotEligible,
          });
        }
        return { succeeded, failed };
      }

      // Decrypt raw bytes once in memory for image/voice attachments (DO NOT use `fetch(blobUrl)`).
      let decryptedMediaBytes: {
        readonly plainBytes: Uint8Array<ArrayBuffer>;
        readonly mimeType: string;
      } | null = null;
      if (sourceType === 'image' || sourceType === 'voice') {
        decryptedMediaBytes = await decryptMessageMediaToRawBytes(params.sourceMessage);
        if (!decryptedMediaBytes || !params.sourceMessage.media) {
          for (const target of uniqueTargets) {
            failed.push({
              target,
              ok: false,
              errorMessage: i18nMessagesRef.current.messages.errors.forwardLoadAttachment,
            });
          }
          return { succeeded, failed };
        }
      }

      await ensureE2eeDeviceRegisteredSingleton(currentUserPublicId);
      const [senderDevice, ownBundle] = await Promise.all([
        getOrCreatePrimaryDeviceKeyMaterial(currentUserPublicId),
        ownKeyBundleRef.current
          ? Promise.resolve(ownKeyBundleRef.current)
          : refreshOwnE2eeStatus({ forceRefresh: true }),
      ]);
      const senderOtherDevices = await buildOwnSenderOtherDevices(ownBundle);

      for (const target of uniqueTargets) {
        try {
          const convRes = await authFetch('/api/v1/conversations/direct', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              recipientPublicId: target.public_id,
              purpose: 'forward',
            }),
          });
          if (!convRes.ok) {
            failed.push({
              target,
              ok: false,
              errorMessage: await parseAndTranslateChatApiError(
                convRes,
                i18nMessagesRef.current,
                'messages.errors.forwardTargetFailed',
              ),
            });
            continue;
          }

          const convPayload = (await convRes.json()) as {
            readonly conversation: ConversationSummaryDto;
          };
          const targetConv = convPayload.conversation;

          const peerKeyBundle = await ensureFreshPeerKeyBundleForEncryption(target.public_id);
          if (!peerKeyBundle || peerKeyBundle.devices.length === 0) {
            failed.push({
              target,
              ok: false,
              errorMessage: i18nMessagesRef.current.messages.errors.forwardRecipientNoKeys,
            });
            continue;
          }

          const nowIso = new Date().toISOString();
          const clientMsgId = `fwd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

          let attachmentPublicId: string | undefined;
          let mediaPayload: DecryptedMessageMediaPayload | undefined;

          if (
            (sourceType === 'image' || sourceType === 'voice') &&
            decryptedMediaBytes &&
            params.sourceMessage.media
          ) {
            const encryptedBinary = await encryptMediaBinary({
              plainBytes: decryptedMediaBytes.plainBytes,
              conversationPublicId: targetConv.public_id,
              senderPublicId: currentUserPublicId,
              clientMsgId,
              mediaKind: sourceType,
            });

            const tokenRes = await authFetch(
              `/api/v1/conversations/${encodeURIComponent(targetConv.public_id)}/attachments/upload-token`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  mediaKind: sourceType,
                  ciphertextSizeBytes: encryptedBinary.ciphertextSizeBytes,
                  ciphertextSha256: encryptedBinary.ciphertextSha256,
                }),
              },
            );
            if (!tokenRes.ok) {
              failed.push({
                target,
                ok: false,
                errorMessage: await parseAndTranslateChatApiError(
                  tokenRes,
                  i18nMessagesRef.current,
                  'messages.errors.forwardUploadAttachment',
                ),
              });
              continue;
            }
            const uploadGrant = (await tokenRes.json()) as CreateAttachmentUploadTokenResult;
            await uploadEncryptedAttachmentBinary(uploadGrant, encryptedBinary.ciphertextBytes);

            attachmentPublicId = uploadGrant.attachmentPublicId;
            const srcMedia = params.sourceMessage.media;
            mediaPayload =
              sourceType === 'image'
                ? {
                    kind: 'image',
                    attachmentPublicId: uploadGrant.attachmentPublicId,
                    fileKey: encryptedBinary.fileKey,
                    fileIv: encryptedBinary.fileIv,
                    ciphertextSha256: encryptedBinary.ciphertextSha256,
                    mimeType: decryptedMediaBytes.mimeType,
                    sizeBytes: decryptedMediaBytes.plainBytes.byteLength,
                    width: srcMedia.width,
                    height: srcMedia.height,
                    ...(srcMedia.thumbnailDataUrl
                      ? { thumbnailDataUrl: srcMedia.thumbnailDataUrl }
                      : {}),
                  }
                : {
                    kind: 'voice',
                    attachmentPublicId: uploadGrant.attachmentPublicId,
                    fileKey: encryptedBinary.fileKey,
                    fileIv: encryptedBinary.fileIv,
                    ciphertextSha256: encryptedBinary.ciphertextSha256,
                    mimeType: decryptedMediaBytes.mimeType,
                    sizeBytes: decryptedMediaBytes.plainBytes.byteLength,
                    durationMs: srcMedia.durationMs,
                    waveform: srcMedia.waveform,
                  };
          }

          const plaintextToSend = sourceType === 'text' ? params.sourceMessage.plaintext : '';
          const envelope = await encryptDirectMessage({
            conversationPublicId: targetConv.public_id,
            senderPublicId: currentUserPublicId,
            clientMsgId,
            plaintext: plaintextToSend,
            ...(mediaPayload ? { media: mediaPayload } : {}),
            forwarded: true,
            senderDevice,
            recipientDevices: peerKeyBundle.devices,
            senderOtherDevices,
            sentAt: nowIso,
          });

          const sendRes = await authFetch(
            `/api/v1/conversations/${encodeURIComponent(targetConv.public_id)}/messages`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                clientMsgId,
                messageType: sourceType,
                ...(attachmentPublicId ? { attachmentPublicId } : {}),
                isForwarded: true,
                ciphertext: envelope.ciphertext,
                cryptoHeader: envelope.cryptoHeader,
              }),
            },
          );

          if (!sendRes.ok) {
            failed.push({
              target,
              ok: false,
              errorMessage: await parseAndTranslateChatApiError(
                sendRes,
                i18nMessagesRef.current,
                'messages.errors.forwardSendFailed',
              ),
            });
            continue;
          }

          const sentData = (await sendRes.json()) as SendMessageResult;
          const targetStore = getOrInitUserChatRamCache(currentUserPublicId);
          putLruDecryptedMessageCache(
            targetStore.decryptedMessagesByCacheKey,
            buildMessageDecryptCacheKey(sentData.message),
            {
              plaintext: plaintextToSend,
              ...(mediaPayload ? { media: mediaPayload } : {}),
              forwarded: true,
              decryptionFailed: false,
            },
          );

          if (targetStore.threadsByConvId.has(targetConv.public_id)) {
            updateThreadState(targetConv.public_id, (prev) => {
              if (!prev) {
                return {
                  conversationPublicId: targetConv.public_id,
                  items: [],
                  nextBeforeSeq: null,
                  highestSeq: sentData.message.seq,
                  hasInitialized: false,
                  loadingInitial: false,
                  loadingOlder: false,
                  lastAccessedAt: Date.now(),
                };
              }
              const exists = prev.items.some((m) => m.dto.public_id === sentData.message.public_id);
              const nextItems = exists
                ? prev.items
                : [
                    ...prev.items,
                    {
                      dto: sentData.message,
                      plaintext: plaintextToSend,
                      ...(mediaPayload ? { media: mediaPayload } : {}),
                      forwarded: true,
                      decryptionFailed: false,
                    },
                  ].sort((a, b) => a.dto.seq - b.dto.seq);
              return {
                ...prev,
                items: nextItems,
                highestSeq: Math.max(prev.highestSeq, sentData.message.seq),
                lastAccessedAt: Date.now(),
              };
            });
          }

          setPrimaryConversations((prev) => {
            const filtered = prev.filter((c) => c.public_id !== targetConv.public_id);
            return sortPrimaryConversationsWithPins([sentData.conversation, ...filtered]);
          });

          previewSourceByConvIdRef.current.set(targetConv.public_id, {
            dto: sentData.message,
            plaintext: plaintextToSend,
            decryptionFailed: false,
          });
          setPreviewsByConvId((prev) => ({
            ...prev,
            [targetConv.public_id]: getConversationPreviewText(
              sentData.message,
              plaintextToSend,
              false,
              { messages: i18nMessagesRef.current },
            ),
          }));

          succeeded.push({ target, ok: true });
        } catch (err) {
          failed.push({
            target,
            ok: false,
            errorMessage: formatChatThrownError(
              err,
              i18nMessagesRef.current,
              'messages.errors.forwardTargetFailed',
            ),
          });
        }
      }

      if (succeeded.length > 0) {
        void loadConversations('primary', { background: true });
      }

      return { succeeded, failed };
    },
    [
      buildOwnSenderOtherDevices,
      currentUserPublicId,
      decryptMessageMediaToRawBytes,
      ensureFreshPeerKeyBundleForEncryption,
      loadConversations,
      refreshOwnE2eeStatus,
      setPreviewsByConvId,
      setPrimaryConversations,
      updateThreadState,
      uploadEncryptedAttachmentBinary,
    ],
  );

  /**
   * Jump to an original message (from a reply quote or the pinned messages list):
   * Automatically loads up to 4 older history pages (`MAX_JUMP_LOAD_PAGES`) without risking infinite loops.
   */
  const jumpToMessageInConversation = React.useCallback(
    async (
      conversationPublicId: string,
      targetMessagePublicId: string,
    ): Promise<JumpToMessageResult> => {
      const hasTargetInRam = (): boolean => {
        const thread =
          getOrInitUserChatRamCache(currentUserPublicId).threadsByConvId.get(conversationPublicId);
        return Boolean(thread?.items.some((m) => m.dto.public_id === targetMessagePublicId));
      };

      if (hasTargetInRam()) {
        return { status: 'found', messagePublicId: targetMessagePublicId };
      }

      for (let attempt = 0; attempt < MAX_JUMP_LOAD_PAGES; attempt += 1) {
        const threadBefore =
          getOrInitUserChatRamCache(currentUserPublicId).threadsByConvId.get(conversationPublicId);
        if (!threadBefore || threadBefore.nextBeforeSeq === null) {
          break;
        }
        const loaded = await loadOlderMessages(conversationPublicId);
        if (hasTargetInRam()) {
          return { status: 'found', messagePublicId: targetMessagePublicId };
        }
        if (!loaded) {
          break;
        }
      }

      const threadAfter =
        getOrInitUserChatRamCache(currentUserPublicId).threadsByConvId.get(conversationPublicId);
      if (threadAfter && threadAfter.nextBeforeSeq !== null) {
        return {
          status: 'too_old',
          notice: i18nMessagesRef.current.messages.toasts.jumpOlderHistory,
        };
      }

      return {
        status: 'not_found',
        notice: i18nMessagesRef.current.messages.toasts.jumpNotVisible,
      };
    },
    [currentUserPublicId, loadOlderMessages],
  );

  const openOrCreateDirectConversation = React.useCallback(
    async (recipientPublicId: string): Promise<ConversationSummaryDto> => {
      const response = await authFetch('/api/v1/conversations/direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipientPublicId }),
      });

      if (!response.ok) {
        throw new Error(
          await parseAndTranslateChatApiError(
            response,
            i18nMessagesRef.current,
            'messages.errors.openConversation',
          ),
        );
      }

      const data = (await response.json()) as { readonly conversation: ConversationSummaryDto };
      setActiveTab('primary');
      await openConversationThread(data.conversation);
      void loadConversations('primary', { background: true });
      return data.conversation;
    },
    [loadConversations, openConversationThread, setActiveTab],
  );

  const acceptSelectedPendingConversation = React.useCallback(
    async (conversationPublicId: string) => {
      const response = await authFetch(
        `/api/v1/conversations/${encodeURIComponent(conversationPublicId)}/accept`,
        { method: 'POST' },
      );
      if (!response.ok) {
        throw new Error(
          await parseAndTranslateChatApiError(
            response,
            i18nMessagesRef.current,
            'messages.errors.acceptConversation',
          ),
        );
      }

      setPendingConversations((prev) => prev.filter((c) => c.public_id !== conversationPublicId));
      setPendingCount((c) => Math.max(0, c - 1));
      setActiveTab('primary');

      const convRes = await authFetch(
        `/api/v1/conversations/${encodeURIComponent(conversationPublicId)}`,
      );
      if (convRes.ok) {
        const convData = (await convRes.json()) as {
          readonly conversation: ConversationSummaryDto;
        };
        selectConversation(convData.conversation);
        void markConversationReadOptimistic(
          convData.conversation.public_id,
          convData.conversation.lastSeq,
        );
      }
      await loadConversations('primary', { background: true });
    },
    [
      loadConversations,
      markConversationReadOptimistic,
      selectConversation,
      setActiveTab,
      setPendingConversations,
      setPendingCount,
    ],
  );

  const declineSelectedPendingConversation = React.useCallback(
    async (conversationPublicId: string) => {
      const response = await authFetch(
        `/api/v1/conversations/${encodeURIComponent(conversationPublicId)}/decline`,
        { method: 'POST' },
      );
      if (!response.ok) {
        throw new Error(
          await parseAndTranslateChatApiError(
            response,
            i18nMessagesRef.current,
            'messages.errors.declineConversation',
          ),
        );
      }
      if (selectedConvRef.current?.public_id === conversationPublicId) {
        selectConversation(null);
      }
      setPendingConversations((prev) => prev.filter((c) => c.public_id !== conversationPublicId));
      setPendingCount((c) => Math.max(0, c - 1));
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      revokeThreadLocalPreviewUrls(store.threadsByConvId.get(conversationPublicId));
      revokeMediaObjectUrlsByConversationId(store.mediaObjectUrlsByMsgId, conversationPublicId);
      store.threadsByConvId.delete(conversationPublicId);
      bumpThreadVersion();
    },
    [
      bumpThreadVersion,
      currentUserPublicId,
      selectConversation,
      setPendingConversations,
      setPendingCount,
    ],
  );

  const removeBlockedPeerConversationLocally = React.useCallback(
    (conversationPublicId: string) => {
      const wasUnreadPrimary = primaryConvsRef.current.some(
        (c) => c.public_id === conversationPublicId && isConversationUnread(c),
      );
      if (wasUnreadPrimary) {
        setUnreadConversationsCount((count) => Math.max(0, count - 1));
      }
      if (selectedConvRef.current?.public_id === conversationPublicId) {
        selectConversation(null);
      }
      setPrimaryConversations((prev) => prev.filter((c) => c.public_id !== conversationPublicId));
      setPendingConversations((prev) => prev.filter((c) => c.public_id !== conversationPublicId));
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      revokeThreadLocalPreviewUrls(store.threadsByConvId.get(conversationPublicId));
      revokeMediaObjectUrlsByConversationId(store.mediaObjectUrlsByMsgId, conversationPublicId);
      store.threadsByConvId.delete(conversationPublicId);
      bumpThreadVersion();
      void loadConversations('primary', { background: true });
    },
    [
      bumpThreadVersion,
      currentUserPublicId,
      loadConversations,
      selectConversation,
      setPendingConversations,
      setPrimaryConversations,
      setUnreadConversationsCount,
    ],
  );

  const clearAllChatCache = React.useCallback(() => {
    activeThreadOpenAbortRef.current?.controller.abort();
    activeThreadOpenAbortRef.current = null;
    previewSourceByConvIdRef.current.clear();
    clearChatRamMemorySingleton();
    clearDiaryClientMemoryCache();
    clearE2eeClientBootstrapState();
    setPrimaryConversationsState([]);
    setPendingConversationsState([]);
    setHasLoadedPrimaryState(false);
    setHasLoadedPendingState(false);
    setLoadingConversationsByTab({ primary: false, pending: false });
    setUnreadConversationsCountState(0);
    setPendingCountState(0);
    setSelectedConversationState(null);
    setPreviewsByConvIdState({});
    setPresencesState({});
    setOwnKeyBundleState(null);
    setServerKeyBackupState(null);
    setHasLocalRestoredBackupState(false);
  }, []);

  // Initialize the `primary` conversation list and `unreadConversationsCount` once upon entering the dashboard
  // so the TopBar Messages badge stays accurate across all routes and warms the in-memory cache.
  React.useEffect(() => {
    const store = getOrInitUserChatRamCache(currentUserPublicId);
    if (store.hasLoadedPrimary) {
      return;
    }
    const timer = setTimeout(() => {
      void loadConversations('primary', { background: true });
    }, 0);
    return () => clearTimeout(timer);
  }, [currentUserPublicId, loadConversations]);

  // Sync immediately when the user toggles the read-receipts privacy setting on `/settings/privacy`.
  React.useEffect(() => {
    if (
      prevReadReceiptsEnabledRef.current === undefined ||
      prevReadReceiptsEnabledRef.current === readReceiptsEnabled
    ) {
      prevReadReceiptsEnabledRef.current = readReceiptsEnabled;
      return;
    }

    prevReadReceiptsEnabledRef.current = readReceiptsEnabled;

    const timer = setTimeout(() => {
      if (!readReceiptsEnabled) {
        // When disabled: immediately hide all `peerLastReadSeq` values in the in-memory UI per reciprocal privacy rules.
        setPrimaryConversations((prev) => prev.map((c) => ({ ...c, peerLastReadSeq: null })));
        if (selectedConvRef.current) {
          selectConversation({
            ...selectedConvRef.current,
            peerLastReadSeq: null,
          });
        }
        return;
      }

      // When re-enabled: silently refresh `peerLastReadSeq` from the server without a page reload.
      void loadConversations('primary', { background: true });
    }, 0);

    return () => clearTimeout(timer);
  }, [loadConversations, readReceiptsEnabled, selectConversation, setPrimaryConversations]);

  /**
   * Immediately synchronize the entire in-memory cache right after PIN creation, restoration, change, or reset:
   * 1. Await `refreshOwnE2eeStatus({ forceRefresh: true })` so the latest `ownKeyBundleRef` and `pinSyncState` are ready.
   * 2. Purge all failed entries from `decryptedMessagesByCacheKey`.
   * 3. Re-decrypt ALL cached message threads in `threadsByConvId` and conversation preview lines.
   * 4. Call `bumpThreadVersion()` so both `/messages` and `FloatingMessagesWidget` reveal content immediately (zero reloads).
   * 5. Check and mark newly revealed messages in the open conversation as read (if `canAutoMarkConversationRead` passes).
   */
  const syncAfterPinOperation = React.useCallback(
    async (options: {
      readonly mode: 'created' | 'restored' | 'changed' | 'reset';
      readonly updatedBackup?: E2eeKeyBackupDto | null;
    }) => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);
      if (options.updatedBackup !== undefined) {
        setCachedServerKeyBackupInSession(currentUserPublicId, options.updatedBackup);
        store.serverKeyBackup = options.updatedBackup;
        setServerKeyBackupState(options.updatedBackup);
      }

      const latestOwnBundle = await refreshOwnE2eeStatus({
        forceRefresh: true,
        forceBackupFetch: options.mode === 'changed' || options.mode === 'reset',
      });

      // Purge all failed decryption entries from the in-memory cache before re-decrypting.
      for (const [cacheKey, entry] of Array.from(store.decryptedMessagesByCacheKey.entries())) {
        if (entry.decryptionFailed) {
          store.decryptedMessagesByCacheKey.delete(cacheKey);
        }
      }

      const allConvs = [...primaryConvsRef.current, ...pendingConvsRef.current];
      const peerByConvId = new Map<string, string>();
      for (const conv of allConvs) {
        peerByConvId.set(conv.public_id, conv.peer.public_id);
      }
      if (selectedConvRef.current) {
        peerByConvId.set(selectedConvRef.current.public_id, selectedConvRef.current.peer.public_id);
      }

      // Re-decrypt all message threads currently loaded in memory.
      const reDecryptedByConvId = new Map<string, readonly DecryptedMessageViewItem[]>();
      for (const [convId, thread] of Array.from(store.threadsByConvId.entries())) {
        const peerId = peerByConvId.get(convId);
        const peerBundle = peerId ? await ensurePeerKeyBundle(peerId) : null;
        const reDecryptedItems = await Promise.all(
          thread.items.map(async (item) => {
            if (!item.decryptionFailed) {
              return item;
            }
            const senderBundle = item.dto.isOwnMessage ? latestOwnBundle : peerBundle;
            return decryptSingleMessageCached(item.dto, senderBundle);
          }),
        );
        reDecryptedByConvId.set(convId, reDecryptedItems);
        putLruConversationThreadCache(
          store.threadsByConvId,
          convId,
          {
            ...thread,
            items: reDecryptedItems,
            lastAccessedAt: Date.now(),
          },
          store.mediaObjectUrlsByMsgId,
        );
      }

      // Re-decrypt all pinned messages in the in-memory cache (enables instant unlock right after PIN entry).
      for (const [convId, pinnedState] of Array.from(store.pinnedByConvId.entries())) {
        if (pinnedState.items.length === 0) {
          continue;
        }
        const peerId = peerByConvId.get(convId);
        const peerBundle = peerId ? await ensurePeerKeyBundle(peerId) : null;
        const reDecryptedPins: DecryptedPinnedMessageViewItem[] = await Promise.all(
          pinnedState.items.map(async (entry) => {
            if (!entry.message.decryptionFailed) {
              return entry;
            }
            const senderBundle = entry.message.dto.isOwnMessage ? latestOwnBundle : peerBundle;
            const dec = await decryptSingleMessageCached(entry.message.dto, senderBundle);
            return {
              ...entry,
              message: dec,
            };
          }),
        );
        store.pinnedByConvId.set(convId, {
          ...pinnedState,
          items: reDecryptedPins,
        });
      }

      // Re-decrypt all conversation list preview lines (`primary` and `pending`).
      const nextNeedsPinSync = pinSyncStateRef.current === 'needs_restore';
      if (allConvs.length > 0) {
        const previewEntries = await Promise.all(
          allConvs.map(async (conv) => {
            if (!conv.lastMessage) {
              previewSourceByConvIdRef.current.set(conv.public_id, {
                dto: null,
                plaintext: '',
                decryptionFailed: false,
              });
              return [
                conv.public_id,
                getConversationPreviewText(null, undefined, undefined, {
                  messages: i18nMessagesRef.current,
                }),
              ] as const;
            }
            if (conv.lastMessage.recalledAt !== null) {
              previewSourceByConvIdRef.current.set(conv.public_id, {
                dto: conv.lastMessage,
                plaintext: '',
                decryptionFailed: false,
              });
              return [
                conv.public_id,
                getConversationPreviewText(conv.lastMessage, '', false, {
                  messages: i18nMessagesRef.current,
                }),
              ] as const;
            }
            const peerBundle = !conv.lastMessage.isOwnMessage
              ? await ensurePeerKeyBundle(conv.peer.public_id)
              : null;
            const senderBundle = conv.lastMessage.isOwnMessage ? latestOwnBundle : peerBundle;
            const dec = await decryptSingleMessageCached(conv.lastMessage, senderBundle);
            previewSourceByConvIdRef.current.set(conv.public_id, {
              dto: conv.lastMessage,
              plaintext: dec.plaintext,
              decryptionFailed: dec.decryptionFailed,
            });
            return [
              conv.public_id,
              getConversationPreviewText(conv.lastMessage, dec.plaintext, dec.decryptionFailed, {
                needsPinSync: nextNeedsPinSync,
                messages: i18nMessagesRef.current,
              }),
            ] as const;
          }),
        );

        setPreviewsByConvId((prev) => {
          const next = { ...prev };
          for (const [cid, text] of previewEntries) {
            next[cid] = text;
          }
          return next;
        });
      }

      bumpThreadVersion();

      // Mark newly revealed messages as read in whichever conversation is actively open on screen.
      const openCandidateIds = new Set<string>();
      if (selectedConvRef.current?.public_id) {
        openCandidateIds.add(selectedConvRef.current.public_id);
      }
      if (floatingActiveConvIdRef.current) {
        openCandidateIds.add(floatingActiveConvIdRef.current);
      }
      for (const convId of openCandidateIds) {
        const conv = resolveConversationById(convId);
        const items = reDecryptedByConvId.get(convId) ?? store.threadsByConvId.get(convId)?.items;
        if (!conv || !items || conv.myState.inboxState !== 'primary') {
          continue;
        }
        const highestVisibleSeq = computeHighestVisibleMessageSeq(items);
        if (highestVisibleSeq > 0 && checkCanAutoMarkRead(convId, highestVisibleSeq)) {
          void markConversationReadOptimistic(convId, highestVisibleSeq);
        }
      }

      // Silently refresh conversations from the server to strictly preserve M10 deletion filters (`cleared_before_seq`, `message_user_deletions`).
      void loadConversations('primary', { background: true });
      if (store.hasLoadedPending || store.activeTab === 'pending') {
        void loadConversations('pending', { background: true });
      }
    },
    [
      bumpThreadVersion,
      checkCanAutoMarkRead,
      currentUserPublicId,
      decryptSingleMessageCached,
      ensurePeerKeyBundle,
      loadConversations,
      markConversationReadOptimistic,
      refreshOwnE2eeStatus,
      resolveConversationById,
      setPreviewsByConvId,
    ],
  );

  const setMessagesViewportActive = React.useCallback(
    (active: boolean) => {
      isMessagesViewportActiveRef.current = active;
      if (active) {
        const current = selectedConvRef.current;
        if (current) {
          const thread = getOrInitUserChatRamCache(currentUserPublicId).threadsByConvId.get(
            current.public_id,
          );
          const safeSeq = resolveSafeAutoReadSeq(
            current,
            thread?.hasInitialized ? thread.items : null,
          );
          if (safeSeq > 0 && checkCanAutoMarkRead(current.public_id, safeSeq)) {
            void markConversationReadOptimistic(current.public_id, safeSeq);
          }
        }
      }
    },
    [
      checkCanAutoMarkRead,
      currentUserPublicId,
      markConversationReadOptimistic,
      resolveSafeAutoReadSeq,
    ],
  );

  const setFloatingViewportConversation = React.useCallback(
    (conversationPublicId: string | null) => {
      floatingActiveConvIdRef.current = conversationPublicId;
      if (conversationPublicId) {
        const target = resolveConversationById(conversationPublicId);
        if (target) {
          const thread = getOrInitUserChatRamCache(currentUserPublicId).threadsByConvId.get(
            target.public_id,
          );
          const safeSeq = resolveSafeAutoReadSeq(
            target,
            thread?.hasInitialized ? thread.items : null,
          );
          if (safeSeq > 0 && checkCanAutoMarkRead(target.public_id, safeSeq)) {
            void markConversationReadOptimistic(target.public_id, safeSeq);
          }
        }
      }
    },
    [
      checkCanAutoMarkRead,
      currentUserPublicId,
      markConversationReadOptimistic,
      resolveConversationById,
      resolveSafeAutoReadSeq,
    ],
  );

  // Automatically retry decrypting messages marked `decryptionFailed: true` if the thread opened before E2EE bootstrap finished.
  React.useEffect(() => {
    if (!e2eeReady) {
      return;
    }
    const store = getOrInitUserChatRamCache(currentUserPublicId);
    const convIdsToRetry: string[] = [];
    for (const [convId, thread] of store.threadsByConvId.entries()) {
      if (thread.items.some((m) => m.decryptionFailed)) {
        convIdsToRetry.push(convId);
      }
    }
    if (convIdsToRetry.length === 0) {
      return;
    }

    void (async () => {
      const latestOwn = await refreshOwnE2eeStatus();
      for (const convId of convIdsToRetry) {
        const currentThread = store.threadsByConvId.get(convId);
        if (!currentThread) {
          continue;
        }
        const peerId =
          selectedConvRef.current?.public_id === convId
            ? selectedConvRef.current.peer.public_id
            : primaryConvsRef.current.find((c) => c.public_id === convId)?.peer.public_id;
        const peerBundle = peerId ? await ensurePeerKeyBundle(peerId) : null;
        const reDecrypted = await Promise.all(
          currentThread.items.map(async (item) => {
            if (!item.decryptionFailed) {
              return item;
            }
            const senderBundle = item.dto.isOwnMessage ? latestOwn : peerBundle;
            return decryptSingleMessageCached(item.dto, senderBundle);
          }),
        );
        updateThreadState(convId, (prev) => ({
          ...(prev ?? currentThread),
          items: reDecrypted,
        }));
      }
    })();
  }, [
    currentUserPublicId,
    decryptSingleMessageCached,
    e2eeReady,
    ensurePeerKeyBundle,
    refreshOwnE2eeStatus,
    updateThreadState,
  ]);

  // Subscribe to global realtime events (`chat.message.created`, `chat.conversation.read`, `chat.conversation.updated`).
  React.useEffect(() => {
    if (!subscribeChatEvents) {
      return;
    }

    return subscribeChatEvents((event) => {
      const store = getOrInitUserChatRamCache(currentUserPublicId);

      if (event.event === 'chat.message.created') {
        const convId =
          typeof event.data.conversationPublicId === 'string'
            ? event.data.conversationPublicId
            : null;
        const senderPublicId =
          typeof event.data.senderPublicId === 'string' ? event.data.senderPublicId : null;
        const incomingSeq = typeof event.data.seq === 'number' ? event.data.seq : null;
        const recipientInboxState =
          event.data.recipientInboxState === 'primary' ||
          event.data.recipientInboxState === 'pending'
            ? event.data.recipientInboxState
            : null;

        if (!convId) {
          return;
        }

        const isFromMe =
          senderPublicId !== null &&
          senderPublicId.toLowerCase() === currentUserPublicId.toLowerCase();

        // ONLY treat as actively viewing when the user is on `/messages`, the chat pane is mounted on that exact conversation, and the window is visible/focused.
        const isActivelyViewingThisPrimaryConv =
          incomingSeq !== null ? checkCanAutoMarkRead(convId, incomingSeq) : false;

        // Only count toward the TopBar Messages unread badge when the event targets the Primary inbox (`recipientInboxState === 'primary'`).
        const isPrimaryInboxForRecipient =
          recipientInboxState === 'primary' ||
          (recipientInboxState === null &&
            primaryConvsRef.current.some((c) => c.public_id === convId));

        if (!isFromMe && incomingSeq !== null && isPrimaryInboxForRecipient) {
          // Immediately update in-memory `lastSeq` on the conversation so unread state stays consistent before the background fetch resolves.
          setPrimaryConversations((prev) =>
            prev.map((c) =>
              c.public_id === convId && incomingSeq > c.lastSeq
                ? {
                    ...c,
                    lastSeq: incomingSeq,
                  }
                : c,
            ),
          );
          if (
            selectedConvRef.current?.public_id === convId &&
            incomingSeq > selectedConvRef.current.lastSeq
          ) {
            selectConversation({
              ...selectedConvRef.current,
              lastSeq: incomingSeq,
            });
          }

          if (!isActivelyViewingThisPrimaryConv) {
            const wasAlreadyTrackedUnread = store.unreadPrimaryConvIds.has(convId);
            const existingPrimary = primaryConvsRef.current.find((c) => c.public_id === convId);
            const isMutedConv = Boolean(existingPrimary?.myState.isMuted);
            if (!isMutedConv) {
              const wasAlreadyUnreadInList = existingPrimary
                ? isConversationUnreadForBadge(existingPrimary)
                : false;
              store.unreadPrimaryConvIds.add(convId);
              if (!wasAlreadyTrackedUnread && !wasAlreadyUnreadInList) {
                setUnreadConversationsCount((count) =>
                  Math.max(count + 1, store.unreadPrimaryConvIds.size),
                );
              }
            }
          }
        }

        const peerId = resolveConversationById(convId)?.peer.public_id;

        if (store.threadsByConvId.has(convId) || floatingActiveConvIdRef.current === convId) {
          void deltaSyncConversationThread(convId, peerId);
        }

        void loadConversations('primary', { background: true });
        if (
          recipientInboxState === 'pending' ||
          store.hasLoadedPending ||
          store.activeTab === 'pending'
        ) {
          void loadConversations('pending', { background: true });
        }
        return;
      }

      if (event.event === 'chat.conversation.read') {
        const convId =
          typeof event.data.conversationPublicId === 'string'
            ? event.data.conversationPublicId
            : null;
        const readerPublicId =
          typeof event.data.readerPublicId === 'string' ? event.data.readerPublicId : null;
        const readSeq = typeof event.data.lastReadSeq === 'number' ? event.data.lastReadSeq : null;
        const serverUnreadCount =
          typeof event.data.unreadConversationsCount === 'number'
            ? event.data.unreadConversationsCount
            : null;

        if (!convId || !readerPublicId || readSeq === null) {
          return;
        }

        const isSelfRead = readerPublicId.toLowerCase() === currentUserPublicId.toLowerCase();

        if (isSelfRead) {
          store.unreadPrimaryConvIds.delete(convId);
          if (serverUnreadCount !== null) {
            setUnreadConversationsCount(serverUnreadCount);
          } else {
            setUnreadConversationsCount(store.unreadPrimaryConvIds.size);
          }
          setPrimaryConversations((prev) =>
            prev.map((c) =>
              c.public_id === convId
                ? {
                    ...c,
                    myState: {
                      ...c.myState,
                      lastReadSeq: Math.max(c.myState.lastReadSeq, readSeq),
                    },
                  }
                : c,
            ),
          );
          if (selectedConvRef.current?.public_id === convId) {
            selectConversation({
              ...selectedConvRef.current,
              myState: {
                ...selectedConvRef.current.myState,
                lastReadSeq: Math.max(selectedConvRef.current.myState.lastReadSeq, readSeq),
              },
            });
          }
          return;
        }

        // Peer just read our messages -> immediately update `peerLastReadSeq` and bump `threadVersion` to render the Seen indicator in real time.
        if (readReceiptsEnabled) {
          setPrimaryConversations((prev) =>
            prev.map((c) =>
              c.public_id === convId
                ? {
                    ...c,
                    peerLastReadSeq: Math.max(c.peerLastReadSeq ?? 0, readSeq),
                  }
                : c,
            ),
          );
          if (selectedConvRef.current?.public_id === convId) {
            selectConversation({
              ...selectedConvRef.current,
              peerLastReadSeq: Math.max(selectedConvRef.current.peerLastReadSeq ?? 0, readSeq),
            });
          }
          bumpThreadVersion();
        }
        return;
      }

      if (event.event === 'chat.message.updated') {
        const convId =
          typeof event.data.conversationPublicId === 'string'
            ? event.data.conversationPublicId
            : null;
        const messagePublicId =
          typeof event.data.messagePublicId === 'string' ? event.data.messagePublicId : null;
        if (convId && messagePublicId) {
          void syncSingleUpdatedMessageFromServer(convId, messagePublicId);
        }
        return;
      }

      if (event.event === 'chat.message.recalled') {
        const convId =
          typeof event.data.conversationPublicId === 'string'
            ? event.data.conversationPublicId
            : null;
        const messagePublicId =
          typeof event.data.messagePublicId === 'string' ? event.data.messagePublicId : null;
        const seq = typeof event.data.seq === 'number' ? event.data.seq : null;
        const recalledAt =
          typeof event.data.recalledAt === 'string'
            ? event.data.recalledAt
            : new Date().toISOString();
        if (convId && messagePublicId) {
          applyRecalledMessageLocally(convId, messagePublicId, seq, recalledAt);
        }
        return;
      }

      if (event.event === 'chat.message.deleted_for_me') {
        const convId =
          typeof event.data.conversationPublicId === 'string'
            ? event.data.conversationPublicId
            : null;
        const messagePublicId =
          typeof event.data.messagePublicId === 'string' ? event.data.messagePublicId : null;
        const serverUnreadCount =
          typeof event.data.unreadConversationsCount === 'number'
            ? event.data.unreadConversationsCount
            : null;

        if (serverUnreadCount !== null) {
          setUnreadConversationsCount(serverUnreadCount);
        }

        if (convId && messagePublicId) {
          const existingThread = store.threadsByConvId.get(convId);
          const deletedItem = existingThread?.items.find(
            (m) => m.dto.public_id === messagePublicId,
          );
          if (deletedItem?.localPreviewUrl) {
            try {
              URL.revokeObjectURL(deletedItem.localPreviewUrl);
            } catch {
              // noop
            }
          }
          purgeDecryptedMessageCacheByPublicId(store.decryptedMessagesByCacheKey, messagePublicId);
          revokeMediaObjectUrlByMessageId(store.mediaObjectUrlsByMsgId, messagePublicId);
          if (store.threadsByConvId.has(convId)) {
            updateThreadState(convId, (prev) => {
              if (!prev) {
                return {
                  conversationPublicId: convId,
                  items: [],
                  nextBeforeSeq: null,
                  highestSeq: 0,
                  hasInitialized: false,
                  loadingInitial: false,
                  loadingOlder: false,
                  lastAccessedAt: Date.now(),
                };
              }
              return {
                ...prev,
                items: prev.items.filter((m) => m.dto.public_id !== messagePublicId),
                lastAccessedAt: Date.now(),
              };
            });
          }
          const conv = resolveConversationById(convId);
          if (conv?.lastMessage?.public_id === messagePublicId) {
            void loadConversations(conv.myState.inboxState === 'pending' ? 'pending' : 'primary', {
              background: true,
            });
          }
        }
        return;
      }

      if (event.event === 'chat.message.reaction.updated') {
        const convId =
          typeof event.data.conversationPublicId === 'string'
            ? event.data.conversationPublicId
            : null;
        const messagePublicId =
          typeof event.data.messagePublicId === 'string' ? event.data.messagePublicId : null;
        const actorPublicId =
          typeof event.data.actorPublicId === 'string' ? event.data.actorPublicId : null;
        const emoji = typeof event.data.emoji === 'string' ? event.data.emoji : null;
        const updatedAt =
          typeof event.data.updatedAt === 'string'
            ? event.data.updatedAt
            : new Date().toISOString();

        if (convId && messagePublicId && actorPublicId && store.threadsByConvId.has(convId)) {
          updateThreadState(convId, (prev) => {
            if (!prev) {
              return {
                conversationPublicId: convId,
                items: [],
                nextBeforeSeq: null,
                highestSeq: 0,
                hasInitialized: false,
                loadingInitial: false,
                loadingOlder: false,
                lastAccessedAt: Date.now(),
              };
            }
            return {
              ...prev,
              items: prev.items.map((item) => {
                if (item.dto.public_id !== messagePublicId) {
                  return item;
                }
                const remaining = (item.dto.reactions ?? []).filter(
                  (r) => r.userPublicId.toLowerCase() !== actorPublicId.toLowerCase(),
                );
                const nextReactions: MessageReactionDto[] =
                  emoji !== null
                    ? [...remaining, { userPublicId: actorPublicId, emoji, updatedAt }]
                    : remaining;
                return {
                  ...item,
                  dto: {
                    ...item.dto,
                    reactions: nextReactions,
                  },
                };
              }),
              lastAccessedAt: Date.now(),
            };
          });
        }
        return;
      }

      if (event.event === 'chat.message.pin.updated') {
        const convId =
          typeof event.data.conversationPublicId === 'string'
            ? event.data.conversationPublicId
            : null;
        const messagePublicId =
          typeof event.data.messagePublicId === 'string' ? event.data.messagePublicId : null;
        const pinned = event.data.pinned === true;

        if (convId && messagePublicId) {
          if (store.threadsByConvId.has(convId)) {
            updateThreadState(convId, (prev) => {
              if (!prev) {
                return {
                  conversationPublicId: convId,
                  items: [],
                  nextBeforeSeq: null,
                  highestSeq: 0,
                  hasInitialized: false,
                  loadingInitial: false,
                  loadingOlder: false,
                  lastAccessedAt: Date.now(),
                };
              }
              return {
                ...prev,
                items: prev.items.map((item) =>
                  item.dto.public_id === messagePublicId
                    ? { ...item, dto: { ...item.dto, isPinned: pinned } }
                    : item,
                ),
                lastAccessedAt: Date.now(),
              };
            });
          }
          if (
            store.pinnedByConvId.has(convId) ||
            selectedConvRef.current?.public_id === convId ||
            floatingActiveConvIdRef.current === convId
          ) {
            void loadPinnedMessages(convId, { force: true });
          }
        }
        return;
      }

      if (event.event === 'chat.conversation.preferences.updated') {
        const convId =
          typeof event.data.conversationPublicId === 'string'
            ? event.data.conversationPublicId
            : null;
        if (!convId) {
          return;
        }
        const pinnedAt = typeof event.data.pinnedAt === 'string' ? event.data.pinnedAt : null;
        const mutedAt = typeof event.data.mutedAt === 'string' ? event.data.mutedAt : null;
        const isPinned = event.data.isPinned === true || pinnedAt !== null;
        const isMuted = event.data.isMuted === true || mutedAt !== null;
        const serverUnreadCount =
          typeof event.data.unreadConversationsCount === 'number'
            ? event.data.unreadConversationsCount
            : null;

        const patchConv = (c: ConversationSummaryDto): ConversationSummaryDto =>
          c.public_id === convId
            ? {
                ...c,
                myState: {
                  ...c.myState,
                  pinnedAt,
                  mutedAt,
                  isPinned,
                  isMuted,
                },
              }
            : c;

        setPrimaryConversations((prev) => {
          const updated = sortPrimaryConversationsWithPins(prev.map(patchConv));
          store.unreadPrimaryConvIds.clear();
          for (const item of updated) {
            if (isConversationUnreadForBadge(item)) {
              store.unreadPrimaryConvIds.add(item.public_id);
            }
          }
          return updated;
        });
        setPendingConversations((prev) => prev.map(patchConv));
        if (selectedConvRef.current?.public_id === convId) {
          selectConversation(patchConv(selectedConvRef.current));
        }

        if (serverUnreadCount !== null) {
          setUnreadConversationsCount(serverUnreadCount);
        } else {
          setUnreadConversationsCount(store.unreadPrimaryConvIds.size);
        }
        return;
      }

      if (event.event === 'chat.conversation.deleted') {
        const convId =
          typeof event.data.conversationPublicId === 'string'
            ? event.data.conversationPublicId
            : null;
        const serverUnreadCount =
          typeof event.data.unreadConversationsCount === 'number'
            ? event.data.unreadConversationsCount
            : undefined;
        const serverPendingCount =
          typeof event.data.pendingCount === 'number' ? event.data.pendingCount : undefined;
        if (convId) {
          applyDeletedConversationLocally(convId, {
            unreadConversationsCount: serverUnreadCount,
            pendingCount: serverPendingCount,
          });
        }
        return;
      }

      if (event.event === 'chat.conversation.updated') {
        void loadConversations('primary', { background: true });
        if (store.hasLoadedPending || store.activeTab === 'pending') {
          void loadConversations('pending', { background: true });
        }
        const current = selectedConvRef.current;
        if (
          current &&
          typeof event.data.conversationPublicId === 'string' &&
          event.data.conversationPublicId === current.public_id
        ) {
          void authFetch(`/api/v1/conversations/${encodeURIComponent(current.public_id)}`).then(
            async (res) => {
              if (res.ok) {
                const body = (await res.json()) as {
                  readonly conversation: ConversationSummaryDto;
                };
                selectConversation(body.conversation);
              }
            },
          );
        }
      }
    });
  }, [
    applyDeletedConversationLocally,
    applyRecalledMessageLocally,
    bumpThreadVersion,
    checkCanAutoMarkRead,
    currentUserPublicId,
    deltaSyncConversationThread,
    loadConversations,
    loadPinnedMessages,
    readReceiptsEnabled,
    resolveConversationById,
    selectConversation,
    setPendingConversations,
    setPrimaryConversations,
    setUnreadConversationsCount,
    subscribeChatEvents,
    syncSingleUpdatedMessageFromServer,
    updateThreadState,
  ]);

  // Auto-mark as read when the user returns to the browser tab or focuses the window while an unread chat is open on `/messages` or in the floating chat widget.
  React.useEffect(() => {
    const handleVisibilityOrFocus = () => {
      const candidateIds = new Set<string>();
      if (selectedConvRef.current?.public_id) {
        candidateIds.add(selectedConvRef.current.public_id);
      }
      if (floatingActiveConvIdRef.current) {
        candidateIds.add(floatingActiveConvIdRef.current);
      }
      for (const convId of candidateIds) {
        const conv = resolveConversationById(convId);
        if (!conv) {
          continue;
        }
        const thread = getOrInitUserChatRamCache(currentUserPublicId).threadsByConvId.get(
          conv.public_id,
        );
        const safeSeq = resolveSafeAutoReadSeq(conv, thread?.hasInitialized ? thread.items : null);
        if (safeSeq > 0 && checkCanAutoMarkRead(conv.public_id, safeSeq)) {
          void markConversationReadOptimistic(conv.public_id, safeSeq);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [
    checkCanAutoMarkRead,
    currentUserPublicId,
    markConversationReadOptimistic,
    resolveConversationById,
    resolveSafeAutoReadSeq,
  ]);

  const contextValue = React.useMemo<ChatStoreContextValue>(
    () => ({
      currentUserPublicId,
      activeTab,
      primaryConversations,
      pendingConversations,
      hasLoadedPrimary,
      hasLoadedPending,
      loadingConversations,
      unreadConversationsCount,
      pendingCount,
      selectedConversation,
      previewsByConvId,
      presences,
      ownKeyBundle,
      serverKeyBackup,
      hasLocalRestoredBackup,
      pinSyncState,
      threadVersion,
      setActiveTab,
      selectConversation,
      setMessagesViewportActive,
      setFloatingViewportConversation,
      getThreadState,
      getCachedPeerKeyBundle,
      ensurePeerKeyBundle,
      loadConversations,
      openConversationThread,
      loadOlderMessages,
      markConversationReadOptimistic,
      sendOptimisticTextMessage,
      sendOptimisticImageMessage,
      sendOptimisticVoiceMessage,
      getPinnedState,
      loadPinnedMessages,
      reactToMessage,
      pinMessage,
      unpinMessage,
      updateConversationPreferences,
      forwardMessageToRecipients,
      jumpToMessageInConversation,
      resolveMessageMediaObjectUrl,
      getCachedMediaObjectUrl,
      editTextMessage,
      recallMessage,
      deleteMessageForMe,
      deleteConversationForMe,
      openOrCreateDirectConversation,
      acceptSelectedPendingConversation,
      declineSelectedPendingConversation,
      removeBlockedPeerConversationLocally,
      refreshOwnE2eeStatus,
      syncAfterPinOperation,
      clearAllChatCache,
    }),
    [
      acceptSelectedPendingConversation,
      activeTab,
      clearAllChatCache,
      currentUserPublicId,
      declineSelectedPendingConversation,
      deleteConversationForMe,
      deleteMessageForMe,
      editTextMessage,
      ensurePeerKeyBundle,
      forwardMessageToRecipients,
      getCachedMediaObjectUrl,
      getCachedPeerKeyBundle,
      getPinnedState,
      getThreadState,
      hasLoadedPending,
      hasLoadedPrimary,
      hasLocalRestoredBackup,
      jumpToMessageInConversation,
      loadConversations,
      loadOlderMessages,
      loadPinnedMessages,
      loadingConversations,
      markConversationReadOptimistic,
      openConversationThread,
      openOrCreateDirectConversation,
      ownKeyBundle,
      pendingConversations,
      pendingCount,
      pinMessage,
      pinSyncState,
      presences,
      previewsByConvId,
      primaryConversations,
      reactToMessage,
      recallMessage,
      refreshOwnE2eeStatus,
      removeBlockedPeerConversationLocally,
      resolveMessageMediaObjectUrl,
      selectConversation,
      selectedConversation,
      sendOptimisticImageMessage,
      sendOptimisticTextMessage,
      sendOptimisticVoiceMessage,
      serverKeyBackup,
      setActiveTab,
      setFloatingViewportConversation,
      setMessagesViewportActive,
      syncAfterPinOperation,
      threadVersion,
      unpinMessage,
      unreadConversationsCount,
      updateConversationPreferences,
    ],
  );

  const logoutActionsValue = React.useMemo(() => ({ clearAllChatCache }), [clearAllChatCache]);

  return (
    <ChatLogoutActionsContext.Provider value={logoutActionsValue}>
      <ChatUnreadContext.Provider value={unreadConversationsCount}>
        <ChatStoreContext.Provider value={contextValue}>{children}</ChatStoreContext.Provider>
      </ChatUnreadContext.Provider>
    </ChatLogoutActionsContext.Provider>
  );
}
