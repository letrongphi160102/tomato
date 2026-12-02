'use client';

import * as React from 'react';
import Link from 'next/link';
import { Check, Loader2, Map as MapIcon, Sparkles, Star, Trophy, X } from 'lucide-react';

import { UserAvatar } from '@/components/profile/user-avatar';
import { Button } from '@/components/ui/button';
import { BIOME_MANIFESTS, SKIN_MANIFESTS } from '@/lib/flappy-orbs/biomes';
import {
  FLAPPY_ORBS_MAPS,
  FLAPPY_ORBS_SKINS,
  type FlappyOrbsMapId,
  type FlappyOrbsSkinId,
} from '@/lib/flappy-orbs/catalog';
import { getMapPreviewDataUrl } from '@/lib/flappy-orbs/render/map-preview';
import { useI18n } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';
import type { FlappyOrbsLeaderboardResult } from '@/modules/games';

interface SheetFrameProps {
  readonly open: boolean;
  readonly title: string;
  readonly subtitle: string;
  readonly icon: React.ReactNode;
  readonly onClose: () => void;
  readonly children: React.ReactNode;
}

function FlappyOrbsSheetFrame({ open, title, subtitle, icon, onClose, children }: SheetFrameProps) {
  const { t } = useI18n();

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 p-3 backdrop-blur-xs sm:items-center sm:p-5"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="flex max-h-[84dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border/80 bg-card text-card-foreground shadow-2xl"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-3 border-b border-border/70 px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              {icon}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-foreground sm:text-lg">{title}</h2>
              <p className="text-xs text-muted-foreground">{subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.actions.closeDialog')}
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">{children}</div>
      </div>
    </div>
  );
}

export interface FlappyOrbsMapSheetProps {
  readonly open: boolean;
  readonly selectedMapId: FlappyOrbsMapId;
  readonly onSelect: (mapId: FlappyOrbsMapId) => void;
  readonly onClose: () => void;
}

export function FlappyOrbsMapSheet({
  open,
  selectedMapId,
  onSelect,
  onClose,
}: FlappyOrbsMapSheetProps) {
  const { messages, t } = useI18n();
  const [previews, setPreviews] = React.useState<Partial<Record<FlappyOrbsMapId, string>>>({});

  React.useEffect(() => {
    if (!open) {
      return;
    }
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const next: Partial<Record<FlappyOrbsMapId, string>> = {};
      for (const mapId of FLAPPY_ORBS_MAPS) {
        const url = getMapPreviewDataUrl(mapId);
        if (url) {
          next[mapId] = url;
        }
      }
      if (!cancelled) {
        setPreviews(next);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  return (
    <FlappyOrbsSheetFrame
      open={open}
      title={t('games.flappyOrbs.mapSheetTitle')}
      subtitle={t('games.flappyOrbs.mapSheetSubtitle')}
      icon={<MapIcon className="size-5" aria-hidden="true" />}
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {FLAPPY_ORBS_MAPS.map((mapId) => {
          const biome = BIOME_MANIFESTS[mapId];
          const isSelected = mapId === selectedMapId;
          const label = messages.games.flappyOrbs.maps[mapId];
          const previewUrl = previews[mapId];

          return (
            <button
              key={mapId}
              type="button"
              onClick={() => {
                onSelect(mapId);
                onClose();
              }}
              aria-pressed={isSelected}
              className={cn(
                'group relative flex flex-col overflow-hidden rounded-xl border text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isSelected
                  ? 'border-primary ring-2 ring-primary/30'
                  : 'border-border/70 hover:border-primary/50',
              )}
            >
              <div
                className="relative h-24 w-full overflow-hidden"
                style={{ background: biome.previewGradient }}
              >
                {previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewUrl}
                    alt=""
                    aria-hidden="true"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : null}
                {isSelected ? (
                  <span className="absolute top-2 right-2 inline-flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
                    <Check className="size-3.5" aria-hidden="true" />
                  </span>
                ) : null}
              </div>
              <div className="flex items-center justify-between gap-2 bg-card px-3 py-2.5">
                <span className="truncate text-xs font-semibold text-foreground sm:text-sm">
                  {label}
                </span>
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: biome.accentHex }}
                  aria-hidden="true"
                />
              </div>
            </button>
          );
        })}
      </div>
    </FlappyOrbsSheetFrame>
  );
}

export interface FlappyOrbsSkinSheetProps {
  readonly open: boolean;
  readonly selectedSkinId: FlappyOrbsSkinId;
  readonly onSelect: (skinId: FlappyOrbsSkinId) => void;
  readonly onClose: () => void;
}

export function FlappyOrbsSkinSheet({
  open,
  selectedSkinId,
  onSelect,
  onClose,
}: FlappyOrbsSkinSheetProps) {
  const { messages, t } = useI18n();

  return (
    <FlappyOrbsSheetFrame
      open={open}
      title={t('games.flappyOrbs.skinSheetTitle')}
      subtitle={t('games.flappyOrbs.skinSheetSubtitle')}
      icon={<Sparkles className="size-5" aria-hidden="true" />}
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
        {FLAPPY_ORBS_SKINS.map((skinId) => {
          const skin = SKIN_MANIFESTS[skinId];
          const isSelected = skinId === selectedSkinId;
          const label = messages.games.flappyOrbs.skins[skinId];

          return (
            <button
              key={skinId}
              type="button"
              onClick={() => {
                onSelect(skinId);
                onClose();
              }}
              aria-pressed={isSelected}
              className={cn(
                'relative flex flex-col items-center gap-2.5 rounded-xl border p-3.5 text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isSelected
                  ? 'border-primary bg-primary/5 ring-2 ring-primary/30'
                  : 'border-border/70 bg-muted/20 hover:border-primary/50 hover:bg-muted/40',
              )}
            >
              {isSelected ? (
                <span className="absolute top-2 right-2 inline-flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs">
                  <Check className="size-3" aria-hidden="true" />
                </span>
              ) : null}

              <span
                className="size-12 rounded-full shadow-md ring-2 ring-white/40 transition-transform duration-200 group-hover:scale-105"
                style={{
                  background: skin.swatchGradient,
                  boxShadow: `0 0 18px ${skin.ringHex}66`,
                }}
                aria-hidden="true"
              />

              <span className="line-clamp-2 text-xs font-semibold text-foreground">{label}</span>
            </button>
          );
        })}
      </div>
    </FlappyOrbsSheetFrame>
  );
}

export interface FlappyOrbsLeaderboardSheetProps {
  readonly open: boolean;
  readonly loading: boolean;
  readonly error: string | null;
  readonly leaderboard: FlappyOrbsLeaderboardResult | null;
  readonly onRetry: () => void;
  readonly onClose: () => void;
}

export function FlappyOrbsLeaderboardSheet({
  open,
  loading,
  error,
  leaderboard,
  onRetry,
  onClose,
}: FlappyOrbsLeaderboardSheetProps) {
  const { messages, t, tCount } = useI18n();

  return (
    <FlappyOrbsSheetFrame
      open={open}
      title={t('games.flappyOrbs.leaderboardSheetTitle')}
      subtitle={t('games.flappyOrbs.leaderboardSheetSubtitle')}
      icon={<Trophy className="size-5 text-amber-500" aria-hidden="true" />}
      onClose={onClose}
    >
      {leaderboard && leaderboard.myRank !== null && leaderboard.myBestScore !== null ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3.5 py-2.5 text-xs sm:text-sm">
          <span className="font-medium text-foreground">
            {t('games.flappyOrbs.myRankBanner')}{' '}
            <strong className="text-primary">#{leaderboard.myRank}</strong>
          </span>
          <span className="font-mono font-semibold tabular-nums text-foreground">
            {tCount(
              'games.flappyOrbs.scorePointsOne',
              'games.flappyOrbs.scorePointsOther',
              leaderboard.myBestScore,
            )}
          </span>
        </div>
      ) : null}

      {loading && !leaderboard ? (
        <div
          role="status"
          className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground"
        >
          <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
          <span>{t('games.flappyOrbs.leaderboardLoading')}</span>
        </div>
      ) : error && !leaderboard ? (
        <div role="alert" className="py-10 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <Button type="button" variant="outline" size="sm" onClick={onRetry} className="mt-3">
            {t('common.actions.retry')}
          </Button>
        </div>
      ) : !leaderboard || leaderboard.items.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-sm font-medium text-muted-foreground">
            {t('games.flappyOrbs.leaderboardEmpty')}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border/60">
          {leaderboard.items.map((entry) => {
            const rankBadgeClass =
              entry.rank === 1
                ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:ring-amber-500/40'
                : entry.rank === 2
                  ? 'bg-slate-200 text-slate-800 ring-1 ring-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-600'
                  : entry.rank === 3
                    ? 'bg-orange-100 text-orange-800 ring-1 ring-orange-300 dark:bg-orange-950/70 dark:text-orange-300 dark:ring-orange-500/40'
                    : 'bg-muted text-muted-foreground';

            const mapLabel = messages.games.flappyOrbs.maps[entry.bestMapId];
            const skinLabel = messages.games.flappyOrbs.skins[entry.bestSkinId];

            return (
              <div
                key={entry.user.public_id}
                className={cn(
                  'flex items-center justify-between gap-3 rounded-xl px-2 py-3 transition-colors',
                  entry.user.isCurrentUser ? 'bg-primary/5' : 'hover:bg-muted/40',
                )}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={cn(
                      'inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-bold tabular-nums',
                      rankBadgeClass,
                    )}
                  >
                    #{entry.rank}
                  </span>

                  <Link
                    href={`/u/${encodeURIComponent(entry.user.handle)}`}
                    className="group flex min-w-0 items-center gap-2.5"
                  >
                    <UserAvatar
                      fullName={entry.user.fullName}
                      avatarUrl={entry.user.avatarUrl}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-foreground group-hover:underline">
                          {entry.user.fullName}
                        </span>
                        {entry.user.isCurrentUser ? (
                          <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                            {t('common.you')}
                          </span>
                        ) : null}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        @{entry.user.handle} · {mapLabel} · {skinLabel}
                      </p>
                    </div>
                  </Link>
                </div>

                <div className="shrink-0 text-right">
                  <p className="font-mono text-sm font-bold tabular-nums text-foreground sm:text-base">
                    {tCount(
                      'games.flappyOrbs.scorePointsOne',
                      'games.flappyOrbs.scorePointsOther',
                      entry.bestScore,
                    )}
                  </p>
                  {entry.bestStars > 0 ? (
                    <p className="flex items-center justify-end gap-1 text-[11px] text-amber-500">
                      <Star className="size-3 fill-current" aria-hidden="true" />
                      <span>{entry.bestStars}</span>
                    </p>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </FlappyOrbsSheetFrame>
  );
}
