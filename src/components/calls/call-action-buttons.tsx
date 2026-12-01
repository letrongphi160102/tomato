'use client';

import * as React from 'react';
import { Phone, Video } from 'lucide-react';

import { useCall } from '@/components/calls/call-context';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';
import type { ConversationSummaryDto } from '@/modules/chat';

export interface CallActionButtonsProps {
  readonly conversation: ConversationSummaryDto;
  readonly compact?: boolean;
}

/**
 * Shared voice and video call action buttons for both the `/messages` header and `FloatingMessagesWidget`.
 * Automatically hidden while the conversation is in message-request state (`!conversation.canSendMedia`).
 */
export function CallActionButtons({ conversation, compact = false }: CallActionButtonsProps) {
  const t = useT();
  const call = useCall();

  if (!call || !conversation.canSendMedia) {
    return null;
  }

  const disabled = call.isBusyInCall;
  const btnSizeClass = compact ? 'size-8' : 'size-9';
  const iconSizeClass = compact ? 'size-3.5' : 'size-4.5';

  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        disabled={disabled}
        aria-label={t('calls.buttons.voiceCallAria', { name: conversation.peer.fullName })}
        title={disabled ? t('calls.buttons.busyTitle') : t('calls.buttons.voiceCallTitle')}
        onClick={() => void call.startCall(conversation, 'audio')}
        className={cn(
          btnSizeClass,
          'rounded-full text-muted-foreground hover:text-foreground disabled:opacity-40',
        )}
      >
        <Phone className={iconSizeClass} aria-hidden="true" />
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="icon"
        disabled={disabled}
        aria-label={t('calls.buttons.videoCallAria', { name: conversation.peer.fullName })}
        title={disabled ? t('calls.buttons.busyTitle') : t('calls.buttons.videoCallTitle')}
        onClick={() => void call.startCall(conversation, 'video')}
        className={cn(
          btnSizeClass,
          'rounded-full text-muted-foreground hover:text-foreground disabled:opacity-40',
        )}
      >
        <Video className={iconSizeClass} aria-hidden="true" />
      </Button>
    </div>
  );
}
