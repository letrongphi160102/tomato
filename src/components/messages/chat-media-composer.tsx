'use client';

import * as React from 'react';
import { Check, Image as ImageIcon, Loader2, Mic, Send, Trash2, X } from 'lucide-react';

import { EmojiPickerPopover } from '@/components/messages/emoji-picker-popover';
import { MessageEditBanner } from '@/components/messages/message-edit-banner';
import { MessageReplyBanner } from '@/components/messages/message-reply-banner';
import { Button } from '@/components/ui/button';
import { getBrowserAudioContextConstructor } from '@/lib/audio-context';
import {
  MAX_CHAT_IMAGE_INPUT_BYTES,
  MAX_CHAT_IMAGES_PER_BATCH,
  MAX_CHAT_VOICE_DURATION_MS,
  MAX_CHAT_VOICE_INPUT_BYTES,
  MIN_CHAT_VOICE_DURATION_MS,
  VOICE_WAVEFORM_BAR_COUNT,
  isBrowserFileReadError,
  normalizeWaveformBars,
  pickSupportedVoiceRecorderMimeType,
  prepareHdImageForEncryption,
  type PreparedHdImageResult,
} from '@/lib/e2ee/media-cipher';
import { E2eeCryptoError } from '@/lib/e2ee/types';
import { translateE2eeError } from '@/lib/i18n/error-translator';
import { useI18n } from '@/lib/i18n/locale-context';
import { interpolateTemplate } from '@/lib/i18n/translate';
import type { I18nMessages } from '@/lib/i18n/types';
import { cn } from '@/lib/utils';

export interface StagedChatImage {
  readonly id: string;
  readonly file: File;
  readonly prepared: PreparedHdImageResult;
  readonly previewUrl: string;
}

export interface RecordedChatVoice {
  readonly audioBlob: Blob;
  readonly mimeType: string;
  readonly durationMs: number;
  readonly waveform: readonly number[];
}

function formatTimerMmSs(ms: number): string {
  const totalSecs = Math.min(120, Math.max(0, Math.floor(ms / 1000)));
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function validateCandidateImages(
  incoming: readonly File[],
  existingCount: number,
  messages: I18nMessages,
): {
  readonly accepted: File[];
  readonly notice: string | null;
} {
  const accepted: File[] = [];
  let rejectedType = false;
  let rejectedSize = false;
  let truncatedCount = false;

  const remainingSlots = Math.max(0, MAX_CHAT_IMAGES_PER_BATCH - existingCount);

  for (const file of incoming) {
    const mime = (file.type || '').trim().toLowerCase();
    const isAllowedMime =
      mime === 'image/png' ||
      mime === 'image/jpeg' ||
      mime === 'image/jpg' ||
      mime === 'image/webp' ||
      mime === '';
    if (!isAllowedMime || mime.includes('svg') || file.name.toLowerCase().endsWith('.svg')) {
      rejectedType = true;
      continue;
    }
    if (file.size > MAX_CHAT_IMAGE_INPUT_BYTES) {
      rejectedSize = true;
      continue;
    }
    if (accepted.length >= remainingSlots) {
      truncatedCount = true;
      continue;
    }
    accepted.push(file);
  }

  let notice: string | null = null;
  if (rejectedType) {
    notice = messages.messages.composer.imageTypeNotice;
  } else if (rejectedSize) {
    notice = messages.messages.composer.imageSizeNotice;
  } else if (truncatedCount) {
    notice = interpolateTemplate(messages.messages.composer.imageBatchLimitNotice, {
      max: MAX_CHAT_IMAGES_PER_BATCH,
    });
  }

  return { accepted, notice };
}

interface ChatVoiceRecorderBarProps {
  readonly compact: boolean;
  readonly disabled: boolean;
  readonly onSendVoice: (recorded: RecordedChatVoice) => Promise<void>;
  readonly onCancel: () => void;
  readonly onError: (message: string) => void;
}

/**
 * Resource-safe voice message recorder bar:
 * guarantees stopping all microphone tracks (`stream.getTracks().forEach(t => t.stop())`)
 * across every exit path: cancel, send, reaching the 2:00 cap, switching conversations, or unmount.
 */
function ChatVoiceRecorderBar({
  compact,
  disabled,
  onSendVoice,
  onCancel,
  onError,
}: ChatVoiceRecorderBarProps) {
  const { messages, t } = useI18n();
  const messagesRef = React.useRef(messages);
  React.useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  const [elapsedMs, setElapsedMs] = React.useState(0);
  const [liveLevels, setLiveLevels] = React.useState<readonly number[]>(() =>
    Array.from({ length: 16 }, () => 18),
  );
  const [finalizing, setFinalizing] = React.useState(false);

  const streamRef = React.useRef<MediaStream | null>(null);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const audioCtxRef = React.useRef<AudioContext | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const samplesRef = React.useRef<number[]>([]);
  const startedAtRef = React.useRef<number>(0);
  const timerIntervalRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const actionOnStopRef = React.useRef<'send' | 'cancel'>('cancel');
  const disposedRef = React.useRef(false);
  const onSendVoiceRef = React.useRef(onSendVoice);
  const onCancelRef = React.useRef(onCancel);
  const onErrorRef = React.useRef(onError);

  React.useEffect(() => {
    onSendVoiceRef.current = onSendVoice;
    onCancelRef.current = onCancel;
    onErrorRef.current = onError;
  }, [onCancel, onError, onSendVoice]);

  const releaseMicrophoneResources = React.useCallback(() => {
    if (timerIntervalRef.current !== null) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore if the track is already stopped.
        }
      });
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    disposedRef.current = false;
    actionOnStopRef.current = 'cancel';
    chunksRef.current = [];
    samplesRef.current = [];

    async function startRecording() {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function' ||
        typeof MediaRecorder === 'undefined'
      ) {
        onErrorRef.current(messagesRef.current.messages.voiceRecorder.unsupportedBrowser);
        onCancelRef.current();
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        if (disposedRef.current) {
          return;
        }
        const errName = err instanceof Error ? err.name : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          onErrorRef.current(messagesRef.current.messages.voiceRecorder.micPermissionDenied);
        } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          onErrorRef.current(messagesRef.current.messages.voiceRecorder.micNotFound);
        } else {
          onErrorRef.current(messagesRef.current.messages.voiceRecorder.micStartError);
        }
        onCancelRef.current();
        return;
      }

      if (disposedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;

      let analyserNode: AnalyserNode | null = null;
      let analyserBuffer: Uint8Array<ArrayBuffer> | null = null;
      try {
        const AudioCtxCtor = getBrowserAudioContextConstructor();
        if (AudioCtxCtor) {
          const ctx = new AudioCtxCtor();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          analyserNode = analyser;
          analyserBuffer = new Uint8Array(analyser.frequencyBinCount);
        }
      } catch {
        // Fall back to default waveform bars if AudioContext fails to initialize.
      }

      const preferredMime = pickSupportedVoiceRecorderMimeType();
      let recorder: MediaRecorder;
      try {
        recorder = preferredMime
          ? new MediaRecorder(stream, {
              mimeType: preferredMime,
              audioBitsPerSecond: 32_000,
            })
          : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }

      recorderRef.current = recorder;
      startedAtRef.current = Date.now();

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const elapsed = Math.min(
          MAX_CHAT_VOICE_DURATION_MS,
          Math.max(0, Date.now() - startedAtRef.current),
        );
        const intent = actionOnStopRef.current;
        const mime = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mime });
        const waveform = normalizeWaveformBars(samplesRef.current, VOICE_WAVEFORM_BAR_COUNT);

        releaseMicrophoneResources();
        recorderRef.current = null;
        chunksRef.current = [];
        samplesRef.current = [];

        if (disposedRef.current || intent !== 'send') {
          return;
        }

        if (elapsed < MIN_CHAT_VOICE_DURATION_MS || blob.size === 0) {
          onErrorRef.current(messagesRef.current.messages.voiceRecorder.tooShort);
          onCancelRef.current();
          return;
        }

        if (blob.size > MAX_CHAT_VOICE_INPUT_BYTES) {
          onErrorRef.current(messagesRef.current.messages.voiceRecorder.tooLarge);
          onCancelRef.current();
          return;
        }

        void onSendVoiceRef
          .current({
            audioBlob: blob,
            mimeType: mime,
            durationMs: elapsed,
            waveform,
          })
          .finally(() => {
            if (!disposedRef.current) {
              onCancelRef.current();
            }
          });
      };

      recorder.start(250);

      timerIntervalRef.current = setInterval(() => {
        if (analyserNode && analyserBuffer) {
          analyserNode.getByteTimeDomainData(analyserBuffer);
          let sumSquares = 0;
          for (let i = 0; i < analyserBuffer.length; i += 1) {
            const centered = (analyserBuffer[i]! - 128) / 128;
            sumSquares += centered * centered;
          }
          const rms = Math.sqrt(sumSquares / analyserBuffer.length);
          const scaled = Math.max(12, Math.min(100, Math.round(rms * 380)));
          samplesRef.current.push(scaled);
          setLiveLevels((prev) => [...prev.slice(1), scaled]);
        }

        const nowElapsed = Date.now() - startedAtRef.current;
        setElapsedMs(Math.min(MAX_CHAT_VOICE_DURATION_MS, nowElapsed));
        if (nowElapsed >= MAX_CHAT_VOICE_DURATION_MS) {
          if (recorderRef.current && recorderRef.current.state !== 'inactive') {
            actionOnStopRef.current = 'send';
            setFinalizing(true);
            recorderRef.current.stop();
          } else {
            releaseMicrophoneResources();
          }
        }
      }, 120);
    }

    void startRecording();

    return () => {
      disposedRef.current = true;
      actionOnStopRef.current = 'cancel';
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore if already stopped.
        }
      }
      recorderRef.current = null;
      releaseMicrophoneResources();
    };
  }, [releaseMicrophoneResources]);

  function handleCancelClick() {
    actionOnStopRef.current = 'cancel';
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      releaseMicrophoneResources();
    }
    onCancel();
  }

  function handleSendClick() {
    if (finalizing || disabled) {
      return;
    }
    actionOnStopRef.current = 'send';
    setFinalizing(true);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      releaseMicrophoneResources();
      onCancel();
    }
  }

  return (
    <div
      role="region"
      aria-label={t('messages.voiceRecorder.regionAria')}
      className={cn(
        'flex items-center gap-2 rounded-2xl border border-destructive/40 bg-destructive/5',
        compact ? 'px-1.5 py-1.5' : 'px-2 py-1.5',
      )}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        disabled={finalizing}
        aria-label={t('messages.voiceRecorder.cancelAria')}
        title={t('common.actions.cancel')}
        onClick={handleCancelClick}
        className={cn(
          'shrink-0 rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive',
          compact ? 'size-8' : 'size-9',
        )}
      >
        <Trash2 className={cn(compact ? 'size-[18px]' : 'size-5')} aria-hidden="true" />
      </Button>

      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span
          aria-hidden="true"
          className="size-2.5 shrink-0 animate-pulse rounded-full bg-destructive"
        />
        <span
          className={cn(
            'shrink-0 font-mono font-semibold tabular-nums text-foreground',
            compact ? 'text-[11px]' : 'text-xs',
          )}
        >
          {formatTimerMmSs(elapsedMs)} / 2:00
        </span>

        <div aria-hidden="true" className="flex h-5 min-w-0 flex-1 items-center gap-[2px] px-1">
          {liveLevels.map((lvl, idx) => (
            <span
              key={idx}
              style={{ height: `${Math.max(18, Math.min(100, lvl))}%` }}
              className="flex-1 rounded-full bg-destructive/70 transition-[height] duration-100"
            />
          ))}
        </div>
      </div>

      <Button
        type="button"
        size="sm"
        disabled={finalizing || disabled}
        onClick={handleSendClick}
        className={cn('shrink-0 rounded-full text-xs', compact ? 'h-8 px-3' : 'h-9 px-3.5')}
      >
        {finalizing ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <Send className="size-4" aria-hidden="true" />
        )}
        <span>{t('common.actions.send')}</span>
      </Button>
    </div>
  );
}

export interface ChatComposerWithMediaProps {
  readonly compact?: boolean;
  readonly canSendMedia: boolean;
  readonly canSendMoreMessages: boolean;
  readonly editingMessageKey?: string | null;
  readonly editingOriginalText: string | null;
  readonly editSaving: boolean;
  readonly replyingTo?: {
    readonly recipientLabel: string;
    readonly previewText: string;
  } | null;
  readonly composerInputRef: React.RefObject<HTMLTextAreaElement | null>;
  readonly onCancelEdit: () => void;
  readonly onCancelReply?: () => void;
  readonly onSubmitTextOrEdit: (submittedText: string) => Promise<boolean | void>;
  readonly onSendImageFile: (file: File, prepared?: PreparedHdImageResult) => Promise<void>;
  readonly onSendVoice: (recorded: RecordedChatVoice) => Promise<void>;
  readonly onError: (message: string | null) => void;
}

/**
 * Shared message composer for both `/messages` and `FloatingMessagesWidget`.
 * Keeps typing state local so fast keystrokes do not re-render the conversation or message lists.
 * Always render with `key={conversation.public_id}` so switching conversations automatically
 * discards draft image attachments (via `URL.revokeObjectURL`) and stops any active microphone stream.
 */
export function ChatComposerWithMedia({
  compact = false,
  canSendMedia,
  canSendMoreMessages,
  editingMessageKey = null,
  editingOriginalText,
  editSaving,
  replyingTo = null,
  composerInputRef,
  onCancelEdit,
  onCancelReply,
  onSubmitTextOrEdit,
  onSendImageFile,
  onSendVoice,
  onError,
}: ChatComposerWithMediaProps) {
  const { messages, t } = useI18n();
  const isEditing = editingOriginalText !== null;
  const fileInputId = React.useId();
  const messageInputId = React.useId();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [draftText, setDraftText] = React.useState('');
  const [editDraftText, setEditDraftText] = React.useState<string>(() => editingOriginalText ?? '');
  const editSyncToken = isEditing ? `${editingMessageKey ?? 'edit'}:${editingOriginalText}` : '';
  const [prevEditSyncToken, setPrevEditSyncToken] = React.useState(editSyncToken);
  if (editSyncToken !== prevEditSyncToken) {
    setPrevEditSyncToken(editSyncToken);
    setEditDraftText(editingOriginalText ?? '');
  }

  const [stagedImages, setStagedImages] = React.useState<readonly StagedChatImage[]>([]);
  const [stagingImages, setStagingImages] = React.useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = React.useState(false);
  const [sendingMedia, setSendingMedia] = React.useState(false);
  const stagedImagesRef = React.useRef<readonly StagedChatImage[]>([]);
  const mountedRef = React.useRef(true);
  const messagesRef = React.useRef(messages);

  React.useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  React.useEffect(() => {
    stagedImagesRef.current = stagedImages;
  }, [stagedImages]);

  // Revoke all preview ObjectURLs when switching conversations or unmounting.
  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const img of stagedImagesRef.current) {
        URL.revokeObjectURL(img.previewUrl);
      }
      stagedImagesRef.current = [];
    };
  }, []);

  async function addCandidateFiles(
    files: readonly File[],
    inputEl?: HTMLInputElement | null,
  ): Promise<void> {
    if (!canSendMedia || isEditing || sendingMedia || stagingImages) {
      if (inputEl) {
        inputEl.value = '';
      }
      return;
    }
    const { accepted, notice } = validateCandidateImages(
      files,
      stagedImagesRef.current.length,
      messagesRef.current,
    );
    if (accepted.length === 0) {
      onError(notice);
      if (inputEl) {
        inputEl.value = '';
      }
      return;
    }

    setStagingImages(true);
    onError(notice);
    const created: StagedChatImage[] = [];
    let firstReadError: string | null = null;

    try {
      for (const rawFile of accepted) {
        if (!mountedRef.current) {
          break;
        }
        if (stagedImagesRef.current.length + created.length >= MAX_CHAT_IMAGES_PER_BATCH) {
          break;
        }
        try {
          const prepared = await prepareHdImageForEncryption(rawFile);
          if (!mountedRef.current) {
            break;
          }
          const ext = prepared.mimeType === 'image/jpeg' ? 'jpg' : 'webp';
          const inMemoryBlob = new Blob([prepared.plainBytes], { type: prepared.mimeType });
          const inMemoryFile =
            typeof File !== 'undefined'
              ? new File([inMemoryBlob], `photo.${ext}`, { type: prepared.mimeType })
              : (inMemoryBlob as unknown as File);
          const previewUrl = URL.createObjectURL(inMemoryBlob);
          created.push({
            id: `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
            file: inMemoryFile,
            prepared,
            previewUrl,
          });
        } catch (err) {
          if (!firstReadError) {
            firstReadError = translateE2eeError(
              err,
              messagesRef.current,
              'errors.e2ee.MEDIA_READ_FAILED',
            );
          }
        }
      }

      if (!mountedRef.current) {
        for (const item of created) {
          URL.revokeObjectURL(item.previewUrl);
        }
        return;
      }

      if (created.length > 0) {
        setStagedImages((prev) => [...prev, ...created]);
      }
      if (firstReadError) {
        onError(firstReadError);
      }
    } finally {
      if (inputEl) {
        inputEl.value = '';
      }
      if (mountedRef.current) {
        setStagingImages(false);
      }
    }
  }

  function removeStagedImage(id: string) {
    setStagedImages((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
  }

  async function sendAllStagedImagesSequentially() {
    if (sendingMedia || stagingImages || stagedImagesRef.current.length === 0) {
      return;
    }
    const queue = [...stagedImagesRef.current];
    setSendingMedia(true);
    onError(null);
    let lastError: string | null = null;

    try {
      for (const item of queue) {
        try {
          await onSendImageFile(item.file, item.prepared);
          removeStagedImage(item.id);
        } catch (err) {
          if (
            err instanceof E2eeCryptoError ||
            isBrowserFileReadError(err) ||
            (typeof DOMException !== 'undefined' && err instanceof DOMException)
          ) {
            lastError = translateE2eeError(
              err,
              messagesRef.current,
              'messages.composer.sendImageFallbackError',
            );
          } else {
            lastError =
              err instanceof Error && err.message
                ? err.message
                : t('messages.composer.sendImageFallbackError');
          }
        }
      }
      if (lastError) {
        onError(lastError);
      }
    } finally {
      if (mountedRef.current) {
        setSendingMedia(false);
      }
    }
  }

  async function handleFormSubmit(event?: React.FormEvent) {
    event?.preventDefault();
    if (isEditing) {
      const outcome = await onSubmitTextOrEdit(editDraftText);
      if (outcome !== false) {
        setEditDraftText('');
      }
      return;
    }

    const trimmedDraft = draftText.trim();
    const hasText = trimmedDraft.length > 0;
    const hasImages = stagedImagesRef.current.length > 0;

    if (hasImages) {
      await sendAllStagedImagesSequentially();
    }
    if (hasText) {
      setDraftText('');
      const outcome = await onSubmitTextOrEdit(trimmedDraft);
      if (outcome === false) {
        setDraftText(trimmedDraft);
      }
    }
  }

  function handlePaste(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    if (isEditing || !canSendMedia || sendingMedia) {
      return;
    }
    const clipboardItems = Array.from(event.clipboardData?.items ?? []);
    const pastedImageFiles: File[] = [];
    for (const item of clipboardItems) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          pastedImageFiles.push(file);
        }
      }
    }
    if (pastedImageFiles.length > 0) {
      event.preventDefault();
      void addCandidateFiles(pastedImageFiles);
    }
  }

  const pendingHint = t('messages.composer.pendingMediaHint');
  const activeText = isEditing ? editDraftText : draftText;
  const canSubmit = isEditing
    ? !editSaving && activeText.trim().length > 0
    : !sendingMedia &&
      !stagingImages &&
      canSendMoreMessages &&
      (activeText.trim().length > 0 || stagedImages.length > 0);

  if (isRecordingVoice && !isEditing && canSendMedia) {
    return (
      <ChatVoiceRecorderBar
        compact={compact}
        disabled={sendingMedia}
        onSendVoice={async (recorded) => {
          setSendingMedia(true);
          onError(null);
          try {
            await onSendVoice(recorded);
          } catch (err) {
            onError(
              err instanceof Error && err.message
                ? err.message
                : t('messages.composer.sendVoiceFallbackError'),
            );
          } finally {
            setSendingMedia(false);
          }
        }}
        onCancel={() => setIsRecordingVoice(false)}
        onError={(msg) => onError(msg)}
      />
    );
  }

  return (
    <div>
      {isEditing ? (
        <MessageEditBanner
          originalText={editingOriginalText}
          compact={compact}
          saving={editSaving}
          onCancel={onCancelEdit}
        />
      ) : replyingTo && onCancelReply ? (
        <MessageReplyBanner
          recipientLabel={replyingTo.recipientLabel}
          previewText={replyingTo.previewText}
          compact={compact}
          onCancel={onCancelReply}
        />
      ) : null}

      {!isEditing && (stagedImages.length > 0 || stagingImages) ? (
        <div
          className={cn(
            'mb-2 flex items-center gap-2 rounded-xl border bg-muted/35',
            compact ? 'p-1.5' : 'p-2',
          )}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-0.5">
            {stagedImages.map((img) => (
              <div
                key={img.id}
                className={cn(
                  'relative shrink-0 overflow-hidden rounded-lg border bg-background',
                  compact ? 'size-12' : 'size-14',
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.previewUrl}
                  alt={t('messages.composer.stagedImageAlt')}
                  className="size-full object-cover"
                />
                {!sendingMedia && !stagingImages ? (
                  <button
                    type="button"
                    aria-label={t('messages.composer.removeStagedImageAria')}
                    onClick={() => removeStagedImage(img.id)}
                    className="absolute top-0.5 right-0.5 flex size-4 items-center justify-center rounded-full bg-black/70 text-white transition-colors hover:bg-black"
                  >
                    <X className="size-2.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ))}
            {stagingImages ? (
              <div
                role="status"
                aria-label={t('messages.composer.stagingImagesAria')}
                className={cn(
                  'flex shrink-0 items-center justify-center rounded-lg border border-dashed bg-background/80 text-muted-foreground',
                  compact ? 'size-12' : 'size-14',
                )}
              >
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              </div>
            ) : null}
          </div>

          <span className="shrink-0 font-mono text-[10px] font-medium tabular-nums text-muted-foreground">
            {stagedImages.length}/{MAX_CHAT_IMAGES_PER_BATCH}
          </span>
        </div>
      ) : null}

      <form
        onSubmit={(e) => void handleFormSubmit(e)}
        className={cn(
          'flex items-end rounded-2xl border bg-muted/30 focus-within:border-primary/60 focus-within:bg-background',
          compact ? 'gap-1 px-1.5 py-1.5' : 'gap-1.5 px-2 py-1.5',
        )}
      >
        <div className="flex shrink-0 items-center gap-0.5">
          <EmojiPickerPopover
            compact={compact}
            disabled={(!isEditing && !canSendMoreMessages) || sendingMedia}
            onSelectEmoji={(emoji) =>
              isEditing
                ? setEditDraftText((prev) => `${prev}${emoji}`)
                : setDraftText((prev) => `${prev}${emoji}`)
            }
          />

          {!isEditing ? (
            <>
              <input
                ref={fileInputRef}
                id={fileInputId}
                name="chatMediaFiles"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                tabIndex={-1}
                aria-hidden="true"
                className="sr-only"
                onChange={(event) => {
                  const inputEl = event.currentTarget;
                  const picked = Array.from(inputEl.files ?? []);
                  if (picked.length > 0) {
                    void addCandidateFiles(picked, inputEl);
                  } else {
                    inputEl.value = '';
                  }
                }}
              />

              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={
                  !canSendMedia ||
                  sendingMedia ||
                  stagingImages ||
                  stagedImages.length >= MAX_CHAT_IMAGES_PER_BATCH
                }
                title={canSendMedia ? t('messages.composer.sendImageTitle') : pendingHint}
                aria-label={
                  canSendMedia
                    ? t('messages.composer.sendImageAria')
                    : t('messages.composer.sendImageLockedAria')
                }
                onClick={() => {
                  if (fileInputRef.current) {
                    fileInputRef.current.value = '';
                    fileInputRef.current.click();
                  }
                }}
                className={cn(
                  'shrink-0 rounded-full text-muted-foreground hover:text-foreground',
                  compact ? 'size-8' : 'size-9',
                  !canSendMedia ? 'opacity-40' : null,
                )}
              >
                <ImageIcon className={cn(compact ? 'size-[18px]' : 'size-5')} aria-hidden="true" />
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={!canSendMedia || sendingMedia}
                title={canSendMedia ? t('messages.composer.recordVoiceTitle') : pendingHint}
                aria-label={
                  canSendMedia
                    ? t('messages.composer.recordVoiceAria')
                    : t('messages.composer.recordVoiceLockedAria')
                }
                onClick={() => {
                  onError(null);
                  setIsRecordingVoice(true);
                }}
                className={cn(
                  'shrink-0 rounded-full text-muted-foreground hover:text-foreground',
                  compact ? 'size-8' : 'size-9',
                  !canSendMedia ? 'opacity-40' : null,
                )}
              >
                <Mic className={cn(compact ? 'size-[18px]' : 'size-5')} aria-hidden="true" />
              </Button>
            </>
          ) : null}
        </div>

        <textarea
          ref={composerInputRef}
          id={messageInputId}
          name="chatMessage"
          rows={1}
          value={activeText}
          aria-label={
            isEditing
              ? t('messages.composer.inputEditAria')
              : t('messages.composer.inputMessageAria')
          }
          disabled={editSaving || sendingMedia || (!isEditing && !canSendMoreMessages)}
          placeholder={
            isEditing
              ? t('messages.composer.placeholderEdit')
              : canSendMoreMessages
                ? stagedImages.length > 0
                  ? t('messages.composer.placeholderStagedImages')
                  : t('messages.composer.placeholderMessage')
                : compact
                  ? t('messages.composer.placeholderPendingLimitCompact')
                  : t('messages.composer.placeholderPendingLimitFull')
          }
          onChange={(e) =>
            isEditing ? setEditDraftText(e.target.value) : setDraftText(e.target.value)
          }
          onPaste={handlePaste}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && isEditing && !editSaving) {
              e.preventDefault();
              onCancelEdit();
              return;
            }
            if (e.key === 'Escape' && !isEditing && replyingTo && onCancelReply) {
              e.preventDefault();
              onCancelReply();
              return;
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleFormSubmit();
            }
          }}
          className={cn(
            'min-w-0 flex-1 resize-none bg-transparent px-1 leading-5 text-foreground placeholder:text-muted-foreground focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
            activeText.length === 0 ? 'overflow-hidden whitespace-nowrap text-ellipsis' : null,
            compact
              ? 'max-h-24 min-h-8 py-1.5 text-base sm:text-xs'
              : 'max-h-28 min-h-9 py-2 text-base sm:text-sm',
          )}
        />

        <Button
          type="submit"
          size={compact ? 'icon' : 'sm'}
          disabled={!canSubmit}
          aria-label={
            isEditing ? t('messages.composer.saveEditAria') : t('messages.composer.sendMessageAria')
          }
          className={cn('shrink-0 rounded-full', compact ? 'size-8 p-0' : 'h-9 px-3.5 text-xs')}
        >
          {editSaving || sendingMedia ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : isEditing ? (
            <Check className="size-4" aria-hidden="true" />
          ) : (
            <Send className="size-4" aria-hidden="true" />
          )}
          {!compact ? (
            <span>{isEditing ? t('common.actions.save') : t('common.actions.send')}</span>
          ) : null}
        </Button>
      </form>
    </div>
  );
}
