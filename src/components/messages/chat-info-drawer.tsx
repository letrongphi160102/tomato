'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Ban,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Lock,
  Pin,
  PinOff,
  ShieldCheck,
  Trash2,
  User,
  X,
} from 'lucide-react';

import { UserAvatar } from '@/components/profile/user-avatar';
import { Button } from '@/components/ui/button';
import { computeConversationSafetyNumber } from '@/lib/e2ee/safety-number';
import { useT } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';
import type { ChatPeerUserDto } from '@/modules/chat';

export interface ChatInfoDrawerProps {
  readonly open: boolean;
  readonly suppressEscape?: boolean;
  readonly currentUserPublicId: string;
  readonly currentUserKeyFingerprints: readonly string[];
  readonly peer: ChatPeerUserDto;
  readonly peerKeyFingerprints: readonly string[];
  readonly pinnedCount?: number;
  readonly isPinned?: boolean;
  readonly isMuted?: boolean;
  readonly canPin?: boolean;
  readonly onOpenPinnedMessages?: () => void;
  readonly onTogglePin?: () => void;
  readonly onToggleMute?: () => void;
  readonly onClose: () => void;
  readonly onRequestDeleteConversation: () => void;
  readonly onRequestBlockPeer: () => void;
}

export const ChatInfoDrawer = React.memo(function ChatInfoDrawer({
  open,
  suppressEscape = false,
  currentUserPublicId,
  currentUserKeyFingerprints,
  peer,
  peerKeyFingerprints,
  pinnedCount = 0,
  isPinned = false,
  isMuted = false,
  canPin = false,
  onOpenPinnedMessages,
  onTogglePin,
  onToggleMute,
  onClose,
  onRequestDeleteConversation,
  onRequestBlockPeer,
}: ChatInfoDrawerProps) {
  const t = useT();
  const panelRef = React.useRef<HTMLElement | null>(null);
  const copiedTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [safetyOpen, setSafetyOpen] = React.useState(false);
  const [prevPeerId, setPrevPeerId] = React.useState(peer.public_id);
  const [safetyGroups, setSafetyGroups] = React.useState<readonly string[]>([]);
  const [safetyFormatted, setSafetyFormatted] = React.useState<string>('');
  const [copied, setCopied] = React.useState(false);

  if (peer.public_id !== prevPeerId) {
    setPrevPeerId(peer.public_id);
    setSafetyOpen(false);
    setCopied(false);
  }

  const ownFingerprintsKey = currentUserKeyFingerprints.join('|');
  const peerFingerprintsKey = peerKeyFingerprints.join('|');

  React.useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    };
  }, []);

  React.useLayoutEffect(() => {
    if (!open) {
      return;
    }
    panelRef.current?.focus();
  }, [open]);

  React.useEffect(() => {
    if (!open || suppressEscape) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        onClose();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose, open, suppressEscape]);

  React.useEffect(() => {
    if (!open) {
      return;
    }
    let cancelled = false;
    const ownFpList = ownFingerprintsKey ? ownFingerprintsKey.split('|') : [];
    const peerFpList = peerFingerprintsKey ? peerFingerprintsKey.split('|') : [];
    void computeConversationSafetyNumber(
      {
        userPublicId: currentUserPublicId,
        keyFingerprints: ownFpList,
      },
      {
        userPublicId: peer.public_id,
        keyFingerprints: peerFpList,
      },
    )
      .then((res) => {
        if (!cancelled) {
          setSafetyGroups(res.groups);
          setSafetyFormatted(res.formatted);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSafetyGroups([]);
          setSafetyFormatted('');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentUserPublicId, open, ownFingerprintsKey, peer.public_id, peerFingerprintsKey]);

  if (!open) {
    return null;
  }

  async function handleCopySafetyNumber() {
    if (!safetyFormatted) {
      return;
    }
    try {
      await navigator.clipboard.writeText(safetyFormatted);
      setCopied(true);
      if (copiedTimerRef.current !== null) {
        clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = setTimeout(() => {
        setCopied(false);
        copiedTimerRef.current = null;
      }, 2000);
    } catch {
      // Ignore if clipboard access is denied by the browser.
    }
  }

  const showPinAction = Boolean(canPin && onTogglePin);
  const showMuteAction = Boolean(onToggleMute);
  const quickActionCount = 1 + (showPinAction ? 1 : 0) + (showMuteAction ? 1 : 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('messages.infoDrawer.asideAria')}
      className="absolute inset-0 z-20 flex justify-end"
    >
      {/* Subtle desktop backdrop scrim — clicking outside closes the slide-over */}
      <button
        type="button"
        tabIndex={-1}
        aria-label={t('messages.infoDrawer.closeAria')}
        onClick={onClose}
        className="hidden flex-1 cursor-default bg-black/18 backdrop-blur-[1px] transition-opacity sm:block dark:bg-black/45"
      />

      <aside
        ref={panelRef}
        tabIndex={-1}
        aria-label={t('messages.infoDrawer.asideAria')}
        className="flex h-full w-full flex-col bg-popover/96 text-popover-foreground backdrop-blur-xl focus:outline-none sm:w-[320px] sm:border-l sm:border-border/90 sm:shadow-[-16px_0_40px_-20px_rgba(0,0,0,0.22)] dark:sm:shadow-[-18px_0_44px_-16px_rgba(0,0,0,0.68)]"
      >
        {/* Header: mobile push-style back button, desktop close button */}
        <div className="flex items-center justify-between gap-2 border-b border-border/75 px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('messages.infoDrawer.closeAria')}
              onClick={onClose}
              className="size-9 shrink-0 rounded-full sm:hidden"
            >
              <ArrowLeft className="size-4.5" aria-hidden="true" />
            </Button>
            <h3 className="truncate font-display text-sm font-semibold tracking-tight text-foreground">
              {t('messages.infoDrawer.title')}
            </h3>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('messages.infoDrawer.closeAria')}
            onClick={onClose}
            className="hidden size-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground sm:inline-flex"
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-4">
          {/* Compact Profile Identity + 3 Quick-Action Pills */}
          <div className="flex flex-col items-center text-center">
            <UserAvatar fullName={peer.fullName} avatarUrl={peer.avatarUrl} size="lg" />
            <p className="mt-2.5 max-w-full truncate text-[15px] font-semibold leading-snug text-foreground">
              {peer.fullName}
            </p>
            <p className="mt-0.5 max-w-full truncate font-mono text-xs text-muted-foreground">
              @{peer.handle}
            </p>

            <div
              className={cn(
                'mt-3.5 grid w-full gap-2',
                quickActionCount === 3
                  ? 'grid-cols-3'
                  : quickActionCount === 2
                    ? 'grid-cols-2'
                    : 'grid-cols-1',
              )}
            >
              <Link
                href={`/u/${encodeURIComponent(peer.handle)}`}
                aria-label={t('messages.infoDrawer.viewProfile')}
                className="flex min-h-14 flex-col items-center justify-center gap-1.5 rounded-xl border border-border/75 bg-muted/40 px-2 py-2 text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <User className="size-4 shrink-0 text-foreground/85" aria-hidden="true" />
                <span className="max-w-full truncate text-[11px] font-medium leading-tight">
                  {t('messages.infoDrawer.quickProfile')}
                </span>
              </Link>

              {showPinAction && onTogglePin ? (
                <button
                  type="button"
                  aria-pressed={isPinned}
                  onClick={onTogglePin}
                  className={cn(
                    'flex min-h-14 flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isPinned
                      ? 'border-primary/35 bg-primary/10 text-primary hover:bg-primary/15'
                      : 'border-border/75 bg-muted/40 text-foreground hover:bg-accent',
                  )}
                >
                  {isPinned ? (
                    <PinOff className="size-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Pin className="size-4 shrink-0 text-foreground/85" aria-hidden="true" />
                  )}
                  <span className="max-w-full truncate text-[11px] font-medium leading-tight">
                    {isPinned
                      ? t('messages.infoDrawer.quickUnpin')
                      : t('messages.infoDrawer.quickPin')}
                  </span>
                </button>
              ) : null}

              {showMuteAction && onToggleMute ? (
                <button
                  type="button"
                  aria-pressed={isMuted}
                  onClick={onToggleMute}
                  className={cn(
                    'flex min-h-14 flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isMuted
                      ? 'border-primary/35 bg-primary/10 text-primary hover:bg-primary/15'
                      : 'border-border/75 bg-muted/40 text-foreground hover:bg-accent',
                  )}
                >
                  {isMuted ? (
                    <Bell className="size-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <BellOff className="size-4 shrink-0 text-foreground/85" aria-hidden="true" />
                  )}
                  <span className="max-w-full truncate text-[11px] font-medium leading-tight">
                    {isMuted
                      ? t('messages.infoDrawer.quickUnmute')
                      : t('messages.infoDrawer.quickMute')}
                  </span>
                </button>
              ) : null}
            </div>
          </div>

          {/* Grouped Conversation Utilities: Pinned Messages + Collapsible Safety Code */}
          <div className="overflow-hidden rounded-xl border border-border/75 bg-muted/25 divide-y divide-border/65">
            {onOpenPinnedMessages ? (
              <button
                type="button"
                onClick={onOpenPinnedMessages}
                className="flex min-h-11 w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-accent/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span className="inline-flex min-w-0 items-center gap-2.5">
                  <Pin className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate">{t('messages.infoDrawer.pinnedMessages')}</span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1">
                  <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-muted-foreground">
                    {pinnedCount}/5
                  </span>
                  <ChevronRight className="size-3.5 text-muted-foreground/80" aria-hidden="true" />
                </span>
              </button>
            ) : null}

            <div>
              <button
                type="button"
                aria-expanded={safetyOpen}
                onClick={() => setSafetyOpen((prev) => !prev)}
                className="flex min-h-11 w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-accent/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span className="inline-flex min-w-0 items-center gap-2.5">
                  <ShieldCheck
                    className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span className="truncate">{t('messages.infoDrawer.safetyCodeTitle')}</span>
                </span>
                <ChevronDown
                  className={cn(
                    'size-4 shrink-0 text-muted-foreground transition-transform duration-150',
                    safetyOpen ? 'rotate-180' : null,
                  )}
                  aria-hidden="true"
                />
              </button>

              {safetyOpen ? (
                <div className="border-t border-border/60 bg-background/60 px-3.5 py-3">
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {t('messages.infoDrawer.safetyCodeDescription', { handle: peer.handle })}
                  </p>

                  {safetyGroups.length > 0 ? (
                    <>
                      <div
                        aria-label={t('messages.infoDrawer.safetyCodeDigitsAria')}
                        className="mt-2.5 grid grid-cols-3 gap-1.5 rounded-lg border border-border/75 bg-card px-2.5 py-2 text-center font-mono text-[11px] font-semibold tracking-wider tabular-nums text-foreground"
                      >
                        {safetyGroups.map((group, idx) => (
                          <span key={`${idx}-${group}`}>{group}</span>
                        ))}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => void handleCopySafetyNumber()}
                        className="mt-2 h-7 w-full text-xs"
                      >
                        {copied ? (
                          <>
                            <Check
                              className="size-3.5 text-emerald-600 dark:text-emerald-400"
                              aria-hidden="true"
                            />
                            <span>{t('messages.infoDrawer.copiedSafetyCode')}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="size-3.5" aria-hidden="true" />
                            <span>{t('messages.infoDrawer.copySafetyCode')}</span>
                          </>
                        )}
                      </Button>
                    </>
                  ) : (
                    <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-border/75 bg-card p-2.5 text-[11px] text-muted-foreground">
                      <Lock className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{t('messages.infoDrawer.safetyCodePending')}</span>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>

          {/* Separated Danger Actions */}
          <div className="overflow-hidden rounded-xl border border-destructive/20 bg-destructive/[0.03] divide-y divide-destructive/15">
            <button
              type="button"
              onClick={onRequestDeleteConversation}
              className="flex min-h-11 w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-[13px] font-medium text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-destructive"
            >
              <Trash2 className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{t('messages.infoDrawer.deleteConversation')}</span>
            </button>

            <button
              type="button"
              onClick={onRequestBlockPeer}
              className="flex min-h-11 w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-[13px] font-medium text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-destructive"
            >
              <Ban className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {t('messages.infoDrawer.blockUser', { handle: peer.handle })}
              </span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
});
