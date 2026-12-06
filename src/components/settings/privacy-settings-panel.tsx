'use client';

import * as React from 'react';
import { Activity, Ban, CheckCircle2, Loader2, Lock, UserPlus } from 'lucide-react';

import { UserAvatar } from '@/components/profile/user-avatar';
import { useRealtimePresence } from '@/components/realtime/realtime-presence-context';
import { ConfirmDialog } from '@/components/social/confirm-dialog';
import { FollowRequestsModal } from '@/components/social/follow-requests-modal';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { authFetch } from '@/lib/auth-client';
import { translateApiError } from '@/lib/i18n/error-translator';
import { useI18n } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';
import type { PrivacySettingsDto, SocialBlockedUserItemDto } from '@/modules/social/social.service';

export interface PrivacySettingsPanelProps {
  readonly initialPrivacy: PrivacySettingsDto;
  readonly initialBlockedItems: readonly SocialBlockedUserItemDto[];
  readonly initialBlockedNextCursor: string | null;
}

export function PrivacySettingsPanel({
  initialPrivacy,
  initialBlockedItems,
  initialBlockedNextCursor,
}: PrivacySettingsPanelProps) {
  const { messages, t, tCount } = useI18n();
  const realtime = useRealtimePresence();

  const [isPrivate, setIsPrivate] = React.useState(initialPrivacy.isPrivate);
  const [showActiveStatus, setShowActiveStatus] = React.useState(initialPrivacy.showActiveStatus);
  const [showReadReceipts, setShowReadReceipts] = React.useState(initialPrivacy.showReadReceipts);
  const [pendingRequestsCount, setPendingRequestsCount] = React.useState(
    initialPrivacy.pendingFollowRequestsCount,
  );
  const [savingPrivacy, setSavingPrivacy] = React.useState(false);
  const [savingActivity, setSavingActivity] = React.useState(false);
  const [privacyMessage, setPrivacyMessage] = React.useState<string | null>(null);
  const [privacyError, setPrivacyError] = React.useState<string | null>(null);
  const [activityMessage, setActivityMessage] = React.useState<string | null>(null);
  const [activityError, setActivityError] = React.useState<string | null>(null);

  const [confirmPublicOpen, setConfirmPublicOpen] = React.useState(false);
  const [acceptPendingOnPublic, setAcceptPendingOnPublic] = React.useState(true);
  const [requestsModalOpen, setRequestsModalOpen] = React.useState(false);

  const [blockedItems, setBlockedItems] =
    React.useState<readonly SocialBlockedUserItemDto[]>(initialBlockedItems);
  const [blockedNextCursor, setBlockedNextCursor] = React.useState<string | null>(
    initialBlockedNextCursor,
  );
  const [loadingMoreBlocks, setLoadingMoreBlocks] = React.useState(false);
  const [blocksError, setBlocksError] = React.useState<string | null>(null);
  const [blocksMessage, setBlocksMessage] = React.useState<string | null>(null);

  const [confirmUnblockTarget, setConfirmUnblockTarget] =
    React.useState<SocialBlockedUserItemDto | null>(null);
  const [unblocking, setUnblocking] = React.useState(false);
  const [unblockError, setUnblockError] = React.useState<string | null>(null);

  async function submitPrivacyChange(nextIsPrivate: boolean, acceptPendingRequests = true) {
    if (savingPrivacy) {
      return;
    }
    setSavingPrivacy(true);
    setPrivacyError(null);
    setPrivacyMessage(null);

    try {
      const payload = nextIsPrivate
        ? { isPrivate: true }
        : { isPrivate: false, acceptPendingRequests };

      const response = await authFetch('/api/v1/users/me/privacy', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          readonly error?: { readonly code?: string; readonly message?: string };
        } | null;
        setPrivacyError(
          translateApiError(
            {
              code: body?.error?.code,
              message: body?.error?.message,
              fallbackKey: 'settings.privacy.privacyUpdateError',
            },
            messages,
          ),
        );
        return;
      }

      const data = (await response.json()) as {
        readonly privacy: PrivacySettingsDto;
        readonly acceptedRequestsCount: number;
      };

      setIsPrivate(data.privacy.isPrivate);
      setPendingRequestsCount(data.privacy.pendingFollowRequestsCount);
      setConfirmPublicOpen(false);
      if (data.privacy.isPrivate) {
        setPrivacyMessage(t('settings.privacy.switchedToPrivate'));
      } else if (data.acceptedRequestsCount > 0) {
        setPrivacyMessage(
          tCount(
            'settings.privacy.switchedToPublicWithAcceptedOne',
            'settings.privacy.switchedToPublicWithAcceptedOther',
            data.acceptedRequestsCount,
          ),
        );
      } else {
        setPrivacyMessage(t('settings.privacy.switchedToPublic'));
      }
    } catch {
      setPrivacyError(t('settings.privacy.networkError'));
    } finally {
      setSavingPrivacy(false);
    }
  }

  function handleTogglePrivateClick() {
    if (savingPrivacy) {
      return;
    }
    if (isPrivate) {
      setAcceptPendingOnPublic(true);
      setPrivacyError(null);
      setConfirmPublicOpen(true);
      return;
    }
    void submitPrivacyChange(true);
  }

  async function submitActivitySettingChange(patch: {
    readonly showActiveStatus?: boolean;
    readonly showReadReceipts?: boolean;
  }) {
    if (savingActivity) {
      return;
    }
    const prevActive = showActiveStatus;
    const prevReadReceipts = showReadReceipts;

    if (patch.showActiveStatus !== undefined) {
      setShowActiveStatus(patch.showActiveStatus);
      realtime?.setActiveStatusEnabled(patch.showActiveStatus);
    }
    if (patch.showReadReceipts !== undefined) {
      setShowReadReceipts(patch.showReadReceipts);
      realtime?.setReadReceiptsEnabled(patch.showReadReceipts);
    }

    setSavingActivity(true);
    setActivityError(null);
    setActivityMessage(null);

    try {
      const response = await authFetch('/api/v1/users/me/privacy', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });

      if (!response.ok) {
        setShowActiveStatus(prevActive);
        setShowReadReceipts(prevReadReceipts);
        realtime?.setActiveStatusEnabled(prevActive);
        realtime?.setReadReceiptsEnabled(prevReadReceipts);
        const body = (await response.json().catch(() => null)) as {
          readonly error?: { readonly code?: string; readonly message?: string };
        } | null;
        setActivityError(
          translateApiError(
            {
              code: body?.error?.code,
              message: body?.error?.message,
              fallbackKey: 'settings.privacy.privacyUpdateError',
            },
            messages,
          ),
        );
        return;
      }

      const data = (await response.json()) as {
        readonly privacy: PrivacySettingsDto;
      };

      setShowActiveStatus(data.privacy.showActiveStatus);
      setShowReadReceipts(data.privacy.showReadReceipts);
      realtime?.setActiveStatusEnabled(data.privacy.showActiveStatus);
      realtime?.setReadReceiptsEnabled(data.privacy.showReadReceipts);
      setActivityMessage(t('settings.privacy.privacyUpdated'));
    } catch {
      setShowActiveStatus(prevActive);
      setShowReadReceipts(prevReadReceipts);
      realtime?.setActiveStatusEnabled(prevActive);
      realtime?.setReadReceiptsEnabled(prevReadReceipts);
      setActivityError(t('settings.privacy.networkError'));
    } finally {
      setSavingActivity(false);
    }
  }

  async function handleLoadMoreBlocks() {
    if (!blockedNextCursor || loadingMoreBlocks) {
      return;
    }
    setLoadingMoreBlocks(true);
    setBlocksError(null);
    try {
      const params = new URLSearchParams({ limit: '20', cursor: blockedNextCursor });
      const response = await authFetch(`/api/v1/social/blocks?${params.toString()}`, {
        method: 'GET',
      });
      if (!response.ok) {
        setBlocksError(t('settings.privacy.loadMoreBlocksError'));
        return;
      }
      const data = (await response.json()) as {
        readonly items?: SocialBlockedUserItemDto[];
        readonly nextCursor?: string | null;
      };
      const incoming = Array.isArray(data.items) ? data.items : [];
      setBlockedItems((prev) => {
        const seen = new Set(prev.map((item) => item.public_id));
        const merged = [...prev];
        for (const item of incoming) {
          if (!seen.has(item.public_id)) {
            seen.add(item.public_id);
            merged.push(item);
          }
        }
        return merged;
      });
      setBlockedNextCursor(typeof data.nextCursor === 'string' ? data.nextCursor : null);
    } catch {
      setBlocksError(t('settings.privacy.networkError'));
    } finally {
      setLoadingMoreBlocks(false);
    }
  }

  async function handleConfirmUnblock() {
    if (!confirmUnblockTarget || unblocking) {
      return;
    }
    setUnblocking(true);
    setUnblockError(null);
    setBlocksMessage(null);

    try {
      const response = await authFetch(
        `/api/v1/social/blocks/${encodeURIComponent(confirmUnblockTarget.public_id)}`,
        { method: 'DELETE' },
      );

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          readonly error?: { readonly code?: string; readonly message?: string };
        } | null;
        setUnblockError(
          translateApiError(
            {
              code: body?.error?.code,
              message: body?.error?.message,
              fallbackKey: 'settings.privacy.unblockError',
            },
            messages,
          ),
        );
        return;
      }

      const unblockedHandle = confirmUnblockTarget.handle;
      setBlockedItems((prev) =>
        prev.filter((item) => item.public_id !== confirmUnblockTarget.public_id),
      );
      setConfirmUnblockTarget(null);
      setBlocksMessage(t('settings.privacy.unblockedSuccess', { handle: unblockedHandle }));
    } catch {
      setUnblockError(t('settings.privacy.networkError'));
    } finally {
      setUnblocking(false);
    }
  }

  return (
    <>
      <div className="space-y-5 sm:space-y-6">
        <Card className="gap-0 overflow-hidden rounded-2xl border-border/60 py-0 shadow-xs sm:rounded-3xl">
          <CardHeader className="border-b border-border/50 px-4 py-4 sm:px-6 sm:py-5">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
              >
                <Lock className="size-4.5" />
              </span>
              <div className="min-w-0 space-y-1">
                <CardTitle className="text-base sm:text-lg">
                  {t('settings.privacy.accountTitle')}
                </CardTitle>
                <CardDescription className="text-xs leading-relaxed sm:text-sm">
                  {t('settings.privacy.accountDescription')}
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 px-4 py-4 sm:px-6 sm:py-5">
            <div className="flex items-start justify-between gap-3 rounded-2xl border border-border/60 bg-muted/25 p-3.5 sm:gap-4 sm:p-4">
              <div className="min-w-0 space-y-1">
                <p id="private-account-label" className="text-sm font-semibold text-foreground">
                  {t('settings.privacy.privateAccountLabel')}
                </p>
                <p
                  id="private-account-description"
                  className="text-xs leading-relaxed text-muted-foreground"
                >
                  {t('settings.privacy.privateAccountDescription')}
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={isPrivate}
                aria-labelledby="private-account-label"
                aria-describedby="private-account-description"
                disabled={savingPrivacy}
                onClick={handleTogglePrivateClick}
                className={cn(
                  'relative mt-0.5 inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60',
                  isPrivate ? 'bg-primary' : 'bg-input',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none inline-block size-6 rounded-full bg-background shadow-sm transition-transform',
                    isPrivate ? 'translate-x-5' : 'translate-x-0',
                  )}
                />
              </button>
            </div>

            {pendingRequestsCount > 0 ? (
              <div className="flex flex-col gap-3 rounded-2xl border border-border/60 bg-background/80 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                <div className="flex min-w-0 items-center gap-3 text-sm">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <UserPlus className="size-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">
                      {tCount(
                        'settings.privacy.pendingRequestsBannerOne',
                        'settings.privacy.pendingRequestsBannerOther',
                        pendingRequestsCount,
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t('settings.privacy.pendingRequestsBannerHint')}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setRequestsModalOpen(true)}
                  className="h-10 w-full shrink-0 rounded-xl sm:h-9 sm:w-auto"
                >
                  {t('settings.privacy.viewRequests')}
                </Button>
              </div>
            ) : null}

            {privacyMessage ? (
              <Alert>
                <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
                <AlertDescription>{privacyMessage}</AlertDescription>
              </Alert>
            ) : null}

            {privacyError ? (
              <Alert variant="destructive">
                <AlertDescription>{privacyError}</AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>

        <Card className="gap-0 overflow-hidden rounded-2xl border-border/60 py-0 shadow-xs sm:rounded-3xl">
          <CardHeader className="border-b border-border/50 px-4 py-4 sm:px-6 sm:py-5">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
              >
                <Activity className="size-4.5" />
              </span>
              <div className="min-w-0 space-y-1">
                <CardTitle className="text-base sm:text-lg">
                  {t('settings.privacy.activityTitle')}
                </CardTitle>
                <CardDescription className="text-xs leading-relaxed sm:text-sm">
                  {t('settings.privacy.activityDescription')}
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-3.5 px-4 py-4 sm:space-y-4 sm:px-6 sm:py-5">
            <div className="flex items-start justify-between gap-3 rounded-2xl border border-border/60 bg-muted/25 p-3.5 sm:gap-4 sm:p-4">
              <div className="min-w-0 space-y-1">
                <p id="active-status-label" className="text-sm font-semibold text-foreground">
                  {t('settings.privacy.activeStatusLabel')}
                </p>
                <p
                  id="active-status-description"
                  className="text-xs leading-relaxed text-muted-foreground"
                >
                  {t('settings.privacy.activeStatusDescription')}
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={showActiveStatus}
                aria-labelledby="active-status-label"
                aria-describedby="active-status-description"
                disabled={savingActivity}
                onClick={() =>
                  void submitActivitySettingChange({ showActiveStatus: !showActiveStatus })
                }
                className={cn(
                  'relative mt-0.5 inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60',
                  showActiveStatus ? 'bg-primary' : 'bg-input',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none inline-block size-6 rounded-full bg-background shadow-sm transition-transform',
                    showActiveStatus ? 'translate-x-5' : 'translate-x-0',
                  )}
                />
              </button>
            </div>

            <div className="flex items-start justify-between gap-3 rounded-2xl border border-border/60 bg-muted/25 p-3.5 sm:gap-4 sm:p-4">
              <div className="min-w-0 space-y-1">
                <p id="read-receipts-label" className="text-sm font-semibold text-foreground">
                  {t('settings.privacy.readReceiptsLabel')}
                </p>
                <p
                  id="read-receipts-description"
                  className="text-xs leading-relaxed text-muted-foreground"
                >
                  {t('settings.privacy.readReceiptsDescription')}
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={showReadReceipts}
                aria-labelledby="read-receipts-label"
                aria-describedby="read-receipts-description"
                disabled={savingActivity}
                onClick={() =>
                  void submitActivitySettingChange({ showReadReceipts: !showReadReceipts })
                }
                className={cn(
                  'relative mt-0.5 inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60',
                  showReadReceipts ? 'bg-primary' : 'bg-input',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none inline-block size-6 rounded-full bg-background shadow-sm transition-transform',
                    showReadReceipts ? 'translate-x-5' : 'translate-x-0',
                  )}
                />
              </button>
            </div>

            {activityMessage ? (
              <Alert>
                <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
                <AlertDescription>{activityMessage}</AlertDescription>
              </Alert>
            ) : null}

            {activityError ? (
              <Alert variant="destructive">
                <AlertDescription>{activityError}</AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>

        <Card className="gap-0 overflow-hidden rounded-2xl border-border/60 py-0 shadow-xs sm:rounded-3xl">
          <CardHeader className="border-b border-border/50 px-4 py-4 sm:px-6 sm:py-5">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
              >
                <Ban className="size-4.5" />
              </span>
              <div className="min-w-0 space-y-1">
                <CardTitle className="text-base sm:text-lg">
                  {t('settings.privacy.blockedTitle')}
                </CardTitle>
                <CardDescription className="text-xs leading-relaxed sm:text-sm">
                  {t('settings.privacy.blockedDescription')}
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 px-4 py-4 sm:px-6 sm:py-5">
            {blocksMessage ? (
              <Alert>
                <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
                <AlertDescription>{blocksMessage}</AlertDescription>
              </Alert>
            ) : null}

            {blocksError ? (
              <Alert variant="destructive">
                <AlertDescription>{blocksError}</AlertDescription>
              </Alert>
            ) : null}

            {blockedItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border/70 bg-muted/20 px-4 py-8 text-center sm:px-5 sm:py-10">
                <p className="text-sm font-medium text-foreground">
                  {t('settings.privacy.blockedEmptyTitle')}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {t('settings.privacy.blockedEmptyDescription')}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/60">
                {blockedItems.map((item) => (
                  <li
                    key={item.public_id}
                    className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 sm:flex-nowrap sm:px-4"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar fullName={item.fullName} avatarUrl={item.avatarUrl} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          @{item.handle}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">{item.fullName}</p>
                      </div>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setUnblockError(null);
                        setConfirmUnblockTarget(item);
                      }}
                      className="h-9 shrink-0 rounded-xl px-3 text-xs"
                    >
                      {t('common.actions.unblock')}
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            {blockedNextCursor ? (
              <div className="text-center">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={loadingMoreBlocks}
                  onClick={() => void handleLoadMoreBlocks()}
                  className="h-10 w-full rounded-xl sm:h-9 sm:w-auto"
                >
                  {loadingMoreBlocks ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      <span>{t('common.actions.loadingMore')}</span>
                    </>
                  ) : (
                    <span>{t('common.actions.loadMore')}</span>
                  )}
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmPublicOpen}
        title={t('settings.privacy.confirmPublicTitle')}
        description={t('settings.privacy.confirmPublicDescription')}
        confirmLabel={t('settings.privacy.confirmPublicButton')}
        loading={savingPrivacy}
        errorMessage={privacyError}
        onClose={() => {
          if (!savingPrivacy) {
            setConfirmPublicOpen(false);
          }
        }}
        onConfirm={() => submitPrivacyChange(false, acceptPendingOnPublic)}
      >
        {pendingRequestsCount > 0 ? (
          <div className="flex items-start gap-2.5 rounded-xl border bg-muted/30 p-3">
            <Checkbox
              id="accept-pending-requests-checkbox"
              checked={acceptPendingOnPublic}
              disabled={savingPrivacy}
              onCheckedChange={(checked) => setAcceptPendingOnPublic(checked === true)}
              className="mt-0.5"
            />
            <Label
              htmlFor="accept-pending-requests-checkbox"
              className="cursor-pointer text-xs font-normal leading-relaxed text-foreground"
            >
              {tCount(
                'settings.privacy.confirmPublicAcceptCheckboxOne',
                'settings.privacy.confirmPublicAcceptCheckboxOther',
                pendingRequestsCount,
              )}
            </Label>
          </div>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmUnblockTarget !== null}
        title={
          confirmUnblockTarget
            ? t('settings.privacy.confirmUnblockTitle', { handle: confirmUnblockTarget.handle })
            : t('settings.privacy.confirmUnblockFallbackTitle')
        }
        description={t('settings.privacy.confirmUnblockDescription')}
        confirmLabel={t('common.actions.unblock')}
        loading={unblocking}
        errorMessage={unblockError}
        onClose={() => {
          if (!unblocking) {
            setConfirmUnblockTarget(null);
            setUnblockError(null);
          }
        }}
        onConfirm={handleConfirmUnblock}
      />

      <FollowRequestsModal
        open={requestsModalOpen}
        onClose={() => setRequestsModalOpen(false)}
        onAccepted={() => {
          setPendingRequestsCount((prev) => Math.max(0, prev - 1));
        }}
        onDeclined={() => {
          setPendingRequestsCount((prev) => Math.max(0, prev - 1));
        }}
      />
    </>
  );
}
