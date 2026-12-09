'use client';

import * as React from 'react';
import { CheckCircle2, Film, Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatCinemaTimestamp } from '@/lib/cinema/sync-engine';
import { useI18n } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';
import type { CinemaQueueItemDto, CinemaRoomDto } from '@/modules/cinema';
import { CINEMA_ALLOWED_PLAYBACK_RATES } from '@/modules/cinema/cinema.schemas';

export interface CinemaStageProps {
  readonly room: CinemaRoomDto;
  readonly currentItem: CinemaQueueItemDto | null;
  readonly canControlPlayback: boolean;
  readonly hasQueuedItems: boolean;
  readonly playerContainerRef: React.RefObject<HTMLDivElement | null>;
  readonly danmakuCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  readonly displayTimeSec: number;
  readonly durationSec: number;
  readonly isSyncing: boolean;
  readonly autoplayBlocked: boolean;
  readonly localVolume: number;
  readonly localMuted: boolean;
  readonly onSeek: (targetSec: number) => void;
  readonly onRateChange: (rate: number) => void;
  readonly onLocalVolumeChange: (vol: number) => void;
  readonly onToggleLocalMute: () => void;
  readonly onUnmuteAndSync: () => void;
}

export function CinemaStage({
  room,
  currentItem,
  canControlPlayback,
  hasQueuedItems,
  playerContainerRef,
  danmakuCanvasRef,
  displayTimeSec,
  durationSec,
  isSyncing,
  autoplayBlocked,
  localVolume,
  localMuted,
  onSeek,
  onRateChange,
  onLocalVolumeChange,
  onToggleLocalMute,
  onUnmuteAndSync,
}: CinemaStageProps) {
  const { t } = useI18n();
  const stageWrapperRef = React.useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const [scrubValue, setScrubValue] = React.useState<number | null>(null);

  React.useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  async function handleToggleFullscreen() {
    const target = stageWrapperRef.current;
    if (!target) {
      return;
    }
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await target.requestFullscreen();
      }
    } catch {
      // Fullscreen may be unsupported on some mobile Safari contexts.
    }
  }

  const effectiveDuration = Math.max(
    durationSec,
    currentItem?.durationSec ?? 0,
    displayTimeSec > 0 ? Math.ceil(displayTimeSec) : 0,
  );
  const sliderPos = scrubValue ?? displayTimeSec;

  return (
    <div
      ref={stageWrapperRef}
      className={cn(
        'relative flex flex-col overflow-hidden rounded-2xl border border-zinc-800/80 bg-zinc-950 text-zinc-100 shadow-[0_18px_50px_-24px_rgba(220,38,38,0.32)]',
        isFullscreen && 'h-full w-full rounded-none border-none',
      )}
    >
      {/* Subtle warm screening-room ambient top sheen */}
      {!isFullscreen ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-primary/14 via-amber-500/5 to-transparent"
        />
      ) : null}

      {/* 16:9 Video Viewport + Top-Scroll Flying Chat Overlay */}
      <div
        className={cn(
          'relative w-full overflow-hidden bg-black',
          isFullscreen ? 'min-h-0 flex-1' : 'aspect-video',
        )}
      >
        <div ref={playerContainerRef} className={cn('size-full', !currentItem && 'hidden')} />

        {/* Empty / Waiting Stage */}
        {!currentItem ? (
          <div className="flex size-full flex-col items-center justify-center gap-2.5 bg-gradient-to-b from-zinc-900/90 to-zinc-950 px-6 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-white/8 text-primary ring-1 ring-white/10">
              <Film className="size-7" aria-hidden="true" />
            </span>
            <p className="text-sm font-semibold text-zinc-100">
              {hasQueuedItems
                ? t('cinema.room.hostWaitingNotice')
                : t('cinema.room.emptyStageTitle')}
            </p>
            {!hasQueuedItems ? (
              <p className="max-w-xs text-xs text-zinc-400">{t('cinema.room.emptyStageAction')}</p>
            ) : null}
          </div>
        ) : null}

        {/* 60FPS Top-Scroll Flying Chat Canvas */}
        <canvas
          ref={danmakuCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 size-full"
        />

        {/* Minimal Exit-Fullscreen Control (only in fullscreen so mobile/touch users can exit cleanly) */}
        {isFullscreen ? (
          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            aria-label={t('cinema.room.exitFullscreenAria')}
            title={t('cinema.room.exitFullscreenAria')}
            className="absolute bottom-14 right-3 z-20 inline-flex size-9 cursor-pointer items-center justify-center rounded-full bg-black/45 text-zinc-200 opacity-55 backdrop-blur-xs transition-opacity hover:bg-black/75 hover:text-white hover:opacity-100 focus-visible:opacity-100"
          >
            <Minimize2 className="size-4" aria-hidden="true" />
          </button>
        ) : null}

        {/* Autoplay Blocked Unmute Overlay */}
        {autoplayBlocked && currentItem ? (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/45 backdrop-blur-[1px]">
            <Button
              type="button"
              onClick={onUnmuteAndSync}
              className="h-12 gap-2 rounded-full px-6 text-sm font-bold shadow-lg"
            >
              <Volume2 className="size-5" aria-hidden="true" />
              <span>{t('cinema.room.unmutePrompt')}</span>
            </Button>
          </div>
        ) : null}
      </div>

      {/* Compact System Toolbar (hidden automatically when in fullscreen) */}
      {!isFullscreen ? (
        <div className="flex flex-col gap-2 border-t border-white/10 bg-zinc-950/95 px-3 py-2.5 sm:px-4">
          {/* Scrub Progress Bar */}
          <div className="flex items-center gap-2.5">
            <span className="w-11 shrink-0 text-right font-mono text-[11px] tabular-nums text-zinc-300">
              {formatCinemaTimestamp(sliderPos)}
            </span>
            <input
              id="cinema-timeline-slider"
              name="cinemaTimeline"
              type="range"
              min={0}
              max={Math.max(1, effectiveDuration)}
              step={0.5}
              value={Math.min(Math.max(1, effectiveDuration), Math.max(0, sliderPos))}
              disabled={!canControlPlayback || !currentItem}
              onChange={(e) => setScrubValue(Number(e.target.value))}
              onMouseUp={() => {
                if (scrubValue !== null) {
                  onSeek(scrubValue);
                  setScrubValue(null);
                }
              }}
              onTouchEnd={() => {
                if (scrubValue !== null) {
                  onSeek(scrubValue);
                  setScrubValue(null);
                }
              }}
              onKeyUp={() => {
                if (scrubValue !== null) {
                  onSeek(scrubValue);
                  setScrubValue(null);
                }
              }}
              aria-label="Timeline"
              className={cn(
                'h-1.5 flex-1 accent-primary',
                canControlPlayback && currentItem
                  ? 'cursor-pointer'
                  : 'cursor-not-allowed opacity-60',
              )}
            />
            <span className="w-11 shrink-0 font-mono text-[11px] tabular-nums text-zinc-400">
              {formatCinemaTimestamp(effectiveDuration)}
            </span>
          </div>

          {/* Control Row */}
          <div className="flex items-center justify-between gap-2">
            {/* Left: Local Volume + Playback Rate */}
            <div className="flex items-center gap-1">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleLocalMute}
                  aria-label={localMuted ? t('cinema.room.unmuteAria') : t('cinema.room.muteAria')}
                  className="inline-flex size-8 cursor-pointer items-center justify-center rounded-xl text-zinc-300 transition-colors hover:bg-white/10 hover:text-white sm:size-9"
                >
                  {localMuted || localVolume === 0 ? (
                    <VolumeX className="size-4 text-zinc-400" aria-hidden="true" />
                  ) : (
                    <Volume2 className="size-4" aria-hidden="true" />
                  )}
                </button>
                <input
                  id="cinema-volume-slider"
                  name="cinemaVolume"
                  type="range"
                  min={0}
                  max={100}
                  value={localMuted ? 0 : localVolume}
                  onChange={(e) => onLocalVolumeChange(Number(e.target.value))}
                  aria-label={t('cinema.voice.peerVolume')}
                  className="hidden h-1.5 w-20 cursor-pointer accent-primary sm:block"
                />
              </div>

              {/* Playback Rate */}
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    disabled={!canControlPlayback || !currentItem}
                    aria-label={t('cinema.room.speedLabel')}
                    className="ml-0.5 inline-flex h-8 cursor-pointer items-center rounded-lg px-2 font-mono text-xs font-semibold text-zinc-300 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {room.playbackRate}x
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  side="top"
                  sideOffset={8}
                  className="z-[60] flex w-28 flex-col gap-0.5 rounded-xl p-1"
                >
                  {CINEMA_ALLOWED_PLAYBACK_RATES.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => onRateChange(rate)}
                      className={cn(
                        'flex h-8 w-full cursor-pointer items-center justify-between rounded-lg px-2.5 font-mono text-xs font-medium transition-colors',
                        room.playbackRate === rate
                          ? 'bg-primary/15 font-bold text-primary'
                          : 'text-foreground hover:bg-accent',
                      )}
                    >
                      <span>{rate}x</span>
                    </button>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {/* Right: Sync Indicator + Fullscreen */}
            <div className="ml-auto flex items-center gap-1">
              {currentItem ? (
                <span
                  title={
                    isSyncing
                      ? t('cinema.room.syncStatusSyncing')
                      : t('cinema.room.syncStatusSynced')
                  }
                  className="mr-0.5 inline-flex h-8 items-center gap-1.5 rounded-full bg-white/8 px-2.5 text-[11px] font-medium text-zinc-200"
                >
                  <CheckCircle2
                    className={cn(
                      'size-3.5 shrink-0',
                      isSyncing ? 'animate-pulse text-amber-400' : 'text-emerald-400',
                    )}
                    aria-hidden="true"
                  />
                  <span>
                    {isSyncing
                      ? t('cinema.room.syncStatusSyncing')
                      : t('cinema.room.syncStatusSynced')}
                  </span>
                </span>
              ) : null}

              <button
                type="button"
                onClick={() => void handleToggleFullscreen()}
                aria-label={t('cinema.room.fullscreenAria')}
                title={t('cinema.room.fullscreenAria')}
                className="inline-flex size-8 cursor-pointer items-center justify-center rounded-xl text-zinc-300 transition-colors hover:bg-white/10 hover:text-white sm:size-9"
              >
                <Maximize2 className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
