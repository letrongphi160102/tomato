'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ArrowLeft,
  Ban,
  Camera,
  Grid3X3,
  Loader2,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Share2,
  Shield,
  UserCheck,
  UserPlus,
  UserX,
} from 'lucide-react';

import { useCall } from '@/components/calls/call-context';
import { UserAvatar } from '@/components/profile/user-avatar';
import { useRealtimePresence } from '@/components/realtime/realtime-presence-context';
import { ConfirmDialog } from '@/components/social/confirm-dialog';
import type { FollowListType } from '@/components/social/follow-list-modal';

const ShareProfileModal = dynamic(
  () => import('@/components/profile/share-profile-modal').then((m) => m.ShareProfileModal),
  { ssr: false },
);

const FollowListModal = dynamic(
  () => import('@/components/social/follow-list-modal').then((m) => m.FollowListModal),
  { ssr: false },
);

const FollowRequestsModal = dynamic(
  () => import('@/components/social/follow-requests-modal').then((m) => m.FollowRequestsModal),
  { ssr: false },
);
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { authFetch } from '@/lib/auth-client';
import { translateApiError } from '@/lib/i18n/error-translator';
import { formatLocalizedNumber, formatLocalizedPresenceStatus } from '@/lib/i18n/formatters';
import { useI18n } from '@/lib/i18n/locale-context';
import type { PresenceStatusDto } from '@/modules/presence/presence.service';
import type { UserProfileDto } from '@/modules/profile';
import type { SocialFollowStatus } from '@/modules/social/social.policy';

export interface ProfileViewProps {
  readonly initialProfile: UserProfileDto;
  readonly initialPendingRequestsCount?: number;
}

export function ProfileView({ initialProfile, initialPendingRequestsCount = 0 }: ProfileViewProps) {
  const { locale, messages, t } = useI18n();
  const realtime = useRealtimePresence();
  const call = useCall();
  const [profile, setProfile] = React.useState<UserProfileDto>(initialProfile);
  const [presence, setPresence] = React.useState<PresenceStatusDto | null>(null);
  const [pendingRequestsCount, setPendingRequestsCount] = React.useState<number>(
    initialPendingRequestsCount,
  );
  const [followLoading, setFollowLoading] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [shareModalOpen, setShareModalOpen] = React.useState(false);
  const [confirmUnfollowOpen, setConfirmUnfollowOpen] = React.useState(false);
  const [confirmBlockOpen, setConfirmBlockOpen] = React.useState(false);
  const [blocking, setBlocking] = React.useState(false);
  const [blockError, setBlockError] = React.useState<string | null>(null);
  const [blockedLocally, setBlockedLocally] = React.useState(false);
  const [activeListModal, setActiveListModal] = React.useState<FollowListType | null>(null);
  const [requestsModalOpen, setRequestsModalOpen] = React.useState(false);

  const isMutualFollow =
    !profile.isOwnProfile && profile.followStatus === 'following' && profile.followedBy;
  const viewerActiveStatusEnabled = realtime?.activeStatusEnabled ?? true;
  const canDisplayPresence = isMutualFollow && viewerActiveStatusEnabled && !blockedLocally;
  const effectivePresence = canDisplayPresence ? presence : null;
  const presenceLabel = effectivePresence
    ? formatLocalizedPresenceStatus(effectivePresence, messages)
    : null;

  React.useEffect(() => {
    if (blockedLocally) {
      document.title = t('profile.unavailableTitle');
    }
  }, [blockedLocally, t]);

  React.useEffect(() => {
    if (!canDisplayPresence) {
      return;
    }

    const controller = new AbortController();

    void authFetch('/api/v1/presence/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userPublicIds: [profile.public_id] }),
      signal: controller.signal,
    })
      .then(async (response) => {
        if (controller.signal.aborted || !response.ok) {
          return;
        }
        const data = (await response.json()) as {
          readonly presences?: Record<string, PresenceStatusDto | null>;
        };
        const status = data.presences?.[profile.public_id.toLowerCase()] ?? null;
        setPresence(status);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPresence(null);
        }
      });

    return () => controller.abort();
  }, [canDisplayPresence, profile.public_id]);

  async function executeFollowMutation(method: 'POST' | 'DELETE') {
    if (followLoading) {
      return;
    }
    const previous = profile;
    const optimisticStatus: SocialFollowStatus =
      method === 'DELETE' ? 'none' : profile.isPrivate ? 'requested' : 'following';

    const followersDelta =
      method === 'POST' && !profile.isPrivate && profile.followStatus !== 'following'
        ? 1
        : method === 'DELETE' && profile.followStatus === 'following'
          ? -1
          : 0;

    setFollowLoading(true);
    setActionError(null);
    setProfile((prev) => ({
      ...prev,
      followStatus: optimisticStatus,
      followersCount: Math.max(0, prev.followersCount + followersDelta),
      canViewConnections: prev.isOwnProfile || !prev.isPrivate || optimisticStatus === 'following',
    }));

    try {
      const response = await authFetch(
        `/api/v1/social/follow/${encodeURIComponent(profile.public_id)}`,
        { method },
      );

      if (!response.ok) {
        if (response.status === 404) {
          setBlockedLocally(true);
          return;
        }
        const body = (await response.json().catch(() => null)) as {
          readonly error?: { readonly code?: string; readonly message?: string };
        } | null;
        throw new Error(
          translateApiError(
            {
              code: body?.error?.code,
              message: body?.error?.message,
              fallbackKey: 'profile.errorFollowUpdate',
            },
            messages,
          ),
        );
      }

      const data = (await response.json()) as {
        readonly followStatus: SocialFollowStatus;
        readonly followersCount: number;
      };

      setProfile((prev) => ({
        ...prev,
        followStatus: data.followStatus,
        followersCount: data.followersCount,
        canViewConnections:
          prev.isOwnProfile || !prev.isPrivate || data.followStatus === 'following',
      }));
      setConfirmUnfollowOpen(false);
    } catch (error) {
      setProfile(previous);
      setActionError(
        error instanceof Error && error.message ? error.message : t('profile.errorFollowUpdate'),
      );
    } finally {
      setFollowLoading(false);
    }
  }

  function handlePrimaryFollowClick() {
    if (profile.followStatus === 'none') {
      void executeFollowMutation('POST');
      return;
    }
    if (profile.followStatus === 'requested') {
      void executeFollowMutation('DELETE');
      return;
    }
    // Currently following a private account -> prompt for confirmation to prevent accidental unfollows.
    if (profile.isPrivate) {
      setConfirmUnfollowOpen(true);
      return;
    }
    void executeFollowMutation('DELETE');
  }

  async function handleConfirmBlock() {
    if (blocking) {
      return;
    }
    setBlocking(true);
    setBlockError(null);

    try {
      const response = await authFetch(
        `/api/v1/social/blocks/${encodeURIComponent(profile.public_id)}`,
        { method: 'POST' },
      );

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          readonly error?: { readonly code?: string; readonly message?: string };
        } | null;
        setBlockError(
          translateApiError(
            {
              code: body?.error?.code,
              message: body?.error?.message,
              fallbackKey: 'profile.errorBlockUser',
            },
            messages,
          ),
        );
        return;
      }

      if (
        call?.activeCall?.peer.public_id === profile.public_id ||
        call?.incomingCall?.caller.public_id === profile.public_id
      ) {
        void call.endActiveCall();
      }
      setConfirmBlockOpen(false);
      setBlockedLocally(true);
    } catch {
      setBlockError(t('profile.errorNetwork'));
    } finally {
      setBlocking(false);
    }
  }

  if (blockedLocally) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <div className="hud-card rounded-2xl border border-border/90 bg-card/95 px-6 py-12 text-center backdrop-blur-xs">
          <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <UserX className="size-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-lg font-semibold text-foreground">
            {t('profile.unavailableHeading')}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {t('profile.unavailableDescription')}
          </p>
          <Button asChild size="sm" className="mt-6">
            <Link href="/">
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>{t('common.actions.backHome')}</span>
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const followButtonLabel =
    profile.followStatus === 'following'
      ? t('profile.following')
      : profile.followStatus === 'requested'
        ? t('profile.requested')
        : profile.followedBy
          ? t('profile.followBack')
          : t('profile.follow');

  return (
    <>
      <div className="mx-auto max-w-4xl space-y-8">
        <section
          aria-label={t('profile.sectionAria')}
          className="hud-card rounded-2xl border border-border/90 bg-card/95 p-5 backdrop-blur-xs sm:rounded-3xl sm:p-8"
        >
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start sm:gap-10">
            <div className="relative shrink-0">
              <UserAvatar
                fullName={profile.fullName}
                avatarUrl={profile.avatarUrl}
                size="2xl"
                className="ring-2 ring-border/80"
              />
              {effectivePresence?.isOnline ? (
                <span
                  aria-hidden="true"
                  className="absolute bottom-1.5 right-1.5 size-4 rounded-full bg-emerald-500 ring-2 ring-background"
                />
              ) : null}
            </div>

            <div className="flex min-w-0 flex-1 flex-col items-center text-center sm:items-start sm:text-left">
              <div className="flex flex-wrap items-center justify-center gap-2.5 sm:justify-start">
                <h1 className="truncate font-mono text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  @{profile.handle}
                </h1>

                {profile.isPrivate ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                    <Lock className="size-3" aria-hidden="true" />
                    {t('profile.privateBadge')}
                  </span>
                ) : null}

                {profile.isOwnProfile ? (
                  <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                    <Button asChild variant="outline" size="sm" className="h-9 rounded-xl px-3.5">
                      <Link href="/profile/edit">
                        <Pencil className="size-3.5" aria-hidden="true" />
                        <span>{t('profile.editProfile')}</span>
                      </Link>
                    </Button>
                    <Button asChild variant="outline" size="sm" className="h-9 rounded-xl px-3.5">
                      <Link href="/settings/privacy">
                        <Shield className="size-3.5" aria-hidden="true" />
                        <span>{t('profile.privacy')}</span>
                      </Link>
                    </Button>
                    {pendingRequestsCount > 0 ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setRequestsModalOpen(true)}
                        className="h-9 rounded-xl px-3.5"
                      >
                        <UserPlus className="size-3.5" aria-hidden="true" />
                        <span>{t('profile.followRequests')}</span>
                        <span className="ml-0.5 inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold tabular-nums text-primary-foreground">
                          {pendingRequestsCount}
                        </span>
                      </Button>
                    ) : null}

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t('common.actions.moreOptions')}
                          className="size-9 rounded-xl"
                        >
                          <MoreHorizontal className="size-4" aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuItem onSelect={() => setShareModalOpen(true)}>
                          <Share2 className="size-4" aria-hidden="true" />
                          <span>{t('profile.shareAccount')}</span>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                    <Button
                      type="button"
                      variant={profile.followStatus === 'none' ? 'default' : 'outline'}
                      size="sm"
                      disabled={followLoading}
                      onClick={handlePrimaryFollowClick}
                      className="h-9 min-w-[116px] rounded-xl px-4"
                    >
                      {followLoading ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : profile.followStatus === 'following' ? (
                        <>
                          <UserCheck className="size-3.5" aria-hidden="true" />
                          <span>{followButtonLabel}</span>
                        </>
                      ) : (
                        <span>{followButtonLabel}</span>
                      )}
                    </Button>

                    <Button asChild variant="outline" size="sm" className="h-9 rounded-xl px-3.5">
                      <Link
                        href={`/messages?to=${encodeURIComponent(profile.public_id)}&handle=${encodeURIComponent(profile.handle)}`}
                      >
                        <MessageCircle className="size-3.5" aria-hidden="true" />
                        <span>{t('profile.messageButton')}</span>
                      </Link>
                    </Button>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t('common.actions.moreOptions')}
                          className="size-9 rounded-xl"
                        >
                          <MoreHorizontal className="size-4" aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        <DropdownMenuItem onSelect={() => setShareModalOpen(true)}>
                          <Share2 className="size-4" aria-hidden="true" />
                          <span>{t('profile.shareAccount')}</span>
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="font-medium text-destructive focus:bg-destructive/10 focus:text-destructive"
                          onSelect={() => {
                            setBlockError(null);
                            setConfirmBlockOpen(true);
                          }}
                        >
                          <Ban className="size-4" aria-hidden="true" />
                          <span>{t('common.actions.block')}</span>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                )}
              </div>

              {actionError ? (
                <p role="alert" className="mt-2 text-xs font-medium text-destructive">
                  {actionError}
                </p>
              ) : null}

              <dl className="mt-4 flex items-center gap-6 text-sm sm:gap-8">
                {profile.canViewConnections ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveListModal('followers')}
                      className="group flex items-baseline gap-1.5 rounded-lg px-2 py-1 transition-[color,background-color,transform] duration-150 hover:bg-accent/70 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <dt className="order-2 text-muted-foreground group-hover:text-foreground">
                        {t('profile.followers')}
                      </dt>
                      <dd className="order-1 font-mono text-base font-semibold tabular-nums text-foreground">
                        {formatLocalizedNumber(profile.followersCount, locale)}
                      </dd>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveListModal('following')}
                      className="group flex items-baseline gap-1.5 rounded-lg px-2 py-1 transition-[color,background-color,transform] duration-150 hover:bg-accent/70 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <dt className="order-2 text-muted-foreground group-hover:text-foreground">
                        {t('profile.following')}
                      </dt>
                      <dd className="order-1 font-mono text-base font-semibold tabular-nums text-foreground">
                        {formatLocalizedNumber(profile.followingCount, locale)}
                      </dd>
                    </button>
                  </>
                ) : (
                  <>
                    <div className="flex items-baseline gap-1.5">
                      <dt className="order-2 text-muted-foreground">{t('profile.followers')}</dt>
                      <dd className="order-1 font-mono text-base font-semibold tabular-nums text-foreground">
                        {formatLocalizedNumber(profile.followersCount, locale)}
                      </dd>
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <dt className="order-2 text-muted-foreground">{t('profile.following')}</dt>
                      <dd className="order-1 font-mono text-base font-semibold tabular-nums text-foreground">
                        {formatLocalizedNumber(profile.followingCount, locale)}
                      </dd>
                    </div>
                  </>
                )}
              </dl>

              <div className="mt-4 max-w-xl space-y-1.5">
                <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                  <p className="text-sm font-semibold text-foreground sm:text-base">
                    {profile.fullName}
                  </p>
                  {effectivePresence && presenceLabel ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                      {effectivePresence.isOnline ? (
                        <span aria-hidden="true" className="size-2 rounded-full bg-emerald-500" />
                      ) : null}
                      <span>{presenceLabel}</span>
                    </span>
                  ) : null}
                </div>
                {profile.bio ? (
                  <p className="whitespace-pre-line break-words text-sm leading-relaxed text-foreground/90">
                    {profile.bio}
                  </p>
                ) : profile.isOwnProfile ? (
                  <p className="text-sm text-muted-foreground">{t('profile.emptyOwnBio')}</p>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        {profile.isPrivate && !profile.canViewConnections ? (
          <section aria-label={t('profile.privateAccountAria')}>
            <div className="hud-card rounded-2xl border border-border/90 bg-card/95 px-6 py-14 text-center backdrop-blur-xs sm:rounded-3xl">
              <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-muted text-foreground ring-1 ring-border/70">
                <Lock className="size-6" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-foreground">
                {t('profile.privateAccountTitle')}
              </h2>
              <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
                {t('profile.privateAccountDescription')}
              </p>
            </div>
          </section>
        ) : (
          <section aria-label={t('profile.postsSectionAria')} className="space-y-4">
            <div className="flex items-center justify-center border-t border-border/75">
              <div className="-mt-px inline-flex items-center gap-2 border-t-2 border-primary px-3 pt-3 text-xs font-semibold text-foreground">
                <Grid3X3 className="size-3.5 text-primary" aria-hidden="true" />
                <span>{t('profile.postsTab')}</span>
              </div>
            </div>

            <div className="hud-card rounded-2xl border border-dashed border-border/90 bg-card/85 px-6 py-14 text-center backdrop-blur-xs sm:rounded-3xl">
              <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-muted/75 text-muted-foreground ring-1 ring-border/60">
                <Camera className="size-6" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-foreground">
                {t('profile.postsEmptyTitle')}
              </h2>
              <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
                {profile.isOwnProfile ? t('profile.postsEmptyOwn') : t('profile.postsEmptyOther')}
              </p>
            </div>
          </section>
        )}
      </div>

      <FollowListModal
        open={activeListModal !== null}
        listType={activeListModal ?? 'followers'}
        targetPublicId={profile.public_id}
        isOwnProfile={profile.isOwnProfile}
        onClose={() => setActiveListModal(null)}
        onFollowerRemoved={(nextFollowersCount) => {
          setProfile((prev) => ({ ...prev, followersCount: nextFollowersCount }));
        }}
        onOwnFollowingCountChanged={(nextFollowingCount) => {
          setProfile((prev) => ({ ...prev, followingCount: nextFollowingCount }));
        }}
      />

      {profile.isOwnProfile ? (
        <FollowRequestsModal
          open={requestsModalOpen}
          onClose={() => setRequestsModalOpen(false)}
          onAccepted={(nextFollowersCount) => {
            setPendingRequestsCount((prev) => Math.max(0, prev - 1));
            if (typeof nextFollowersCount === 'number') {
              setProfile((prev) => ({ ...prev, followersCount: nextFollowersCount }));
            }
          }}
          onDeclined={() => {
            setPendingRequestsCount((prev) => Math.max(0, prev - 1));
          }}
        />
      ) : null}

      <ConfirmDialog
        open={confirmUnfollowOpen}
        title={t('profile.confirmUnfollow.title', { handle: profile.handle })}
        description={t('profile.confirmUnfollow.description')}
        confirmLabel={t('profile.confirmUnfollow.confirm')}
        destructive
        loading={followLoading}
        onClose={() => setConfirmUnfollowOpen(false)}
        onConfirm={() => executeFollowMutation('DELETE')}
      />

      <ShareProfileModal
        open={shareModalOpen}
        handle={profile.handle}
        onClose={() => setShareModalOpen(false)}
      />

      <ConfirmDialog
        open={confirmBlockOpen}
        title={t('profile.confirmBlock.title', { handle: profile.handle })}
        description={t('profile.confirmBlock.description')}
        confirmLabel={t('profile.confirmBlock.confirm')}
        destructive
        loading={blocking}
        errorMessage={blockError}
        onClose={() => {
          if (!blocking) {
            setConfirmBlockOpen(false);
            setBlockError(null);
          }
        }}
        onConfirm={handleConfirmBlock}
      />
    </>
  );
}
