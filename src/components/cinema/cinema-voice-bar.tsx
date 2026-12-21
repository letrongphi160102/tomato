'use client';

import * as React from 'react';
import { Loader2, Mic, MicOff, PhoneOff, Volume2, VolumeX } from 'lucide-react';

import { UserAvatar } from '@/components/profile/user-avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useI18n } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';
import type { CinemaMemberDto } from '@/modules/cinema';

export interface CinemaVoiceBarProps {
  readonly currentUserPublicId: string;
  readonly members: readonly CinemaMemberDto[];
  readonly voiceJoined: boolean;
  readonly voiceJoining: boolean;
  readonly localMuted: boolean;
  readonly autoDuckEnabled: boolean;
  readonly speakingPeerIds: ReadonlySet<string>;
  readonly isLocalSpeaking: boolean;
  readonly peerVolumes: Readonly<Record<string, number>>;
  readonly peerMutedMap: Readonly<Record<string, boolean>>;
  readonly voiceNotice: string | null;
  readonly onJoinVoice: () => void;
  readonly onLeaveVoice: () => void;
  readonly onToggleLocalMute: () => void;
  readonly onToggleAutoDuck: () => void;
  readonly onPeerVolumeChange: (peerPublicId: string, volume0To1: number) => void;
  readonly onTogglePeerLocalMute: (peerPublicId: string) => void;
}

export function CinemaVoiceBar({
  currentUserPublicId,
  members,
  voiceJoined,
  voiceJoining,
  localMuted,
  autoDuckEnabled,
  speakingPeerIds,
  isLocalSpeaking,
  peerVolumes,
  peerMutedMap,
  voiceNotice,
  onJoinVoice,
  onLeaveVoice,
  onToggleLocalMute,
  onToggleAutoDuck,
  onPeerVolumeChange,
  onTogglePeerLocalMute,
}: CinemaVoiceBarProps) {
  const { t } = useI18n();
  const voiceMembers = React.useMemo(() => members.filter((m) => m.voiceJoined), [members]);

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-border/80 bg-card/95 px-3.5 py-2.5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Voice Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {!voiceJoined ? (
            <Button
              type="button"
              size="sm"
              disabled={voiceJoining}
              onClick={onJoinVoice}
              className="h-9 gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
            >
              {voiceJoining ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Mic className="size-3.5" aria-hidden="true" />
              )}
              <span>{voiceJoining ? t('cinema.voice.joining') : t('cinema.voice.join')}</span>
            </Button>
          ) : (
            <>
              <Button
                type="button"
                size="sm"
                variant={localMuted ? 'secondary' : 'default'}
                onClick={onToggleLocalMute}
                aria-label={localMuted ? t('cinema.voice.unmute') : t('cinema.voice.mute')}
                className="h-9 gap-1.5 rounded-xl px-3 text-xs font-semibold"
              >
                {localMuted ? (
                  <MicOff className="size-3.5 text-destructive" aria-hidden="true" />
                ) : (
                  <Mic className="size-3.5" aria-hidden="true" />
                )}
                <span>{localMuted ? t('cinema.voice.unmute') : t('cinema.voice.mute')}</span>
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onLeaveVoice}
                aria-label={t('cinema.voice.leave')}
                className="h-9 gap-1.5 rounded-xl border-destructive/35 px-3 text-xs font-semibold text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <PhoneOff className="size-3.5" aria-hidden="true" />
                <span>{t('cinema.voice.leave')}</span>
              </Button>

              <button
                type="button"
                onClick={onToggleAutoDuck}
                aria-pressed={autoDuckEnabled}
                className={cn(
                  'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors',
                  autoDuckEnabled
                    ? 'border-primary/40 bg-primary/10 text-primary'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground',
                )}
              >
                <Volume2 className="size-3.5" aria-hidden="true" />
                <span>{t('cinema.voice.autoDuck')}</span>
              </button>
            </>
          )}
        </div>

        {/* Right: Animated Speaking Avatar Bubbles */}
        <div className="flex flex-wrap items-center gap-2">
          {voiceMembers.map((member) => {
            const isSelf = member.public_id === currentUserPublicId;
            const speaking = isSelf
              ? isLocalSpeaking && !localMuted
              : speakingPeerIds.has(member.public_id);
            const isMutedDisplay = isSelf ? localMuted : member.voiceMuted;
            const isLocallyMuted = Boolean(peerMutedMap[member.public_id]);
            const peerVol = peerVolumes[member.public_id] ?? 1;

            const avatarChip = (
              <div
                className={cn(
                  'relative flex items-center gap-1.5 rounded-full border py-0.5 pl-1 pr-2.5 text-xs font-medium transition-[color,background-color,border-color,box-shadow] duration-150',
                  speaking
                    ? 'border-emerald-500/80 bg-emerald-500/12 text-foreground shadow-[0_0_0_3px_rgba(16,185,129,0.22)]'
                    : 'border-border/80 bg-background/80 text-foreground/90',
                )}
              >
                <span className="relative">
                  <UserAvatar fullName={member.fullName} avatarUrl={member.avatarUrl} size="xs" />
                  {isMutedDisplay || isLocallyMuted ? (
                    <span className="absolute -bottom-0.5 -right-0.5 flex size-3.5 items-center justify-center rounded-full bg-destructive text-white ring-1 ring-card">
                      <MicOff className="size-2" aria-hidden="true" />
                    </span>
                  ) : null}
                </span>
                <span className="max-w-20 truncate">{member.fullName}</span>
              </div>
            );

            if (isSelf || !voiceJoined) {
              return (
                <div
                  key={member.public_id}
                  aria-label={
                    speaking
                      ? t('cinema.voice.speakingAria', { name: member.fullName })
                      : isMutedDisplay
                        ? t('cinema.voice.mutedAria', { name: member.fullName })
                        : member.fullName
                  }
                >
                  {avatarChip}
                </div>
              );
            }

            return (
              <DropdownMenu key={member.public_id} modal={false}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={member.fullName}
                  >
                    {avatarChip}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  sideOffset={8}
                  className="z-[60] w-52 space-y-2.5 rounded-xl p-3"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                    <span className="truncate">{member.fullName}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {isLocallyMuted ? '0%' : `${Math.round(peerVol * 100)}%`}
                    </span>
                  </div>
                  <input
                    id={`cinema-peer-volume-${member.public_id}`}
                    name={`cinemaPeerVolume_${member.public_id}`}
                    type="range"
                    min={0}
                    max={100}
                    value={isLocallyMuted ? 0 : Math.round(peerVol * 100)}
                    onChange={(e) =>
                      onPeerVolumeChange(member.public_id, Number(e.target.value) / 100)
                    }
                    aria-label={t('cinema.voice.peerVolume')}
                    className="h-1.5 w-full cursor-pointer accent-primary"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => onTogglePeerLocalMute(member.public_id)}
                    className="h-8 w-full gap-1.5 rounded-lg text-xs"
                  >
                    {isLocallyMuted ? (
                      <Volume2 className="size-3.5" aria-hidden="true" />
                    ) : (
                      <VolumeX className="size-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {isLocallyMuted ? t('cinema.voice.peerUnmute') : t('cinema.voice.peerMute')}
                    </span>
                  </Button>
                </DropdownMenuContent>
              </DropdownMenu>
            );
          })}
        </div>
      </div>

      {voiceNotice ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {voiceNotice}
        </p>
      ) : null}
    </div>
  );
}
