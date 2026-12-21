'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { Phone, PhoneOff, Video } from 'lucide-react';

import type { IncomingCallSessionUi } from '@/components/calls/call-context';
import { UserAvatar } from '@/components/profile/user-avatar';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n/locale-context';

export interface IncomingCallDialogProps {
  readonly incomingCall: IncomingCallSessionUi;
  readonly busy?: boolean;
  readonly onAccept: () => void;
  readonly onDecline: () => void;
}

const EMPTY_SUBSCRIBE = () => () => undefined;

export function IncomingCallDialog({
  incomingCall,
  busy = false,
  onAccept,
  onDecline,
}: IncomingCallDialogProps) {
  const t = useT();
  const mounted = React.useSyncExternalStore(
    EMPTY_SUBSCRIBE,
    () => true,
    () => false,
  );

  if (!mounted || typeof document === 'undefined') {
    return null;
  }

  const isVideo = incomingCall.callType === 'video';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isVideo ? t('calls.incoming.videoAria') : t('calls.incoming.audioAria')}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in-0 duration-150"
    >
      <div className="hud-popover w-full max-w-xs overflow-hidden rounded-3xl border border-border/90 bg-popover/95 p-6 text-center text-popover-foreground backdrop-blur-xl animate-in zoom-in-95 duration-150">
        <div className="relative mx-auto flex size-24 items-center justify-center">
          <span
            aria-hidden="true"
            className="absolute inset-0 animate-ping rounded-full bg-primary/20 motion-reduce:animate-none"
          />
          <UserAvatar
            fullName={incomingCall.caller.fullName}
            avatarUrl={incomingCall.caller.avatarUrl}
            size="xl"
            className="relative size-20 ring-4 ring-popover"
          />
        </div>

        <h2 className="mt-4 truncate text-lg font-semibold text-foreground">
          {incomingCall.caller.fullName}
        </h2>
        <p className="truncate font-mono text-xs text-muted-foreground">
          @{incomingCall.caller.handle}
        </p>

        <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-medium text-foreground">
          {isVideo ? (
            <Video className="size-3.5 text-primary" aria-hidden="true" />
          ) : (
            <Phone className="size-3.5 text-primary" aria-hidden="true" />
          )}
          <span>
            {isVideo ? t('calls.incoming.videoSubtitle') : t('calls.incoming.audioSubtitle')}
          </span>
        </div>

        <div className="mt-7 flex items-center justify-center gap-8">
          <div className="flex flex-col items-center gap-1.5">
            <Button
              type="button"
              variant="destructive"
              size="icon"
              disabled={busy}
              aria-label={t('calls.incoming.declineAria')}
              onClick={onDecline}
              className="size-14 rounded-full"
            >
              <PhoneOff className="size-6" aria-hidden="true" />
            </Button>
            <span className="text-xs font-medium text-muted-foreground">
              {t('calls.incoming.declineLabel')}
            </span>
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={busy}
              aria-label={t('calls.incoming.acceptAria')}
              onClick={onAccept}
              className="size-14 rounded-full border border-emerald-500/40 bg-emerald-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_8px_20px_-8px_rgba(16,185,129,0.5)] hover:border-emerald-400/50 hover:bg-emerald-500 hover:text-white active:scale-95"
            >
              {isVideo ? (
                <Video className="size-6" aria-hidden="true" />
              ) : (
                <Phone className="size-6" aria-hidden="true" />
              )}
            </Button>
            <span className="text-xs font-medium text-foreground">
              {t('calls.incoming.acceptLabel')}
            </span>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
