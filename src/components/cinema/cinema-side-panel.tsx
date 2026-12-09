'use client';

import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ListVideo,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  Send,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';

import { EmojiPickerPopover } from '@/components/messages/emoji-picker-popover';
import { UserAvatar } from '@/components/profile/user-avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { CinemaDanmakuPosition } from '@/core/db/schema/enums';
import type { DanmakuFontSize, DanmakuPreferences } from '@/lib/cinema/danmaku-engine';
import { formatCinemaTimestamp } from '@/lib/cinema/sync-engine';
import { useI18n } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';
import type { CinemaChatMessageDto, CinemaQueueItemDto } from '@/modules/cinema';
import type { CinemaDanmakuColor } from '@/modules/cinema/cinema.schemas';

export interface CinemaSidePanelProps {
  readonly currentUserPublicId: string;
  readonly messages: readonly CinemaChatMessageDto[];
  readonly queue: readonly CinemaQueueItemDto[];
  readonly currentQueueItemPublicId: string | null;
  readonly canControlPlayback: boolean;
  readonly sendingChat: boolean;
  readonly addingQueue: boolean;
  readonly queueError: string | null;
  readonly danmakuPrefs: DanmakuPreferences;
  readonly onUpdateDanmakuPrefs: (next: DanmakuPreferences) => void;
  readonly onSendChat: (params: {
    readonly body: string;
    readonly flyAsDanmaku: boolean;
    readonly danmakuColor: CinemaDanmakuColor;
    readonly danmakuPosition: CinemaDanmakuPosition;
  }) => Promise<boolean>;
  readonly onAddQueueUrl: (youtubeUrl: string) => Promise<boolean>;
  readonly onSelectQueueItem: (itemPublicId: string) => void;
  readonly onRemoveQueueItem: (itemPublicId: string) => void;
  readonly onReorderQueue: (orderedIds: readonly string[]) => void;
}

export function CinemaSidePanel({
  currentUserPublicId,
  messages,
  queue,
  currentQueueItemPublicId,
  canControlPlayback,
  sendingChat,
  addingQueue,
  queueError,
  danmakuPrefs,
  onUpdateDanmakuPrefs,
  onSendChat,
  onAddQueueUrl,
  onSelectQueueItem,
  onRemoveQueueItem,
  onReorderQueue,
}: CinemaSidePanelProps) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = React.useState<'chat' | 'queue'>('chat');

  // Chat composer state (kept local to avoid full-stage re-renders on keystrokes!)
  const [chatText, setChatText] = React.useState('');
  const [flyAsDanmaku, setFlyAsDanmaku] = React.useState(true);
  const chatInputRef = React.useRef<HTMLInputElement | null>(null);

  // Queue composer state
  const [queueUrlInput, setQueueUrlInput] = React.useState('');
  const chatScrollRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (activeTab !== 'chat') {
      return;
    }
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, activeTab]);

  function handleInsertEmoji(emoji: string) {
    const input = chatInputRef.current;
    if (!input) {
      setChatText((prev) => `${prev}${emoji}`.slice(0, 300));
      return;
    }
    const start = input.selectionStart ?? chatText.length;
    const end = input.selectionEnd ?? start;
    const nextValue = `${chatText.slice(0, start)}${emoji}${chatText.slice(end)}`.slice(0, 300);
    setChatText(nextValue);
    window.requestAnimationFrame(() => {
      const caret = Math.min(nextValue.length, start + emoji.length);
      input.focus();
      input.setSelectionRange(caret, caret);
    });
  }

  async function handleChatSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = chatText.trim();
    if (!trimmed || sendingChat) {
      return;
    }
    const ok = await onSendChat({
      body: trimmed,
      flyAsDanmaku,
      danmakuColor: '#FFFFFF',
      danmakuPosition: 'scroll',
    });
    if (ok) {
      setChatText('');
    }
  }

  async function handleQueueSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = queueUrlInput.trim();
    if (!trimmed || addingQueue) {
      return;
    }
    const ok = await onAddQueueUrl(trimmed);
    if (ok) {
      setQueueUrlInput('');
    }
  }

  function moveQueueIndex(index: number, delta: -1 | 1) {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= queue.length) {
      return;
    }
    const ids = queue.map((q) => q.public_id);
    const [moved] = ids.splice(index, 1);
    ids.splice(nextIdx, 0, moved!);
    onReorderQueue(ids);
  }

  return (
    <aside className="flex min-h-[380px] flex-col overflow-hidden rounded-2xl border border-border/80 bg-card shadow-xs lg:h-full lg:min-h-0">
      {/* Compact 2-Tab Bar */}
      <div className="grid shrink-0 grid-cols-2 border-b border-border/80 p-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className={cn(
            'flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors',
            activeTab === 'chat'
              ? 'bg-primary/12 text-primary'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <MessageSquare className="size-3.5" aria-hidden="true" />
          <span>{t('cinema.room.tabChat')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('queue')}
          className={cn(
            'flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors',
            activeTab === 'queue'
              ? 'bg-primary/12 text-primary'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <ListVideo className="size-3.5" aria-hidden="true" />
          <span>{t('cinema.room.tabQueue', { count: queue.length })}</span>
        </button>
      </div>

      {/* TAB 1: LIVE ROOM CHAT + DANMAKU */}
      {activeTab === 'chat' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div
            ref={chatScrollRef}
            className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-3.5 py-3"
          >
            {messages.length === 0 ? (
              <div className="flex flex-1 items-center justify-center py-8 text-center text-xs text-muted-foreground">
                {t('cinema.room.chatEmpty')}
              </div>
            ) : (
              messages.map((msg) => {
                const isMine = msg.sender.public_id === currentUserPublicId;
                return (
                  <div key={msg.public_id} className="flex items-start gap-2">
                    <UserAvatar
                      fullName={msg.sender.fullName}
                      avatarUrl={msg.sender.avatarUrl}
                      size="xs"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={cn(
                            'truncate text-xs font-semibold',
                            isMine ? 'text-primary' : 'text-foreground',
                          )}
                        >
                          {msg.sender.fullName}
                        </span>
                        {msg.videoTimeSec !== null ? (
                          <span className="rounded bg-muted px-1 py-0.5 font-mono text-[10px] tabular-nums text-muted-foreground">
                            {formatCinemaTimestamp(msg.videoTimeSec)}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 break-words text-sm leading-snug text-foreground/95">
                        {msg.body}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Chat Composer */}
          <form
            onSubmit={handleChatSubmit}
            className="flex shrink-0 flex-col gap-2 border-t border-border/80 bg-background/60 p-2.5"
          >
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={() => setFlyAsDanmaku((prev) => !prev)}
                aria-pressed={flyAsDanmaku}
                className={cn(
                  'inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors',
                  flyAsDanmaku
                    ? 'bg-primary/12 text-primary'
                    : 'bg-muted text-muted-foreground hover:text-foreground',
                )}
              >
                <Sparkles className="size-3" aria-hidden="true" />
                <span>{t('cinema.room.flyAsDanmaku')}</span>
              </button>

              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={t('cinema.room.danmakuSettingsAria')}
                    title={t('cinema.room.danmakuSettingsAria')}
                    className={cn(
                      'inline-flex size-7 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-accent hover:text-foreground',
                      danmakuPrefs.enabled ? 'text-muted-foreground' : 'text-muted-foreground/50',
                    )}
                  >
                    <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  side="top"
                  sideOffset={8}
                  className="z-[60] w-64 space-y-3 rounded-xl p-3.5"
                >
                  <label
                    htmlFor="cinema-fly-enabled"
                    className="flex cursor-pointer items-center justify-between gap-2 text-xs font-medium text-foreground"
                  >
                    <span>{t('cinema.room.danmakuToggle')}</span>
                    <input
                      id="cinema-fly-enabled"
                      name="cinemaFlyEnabled"
                      type="checkbox"
                      checked={danmakuPrefs.enabled}
                      onChange={(e) =>
                        onUpdateDanmakuPrefs({ ...danmakuPrefs, enabled: e.target.checked })
                      }
                      className="size-4 accent-primary"
                    />
                  </label>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="cinema-fly-opacity" className="font-medium text-foreground">
                        {t('cinema.room.danmakuOpacity')}
                      </label>
                      <span className="tabular-nums text-muted-foreground">
                        {Math.round(danmakuPrefs.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      id="cinema-fly-opacity"
                      name="cinemaFlyOpacity"
                      type="range"
                      min={30}
                      max={100}
                      value={Math.round(danmakuPrefs.opacity * 100)}
                      onChange={(e) =>
                        onUpdateDanmakuPrefs({
                          ...danmakuPrefs,
                          opacity: Number(e.target.value) / 100,
                        })
                      }
                      className="h-1.5 w-full cursor-pointer accent-primary"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-foreground">
                      {t('cinema.room.danmakuSize')}
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['sm', 'md', 'lg'] as const).map((sz: DanmakuFontSize) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => onUpdateDanmakuPrefs({ ...danmakuPrefs, fontSize: sz })}
                          className={cn(
                            'h-8 cursor-pointer rounded-lg border text-xs font-semibold transition-colors',
                            danmakuPrefs.fontSize === sz
                              ? 'border-primary bg-primary/12 text-primary'
                              : 'border-border text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {sz === 'sm'
                            ? t('cinema.room.sizeSm')
                            : sz === 'md'
                              ? t('cinema.room.sizeMd')
                              : t('cinema.room.sizeLg')}
                        </button>
                      ))}
                    </div>
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <div className="flex items-center gap-1.5">
              <EmojiPickerPopover
                compact
                disabled={sendingChat}
                onSelectEmoji={handleInsertEmoji}
              />
              <input
                ref={chatInputRef}
                id="cinema-chat-input"
                name="cinemaChatMessage"
                type="text"
                autoComplete="off"
                maxLength={300}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder={t('cinema.room.chatPlaceholder')}
                aria-label={t('cinema.room.chatPlaceholder')}
                className="h-10 min-w-0 flex-1 rounded-xl border border-input bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
              />
              <Button
                type="submit"
                size="icon"
                disabled={sendingChat || !chatText.trim()}
                aria-label={t('cinema.room.chatSendAria')}
                className="size-10 shrink-0 rounded-xl"
              >
                {sendingChat ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="size-4" aria-hidden="true" />
                )}
              </Button>
            </div>
          </form>
        </div>
      ) : (
        /* TAB 2: UP-NEXT YOUTUBE QUEUE */
        <div className="flex min-h-0 flex-1 flex-col">
          <form
            onSubmit={handleQueueSubmit}
            className="flex shrink-0 flex-col gap-1.5 border-b border-border/80 bg-background/60 p-2.5"
          >
            <div className="flex items-center gap-1.5">
              <input
                id="cinema-queue-url-input"
                name="cinemaQueueUrl"
                type="text"
                autoComplete="off"
                value={queueUrlInput}
                onChange={(e) => setQueueUrlInput(e.target.value)}
                placeholder={t('cinema.room.queueUrlPlaceholder')}
                aria-label={t('cinema.room.queueUrlPlaceholder')}
                className="h-10 min-w-0 flex-1 rounded-xl border border-input bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
              />
              <Button
                type="submit"
                disabled={addingQueue || !queueUrlInput.trim()}
                className="h-10 shrink-0 gap-1 rounded-xl px-3.5 text-xs font-semibold"
              >
                {addingQueue ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="size-4" aria-hidden="true" />
                )}
                <span>{t('cinema.room.queueAddButton')}</span>
              </Button>
            </div>
            {queueError ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {queueError}
              </p>
            ) : null}
          </form>

          <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-2.5">
            {queue.length === 0 ? (
              <div className="flex flex-1 items-center justify-center py-8 text-center text-xs text-muted-foreground">
                {t('cinema.room.queueEmpty')}
              </div>
            ) : (
              queue.map((item, idx) => {
                const isActive = item.public_id === currentQueueItemPublicId;
                return (
                  <div
                    key={item.public_id}
                    className={cn(
                      'group flex items-center gap-2.5 rounded-xl border p-2 transition-colors',
                      isActive
                        ? 'border-primary/45 bg-primary/8'
                        : 'border-transparent bg-muted/35 hover:border-border/80 hover:bg-muted/65',
                    )}
                  >
                    <button
                      type="button"
                      disabled={!canControlPlayback}
                      onClick={() => onSelectQueueItem(item.public_id)}
                      className={cn(
                        'relative h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-zinc-950',
                        canControlPlayback ? 'cursor-pointer' : 'cursor-default',
                      )}
                    >
                      {item.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          className="size-full object-cover"
                        />
                      ) : null}
                      {isActive ? (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-primary">
                          <Play className="size-4 fill-current" aria-hidden="true" />
                        </span>
                      ) : null}
                    </button>

                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        disabled={!canControlPlayback}
                        onClick={() => onSelectQueueItem(item.public_id)}
                        className={cn(
                          'block w-full truncate text-left text-xs font-semibold text-foreground',
                          canControlPlayback && 'cursor-pointer hover:text-primary',
                        )}
                      >
                        {item.title}
                      </button>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        {isActive ? (
                          <span className="font-semibold text-primary">
                            {t('cinema.room.queueNowPlaying')}
                          </span>
                        ) : (
                          <span className="truncate">
                            {item.channelName || item.addedBy.fullName}
                          </span>
                        )}
                        {item.durationSec ? (
                          <span className="shrink-0 font-mono tabular-nums">
                            · {formatCinemaTimestamp(item.durationSec)}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {canControlPlayback ? (
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveQueueIndex(idx, -1)}
                          aria-label={t('cinema.room.queueMoveUpAria')}
                          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-30"
                        >
                          <ArrowUp className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === queue.length - 1}
                          onClick={() => moveQueueIndex(idx, 1)}
                          aria-label={t('cinema.room.queueMoveDownAria')}
                          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-30"
                        >
                          <ArrowDown className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveQueueItem(item.public_id)}
                          aria-label={t('cinema.room.queueRemoveAria')}
                          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/12 hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
