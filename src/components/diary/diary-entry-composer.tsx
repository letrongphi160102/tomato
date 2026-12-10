'use client';

import * as React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  Copy,
  ImagePlus,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';

import { formatDiaryDateDdMmYyyy } from '@/components/diary/diary-types';
import { Button } from '@/components/ui/button';
import { authFetch } from '@/lib/auth-client';
import {
  MAX_DIARY_IMAGES,
  MAX_DIARY_TEXT_LENGTH,
  encryptDiaryEntry,
  encryptDiaryImageBinary,
  sanitizeDiaryPlaintext,
  type DiaryDecryptedImageMeta,
  type DiaryTargetKeyInfo,
} from '@/lib/diary/diary-cipher';
import {
  deleteDiaryDraft,
  loadDiaryDraft,
  saveDiaryDraft,
  type DiaryDraftLocalPhoto,
} from '@/lib/diary/diary-draft-store';
import {
  prepareDiaryImageFile,
  snapshotAndClearFileInput,
} from '@/lib/diary/diary-image-processor';
import { thumbHashBase64ToDataUrl } from '@/lib/diary/thumbhash';
import type { E2eeDeviceKeyPairMaterial } from '@/lib/e2ee/types';
import { translateApiError, translateE2eeError } from '@/lib/i18n/error-translator';
import { useI18n } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';
import type {
  CreateDiaryImageUploadTokenResult,
  DiaryEntryDto,
} from '@/modules/diary/diary.service';

interface ComposerExistingPhotoItem {
  readonly kind: 'existing';
  readonly key: string;
  readonly meta: DiaryDecryptedImageMeta;
  readonly previewUrl: string | null;
}

interface ComposerLocalPhotoItem {
  readonly kind: 'local';
  readonly key: string;
  readonly clientId: string;
  readonly blob: Blob;
  readonly mimeType: 'image/webp' | 'image/jpeg';
  readonly width: number;
  readonly height: number;
  readonly thumbhash?: string;
  readonly previewUrl: string;
  /** Populated once uploaded during Upload-on-Save so transient retry avoids duplicate uploads. */
  uploadedMeta?: DiaryDecryptedImageMeta;
}

type ComposerPhotoItem = ComposerExistingPhotoItem | ComposerLocalPhotoItem;

export interface DiaryEntryComposerProps {
  readonly mode: 'create' | 'edit';
  readonly userPublicId: string;
  readonly entryDate: string;
  readonly existingEntry?: {
    readonly dto: DiaryEntryDto;
    readonly text: string;
    readonly images: readonly DiaryDecryptedImageMeta[];
    readonly photoPreviewUrls: ReadonlyMap<string, string>;
  };
  readonly syncKeyMaterial: E2eeDeviceKeyPairMaterial;
  readonly targetDevices: readonly DiaryTargetKeyInfo[];
  readonly excludedBootstrapKeyFingerprint: string;
  readonly initialPendingFiles?: readonly File[];
  readonly onConsumeInitialPendingFiles?: () => void;
  readonly onSaved: (
    entry: DiaryEntryDto,
    decryptedText: string,
    decryptedImages: readonly DiaryDecryptedImageMeta[],
    uploadedBlobsByImagePublicId?: ReadonlyMap<string, Blob>,
  ) => void;
  readonly onCancelEdit?: () => void;
  readonly onRefreshToday: () => void;
}

interface ApiErrorResponse {
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
    readonly retryAfterSeconds?: number;
  };
}

function generateClientUuidV4(): string {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    return globalThis.crypto.randomUUID().toLowerCase();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function runWithConcurrency<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      const item = items[idx];
      if (item !== undefined) {
        await worker(item);
      }
    }
  });
  await Promise.all(runners);
}

// Shared typography and box-model classes for the CSS Grid mirror + textarea pair so both
// wrap lines at the exact same pixel width and grow smoothly in a single layout pass
// without ever collapsing textarea height on mobile browsers.
const DIARY_EDITOR_SHARED_CLASSES =
  'col-start-1 row-start-1 min-h-[200px] w-full min-w-0 border-0 p-0 font-sans text-base leading-7 tracking-normal whitespace-pre-wrap break-words';

export function DiaryEntryComposer({
  mode,
  userPublicId,
  entryDate,
  existingEntry,
  syncKeyMaterial,
  targetDevices,
  excludedBootstrapKeyFingerprint,
  initialPendingFiles,
  onConsumeInitialPendingFiles,
  onSaved,
  onCancelEdit,
  onRefreshToday,
}: DiaryEntryComposerProps) {
  const { t, messages } = useI18n();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const localObjectUrlsRef = React.useRef<Set<string>>(new Set());
  const photosLengthRef = React.useRef<number>(existingEntry?.images.length ?? 0);
  const consumedInitialPendingRef = React.useRef<readonly File[] | null>(null);

  const [text, setText] = React.useState<string>(existingEntry?.text ?? '');
  const [photos, setPhotos] = React.useState<ComposerPhotoItem[]>(() => {
    if (!existingEntry) {
      return [];
    }
    return existingEntry.images.map((meta) => ({
      kind: 'existing' as const,
      key: `existing:${meta.imagePublicId}`,
      meta,
      previewUrl:
        existingEntry.photoPreviewUrls.get(meta.imagePublicId) ??
        (meta.thumbhash ? thumbHashBase64ToDataUrl(meta.thumbhash) : null),
    }));
  });

  const [draftHydrated, setDraftHydrated] = React.useState(false);
  const [draftRestoredNotice, setDraftRestoredNotice] = React.useState(false);
  const [processingPhotos, setProcessingPhotos] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState<{
    readonly done: number;
    readonly total: number;
  } | null>(null);
  const [errorBanner, setErrorBanner] = React.useState<string | null>(null);
  const [lockedByMidnight, setLockedByMidnight] = React.useState(false);
  const [conflictDetected, setConflictDetected] = React.useState(false);
  const [copiedNotice, setCopiedNotice] = React.useState(false);

  React.useEffect(() => {
    photosLengthRef.current = photos.length;
  }, [photos.length]);

  // Revoke any composer-owned local preview ObjectURLs on unmount.
  React.useEffect(() => {
    const urlSet = localObjectUrlsRef.current;
    return () => {
      for (const url of urlSet) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore revoke errors.
        }
      }
      urlSet.clear();
    };
  }, []);

  const processCandidateFiles = React.useCallback(
    async (pickedFiles: readonly File[]) => {
      if (pickedFiles.length === 0) {
        return;
      }

      const availableSlots = MAX_DIARY_IMAGES - photosLengthRef.current;
      if (availableSlots <= 0) {
        setErrorBanner(t('diary.composer.maxPhotosNotice'));
        return;
      }

      const selectedFiles = pickedFiles.slice(0, availableSlots);
      const overLimit = pickedFiles.length > availableSlots;

      setProcessingPhotos(true);
      setErrorBanner(overLimit ? t('diary.composer.maxPhotosNotice') : null);

      try {
        const processedItems: ComposerLocalPhotoItem[] = [];
        for (const file of selectedFiles) {
          const prepared = await prepareDiaryImageFile(file);
          const clientId = generateClientUuidV4();
          const previewUrl = URL.createObjectURL(prepared.blob);
          localObjectUrlsRef.current.add(previewUrl);
          processedItems.push({
            kind: 'local',
            key: `local:${clientId}`,
            clientId,
            blob: prepared.blob,
            mimeType: prepared.mimeType,
            width: prepared.width,
            height: prepared.height,
            thumbhash: prepared.thumbhash,
            previewUrl,
          });
        }

        setPhotos((prev) => [...prev, ...processedItems].slice(0, MAX_DIARY_IMAGES));
      } catch (error) {
        setErrorBanner(translateE2eeError(error, messages, 'diary.composer.photoProcessError'));
      } finally {
        setProcessingPhotos(false);
      }
    },
    [messages, t],
  );

  // Immediately process photos picked synchronously from the saved entry's "Add photo" tile.
  // Track consumed array reference in a ref so clearing the parent state or React StrictMode
  // double-invocation never aborts or duplicates processing.
  React.useEffect(() => {
    if (
      !initialPendingFiles ||
      initialPendingFiles.length === 0 ||
      consumedInitialPendingRef.current === initialPendingFiles
    ) {
      return;
    }
    consumedInitialPendingRef.current = initialPendingFiles;
    const filesToProcess = [...initialPendingFiles];
    onConsumeInitialPendingFiles?.();
    void processCandidateFiles(filesToProcess);
  }, [initialPendingFiles, onConsumeInitialPendingFiles, processCandidateFiles]);

  // Restore crash-safe IndexedDB draft on mount if matching mode & entryDate.
  React.useEffect(() => {
    let active = true;
    async function hydrateDraft() {
      try {
        const draft = await loadDiaryDraft(userPublicId, entryDate);
        if (!active || !draft) {
          setDraftHydrated(true);
          return;
        }
        if (
          draft.mode !== mode ||
          (mode === 'edit' &&
            (draft.entryPublicId !== existingEntry?.dto.publicId ||
              (draft.baseVersion !== undefined &&
                draft.baseVersion !== existingEntry?.dto.version)))
        ) {
          setDraftHydrated(true);
          return;
        }

        const hasDraftContent =
          mode === 'edit' && existingEntry
            ? draft.text !== existingEntry.text ||
              draft.localPhotos.length > 0 ||
              draft.keptImagePublicIds.length !== existingEntry.images.length
            : draft.text.length > 0 || draft.localPhotos.length > 0;
        if (!hasDraftContent) {
          setDraftHydrated(true);
          return;
        }

        setText(draft.text);
        const restoredPhotos: ComposerPhotoItem[] = [];
        if (mode === 'edit' && existingEntry) {
          const keptSet = new Set(draft.keptImagePublicIds);
          for (const meta of existingEntry.images) {
            if (keptSet.has(meta.imagePublicId)) {
              restoredPhotos.push({
                kind: 'existing',
                key: `existing:${meta.imagePublicId}`,
                meta,
                previewUrl:
                  existingEntry.photoPreviewUrls.get(meta.imagePublicId) ??
                  (meta.thumbhash ? thumbHashBase64ToDataUrl(meta.thumbhash) : null),
              });
            }
          }
        }
        for (const local of draft.localPhotos) {
          if (restoredPhotos.length >= MAX_DIARY_IMAGES) {
            break;
          }
          const previewUrl = URL.createObjectURL(local.blob);
          localObjectUrlsRef.current.add(previewUrl);
          restoredPhotos.push({
            kind: 'local',
            key: `local:${local.clientId}`,
            clientId: local.clientId,
            blob: local.blob,
            mimeType: local.mimeType,
            width: local.width,
            height: local.height,
            thumbhash: local.thumbhash,
            previewUrl,
          });
        }
        setPhotos((prev) => {
          const restoredKeys = new Set(restoredPhotos.map((item) => item.key));
          const newlyPickedLocals = prev.filter(
            (item) => item.kind === 'local' && !restoredKeys.has(item.key),
          );
          return [...restoredPhotos, ...newlyPickedLocals].slice(0, MAX_DIARY_IMAGES);
        });
        setDraftRestoredNotice(true);
      } finally {
        if (active) {
          setDraftHydrated(true);
        }
      }
    }
    void hydrateDraft();
    return () => {
      active = false;
    };
    // Run once per mode/date/entry mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userPublicId, entryDate, mode, existingEntry?.dto.publicId]);

  // Debounced auto-save to IndexedDB (300ms) for crash-safe persistence of text + photo Blobs.
  React.useEffect(() => {
    if (!draftHydrated) {
      return;
    }
    const timer = setTimeout(() => {
      const keptImagePublicIds = photos
        .filter((p): p is ComposerExistingPhotoItem => p.kind === 'existing')
        .map((p) => p.meta.imagePublicId);
      const localPhotos: DiaryDraftLocalPhoto[] = photos
        .filter((p): p is ComposerLocalPhotoItem => p.kind === 'local')
        .map((p) => ({
          clientId: p.clientId,
          blob: p.blob,
          mimeType: p.mimeType,
          width: p.width,
          height: p.height,
          ...(p.thumbhash ? { thumbhash: p.thumbhash } : {}),
        }));

      const isBlankCreate = mode === 'create' && text.length === 0 && localPhotos.length === 0;
      if (isBlankCreate) {
        void deleteDiaryDraft(userPublicId, entryDate);
        return;
      }

      void saveDiaryDraft(userPublicId, entryDate, {
        mode,
        ...(existingEntry ? { entryPublicId: existingEntry.dto.publicId } : {}),
        ...(existingEntry ? { baseVersion: existingEntry.dto.version } : {}),
        text,
        keptImagePublicIds,
        localPhotos,
        updatedAt: Date.now(),
      });
    }, 300);

    return () => clearTimeout(timer);
  }, [draftHydrated, entryDate, existingEntry, mode, photos, text, userPublicId]);

  async function handleFilesSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const pickedFiles = snapshotAndClearFileInput(event.target);
    if (pickedFiles.length === 0) {
      return;
    }
    await processCandidateFiles(pickedFiles);
  }

  function handleRemovePhoto(index: number) {
    const target = photos[index];
    if (target?.kind === 'local') {
      URL.revokeObjectURL(target.previewUrl);
      localObjectUrlsRef.current.delete(target.previewUrl);
    }
    setPhotos((prev) => prev.filter((_, idx) => idx !== index));
  }

  function handleMovePhoto(index: number, direction: -1 | 1) {
    const nextIndex = index + direction;
    setPhotos((prev) => {
      if (nextIndex < 0 || nextIndex >= prev.length) {
        return prev;
      }
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      if (moved) {
        copy.splice(nextIndex, 0, moved);
      }
      return copy;
    });
  }

  async function handleCopyDraftText() {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 2500);
    } catch {
      // Fallback: select textarea so user can press Ctrl+C.
      textareaRef.current?.select();
    }
  }

  async function uploadSingleLocalPhoto(
    photo: ComposerLocalPhotoItem,
    entryPublicIdForEdit?: string,
  ): Promise<DiaryDecryptedImageMeta> {
    if (photo.uploadedMeta) {
      return photo.uploadedMeta;
    }

    const imagePublicId = generateClientUuidV4();
    const plainBytes = new Uint8Array(await photo.blob.arrayBuffer());
    const encrypted = await encryptDiaryImageBinary({
      plainBytes,
      userPublicId,
      imagePublicId,
    });

    const tokenRes = await authFetch('/api/v1/diary/images/upload-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imagePublicId,
        ciphertextSizeBytes: encrypted.ciphertextSizeBytes,
        ciphertextSha256: encrypted.ciphertextSha256,
        width: photo.width,
        height: photo.height,
        ...(entryPublicIdForEdit ? { entryPublicId: entryPublicIdForEdit } : {}),
      }),
    });

    if (!tokenRes.ok) {
      const errBody = (await tokenRes.json().catch(() => null)) as ApiErrorResponse | null;
      const code = errBody?.error?.code;
      const err = new Error(
        translateApiError(
          {
            code,
            message: errBody?.error?.message,
            retryAfterSeconds: errBody?.error?.retryAfterSeconds,
            fallbackKey: 'diary.composer.saveErrorFallback',
          },
          messages,
        ),
      ) as Error & { apiCode?: string };
      err.apiCode = code;
      throw err;
    }

    const grant = (await tokenRes.json()) as CreateDiaryImageUploadTokenResult;
    const payloadBlob = new Blob([encrypted.ciphertextBytes], {
      type: 'application/octet-stream',
    });

    if (grant.uploadMode === 'vercel_blob') {
      if (!grant.clientToken) {
        throw new Error(t('diary.composer.saveErrorFallback'));
      }
      const { put: putVercelBlobClient } = await import('@vercel/blob/client');
      await putVercelBlobClient(grant.pathname, payloadBlob, {
        access: 'public',
        token: grant.clientToken,
        contentType: 'application/octet-stream',
        multipart: encrypted.ciphertextSizeBytes > 4 * 1024 * 1024,
      });
    } else {
      if (!grant.uploadUrl) {
        throw new Error(t('diary.composer.saveErrorFallback'));
      }
      const putRes = await authFetch(grant.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: payloadBlob,
      });
      if (!putRes.ok) {
        const errBody = (await putRes.json().catch(() => null)) as ApiErrorResponse | null;
        throw new Error(
          translateApiError(
            {
              code: errBody?.error?.code,
              message: errBody?.error?.message,
              fallbackKey: 'diary.composer.saveErrorFallback',
            },
            messages,
          ),
        );
      }
    }

    const meta: DiaryDecryptedImageMeta = {
      imagePublicId,
      fileKey: encrypted.fileKey,
      fileIv: encrypted.fileIv,
      ciphertextSha256: encrypted.ciphertextSha256,
      mimeType: photo.mimeType,
      width: photo.width,
      height: photo.height,
      ...(photo.thumbhash ? { thumbhash: photo.thumbhash } : {}),
    };
    photo.uploadedMeta = meta;
    return meta;
  }

  async function handleSave() {
    if (saving || processingPhotos) {
      return;
    }

    const sanitizedText = sanitizeDiaryPlaintext(text);
    if (sanitizedText.trim().length === 0 && photos.length === 0) {
      setErrorBanner(t('diary.composer.emptyValidation'));
      return;
    }

    setSaving(true);
    setErrorBanner(null);
    setLockedByMidnight(false);
    setConflictDetected(false);

    try {
      // Upload-on-Save: encrypt & upload only newly picked local photos (concurrency 3).
      const pendingLocalPhotos = photos.filter(
        (p): p is ComposerLocalPhotoItem => p.kind === 'local' && !p.uploadedMeta,
      );
      let completedUploads = 0;
      if (pendingLocalPhotos.length > 0) {
        setUploadProgress({ done: 0, total: pendingLocalPhotos.length });
        await runWithConcurrency(pendingLocalPhotos, 3, async (localPhoto) => {
          await uploadSingleLocalPhoto(
            localPhoto,
            mode === 'edit' ? existingEntry?.dto.publicId : undefined,
          );
          completedUploads += 1;
          setUploadProgress({ done: completedUploads, total: pendingLocalPhotos.length });
        });
      }
      setUploadProgress(null);

      const orderedImageMetas: DiaryDecryptedImageMeta[] = photos.map((item) => {
        if (item.kind === 'existing') {
          return item.meta;
        }
        if (!item.uploadedMeta) {
          throw new Error(t('diary.composer.saveErrorFallback'));
        }
        return item.uploadedMeta;
      });

      const entryPublicId =
        mode === 'edit' && existingEntry ? existingEntry.dto.publicId : generateClientUuidV4();

      const encryptedEnvelope = await encryptDiaryEntry({
        userPublicId,
        entryPublicId,
        entryDate,
        text: sanitizedText,
        images: orderedImageMetas,
        syncKeyMaterial,
        targetDevices,
        excludedBootstrapKeyFingerprint,
      });

      const endpoint =
        mode === 'edit' && existingEntry
          ? `/api/v1/diary/entries/${encodeURIComponent(existingEntry.dto.publicId)}`
          : '/api/v1/diary/entries';
      const method = mode === 'edit' ? 'PATCH' : 'POST';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (mode === 'edit' && existingEntry) {
        headers['If-Match'] = `"v${existingEntry.dto.version}"`;
      }

      const body =
        mode === 'edit' && existingEntry
          ? {
              version: existingEntry.dto.version,
              ciphertext: encryptedEnvelope.ciphertext,
              cryptoHeader: encryptedEnvelope.cryptoHeader,
              imagePublicIds: orderedImageMetas.map((m) => m.imagePublicId),
            }
          : {
              entryPublicId,
              expectedEntryDate: entryDate,
              ciphertext: encryptedEnvelope.ciphertext,
              cryptoHeader: encryptedEnvelope.cryptoHeader,
              imagePublicIds: orderedImageMetas.map((m) => m.imagePublicId),
            };

      const res = await authFetch(endpoint, {
        method,
        headers,
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as ApiErrorResponse | null;
        const code = errBody?.error?.code;
        if (code === 'DIARY_ENTRY_LOCKED') {
          setLockedByMidnight(true);
          return;
        }
        if (code === 'DIARY_VERSION_CONFLICT') {
          setConflictDetected(true);
          return;
        }
        setErrorBanner(
          translateApiError(
            {
              code,
              message: errBody?.error?.message,
              retryAfterSeconds: errBody?.error?.retryAfterSeconds,
              fallbackKey: 'diary.composer.saveErrorFallback',
            },
            messages,
          ),
        );
        return;
      }

      const data = (await res.json()) as { readonly entry: DiaryEntryDto };
      const uploadedBlobs = new Map<string, Blob>();
      for (const item of photos) {
        if (item.kind === 'local' && item.uploadedMeta) {
          uploadedBlobs.set(item.uploadedMeta.imagePublicId, item.blob);
        }
      }
      await deleteDiaryDraft(userPublicId, entryDate);
      onSaved(data.entry, sanitizedText, orderedImageMetas, uploadedBlobs);
    } catch (error) {
      const apiCode =
        typeof error === 'object' && error !== null && 'apiCode' in error
          ? (error as { readonly apiCode?: string }).apiCode
          : undefined;
      if (apiCode === 'DIARY_ENTRY_LOCKED') {
        setLockedByMidnight(true);
      } else {
        setErrorBanner(
          error instanceof Error && error.message
            ? error.message
            : translateE2eeError(error, messages, 'diary.composer.saveErrorFallback'),
        );
      }
    } finally {
      setSaving(false);
      setUploadProgress(null);
    }
  }

  const isBlank = sanitizeDiaryPlaintext(text).trim().length === 0 && photos.length === 0;
  const emptySlotsCount = Math.max(0, MAX_DIARY_IMAGES - photos.length);
  const displayDate = formatDiaryDateDdMmYyyy(entryDate);

  return (
    <section className="hud-card flex flex-col rounded-3xl border border-border/80 bg-card/96 p-6 backdrop-blur-xs [overflow-anchor:none] sm:p-7">
      {/* Top Date Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 font-mono text-sm font-semibold text-foreground sm:text-base">
          <Calendar className="size-4 text-primary" aria-hidden="true" />
          <span>{displayDate}</span>
        </div>
      </div>

      {/* Draft Restored Subtle Hint */}
      {draftRestoredNotice && !lockedByMidnight && !conflictDetected ? (
        <div className="mt-3 flex items-center justify-between rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          <span>{t('diary.composer.draftRestored')}</span>
          <button
            type="button"
            onClick={() => setDraftRestoredNotice(false)}
            aria-label={t('common.actions.closeNotice')}
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Midnight Lock Banner (Preserves Local Draft Intact!) */}
      {lockedByMidnight ? (
        <div
          role="alert"
          className="mt-4 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 text-sm"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="space-y-1">
              <p className="font-semibold text-foreground">
                {t('diary.composer.lockedBannerTitle')}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {t('diary.composer.lockedBannerDescription')}
              </p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleCopyDraftText()}
              className="gap-1.5 rounded-xl"
            >
              <Copy className="size-3.5" aria-hidden="true" />
              <span>
                {copiedNotice
                  ? t('diary.composer.draftCopied')
                  : t('diary.composer.copyDraftButton')}
              </span>
            </Button>
            <Button type="button" size="sm" onClick={onRefreshToday} className="gap-1.5 rounded-xl">
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>{t('diary.composer.switchToNewToday')}</span>
            </Button>
          </div>
        </div>
      ) : null}

      {/* OCC Version Conflict Banner */}
      {conflictDetected ? (
        <div
          role="alert"
          className="mt-4 rounded-2xl border border-destructive/35 bg-destructive/10 p-4 text-sm"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div className="space-y-1">
              <p className="font-semibold text-foreground">
                {t('diary.composer.conflictBannerTitle')}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {t('diary.composer.conflictBannerDescription')}
              </p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleCopyDraftText()}
              className="gap-1.5 rounded-xl"
            >
              <Copy className="size-3.5" aria-hidden="true" />
              <span>
                {copiedNotice
                  ? t('diary.composer.draftCopied')
                  : t('diary.composer.copyDraftButton')}
              </span>
            </Button>
            <Button type="button" size="sm" onClick={onRefreshToday} className="gap-1.5 rounded-xl">
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>{t('diary.composer.reloadLatestButton')}</span>
            </Button>
          </div>
        </div>
      ) : null}

      {/* General Validation / Upload Error */}
      {errorBanner ? (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
        >
          {errorBanner}
        </p>
      ) : null}

      {/* Main Borderless Prose Textarea (Zero-collapse CSS Grid mirror prevents mobile scroll jumping) */}
      <div className="mt-5 grid min-w-0 grid-cols-[minmax(0,1fr)] [overflow-anchor:none]">
        <div
          aria-hidden="true"
          data-diary-textarea-mirror="true"
          className={cn(
            DIARY_EDITOR_SHARED_CLASSES,
            'pointer-events-none invisible select-none pb-4',
          )}
        >
          {`${text}\u200b`}
        </div>
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => {
            if (e.target.value.length <= MAX_DIARY_TEXT_LENGTH) {
              setText(e.target.value);
              if (errorBanner) {
                setErrorBanner(null);
              }
            }
          }}
          placeholder={t('diary.composer.placeholder')}
          aria-label={t('diary.composer.textAria')}
          disabled={saving}
          rows={1}
          className={cn(
            DIARY_EDITOR_SHARED_CLASSES,
            'resize-none overflow-hidden bg-transparent text-foreground placeholder:text-xl placeholder:font-normal placeholder:text-muted-foreground/65 focus:outline-none disabled:opacity-60',
          )}
        />
      </div>

      {/* Photo Counter */}
      <div className="mt-4 flex items-center justify-end text-xs font-medium text-muted-foreground">
        <span>{t('diary.composer.photosCounter', { count: photos.length })}</span>
      </div>

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        onChange={(e) => void handleFilesSelected(e)}
        className="sr-only"
        aria-label={t('diary.composer.addPhotoAria')}
      />

      {/* 3x2 Photo Grid (6 Slots) Matching Mockup 1 */}
      <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.map((photo, index) => {
          const resolvedPreviewUrl =
            photo.kind === 'existing'
              ? (existingEntry?.photoPreviewUrls.get(photo.meta.imagePublicId) ?? photo.previewUrl)
              : photo.previewUrl;
          return (
            <div
              key={photo.key}
              className="group relative aspect-[4/3] overflow-hidden rounded-2xl border border-border/70 bg-muted/40"
            >
              {resolvedPreviewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={resolvedPreviewUrl}
                  alt={t('diary.viewer.photoAlt', { index: index + 1 })}
                  className="size-full object-cover"
                />
              ) : (
                <div className="flex size-full items-center justify-center">
                  <Loader2 className="size-5 animate-spin text-primary/70" aria-hidden="true" />
                </div>
              )}

              {/* Reorder & Remove Controls */}
              {!saving ? (
                <div className="absolute inset-x-1.5 top-1.5 flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                    {index > 0 ? (
                      <button
                        type="button"
                        onClick={() => handleMovePhoto(index, -1)}
                        aria-label={t('diary.composer.movePhotoLeftAria')}
                        className="inline-flex size-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs hover:bg-black/75"
                      >
                        <ArrowLeft className="size-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                    {index < photos.length - 1 ? (
                      <button
                        type="button"
                        onClick={() => handleMovePhoto(index, 1)}
                        aria-label={t('diary.composer.movePhotoRightAria')}
                        className="inline-flex size-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs hover:bg-black/75"
                      >
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemovePhoto(index)}
                    aria-label={t('diary.composer.removePhotoAria')}
                    className="inline-flex size-7 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-xs transition-colors hover:bg-destructive"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}

        {Array.from({ length: emptySlotsCount }).map((_, idx) => (
          <button
            key={`empty-slot-${idx}`}
            type="button"
            disabled={saving || processingPhotos}
            onClick={() => fileInputRef.current?.click()}
            className={cn(
              'flex aspect-[4/3] flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-primary/25 bg-primary/[0.025] text-primary/70 transition-colors hover:border-primary/45 hover:bg-primary/[0.06] hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
            )}
          >
            {processingPhotos && idx === 0 ? (
              <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
            ) : (
              <ImagePlus className="size-5" aria-hidden="true" />
            )}
            <span className="text-xs font-medium">{t('diary.composer.addPhoto')}</span>
          </button>
        ))}
      </div>

      {/* Footer Actions */}
      <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">
        {mode === 'edit' && onCancelEdit ? (
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={async () => {
              await deleteDiaryDraft(userPublicId, entryDate);
              onCancelEdit();
            }}
            className="rounded-2xl px-5"
          >
            {t('common.actions.cancel')}
          </Button>
        ) : null}

        <Button
          type="button"
          disabled={saving || processingPhotos || isBlank || lockedByMidnight}
          onClick={() => void handleSave()}
          className="h-10 gap-2 rounded-2xl px-5 font-semibold shadow-xs"
        >
          {saving ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="size-4" aria-hidden="true" />
          )}
          <span>
            {uploadProgress
              ? t('diary.composer.uploadingPhotos', {
                  done: uploadProgress.done,
                  total: uploadProgress.total,
                })
              : saving
                ? t('diary.composer.saving')
                : mode === 'edit'
                  ? t('diary.composer.saveChanges')
                  : t('diary.composer.saveEntry')}
          </span>
        </Button>
      </div>
    </section>
  );
}
