'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, BookOpen, KeyRound, Loader2, Lock } from 'lucide-react';

import dearDiaryNotebook from '@/assets/images/diary/dear-diary-notebook.png';
import { DiaryCalendarPanel } from '@/components/diary/diary-calendar-panel';
import { DiaryDeleteDialog } from '@/components/diary/diary-delete-dialog';
import { DiaryEntryComposer } from '@/components/diary/diary-entry-composer';
import { DiaryEntryViewer } from '@/components/diary/diary-entry-viewer';
import { DiaryPhotoLightbox } from '@/components/diary/diary-photo-lightbox';
import { DiarySideRail } from '@/components/diary/diary-side-rail';
import type {
  DecryptedDiaryEntryView,
  DiaryPhotoDisplayItem,
} from '@/components/diary/diary-types';
import { useChatStore } from '@/components/messages/chat-store-context';
import type {
  PinBackupModalMode,
  PinOperationCompletedPayload,
} from '@/components/messages/pin-backup-modal';
import { Button } from '@/components/ui/button';
import { authFetch } from '@/lib/auth-client';
import {
  decryptDiaryEntry,
  decryptDiaryImageBinary,
  getDiaryCachedObjectUrl,
  registerDiaryObjectUrl,
  revokeDiaryObjectUrl,
  subscribeDiaryMemoryCacheClear,
  type DiaryDecryptedImageMeta,
  type DiaryTargetKeyInfo,
  type DiaryTrustedSigningKeyInfo,
} from '@/lib/diary/diary-cipher';
import {
  searchDecryptedDiaryEntries,
  type DiarySearchMatch,
  type SearchableDiaryEntry,
} from '@/lib/diary/diary-search';
import { thumbHashBase64ToDataUrl } from '@/lib/diary/thumbhash';
import { getBackupDeviceKeyMaterial, getPrimaryDeviceKeyMaterial } from '@/lib/e2ee/keystore';
import type { E2eeDeviceKeyPairMaterial } from '@/lib/e2ee/types';
import { translateApiError } from '@/lib/i18n/error-translator';
import { useI18n } from '@/lib/i18n/locale-context';
import type {
  DiaryCalendarDayDto,
  DiaryCalendarMonthDto,
  DiaryEntryDto,
  DiaryEntryListDto,
  DiaryImageDownloadGrantDto,
  DiaryTodayStateDto,
} from '@/modules/diary/diary.service';

const PinBackupModal = dynamic(
  () => import('@/components/messages/pin-backup-modal').then((m) => m.PinBackupModal),
  { ssr: false },
);

const MandatoryPinSetupPanel = dynamic(
  () => import('@/components/messages/pin-backup-modal').then((m) => m.MandatoryPinSetupPanel),
  { ssr: false },
);

export interface DiaryWorkspaceProps {
  readonly currentUserPublicId: string;
}

interface ApiErrorPayload {
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
    readonly retryAfterSeconds?: number;
  };
}

function parseYearMonthFromDate(dateStr: string): {
  readonly year: number;
  readonly month: number;
} {
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(dateStr);
  if (match) {
    return { year: Number(match[1]), month: Number(match[2]) };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function DiaryWorkspace({ currentUserPublicId }: DiaryWorkspaceProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, messages } = useI18n();
  const chatStore = useChatStore();

  const initialDateParam = React.useMemo(() => {
    const raw = searchParams.get('date');
    return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
  }, [searchParams]);
  const initialView =
    searchParams.get('view') === 'archive' || initialDateParam !== null ? 'archive' : 'today';
  const [activeView, setActiveView] = React.useState<'today' | 'archive'>(initialView);

  const [todayState, setTodayState] = React.useState<DiaryTodayStateDto | null>(null);
  const [earliestEntryDate, setEarliestEntryDate] = React.useState<string | null>(null);
  const [loadingToday, setLoadingToday] = React.useState(true);
  const [todayError, setTodayError] = React.useState<string | null>(null);

  const [todayEntryView, setTodayEntryView] = React.useState<DecryptedDiaryEntryView | null>(null);
  const [isEditingToday, setIsEditingToday] = React.useState(false);
  const [pendingQuickAddFiles, setPendingQuickAddFiles] = React.useState<readonly File[]>([]);

  // Archive & Calendar State
  const initialYm = React.useMemo(
    () => (initialDateParam ? parseYearMonthFromDate(initialDateParam) : null),
    [initialDateParam],
  );
  const [calYear, setCalYear] = React.useState<number>(
    () => initialYm?.year ?? new Date().getFullYear(),
  );
  const [calMonth, setCalMonth] = React.useState<number>(
    () => initialYm?.month ?? new Date().getMonth() + 1,
  );
  const calendarMonthInitializedRef = React.useRef<boolean>(initialYm !== null);
  const pendingDeepLinkDateRef = React.useRef<string | null>(initialDateParam);
  const [calendarDays, setCalendarDays] = React.useState<readonly DiaryCalendarDayDto[]>([]);
  const [loadingCalendar, setLoadingCalendar] = React.useState(false);
  const [selectedArchiveEntry, setSelectedArchiveEntry] =
    React.useState<DecryptedDiaryEntryView | null>(null);
  const selectedArchiveEntryRef = React.useRef<DecryptedDiaryEntryView | null>(null);
  React.useEffect(() => {
    selectedArchiveEntryRef.current = selectedArchiveEntry;
  }, [selectedArchiveEntry]);
  const [loadingArchiveEntry, setLoadingArchiveEntry] = React.useState(false);
  const [isEditingArchiveEntry, setIsEditingArchiveEntry] = React.useState(false);

  // Progressive In-Browser Search State (Session RAM only, cleared on logout)
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [searchIndexing, setSearchIndexing] = React.useState(false);
  const [searchIndexEntries, setSearchIndexEntries] = React.useState<
    readonly SearchableDiaryEntry[]
  >([]);
  const searchIndexBuiltRef = React.useRef(false);
  const searchAbortRef = React.useRef<AbortController | null>(null);

  // Decrypted HD Photo ObjectURLs keyed by imagePublicId
  const [photoUrls, setPhotoUrls] = React.useState<ReadonlyMap<string, string>>(() => new Map());
  const [loadingPhotoIds, setLoadingPhotoIds] = React.useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [failedPhotoIds, setFailedPhotoIds] = React.useState<ReadonlySet<string>>(() => new Set());

  // Modals (Lightbox & Delete Confirm at z-[60], PIN Modal)
  const [lightboxState, setLightboxState] = React.useState<{
    readonly source: 'today' | 'archive';
    readonly entryDate: string;
    readonly index: number;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<DiaryEntryDto | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const [pinModalMode, setPinModalMode] = React.useState<PinBackupModalMode | null>(null);

  // Local non-bootstrap key materials
  const [syncKeyMaterial, setSyncKeyMaterial] = React.useState<E2eeDeviceKeyPairMaterial | null>(
    null,
  );
  const [primaryKeyMaterial, setPrimaryKeyMaterial] =
    React.useState<E2eeDeviceKeyPairMaterial | null>(null);
  const [loadingLocalKeys, setLoadingLocalKeys] = React.useState(false);

  const pinSyncState = chatStore?.pinSyncState ?? 'loading';
  const ownKeyBundle = chatStore?.ownKeyBundle ?? null;
  const refreshOwnE2eeStatus = chatStore?.refreshOwnE2eeStatus;

  // Ensure E2EE status is hydrated when entering /diary directly.
  React.useEffect(() => {
    if (refreshOwnE2eeStatus) {
      void refreshOwnE2eeStatus();
    }
  }, [refreshOwnE2eeStatus]);

  // Clear local RAM search index if logout listener fires.
  React.useEffect(() => {
    return subscribeDiaryMemoryCacheClear(() => {
      searchIndexBuiltRef.current = false;
      setSearchIndexEntries([]);
      setPhotoUrls(new Map());
    });
  }, []);

  // Load non-bootstrap local key materials whenever PIN sync becomes synced.
  React.useEffect(() => {
    let active = true;
    async function loadLocalKeys() {
      if (pinSyncState !== 'synced') {
        setSyncKeyMaterial(null);
        setLoadingLocalKeys(false);
        return;
      }
      setLoadingLocalKeys(true);
      try {
        const [backupMat, primaryMat] = await Promise.all([
          getBackupDeviceKeyMaterial(currentUserPublicId),
          getPrimaryDeviceKeyMaterial(currentUserPublicId),
        ]);
        if (!active) {
          return;
        }
        setSyncKeyMaterial(backupMat);
        setPrimaryKeyMaterial(primaryMat);
      } finally {
        if (active) {
          setLoadingLocalKeys(false);
        }
      }
    }
    void loadLocalKeys();
    return () => {
      active = false;
    };
  }, [currentUserPublicId, pinSyncState]);

  const targetDevices: readonly DiaryTargetKeyInfo[] = React.useMemo(() => {
    const excludedFp = todayState?.excludedBootstrapKeyFingerprint?.toLowerCase() ?? '';
    return (ownKeyBundle?.devices ?? [])
      .filter((dev) => {
        const fp = dev.keyFingerprint.toLowerCase();
        return !(excludedFp && fp === excludedFp) && dev.deviceLabel !== 'Hộp thư mặc định';
      })
      .map((dev) => ({
        keyFingerprint: dev.keyFingerprint,
        identityPublicKeyJwk: dev.identityPublicKeyJwk,
        isSyncKey: dev.isSyncKey,
        deviceLabel: dev.deviceLabel,
      }));
  }, [ownKeyBundle?.devices, todayState?.excludedBootstrapKeyFingerprint]);

  const trustedSigningKeys: readonly DiaryTrustedSigningKeyInfo[] = React.useMemo(() => {
    const excludedFp = todayState?.excludedBootstrapKeyFingerprint?.toLowerCase() ?? '';
    const byFp = new Map<string, DiaryTrustedSigningKeyInfo>();

    const register = (item: DiaryTrustedSigningKeyInfo) => {
      const fp = item.keyFingerprint.trim().toLowerCase();
      if (!fp || (excludedFp && fp === excludedFp)) {
        return;
      }
      if (!byFp.has(fp)) {
        byFp.set(fp, {
          keyFingerprint: fp,
          identityPublicKeyJwk: item.identityPublicKeyJwk,
          signingPublicKeyJwk: item.signingPublicKeyJwk,
        });
      }
    };

    if (syncKeyMaterial) {
      register({
        keyFingerprint: syncKeyMaterial.keyFingerprint,
        identityPublicKeyJwk: syncKeyMaterial.identityPublicKeyJwk,
        signingPublicKeyJwk: syncKeyMaterial.signingPublicKeyJwk,
      });
    }
    if (primaryKeyMaterial) {
      register({
        keyFingerprint: primaryKeyMaterial.keyFingerprint,
        identityPublicKeyJwk: primaryKeyMaterial.identityPublicKeyJwk,
        signingPublicKeyJwk: primaryKeyMaterial.signingPublicKeyJwk,
      });
    }
    for (const dev of ownKeyBundle?.devices ?? []) {
      if (dev.deviceLabel !== 'Hộp thư mặc định') {
        register({
          keyFingerprint: dev.keyFingerprint,
          identityPublicKeyJwk: dev.identityPublicKeyJwk,
          signingPublicKeyJwk: dev.signingPublicKeyJwk,
        });
      }
    }
    for (const hist of ownKeyBundle?.historicalSigningKeys ?? []) {
      register({
        keyFingerprint: hist.keyFingerprint,
        identityPublicKeyJwk: hist.identityPublicKeyJwk,
        signingPublicKeyJwk: hist.signingPublicKeyJwk,
      });
    }
    return Array.from(byFp.values());
  }, [
    ownKeyBundle?.devices,
    ownKeyBundle?.historicalSigningKeys,
    primaryKeyMaterial,
    syncKeyMaterial,
    todayState?.excludedBootstrapKeyFingerprint,
  ]);

  const decryptDto = React.useCallback(
    async (
      dto: DiaryEntryDto,
      excludedBootstrapFp: string | null | undefined,
    ): Promise<DecryptedDiaryEntryView> => {
      const localKeys: E2eeDeviceKeyPairMaterial[] = [];
      if (syncKeyMaterial) {
        localKeys.push(syncKeyMaterial);
      }
      if (primaryKeyMaterial) {
        localKeys.push(primaryKeyMaterial);
      }
      if (localKeys.length === 0) {
        return { dto, text: '', images: [], decryptionFailed: true };
      }

      try {
        const decrypted = await decryptDiaryEntry({
          userPublicId: currentUserPublicId,
          entryPublicId: dto.publicId,
          entryDate: dto.entryDate,
          ciphertext: dto.ciphertext,
          cryptoHeader: dto.cryptoHeader,
          localKeyMaterials: localKeys,
          trustedSigningKeys,
          excludedBootstrapKeyFingerprint: excludedBootstrapFp,
        });
        return {
          dto,
          text: decrypted.text,
          images: decrypted.images,
          decryptionFailed: false,
        };
      } catch {
        return { dto, text: '', images: [], decryptionFailed: true };
      }
    },
    [currentUserPublicId, primaryKeyMaterial, syncKeyMaterial, trustedSigningKeys],
  );

  // Lazy-load & decrypt HD photos for a decrypted diary entry.
  const hydrateEntryPhotos = React.useCallback(
    async (images: readonly DiaryDecryptedImageMeta[]) => {
      if (images.length === 0) {
        return;
      }

      const toFetch: DiaryDecryptedImageMeta[] = [];
      const cachedAdditions = new Map<string, string>();
      for (const img of images) {
        const cached = getDiaryCachedObjectUrl(img.imagePublicId);
        if (cached) {
          cachedAdditions.set(img.imagePublicId, cached);
        } else {
          toFetch.push(img);
        }
      }

      if (cachedAdditions.size > 0) {
        setPhotoUrls((prev) => {
          const next = new Map(prev);
          for (const [k, v] of cachedAdditions.entries()) {
            next.set(k, v);
          }
          return next;
        });
      }

      if (toFetch.length === 0) {
        return;
      }

      setLoadingPhotoIds((prev) => {
        const next = new Set(prev);
        for (const img of toFetch) {
          next.add(img.imagePublicId);
        }
        return next;
      });

      await Promise.allSettled(
        toFetch.map(async (img) => {
          try {
            const grantRes = await authFetch(
              `/api/v1/diary/images/${encodeURIComponent(img.imagePublicId)}`,
              { method: 'GET' },
            );
            if (!grantRes.ok) {
              throw new Error('GRANT_FAILED');
            }
            const grant = (await grantRes.json()) as DiaryImageDownloadGrantDto;
            const binRes = grant.downloadUrl.startsWith('/')
              ? await authFetch(grant.downloadUrl, { method: 'GET' })
              : await fetch(grant.downloadUrl, {
                  method: 'GET',
                  mode: 'cors',
                  credentials: 'omit',
                });
            if (!binRes.ok) {
              throw new Error('DOWNLOAD_FAILED');
            }
            const ciphertextBytes = new Uint8Array(await binRes.arrayBuffer());
            const plainBytes = await decryptDiaryImageBinary({
              ciphertextBytes,
              fileKey: img.fileKey,
              fileIv: img.fileIv,
              expectedSha256: img.ciphertextSha256,
              userPublicId: currentUserPublicId,
              imagePublicId: img.imagePublicId,
            });
            const blobUrl = URL.createObjectURL(new Blob([plainBytes], { type: img.mimeType }));
            registerDiaryObjectUrl(img.imagePublicId, blobUrl);
            setPhotoUrls((prev) => {
              const next = new Map(prev);
              next.set(img.imagePublicId, blobUrl);
              return next;
            });
          } catch {
            setFailedPhotoIds((prev) => new Set(prev).add(img.imagePublicId));
          } finally {
            setLoadingPhotoIds((prev) => {
              const next = new Set(prev);
              next.delete(img.imagePublicId);
              return next;
            });
          }
        }),
      );
    },
    [currentUserPublicId],
  );

  // Load Today's State + auto-initialize browser IANA timezone once when users.timezone === null.
  const loadTodayState = React.useCallback(async () => {
    setLoadingToday(true);
    setTodayError(null);
    try {
      let res = await authFetch('/api/v1/diary/today', { method: 'GET' });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as ApiErrorPayload | null;
        setTodayError(
          translateApiError(
            {
              code: errBody?.error?.code,
              message: errBody?.error?.message,
              fallbackKey: 'diary.errors.loadTodayFallback',
            },
            messages,
          ),
        );
        return;
      }

      let data = (await res.json()) as DiaryTodayStateDto;

      // Auto-detect browser IANA timezone once on first Diary visit if account timezone is null.
      if (data.timezone === null && typeof Intl !== 'undefined') {
        const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (detectedTz && detectedTz.trim().length > 0) {
          const initRes = await authFetch('/api/v1/users/me/timezone', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ timezone: detectedTz, mode: 'init' }),
          });
          if (initRes.ok) {
            res = await authFetch('/api/v1/diary/today', { method: 'GET' });
            if (res.ok) {
              data = (await res.json()) as DiaryTodayStateDto;
            }
          }
        }
      }

      setTodayState(data);
      setEarliestEntryDate(data.earliestEntryDate);
      if (!calendarMonthInitializedRef.current) {
        calendarMonthInitializedRef.current = true;
        const ym = parseYearMonthFromDate(data.todayDate);
        setCalYear(ym.year);
        setCalMonth(ym.month);
      }
    } catch {
      setTodayError(t('diary.errors.networkError'));
    } finally {
      setLoadingToday(false);
    }
  }, [messages, t]);

  React.useEffect(() => {
    if (pinSyncState !== 'synced' || !syncKeyMaterial) {
      return;
    }
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadTodayState();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadTodayState, pinSyncState, syncKeyMaterial]);

  // Decrypt today's entry whenever todayState or local keys update.
  React.useEffect(() => {
    let active = true;
    async function decryptToday() {
      if (!todayState?.entry) {
        setTodayEntryView(null);
        return;
      }
      const view = await decryptDto(todayState.entry, todayState.excludedBootstrapKeyFingerprint);
      if (!active) {
        return;
      }
      setTodayEntryView(view);
      if (!view.decryptionFailed && view.images.length > 0) {
        void hydrateEntryPhotos(view.images);
      }
    }
    void decryptToday();
    return () => {
      active = false;
    };
  }, [decryptDto, hydrateEntryPhotos, todayState]);

  const loadArchiveEntryByPublicId = React.useCallback(
    async (entryPublicId: string) => {
      setLoadingArchiveEntry(true);
      setIsEditingArchiveEntry(false);
      setPendingQuickAddFiles([]);
      try {
        const res = await authFetch(`/api/v1/diary/entries/${encodeURIComponent(entryPublicId)}`, {
          method: 'GET',
        });
        if (!res.ok) {
          setSelectedArchiveEntry(null);
          return;
        }
        const data = (await res.json()) as { readonly entry: DiaryEntryDto };
        const view = await decryptDto(
          data.entry,
          todayState?.excludedBootstrapKeyFingerprint ?? null,
        );
        setSelectedArchiveEntry(view);
        if (!view.decryptionFailed && view.images.length > 0) {
          void hydrateEntryPhotos(view.images);
        }
      } finally {
        setLoadingArchiveEntry(false);
      }
    },
    [decryptDto, hydrateEntryPhotos, todayState?.excludedBootstrapKeyFingerprint],
  );

  const loadCalendarMonth = React.useCallback(
    async (year: number, month: number, autoSelectLatest: boolean) => {
      setLoadingCalendar(true);
      try {
        const res = await authFetch(`/api/v1/diary/calendar?year=${year}&month=${month}`, {
          method: 'GET',
        });
        if (!res.ok) {
          return;
        }
        const data = (await res.json()) as DiaryCalendarMonthDto;
        setCalendarDays(data.days);
        setEarliestEntryDate(data.earliestEntryDate);

        const deepLinkDate = pendingDeepLinkDateRef.current;
        if (deepLinkDate) {
          pendingDeepLinkDateRef.current = null;
          const deepLinkDay = data.days.find((d) => d.entryDate === deepLinkDate);
          if (deepLinkDay) {
            void loadArchiveEntryByPublicId(deepLinkDay.entryPublicId);
            return;
          }
        }

        if (autoSelectLatest && data.days.length > 0) {
          const latest = data.days[data.days.length - 1];
          if (latest) {
            void loadArchiveEntryByPublicId(latest.entryPublicId);
          }
        }
      } finally {
        setLoadingCalendar(false);
      }
    },
    [loadArchiveEntryByPublicId],
  );

  React.useEffect(() => {
    if (activeView !== 'archive' || pinSyncState !== 'synced' || !syncKeyMaterial) {
      return;
    }
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadCalendarMonth(calYear, calMonth, selectedArchiveEntryRef.current === null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeView, calMonth, calYear, loadCalendarMonth, pinSyncState, syncKeyMaterial]);

  // Progressive non-blocking chunked search indexing when Archive Search is opened.
  const ensureProgressiveSearchIndex = React.useCallback(async () => {
    if (searchIndexBuiltRef.current || !syncKeyMaterial) {
      return;
    }
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setSearchIndexing(true);

    try {
      const collected: SearchableDiaryEntry[] = [];
      let cursor: string | null = null;
      let pageGuard = 0;

      while (!controller.signal.aborted && pageGuard < 40) {
        pageGuard += 1;
        const url = new URL('/api/v1/diary/entries', window.location.origin);
        url.searchParams.set('limit', '50');
        url.searchParams.set('includeImages', 'false');
        if (cursor) {
          url.searchParams.set('cursor', cursor);
        }

        const res = await authFetch(url.pathname + url.search, {
          method: 'GET',
          signal: controller.signal,
        });
        if (!res.ok) {
          break;
        }
        const page = (await res.json()) as DiaryEntryListDto;
        if (page.entries.length === 0) {
          break;
        }

        // Decrypt in non-blocking chunks of 10 so UI remains 60fps responsive.
        for (let i = 0; i < page.entries.length; i += 10) {
          if (controller.signal.aborted) {
            return;
          }
          const slice = page.entries.slice(i, i + 10);
          const decryptedBatch = await Promise.all(
            slice.map((entry) =>
              decryptDto(entry, todayState?.excludedBootstrapKeyFingerprint ?? null),
            ),
          );
          for (const item of decryptedBatch) {
            if (!item.decryptionFailed && item.text.trim().length > 0) {
              collected.push({
                entryPublicId: item.dto.publicId,
                entryDate: item.dto.entryDate,
                plainText: item.text,
              });
            }
          }
          setSearchIndexEntries([...collected]);
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }

        if (!page.nextCursor) {
          break;
        }
        cursor = page.nextCursor;
      }

      if (!controller.signal.aborted) {
        searchIndexBuiltRef.current = true;
      }
    } catch {
      // Ignore abort or transient network interruptions cleanly.
    } finally {
      setSearchIndexing(false);
    }
  }, [decryptDto, syncKeyMaterial, todayState?.excludedBootstrapKeyFingerprint]);

  React.useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  const searchMatches: readonly DiarySearchMatch[] = React.useMemo(() => {
    if (!searchOpen || searchQuery.trim().length < 2) {
      return [];
    }
    return searchDecryptedDiaryEntries(searchIndexEntries, searchQuery);
  }, [searchIndexEntries, searchOpen, searchQuery]);

  function switchView(nextView: 'today' | 'archive', dateParam?: string | null) {
    setActiveView(nextView);
    setIsEditingToday(false);
    setIsEditingArchiveEntry(false);
    setPendingQuickAddFiles([]);
    const nextUrl =
      nextView === 'archive'
        ? dateParam
          ? `/diary?view=archive&date=${encodeURIComponent(dateParam)}`
          : '/diary?view=archive'
        : '/diary';
    router.replace(nextUrl, { scroll: false });
  }

  function prunePhotoObjectUrls(removedImageIds: readonly string[]) {
    if (removedImageIds.length === 0) {
      return;
    }
    for (const id of removedImageIds) {
      revokeDiaryObjectUrl(id);
    }
    setPhotoUrls((prev) => {
      let mutated = false;
      const next = new Map(prev);
      for (const id of removedImageIds) {
        if (next.delete(id)) {
          mutated = true;
        }
      }
      return mutated ? next : prev;
    });
  }

  function buildPhotoDisplayList(
    images: readonly DiaryDecryptedImageMeta[],
  ): DiaryPhotoDisplayItem[] {
    return images.map((img) => ({
      imagePublicId: img.imagePublicId,
      width: img.width,
      height: img.height,
      mimeType: img.mimeType,
      thumbDataUrl: img.thumbhash ? thumbHashBase64ToDataUrl(img.thumbhash) : null,
      objectUrl: photoUrls.get(img.imagePublicId) ?? null,
      loading: loadingPhotoIds.has(img.imagePublicId),
      failed: failedPhotoIds.has(img.imagePublicId),
    }));
  }

  function handleEntrySaved(
    savedDto: DiaryEntryDto,
    decryptedText: string,
    decryptedImages: readonly DiaryDecryptedImageMeta[],
    uploadedBlobsByImagePublicId?: ReadonlyMap<string, Blob>,
  ) {
    const previousImages =
      todayEntryView?.dto.publicId === savedDto.publicId
        ? todayEntryView.images
        : selectedArchiveEntry?.dto.publicId === savedDto.publicId
          ? selectedArchiveEntry.images
          : [];
    const nextImageIdSet = new Set(decryptedImages.map((img) => img.imagePublicId));
    const removedImageIds = previousImages
      .map((img) => img.imagePublicId)
      .filter((id) => !nextImageIdSet.has(id));
    prunePhotoObjectUrls(removedImageIds);

    // Seed newly uploaded local photo blobs immediately into RAM ObjectURL cache to avoid a blank flash.
    if (uploadedBlobsByImagePublicId && uploadedBlobsByImagePublicId.size > 0) {
      const seededUrls = new Map<string, string>();
      for (const [imgId, blob] of uploadedBlobsByImagePublicId.entries()) {
        const objectUrl = URL.createObjectURL(blob);
        registerDiaryObjectUrl(imgId, objectUrl);
        seededUrls.set(imgId, objectUrl);
      }
      setPhotoUrls((prev) => {
        const next = new Map(prev);
        for (const [imgId, url] of seededUrls.entries()) {
          next.set(imgId, url);
        }
        return next;
      });
    }

    const view: DecryptedDiaryEntryView = {
      dto: savedDto,
      text: decryptedText,
      images: decryptedImages,
      decryptionFailed: false,
    };

    const isTodaySaved =
      savedDto.entryDate === todayState?.todayDate ||
      todayEntryView?.dto.publicId === savedDto.publicId;
    if (isTodaySaved) {
      setTodayState((prev) => (prev ? { ...prev, entry: savedDto } : prev));
      setTodayEntryView(view);
    }

    setEarliestEntryDate((prev) => {
      if (!prev || savedDto.entryDate < prev) {
        return savedDto.entryDate;
      }
      return prev;
    });

    setIsEditingToday(false);
    setIsEditingArchiveEntry(false);
    setPendingQuickAddFiles([]);
    if (selectedArchiveEntry?.dto.publicId === savedDto.publicId) {
      setSelectedArchiveEntry(view);
    }
    // Keep calendarDays metadata synchronized if this entry falls in the loaded calendar month.
    setCalendarDays((prev) => {
      const idx = prev.findIndex((d) => d.entryPublicId === savedDto.publicId);
      if (idx === -1) {
        const ym = parseYearMonthFromDate(savedDto.entryDate);
        if (ym.year === calYear && ym.month === calMonth) {
          return [
            ...prev,
            {
              entryDate: savedDto.entryDate,
              entryPublicId: savedDto.publicId,
              imageCount: savedDto.imageCount,
              editableUntil: savedDto.editableUntil,
            },
          ].sort((a, b) => a.entryDate.localeCompare(b.entryDate));
        }
        return prev;
      }
      return prev.map((d) =>
        d.entryPublicId === savedDto.publicId
          ? { ...d, imageCount: savedDto.imageCount, editableUntil: savedDto.editableUntil }
          : d,
      );
    });
    // Update session search index incrementally so searching immediately reflects edits.
    setSearchIndexEntries((prev) => {
      const filtered = prev.filter((item) => item.entryPublicId !== savedDto.publicId);
      if (decryptedText.trim().length === 0) {
        return filtered;
      }
      return [
        {
          entryPublicId: savedDto.publicId,
          entryDate: savedDto.entryDate,
          plainText: decryptedText,
        },
        ...filtered,
      ];
    });
    if (decryptedImages.length > 0) {
      void hydrateEntryPhotos(decryptedImages);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) {
      return;
    }
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await authFetch(
        `/api/v1/diary/entries/${encodeURIComponent(deleteTarget.publicId)}`,
        { method: 'DELETE' },
      );
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as ApiErrorPayload | null;
        setDeleteError(
          translateApiError(
            {
              code: errBody?.error?.code,
              message: errBody?.error?.message,
              fallbackKey: 'diary.deleteDialog.errorFallback',
            },
            messages,
          ),
        );
        return;
      }

      const deletedId = deleteTarget.publicId;
      const deletedEntryDate = deleteTarget.entryDate;
      const deletedImageIds = new Set<string>(deleteTarget.images.map((img) => img.imagePublicId));
      if (todayEntryView?.dto.publicId === deletedId) {
        for (const img of todayEntryView.images) {
          deletedImageIds.add(img.imagePublicId);
        }
      }
      if (selectedArchiveEntry?.dto.publicId === deletedId) {
        for (const img of selectedArchiveEntry.images) {
          deletedImageIds.add(img.imagePublicId);
        }
      }
      prunePhotoObjectUrls(Array.from(deletedImageIds));

      setDeleteTarget(null);
      setLightboxState(null);

      if (todayState?.entry?.publicId === deletedId) {
        setTodayState((prev) => (prev ? { ...prev, entry: null } : prev));
        setTodayEntryView(null);
        setIsEditingToday(false);
      }

      setCalendarDays((prev) => prev.filter((d) => d.entryPublicId !== deletedId));
      setSearchIndexEntries((prev) => prev.filter((item) => item.entryPublicId !== deletedId));

      if (selectedArchiveEntry?.dto.publicId === deletedId) {
        setSelectedArchiveEntry(null);
        setIsEditingArchiveEntry(false);
      }

      // If the earliest entry was deleted, refresh authoritative calendar bounds so `<` disables accurately.
      if (earliestEntryDate && deletedEntryDate <= earliestEntryDate) {
        if (activeView === 'archive') {
          void loadCalendarMonth(calYear, calMonth, false);
        } else {
          void loadTodayState();
        }
      }
    } catch {
      setDeleteError(t('diary.errors.networkError'));
    } finally {
      setDeleting(false);
    }
  }

  async function handlePinOperationCompleted(payload: PinOperationCompletedPayload) {
    await chatStore?.syncAfterPinOperation(payload);
    setPinModalMode(null);
    const backupMat = await getBackupDeviceKeyMaterial(currentUserPublicId);
    setSyncKeyMaterial(backupMat);
  }

  // 1. Loading / PIN Setup / PIN Restore Gate (reuses TOMATO's existing 6-digit Sync PIN cleanly!)
  if (pinSyncState === 'loading' || loadingLocalKeys) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
        <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">{t('diary.pinGate.loadingTitle')}</p>
      </div>
    );
  }

  if (pinSyncState === 'must_create') {
    return (
      <div className="hud-card mx-auto max-w-lg rounded-3xl border border-border/80 bg-card/96 p-6 backdrop-blur-xs sm:p-8">
        <div className="mb-5 flex flex-col items-center text-center">
          <Image
            src={dearDiaryNotebook}
            alt={t('diary.sideRail.notebookAlt')}
            width={112}
            height={112}
            unoptimized
            draggable={false}
            className="size-24 select-none object-contain"
          />
          <h1 className="mt-3 text-lg font-semibold text-foreground">
            {t('diary.pinGate.createTitle')}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {t('diary.pinGate.createDescription')}
          </p>
        </div>

        <MandatoryPinSetupPanel
          currentUserPublicId={currentUserPublicId}
          onCompleted={handlePinOperationCompleted}
        />
      </div>
    );
  }

  if (pinSyncState === 'needs_restore' || !syncKeyMaterial) {
    return (
      <>
        <div className="hud-card mx-auto flex max-w-md flex-col items-center rounded-3xl border border-border/80 bg-card/96 p-8 text-center backdrop-blur-xs">
          <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Lock className="size-6" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-lg font-semibold text-foreground">
            {t('diary.pinGate.restoreTitle')}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {t('diary.pinGate.restoreDescription')}
          </p>
          <Button
            type="button"
            onClick={() => setPinModalMode('restore')}
            className="mt-6 gap-2 rounded-2xl px-6"
          >
            <KeyRound className="size-4" aria-hidden="true" />
            <span>{t('diary.pinGate.openRestoreButton')}</span>
          </Button>
        </div>

        {pinModalMode ? (
          <PinBackupModal
            open
            initialMode={pinModalMode}
            allowClose
            currentUserPublicId={currentUserPublicId}
            existingBackup={chatStore?.serverKeyBackup ?? null}
            onClose={() => setPinModalMode(null)}
            onCompleted={handlePinOperationCompleted}
          />
        ) : null}
      </>
    );
  }

  // 2. Loading Today State
  if (loadingToday && !todayState) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
        <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">{t('common.actions.loading')}</p>
      </div>
    );
  }

  if (todayError && !todayState) {
    return (
      <div className="hud-card mx-auto flex max-w-md flex-col items-center rounded-3xl border border-border/80 bg-card/96 p-8 text-center backdrop-blur-xs">
        <p className="text-sm text-destructive">{todayError}</p>
        <Button type="button" onClick={() => void loadTodayState()} className="mt-4 rounded-xl">
          {t('common.actions.retry')}
        </Button>
      </div>
    );
  }

  const todayDate = todayState?.todayDate ?? new Date().toISOString().slice(0, 10);
  const excludedBootstrapFp = todayState?.excludedBootstrapKeyFingerprint ?? '';

  const todayYm = parseYearMonthFromDate(todayDate);
  const minCalendarYm = earliestEntryDate ? parseYearMonthFromDate(earliestEntryDate) : todayYm;
  const currentCalOrdinal = calYear * 12 + (calMonth - 1);
  const minCalOrdinal = minCalendarYm.year * 12 + (minCalendarYm.month - 1);
  const maxCalOrdinal = todayYm.year * 12 + (todayYm.month - 1);
  const canGoPrevMonth = currentCalOrdinal > minCalOrdinal;
  const canGoNextMonth = currentCalOrdinal < maxCalOrdinal;

  const todayPhotosDisplay = todayEntryView ? buildPhotoDisplayList(todayEntryView.images) : [];
  const archivePhotosDisplay = selectedArchiveEntry
    ? buildPhotoDisplayList(selectedArchiveEntry.images)
    : [];

  return (
    <div className="w-full space-y-5">
      {/* TODAY VIEW (Mockups 1 & 2) */}
      {activeView === 'today' ? (
        <>
          {/* Compact Mobile Quick Switch to Archive */}
          <div className="flex items-center justify-end lg:hidden">
            <button
              type="button"
              onClick={() => switchView('archive')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary/10 px-3.5 py-1.5 text-xs font-semibold text-primary transition-[background-color,transform] duration-150 hover:bg-primary/15 active:scale-[0.97]"
            >
              <span>{t('diary.nav.yourDiary')}</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            {/* Left Main Card: Composer (Mockup 1) OR Saved Today Viewer (Mockup 2) */}
            {!todayEntryView || isEditingToday ? (
              <DiaryEntryComposer
                key={`${todayEntryView ? 'edit' : 'create'}:${todayDate}:${todayEntryView?.dto.version ?? 0}`}
                mode={todayEntryView ? 'edit' : 'create'}
                userPublicId={currentUserPublicId}
                entryDate={todayEntryView?.dto.entryDate ?? todayDate}
                existingEntry={
                  todayEntryView
                    ? {
                        dto: todayEntryView.dto,
                        text: todayEntryView.text,
                        images: todayEntryView.images,
                        photoPreviewUrls: photoUrls,
                      }
                    : undefined
                }
                syncKeyMaterial={syncKeyMaterial}
                targetDevices={targetDevices}
                excludedBootstrapKeyFingerprint={excludedBootstrapFp}
                initialPendingFiles={pendingQuickAddFiles}
                onConsumeInitialPendingFiles={() => setPendingQuickAddFiles([])}
                onSaved={handleEntrySaved}
                onCancelEdit={todayEntryView ? () => setIsEditingToday(false) : undefined}
                onRefreshToday={() => {
                  setIsEditingToday(false);
                  void loadTodayState();
                }}
              />
            ) : (
              <DiaryEntryViewer
                entry={todayEntryView}
                isTodayEntry
                photos={todayPhotosDisplay}
                onEdit={() => setIsEditingToday(true)}
                onQuickAddPhotos={(files) => {
                  setPendingQuickAddFiles(files);
                  setIsEditingToday(true);
                }}
                onRequestDelete={() => setDeleteTarget(todayEntryView.dto)}
                onOpenLightbox={(index) =>
                  setLightboxState({
                    source: 'today',
                    entryDate: todayEntryView.dto.entryDate,
                    index,
                  })
                }
              />
            )}

            {/* Right Side Rail: Dear Diary Card + A Little Reminder */}
            <DiarySideRail onOpenArchive={() => switchView('archive')} />
          </div>
        </>
      ) : (
        /* ARCHIVE / CALENDAR VIEW (Mockup 3) */
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => switchView('today')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary/10 px-3.5 py-2 text-xs font-semibold text-primary transition-[background-color,transform] duration-150 hover:bg-primary/15 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>{t('diary.nav.backToToday')}</span>
            </button>
          </div>

          {/* Mobile: Calendar stacks above Entry Card; Desktop: Entry Card Left + Calendar Right (Mockup 3) */}
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            {/* Left Entry Viewer / Editor (order-2 on mobile, order-1 on desktop) */}
            <div className="order-2 min-w-0 lg:order-1">
              {loadingArchiveEntry ? (
                <div className="hud-card flex min-h-[320px] items-center justify-center rounded-3xl border border-border/90 bg-card/95 p-8 backdrop-blur-xs">
                  <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
                </div>
              ) : selectedArchiveEntry && isEditingArchiveEntry ? (
                <DiaryEntryComposer
                  key={`archive-edit:${selectedArchiveEntry.dto.publicId}:${selectedArchiveEntry.dto.version}`}
                  mode="edit"
                  userPublicId={currentUserPublicId}
                  entryDate={selectedArchiveEntry.dto.entryDate}
                  existingEntry={{
                    dto: selectedArchiveEntry.dto,
                    text: selectedArchiveEntry.text,
                    images: selectedArchiveEntry.images,
                    photoPreviewUrls: photoUrls,
                  }}
                  syncKeyMaterial={syncKeyMaterial}
                  targetDevices={targetDevices}
                  excludedBootstrapKeyFingerprint={excludedBootstrapFp}
                  initialPendingFiles={pendingQuickAddFiles}
                  onConsumeInitialPendingFiles={() => setPendingQuickAddFiles([])}
                  onSaved={handleEntrySaved}
                  onCancelEdit={() => {
                    setPendingQuickAddFiles([]);
                    setIsEditingArchiveEntry(false);
                  }}
                  onRefreshToday={() => {
                    setIsEditingArchiveEntry(false);
                    void loadArchiveEntryByPublicId(selectedArchiveEntry.dto.publicId);
                  }}
                />
              ) : selectedArchiveEntry ? (
                <DiaryEntryViewer
                  entry={selectedArchiveEntry}
                  isTodayEntry={selectedArchiveEntry.dto.entryDate === todayDate}
                  photos={archivePhotosDisplay}
                  onEdit={() => setIsEditingArchiveEntry(true)}
                  onQuickAddPhotos={(files) => {
                    setPendingQuickAddFiles(files);
                    setIsEditingArchiveEntry(true);
                  }}
                  onRequestDelete={() => setDeleteTarget(selectedArchiveEntry.dto)}
                  onOpenLightbox={(index) =>
                    setLightboxState({
                      source: 'archive',
                      entryDate: selectedArchiveEntry.dto.entryDate,
                      index,
                    })
                  }
                />
              ) : (
                <div className="hud-card flex min-h-[320px] flex-col items-center justify-center rounded-3xl border border-border/90 bg-card/95 p-8 text-center backdrop-blur-xs">
                  <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <BookOpen className="size-6" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-base font-semibold text-foreground">
                    {calendarDays.length > 0
                      ? t('diary.viewer.selectDayPrompt')
                      : t('diary.viewer.emptyArchiveTitle')}
                  </h3>
                  {calendarDays.length === 0 ? (
                    <>
                      <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-muted-foreground">
                        {t('diary.viewer.emptyArchiveDescription')}
                      </p>
                      <Button
                        type="button"
                        onClick={() => switchView('today')}
                        className="mt-5 rounded-2xl px-5"
                      >
                        {t('diary.nav.writeToday')}
                      </Button>
                    </>
                  ) : null}
                </div>
              )}
            </div>

            {/* Right Calendar Panel (order-1 on mobile, order-2 on desktop) */}
            <div className="order-1 min-w-0 lg:order-2">
              <DiaryCalendarPanel
                year={calYear}
                month={calMonth}
                todayDate={todayDate}
                selectedEntryDate={selectedArchiveEntry?.dto.entryDate ?? null}
                days={calendarDays}
                loadingMonth={loadingCalendar}
                canGoPrevMonth={canGoPrevMonth}
                canGoNextMonth={canGoNextMonth}
                onPrevMonth={() => {
                  if (!canGoPrevMonth) {
                    return;
                  }
                  calendarMonthInitializedRef.current = true;
                  if (calMonth === 1) {
                    setCalYear((y) => y - 1);
                    setCalMonth(12);
                  } else {
                    setCalMonth((m) => m - 1);
                  }
                }}
                onNextMonth={() => {
                  if (!canGoNextMonth) {
                    return;
                  }
                  calendarMonthInitializedRef.current = true;
                  if (calMonth === 12) {
                    setCalYear((y) => y + 1);
                    setCalMonth(1);
                  } else {
                    setCalMonth((m) => m + 1);
                  }
                }}
                onSelectDay={(day) => {
                  router.replace(`/diary?view=archive&date=${encodeURIComponent(day.entryDate)}`, {
                    scroll: false,
                  });
                  void loadArchiveEntryByPublicId(day.entryPublicId);
                }}
                searchOpen={searchOpen}
                searchQuery={searchQuery}
                searchIndexing={searchIndexing}
                searchIndexedCount={searchIndexEntries.length}
                searchMatches={searchMatches}
                onToggleSearch={() => {
                  setSearchOpen((prev) => {
                    const next = !prev;
                    if (next) {
                      void ensureProgressiveSearchIndex();
                    } else {
                      setSearchQuery('');
                    }
                    return next;
                  });
                }}
                onSearchQueryChange={setSearchQuery}
                onSelectSearchMatch={(match) => {
                  calendarMonthInitializedRef.current = true;
                  const ym = parseYearMonthFromDate(match.entryDate);
                  setCalYear(ym.year);
                  setCalMonth(ym.month);
                  router.replace(
                    `/diary?view=archive&date=${encodeURIComponent(match.entryDate)}`,
                    { scroll: false },
                  );
                  void loadArchiveEntryByPublicId(match.entryPublicId);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Photo Lightbox (z-[60], below z-[70] WebRTC Calls) — live HD binding */}
      <DiaryPhotoLightbox
        open={Boolean(lightboxState)}
        entryDate={lightboxState?.entryDate ?? todayDate}
        photos={
          lightboxState?.source === 'today'
            ? todayPhotosDisplay
            : lightboxState?.source === 'archive'
              ? archivePhotosDisplay
              : []
        }
        activeIndex={lightboxState?.index ?? 0}
        onChangeIndex={(nextIndex) =>
          setLightboxState((prev) => (prev ? { ...prev, index: nextIndex } : null))
        }
        onClose={() => setLightboxState(null)}
      />

      {/* Delete Confirmation Modal (z-[60], below z-[70] WebRTC Calls) */}
      <DiaryDeleteDialog
        open={Boolean(deleteTarget)}
        entryDate={deleteTarget?.entryDate ?? todayDate}
        isToday={deleteTarget?.entryDate === todayDate}
        deleting={deleting}
        errorMessage={deleteError}
        onCancel={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
