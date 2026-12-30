'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
  Clapperboard,
  Film,
  Globe,
  Headphones,
  KeyRound,
  Loader2,
  Lock,
  Play,
  Plus,
  Power,
  RefreshCw,
  Users,
  X,
} from 'lucide-react';

import { UserAvatar } from '@/components/profile/user-avatar';
import { ConfirmDialog } from '@/components/social/confirm-dialog';
import { Button } from '@/components/ui/button';
import { buildYoutubeThumbnailUrl, extractYoutubeVideoId } from '@/core/cinema/youtube-url';
import type { CinemaRoomControlMode, CinemaRoomVisibility } from '@/core/db/schema/enums';
import { authFetch } from '@/lib/auth-client';
import { translateApiError } from '@/lib/i18n/error-translator';
import { useI18n } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';
import type { CinemaLobbyRoomDto } from '@/modules/cinema';

export interface CinemaHubViewProps {
  readonly currentUserPublicId: string;
  readonly currentUserDisplayName: string;
}

interface LobbyResponse {
  readonly myActiveRoom: CinemaLobbyRoomDto | null;
  readonly friendRooms: readonly CinemaLobbyRoomDto[];
  readonly serverNowMs: number;
}

const EMPTY_SUBSCRIBE = () => () => undefined;

export function CinemaHubView({ currentUserPublicId, currentUserDisplayName }: CinemaHubViewProps) {
  void currentUserPublicId;
  const router = useRouter();
  const { messages, t } = useI18n();
  const isClient = React.useSyncExternalStore(
    EMPTY_SUBSCRIBE,
    () => true,
    () => false,
  );

  const [myActiveRoom, setMyActiveRoom] = React.useState<CinemaLobbyRoomDto | null>(null);
  const [friendRooms, setFriendRooms] = React.useState<readonly CinemaLobbyRoomDto[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  // Join-by-code bar
  const [inviteCodeInput, setInviteCodeInput] = React.useState('');
  const [joiningByCode, setJoiningByCode] = React.useState(false);
  const [codeError, setCodeError] = React.useState<string | null>(null);

  // Create room modal
  const [createOpen, setCreateOpen] = React.useState(false);
  const [titleInput, setTitleInput] = React.useState('');
  const [youtubeInput, setYoutubeInput] = React.useState('');
  const [visibility, setVisibility] = React.useState<CinemaRoomVisibility>('mutual_friends');
  const [controlMode, setControlMode] = React.useState<CinemaRoomControlMode>('host_only');
  const [creating, setCreating] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);
  const [conflictRoomId, setConflictRoomId] = React.useState<string | null>(null);

  // End own active room confirm
  const [confirmEndOpen, setConfirmEndOpen] = React.useState(false);
  const [endingRoom, setEndingRoom] = React.useState(false);

  const previewVideoId = React.useMemo(() => extractYoutubeVideoId(youtubeInput), [youtubeInput]);

  const loadLobby = React.useCallback(
    async (opts?: { readonly silent?: boolean }) => {
      if (opts?.silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorMessage(null);
      try {
        const res = await authFetch('/api/v1/cinema/rooms', { method: 'GET' });
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => null)) as {
            readonly error?: { readonly code?: string; readonly message?: string };
          } | null;
          setErrorMessage(
            translateApiError(errPayload?.error ?? {}, messages) || messages.cinema.hub.errorLoad,
          );
          return;
        }
        const data = (await res.json()) as LobbyResponse;
        setMyActiveRoom(data.myActiveRoom ?? null);
        setFriendRooms(Array.isArray(data.friendRooms) ? data.friendRooms : []);
      } catch {
        setErrorMessage(messages.cinema.hub.errorLoad);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [messages],
  );

  React.useEffect(() => {
    let active = true;
    async function loadInitialLobby() {
      try {
        const res = await authFetch('/api/v1/cinema/rooms', { method: 'GET' });
        if (!active) {
          return;
        }
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => null)) as {
            readonly error?: { readonly code?: string; readonly message?: string };
          } | null;
          setErrorMessage(
            translateApiError(errPayload?.error ?? {}, messages) || messages.cinema.hub.errorLoad,
          );
          return;
        }
        const data = (await res.json()) as LobbyResponse;
        if (!active) {
          return;
        }
        setMyActiveRoom(data.myActiveRoom ?? null);
        setFriendRooms(Array.isArray(data.friendRooms) ? data.friendRooms : []);
        setErrorMessage(null);
      } catch {
        if (active) {
          setErrorMessage(messages.cinema.hub.errorLoad);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    void loadInitialLobby();
    return () => {
      active = false;
    };
  }, [messages]);

  async function handleJoinByCode(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = inviteCodeInput
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    if (cleaned.length !== 6) {
      setCodeError(messages.cinema.hub.codePlaceholder);
      return;
    }
    setJoiningByCode(true);
    setCodeError(null);
    try {
      const res = await authFetch('/api/v1/cinema/rooms/join-by-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteCode: cleaned }),
      });
      if (!res.ok) {
        const errPayload = (await res.json().catch(() => null)) as {
          readonly error?: { readonly code?: string; readonly message?: string };
        } | null;
        setCodeError(translateApiError(errPayload?.error ?? {}, messages));
        return;
      }
      const data = (await res.json()) as { readonly room: { readonly public_id: string } };
      router.push(`/cinema/${data.room.public_id}`);
    } catch {
      setCodeError(messages.errors.api.INTERNAL_ERROR);
    } finally {
      setJoiningByCode(false);
    }
  }

  async function handleCreateRoom(event: React.FormEvent) {
    event.preventDefault();
    if (creating) {
      return;
    }
    const cleanTitle = titleInput.trim();
    if (!cleanTitle) {
      return;
    }
    setCreating(true);
    setCreateError(null);
    setConflictRoomId(null);

    try {
      const res = await authFetch('/api/v1/cinema/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: cleanTitle,
          visibility,
          controlMode,
          ...(youtubeInput.trim() ? { initialYoutubeUrl: youtubeInput.trim() } : {}),
        }),
      });
      if (!res.ok) {
        const errPayload = (await res.json().catch(() => null)) as {
          readonly error?: { readonly code?: string; readonly message?: string };
          readonly activeRoomPublicId?: string;
        } | null;
        if (errPayload?.activeRoomPublicId) {
          setConflictRoomId(errPayload.activeRoomPublicId);
        }
        setCreateError(translateApiError(errPayload?.error ?? {}, messages));
        return;
      }
      const snapshot = (await res.json()) as { readonly room: { readonly public_id: string } };
      setCreateOpen(false);
      router.push(`/cinema/${snapshot.room.public_id}`);
    } catch {
      setCreateError(messages.errors.api.INTERNAL_ERROR);
    } finally {
      setCreating(false);
    }
  }

  async function handleConfirmEndOwnRoom() {
    if (!myActiveRoom || endingRoom) {
      return;
    }
    setEndingRoom(true);
    try {
      const res = await authFetch(`/api/v1/cinema/rooms/${myActiveRoom.public_id}/end`, {
        method: 'POST',
      });
      if (res.ok) {
        setMyActiveRoom(null);
        setConfirmEndOpen(false);
      }
    } finally {
      setEndingRoom(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      {/* Top Action Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary ring-1 ring-primary/20">
            <Clapperboard className="size-5" aria-hidden="true" />
          </span>
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            {t('cinema.hub.title')}
          </h1>
        </div>

        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:items-center">
          {/* Inline 6-char Join Code Bar (Row 1 on mobile: input + Join; single row with New room on sm+) */}
          <form onSubmit={handleJoinByCode} className="flex w-full items-center gap-2 sm:w-auto">
            <div className="relative min-w-0 flex-1 sm:w-52 sm:flex-none">
              <KeyRound
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id="cinema-invite-code-input"
                name="cinemaInviteCode"
                type="text"
                autoComplete="off"
                inputMode="text"
                autoCapitalize="characters"
                maxLength={6}
                value={inviteCodeInput}
                onChange={(e) => {
                  setCodeError(null);
                  setInviteCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                }}
                placeholder={t('cinema.hub.codePlaceholder')}
                aria-label={t('cinema.hub.codePlaceholder')}
                className="hud-input h-11 w-full rounded-xl border border-input/95 bg-background/95 px-9 text-center font-mono text-sm font-bold tracking-widest text-foreground uppercase placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-muted-foreground/80 focus:border-primary/70 focus:outline-none focus:ring-2 focus:ring-primary/25"
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              disabled={joiningByCode || inviteCodeInput.trim().length < 6}
              className="h-11 shrink-0 rounded-xl px-4 text-sm font-semibold"
            >
              {joiningByCode ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                t('cinema.hub.joinByCode')
              )}
            </Button>
          </form>

          <Button
            type="button"
            onClick={() => {
              const displayName = currentUserDisplayName.trim();
              const defaultName = displayName
                ? t('cinema.createModal.defaultRoomName', { name: displayName }).slice(0, 80)
                : '';
              setTitleInput(defaultName);
              setCreateError(null);
              setConflictRoomId(null);
              setCreateOpen(true);
            }}
            className="h-11 w-full shrink-0 gap-1.5 rounded-xl px-4 text-sm font-semibold shadow-sm sm:w-auto"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>{t('cinema.hub.createRoom')}</span>
          </Button>
        </div>
      </header>

      {codeError ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {codeError}
        </p>
      ) : null}

      {/* Pinned Own Active Room Ticket */}
      {myActiveRoom ? (
        <section
          aria-label={t('cinema.hub.myActiveBadge')}
          className="hud-card relative overflow-hidden rounded-2xl border border-primary/40 bg-card/95 backdrop-blur-xs"
        >
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded-xl bg-zinc-950 ring-1 ring-border/60">
                {myActiveRoom.currentThumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={myActiveRoom.currentThumbnailUrl}
                    alt={myActiveRoom.currentVideoTitle ?? myActiveRoom.title}
                    className="size-full object-cover"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center text-zinc-500">
                    <Film className="size-6" aria-hidden="true" />
                  </div>
                )}
                <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-md bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">
                  <span className="size-1.5 animate-pulse rounded-full bg-white" />
                  {t('cinema.room.liveBadge')}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-primary">
                    {t('cinema.hub.myActiveBadge')}
                  </span>
                  {myActiveRoom.inviteCode ? (
                    <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-semibold tracking-wider text-foreground">
                      {myActiveRoom.inviteCode}
                    </span>
                  ) : null}
                </div>
                <h2 className="mt-0.5 truncate text-base font-bold text-foreground">
                  {myActiveRoom.title}
                </h2>
                <div className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Users className="size-3.5" aria-hidden="true" />
                    {t('cinema.hub.viewersCount', {
                      count: myActiveRoom.activeMemberCount,
                      max: myActiveRoom.maxParticipants,
                    })}
                  </span>
                  {myActiveRoom.currentVideoTitle ? (
                    <span className="truncate">{myActiveRoom.currentVideoTitle}</span>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmEndOpen(true)}
                className="h-10 gap-1.5 rounded-xl border-destructive/35 text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <Power className="size-4" aria-hidden="true" />
                <span>{t('cinema.hub.endRoom')}</span>
              </Button>
              <Button
                type="button"
                onClick={() => router.push(`/cinema/${myActiveRoom.public_id}`)}
                className="h-10 gap-1.5 rounded-xl px-4 font-semibold"
              >
                <Play className="size-4 fill-current" aria-hidden="true" />
                <span>{t('cinema.hub.rejoinRoom')}</span>
              </Button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Friends Active Rooms Section */}
      <section className="flex flex-col gap-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-foreground">
            {t('cinema.hub.friendsHeading')}
          </h2>
          <button
            type="button"
            onClick={() => void loadLobby({ silent: true })}
            disabled={refreshing || loading}
            aria-label="Refresh"
            className="inline-flex size-9 cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-[color,background-color,transform] duration-150 hover:bg-accent hover:text-foreground active:scale-95 disabled:opacity-50"
          >
            <RefreshCw className={cn('size-4', refreshing && 'animate-spin')} aria-hidden="true" />
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="overflow-hidden rounded-2xl border border-border/70 bg-card"
              >
                <div className="aspect-video animate-pulse bg-muted" />
                <div className="space-y-2 p-3.5">
                  <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
                </div>
              </div>
            ))}
          </div>
        ) : errorMessage ? (
          <div
            role="alert"
            className="rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-6 text-center text-sm text-destructive"
          >
            {errorMessage}
          </div>
        ) : friendRooms.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/60 px-6 py-12 text-center">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
              <Film className="size-6" aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-semibold text-foreground">
              {t('cinema.hub.friendsEmpty')}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{t('cinema.hub.soloHint')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {friendRooms.map((room) => (
              <button
                key={room.public_id}
                type="button"
                onClick={() => router.push(`/cinema/${room.public_id}`)}
                className="hud-card-interactive group cursor-pointer overflow-hidden rounded-2xl border border-border/90 bg-card/95 text-left backdrop-blur-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {/* 16:9 Screening Poster */}
                <div className="relative aspect-video w-full overflow-hidden bg-zinc-950">
                  {room.currentThumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={room.currentThumbnailUrl}
                      alt={room.currentVideoTitle ?? room.title}
                      className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center bg-gradient-to-br from-zinc-900 to-zinc-950 text-zinc-600">
                      <Film className="size-9" aria-hidden="true" />
                    </div>
                  )}

                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />

                  {/* Top Badges */}
                  <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-md bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground shadow-xs">
                      <span className="size-1.5 animate-pulse rounded-full bg-white" />
                      {t('cinema.room.liveBadge')}
                    </span>
                    {room.voiceActiveCount > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-xs">
                        <Headphones className="size-3 text-emerald-400" aria-hidden="true" />
                        {room.voiceActiveCount}
                      </span>
                    ) : null}
                  </div>

                  {/* Viewer Count + Avatar Stack */}
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-end justify-between gap-2">
                    <div className="flex -space-x-2">
                      {room.activeMemberAvatars.slice(0, 4).map((member) => (
                        <div key={member.public_id} className="rounded-full ring-2 ring-zinc-950">
                          <UserAvatar
                            fullName={member.fullName}
                            avatarUrl={member.avatarUrl}
                            size="xs"
                          />
                        </div>
                      ))}
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-black/65 px-2 py-0.5 text-xs font-semibold tabular-nums text-white backdrop-blur-xs">
                      <Users className="size-3" aria-hidden="true" />
                      {t('cinema.hub.viewersCount', {
                        count: room.activeMemberCount,
                        max: room.maxParticipants,
                      })}
                    </span>
                  </div>
                </div>

                {/* Compact Poster Footer */}
                <div className="flex items-center gap-2.5 p-3">
                  <UserAvatar
                    fullName={room.owner.fullName}
                    avatarUrl={room.owner.avatarUrl}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold text-foreground">{room.title}</h3>
                    <p className="truncate text-xs text-muted-foreground">
                      {room.currentVideoTitle || room.owner.fullName}
                    </p>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Create Room Modal */}
      {isClient && createOpen
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="cinema-create-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs animate-in fade-in-0 duration-150"
              onClick={(event) => {
                if (event.target === event.currentTarget && !creating) {
                  setCreateOpen(false);
                }
              }}
            >
              <div className="hud-popover w-full max-w-md overflow-hidden rounded-2xl border border-border/90 bg-popover/95 text-popover-foreground backdrop-blur-xl animate-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between border-b border-border/80 px-5 py-3.5">
                  <h2 id="cinema-create-title" className="text-base font-semibold text-foreground">
                    {t('cinema.createModal.title')}
                  </h2>
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => setCreateOpen(false)}
                    aria-label={t('cinema.createModal.cancel')}
                    className="inline-flex size-9 cursor-pointer items-center justify-center rounded-xl text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>

                <form onSubmit={handleCreateRoom} className="flex flex-col gap-4 p-5">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="cinema-room-name"
                      className="text-xs font-semibold text-foreground"
                    >
                      {t('cinema.createModal.roomNameLabel')}
                    </label>
                    <input
                      id="cinema-room-name"
                      name="cinemaRoomName"
                      type="text"
                      autoComplete="off"
                      required
                      maxLength={80}
                      autoFocus
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                      placeholder={t('cinema.createModal.roomNamePlaceholder')}
                      className="h-11 rounded-xl border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="cinema-room-youtube"
                      className="text-xs font-semibold text-foreground"
                    >
                      {t('cinema.createModal.youtubeLabel')}
                    </label>
                    <input
                      id="cinema-room-youtube"
                      name="cinemaRoomYoutube"
                      type="text"
                      autoComplete="off"
                      value={youtubeInput}
                      onChange={(e) => setYoutubeInput(e.target.value)}
                      placeholder={t('cinema.createModal.youtubePlaceholder')}
                      className="h-11 rounded-xl border border-input bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
                    />
                    {previewVideoId ? (
                      <div className="mt-1 flex items-center gap-2.5 overflow-hidden rounded-xl border border-border/70 bg-muted/40 p-1.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={buildYoutubeThumbnailUrl(previewVideoId)}
                          alt="YouTube preview"
                          className="h-11 w-20 shrink-0 rounded-lg object-cover"
                        />
                        <span className="truncate font-mono text-xs text-muted-foreground">
                          youtu.be/{previewVideoId}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  {/* Visibility Pill Selector */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-foreground">
                      {t('cinema.createModal.visibilityLabel')}
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setVisibility('mutual_friends')}
                        className={cn(
                          'flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors',
                          visibility === 'mutual_friends'
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground',
                        )}
                      >
                        <Globe className="size-4" aria-hidden="true" />
                        <span>{t('cinema.createModal.visibilityFriends')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setVisibility('invite_only')}
                        className={cn(
                          'flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors',
                          visibility === 'invite_only'
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground',
                        )}
                      >
                        <Lock className="size-4" aria-hidden="true" />
                        <span>{t('cinema.createModal.visibilityInviteOnly')}</span>
                      </button>
                    </div>
                  </div>

                  {/* Control Mode Pill Selector */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-foreground">
                      {t('cinema.createModal.controlLabel')}
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setControlMode('host_only')}
                        className={cn(
                          'h-10 cursor-pointer rounded-xl border text-xs font-semibold transition-colors',
                          controlMode === 'host_only'
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {t('cinema.createModal.controlHostOnly')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setControlMode('collaborative')}
                        className={cn(
                          'h-10 cursor-pointer rounded-xl border text-xs font-semibold transition-colors',
                          controlMode === 'collaborative'
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {t('cinema.createModal.controlCollaborative')}
                      </button>
                    </div>
                  </div>

                  {createError ? (
                    <div
                      role="alert"
                      className="flex flex-col gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive"
                    >
                      <span>{createError}</span>
                      {conflictRoomId ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setCreateOpen(false);
                            router.push(`/cinema/${conflictRoomId}`);
                          }}
                          className="h-8 self-start rounded-lg text-xs"
                        >
                          {t('cinema.createModal.openExisting')}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="mt-1 flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={creating}
                      onClick={() => setCreateOpen(false)}
                      className="h-10 rounded-xl"
                    >
                      {t('cinema.createModal.cancel')}
                    </Button>
                    <Button
                      type="submit"
                      disabled={creating || !titleInput.trim()}
                      className="h-10 gap-1.5 rounded-xl px-5 font-semibold"
                    >
                      {creating ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Play className="size-4 fill-current" aria-hidden="true" />
                      )}
                      <span>
                        {creating
                          ? t('cinema.createModal.creating')
                          : t('cinema.createModal.submit')}
                      </span>
                    </Button>
                  </div>
                </form>
              </div>
            </div>,
            document.body,
          )
        : null}

      <ConfirmDialog
        open={confirmEndOpen}
        title={t('cinema.room.endRoomConfirmTitle')}
        description={t('cinema.room.endRoomConfirmDesc')}
        confirmLabel={t('cinema.room.endRoomConfirmAction')}
        cancelLabel={t('cinema.createModal.cancel')}
        destructive
        loading={endingRoom}
        onConfirm={() => void handleConfirmEndOwnRoom()}
        onClose={() => setConfirmEndOpen(false)}
      />
    </div>
  );
}
