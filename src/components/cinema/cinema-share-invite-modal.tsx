'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Link2, Loader2, RefreshCw, Search, Send, X } from 'lucide-react';

import { useChatStore } from '@/components/messages/chat-store-context';
import { UserAvatar } from '@/components/profile/user-avatar';
import { Button } from '@/components/ui/button';
import { authFetch } from '@/lib/auth-client';
import { buildCinemaInviteShareUrl } from '@/lib/cinema/invite-link';
import { useI18n } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';
import type { ForwardTargetDto, ForwardTargetsListResult } from '@/modules/chat';

const EMPTY_SUBSCRIBE = () => () => undefined;
const MAX_SHARE_RECIPIENTS = 5;

export interface CinemaShareInviteModalProps {
  readonly open: boolean;
  readonly roomPublicId: string;
  readonly roomTitle: string;
  readonly inviteCode: string;
  readonly isOwner: boolean;
  readonly onRotateInviteCode: () => Promise<void>;
  readonly onClose: () => void;
}

export function CinemaShareInviteModal(props: CinemaShareInviteModalProps) {
  const isClient = React.useSyncExternalStore(
    EMPTY_SUBSCRIBE,
    () => true,
    () => false,
  );

  if (!isClient || !props.open) {
    return null;
  }

  return <CinemaShareInviteModalContent {...props} />;
}

function CinemaShareInviteModalContent({
  roomPublicId,
  roomTitle,
  inviteCode,
  isOwner,
  onRotateInviteCode,
  onClose,
}: CinemaShareInviteModalProps) {
  const { t } = useI18n();
  const chatStore = useChatStore();

  const [copiedMode, setCopiedMode] = React.useState<'code' | 'link' | null>(null);
  const [rotating, setRotating] = React.useState(false);

  const [searchQuery, setSearchQuery] = React.useState('');
  const [targets, setTargets] = React.useState<readonly ForwardTargetDto[]>([]);
  const [loadingTargets, setLoadingTargets] = React.useState(true);
  const [selectedIds, setSelectedIds] = React.useState<ReadonlySet<string>>(() => new Set());
  const [sending, setSending] = React.useState(false);
  const [sentCount, setSentCount] = React.useState<number | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoadingTargets(true);
      const params = new URLSearchParams({ limit: '25' });
      const trimmed = searchQuery.trim();
      if (trimmed) {
        params.set('q', trimmed);
      }
      void authFetch(`/api/v1/conversations/forward-targets?${params.toString()}`, {
        method: 'GET',
        signal: controller.signal,
      })
        .then(async (res) => {
          if (controller.signal.aborted || !res.ok) {
            return;
          }
          const data = (await res.json()) as ForwardTargetsListResult;
          setTargets(Array.isArray(data.items) ? data.items : []);
        })
        .catch(() => undefined)
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoadingTargets(false);
          }
        });
    }, 150);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const shareUrl = buildCinemaInviteShareUrl(window.location.origin, roomPublicId, inviteCode);

  async function copyText(text: string, mode: 'code' | 'link') {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode((prev) => (prev === mode ? null : prev)), 1800);
    } catch {
      // Clipboard unavailable.
    }
  }

  function toggleTarget(publicId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(publicId)) {
        next.delete(publicId);
      } else if (next.size < MAX_SHARE_RECIPIENTS) {
        next.add(publicId);
      }
      return next;
    });
  }

  async function handleSendInvites() {
    if (!chatStore || sending || selectedIds.size === 0) {
      return;
    }
    setSending(true);
    setSentCount(null);

    const inviteMessage = t('cinema.shareModal.inviteMessageTemplate', {
      title: roomTitle,
      code: inviteCode,
      url: shareUrl,
    });

    let delivered = 0;
    for (const recipientPublicId of Array.from(selectedIds)) {
      try {
        const conv = await chatStore.openOrCreateDirectConversation(recipientPublicId);
        await chatStore.sendOptimisticTextMessage({
          conversation: conv,
          plaintext: inviteMessage,
        });
        delivered += 1;
      } catch {
        // Continue sending to other selected recipients.
      }
    }

    setSending(false);
    setSentCount(delivered);
    if (delivered > 0) {
      setSelectedIds(new Set());
    }
  }

  async function handleRotate() {
    if (rotating) {
      return;
    }
    setRotating(true);
    try {
      await onRotateInviteCode();
    } finally {
      setRotating(false);
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cinema-share-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs animate-in fade-in-0 duration-150"
      onClick={(event) => {
        if (event.target === event.currentTarget && !sending) {
          onClose();
        }
      }}
    >
      <div className="hud-popover flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-border/90 bg-popover/95 text-popover-foreground backdrop-blur-xl animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between border-b border-border/80 px-4 py-3.5 sm:px-5">
          <h2 id="cinema-share-title" className="text-base font-semibold text-foreground">
            {t('cinema.shareModal.title')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('cinema.shareModal.close')}
            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-xl text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-5">
          {/* Code & Copy Strip */}
          <div className="flex flex-col gap-2.5 rounded-2xl border border-border/80 bg-muted/35 p-3 sm:p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted-foreground">
                {t('cinema.shareModal.codeLabel')}
              </span>
              {isOwner ? (
                <button
                  type="button"
                  disabled={rotating}
                  onClick={() => void handleRotate()}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-primary disabled:opacity-50"
                >
                  <RefreshCw
                    className={cn('size-3', rotating && 'animate-spin')}
                    aria-hidden="true"
                  />
                  <span>{t('cinema.shareModal.rotateCode')}</span>
                </button>
              ) : null}
            </div>

            <div className="flex flex-col gap-2.5">
              <span className="font-mono text-xl font-extrabold tracking-[0.22em] text-foreground sm:text-2xl">
                {inviteCode}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void copyText(inviteCode, 'code')}
                  className="h-9 min-w-0 flex-1 gap-1.5 rounded-xl px-3 text-xs font-semibold whitespace-nowrap"
                >
                  {copiedMode === 'code' ? (
                    <Check className="size-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
                  ) : (
                    <Copy className="size-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {copiedMode === 'code'
                      ? t('cinema.shareModal.copied')
                      : t('cinema.shareModal.copyCode')}
                  </span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void copyText(shareUrl, 'link')}
                  className="h-9 min-w-0 flex-1 gap-1.5 rounded-xl px-3 text-xs font-semibold whitespace-nowrap"
                >
                  {copiedMode === 'link' ? (
                    <Check className="size-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
                  ) : (
                    <Link2 className="size-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {copiedMode === 'link'
                      ? t('cinema.shareModal.copied')
                      : t('cinema.shareModal.copyLink')}
                  </span>
                </Button>
              </div>
            </div>
          </div>

          {/* Direct E2EE DM Share */}
          {chatStore ? (
            <div className="flex flex-col gap-2.5">
              <span className="text-xs font-semibold text-foreground">
                {t('cinema.shareModal.sendToFriends')}
              </span>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  id="cinema-share-friend-search"
                  name="cinemaShareFriendSearch"
                  type="text"
                  autoComplete="off"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('cinema.shareModal.searchPlaceholder')}
                  className="h-10 w-full rounded-xl border border-input bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
                />
              </div>

              <div className="flex max-h-52 flex-col gap-1 overflow-y-auto pr-0.5">
                {loadingTargets ? (
                  <div className="flex items-center justify-center py-6">
                    <Loader2
                      className="size-4 animate-spin text-muted-foreground"
                      aria-hidden="true"
                    />
                  </div>
                ) : targets.length === 0 ? (
                  <p className="py-5 text-center text-xs text-muted-foreground">
                    {t('cinema.shareModal.emptyTargets')}
                  </p>
                ) : (
                  targets.map((target) => {
                    const selected = selectedIds.has(target.public_id);
                    return (
                      <button
                        key={target.public_id}
                        type="button"
                        onClick={() => toggleTarget(target.public_id)}
                        className={cn(
                          'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-colors',
                          selected ? 'bg-primary/10' : 'hover:bg-accent/70',
                        )}
                      >
                        <UserAvatar
                          fullName={target.fullName}
                          avatarUrl={target.avatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-foreground">
                            {target.fullName}
                          </div>
                          <div className="truncate text-xs text-muted-foreground">
                            @{target.handle}
                          </div>
                        </div>
                        <span
                          aria-hidden="true"
                          className={cn(
                            'flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                            selected
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-background',
                          )}
                        >
                          {selected ? <Check className="size-3" /> : null}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              {sentCount !== null && sentCount > 0 ? (
                <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  {t('cinema.shareModal.sentSuccess', { count: sentCount })}
                </p>
              ) : null}

              <Button
                type="button"
                disabled={sending || selectedIds.size === 0}
                onClick={() => void handleSendInvites()}
                className="h-10 w-full gap-1.5 rounded-xl font-semibold"
              >
                {sending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="size-4" aria-hidden="true" />
                )}
                <span>
                  {sending ? t('cinema.shareModal.sending') : t('cinema.shareModal.sendButton')}
                </span>
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
