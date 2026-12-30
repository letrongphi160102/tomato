'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Globe,
  History,
  Laptop,
  Loader2,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';

import { useCall } from '@/components/calls/call-context';
import { teardownActiveNewYearAudio } from '@/components/home/newyear-2027/audio-registry';
import { useChatStore } from '@/components/messages/chat-store-context';
import { useRealtimePresence } from '@/components/realtime/realtime-presence-context';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { authFetch, clearAccessTokenFreshness } from '@/lib/auth-client';
import { teardownActiveCinemaVoiceSession } from '@/lib/cinema/voice-session-registry';
import { cleanupDiaryClientOnLogout } from '@/lib/diary/diary-draft-store';
import { translateApiError } from '@/lib/i18n/error-translator';
import { formatLocalizedDateTime } from '@/lib/i18n/formatters';
import { useI18n } from '@/lib/i18n/locale-context';
import { disconnectAllRealtimeConnections } from '@/lib/realtime-client';
import {
  groupDevicesForDisplay,
  type ActiveDeviceGroup,
  type DeviceHistoryRecord,
  type DeviceSessionRecord,
} from '@/lib/device-groups';
import { UNKNOWN_DEVICE_LABEL } from '@/modules/auth/device-info';

interface SessionsResponsePayload {
  readonly sessions: readonly DeviceSessionRecord[];
  readonly history?: readonly DeviceHistoryRecord[];
}

interface ApiErrorPayload {
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
  };
}

function formatDisplayIp(ipAddress: string, localNetworkLabel: string): string {
  if (!ipAddress || ipAddress === '0.0.0.0' || ipAddress === '::' || ipAddress === '::1') {
    return localNetworkLabel;
  }
  return ipAddress;
}

function formatDisplayDeviceName(deviceInfo: string, unknownDeviceLabel: string): string {
  return deviceInfo === UNKNOWN_DEVICE_LABEL ? unknownDeviceLabel : deviceInfo;
}

function renderDeviceIcon(deviceInfo: string, muted = false) {
  const colorClass = muted ? 'size-5 text-muted-foreground' : 'size-5 text-primary';
  const lower = deviceInfo.toLowerCase();
  if (lower.includes('ios') || lower.includes('android') || lower.includes('ipados')) {
    return <Smartphone className={colorClass} aria-hidden="true" />;
  }
  if (
    lower.includes('windows') ||
    lower.includes('macos') ||
    lower.includes('linux') ||
    lower.includes('chromeos')
  ) {
    return <Laptop className={colorClass} aria-hidden="true" />;
  }
  return <Globe className={colorClass} aria-hidden="true" />;
}

export function SecuritySessionsPanel() {
  const { locale, messages, t, tCount } = useI18n();
  const messagesRef = React.useRef(messages);
  React.useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  const router = useRouter();
  const call = useCall();
  const chatStore = useChatStore();
  const realtime = useRealtimePresence();

  const [sessions, setSessions] = React.useState<readonly DeviceSessionRecord[]>([]);
  const [history, setHistory] = React.useState<readonly DeviceHistoryRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);

  const [revokingKey, setRevokingKey] = React.useState<string | null>(null);
  const [confirmRevokeAll, setConfirmRevokeAll] = React.useState(false);
  const [revokingAll, setRevokingAll] = React.useState(false);
  const [expandedKeys, setExpandedKeys] = React.useState<ReadonlySet<string>>(() => new Set());

  const [notice, setNotice] = React.useState<{
    readonly variant: 'success' | 'destructive';
    readonly title: string;
    readonly message: string;
  } | null>(null);

  const toggleExpanded = React.useCallback((key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }, []);

  const fetchSessions = React.useCallback(async () => {
    const sessionsRes = await authFetch('/api/v1/auth/sessions', { method: 'GET' });

    if (sessionsRes.status === 401) {
      return { kind: 'unauthorized' as const };
    }

    if (!sessionsRes.ok) {
      const errJson = (await sessionsRes.json().catch(() => ({}))) as ApiErrorPayload;
      return {
        kind: 'error' as const,
        message: translateApiError(
          {
            code: errJson.error?.code,
            message: errJson.error?.message,
            fallbackKey: 'settings.security.sessions.noticeLoadErrorFallback',
          },
          messagesRef.current,
        ),
      };
    }

    const sessionsData = (await sessionsRes.json()) as SessionsResponsePayload;
    return {
      kind: 'ok' as const,
      sessions: sessionsData.sessions,
      history: sessionsData.history ?? [],
    };
  }, []);

  React.useEffect(() => {
    let active = true;

    async function loadInitial() {
      try {
        const result = await fetchSessions();
        if (!active) {
          return;
        }
        if (result.kind === 'unauthorized') {
          router.replace('/login?next=/settings/devices');
          return;
        }
        if (result.kind === 'error') {
          setNotice({
            variant: 'destructive',
            title: messagesRef.current.settings.security.sessions.noticeLoadErrorTitle,
            message: result.message,
          });
          return;
        }
        setSessions(result.sessions);
        setHistory(result.history);
      } catch {
        if (active) {
          setNotice({
            variant: 'destructive',
            title: messagesRef.current.settings.security.sessions.noticeNetworkErrorTitle,
            message: messagesRef.current.settings.security.sessions.noticeNetworkLoadError,
          });
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadInitial();
    return () => {
      active = false;
    };
  }, [fetchSessions, router]);

  async function handleRefreshSessions() {
    if (refreshing || revokingAll) {
      return;
    }
    setRefreshing(true);
    try {
      const result = await fetchSessions();
      if (result.kind === 'unauthorized') {
        router.replace('/login?next=/settings/devices');
        return;
      }
      if (result.kind === 'error') {
        setNotice({
          variant: 'destructive',
          title: t('settings.security.sessions.noticeLoadErrorTitle'),
          message: result.message,
        });
        return;
      }
      setSessions(result.sessions);
      setHistory(result.history);
    } catch {
      setNotice({
        variant: 'destructive',
        title: t('settings.security.sessions.noticeNetworkErrorTitle'),
        message: t('settings.security.sessions.noticeNetworkLoadError'),
      });
    } finally {
      setRefreshing(false);
    }
  }

  async function handleRevokeSingleSession(sessionItem: DeviceSessionRecord) {
    if (revokingKey || revokingAll) {
      return;
    }

    setRevokingKey(sessionItem.public_id);
    setNotice(null);

    try {
      const response = await authFetch(
        `/api/v1/auth/sessions/${encodeURIComponent(sessionItem.public_id)}`,
        { method: 'DELETE' },
      );

      if (response.status === 401) {
        router.replace('/login?next=/settings/devices');
        return;
      }

      if (response.ok) {
        if (sessionItem.isCurrent) {
          clearAccessTokenFreshness();
          teardownActiveNewYearAudio();
          teardownActiveCinemaVoiceSession();
          call?.cleanupOnLogout();
          chatStore?.clearAllChatCache();
          void cleanupDiaryClientOnLogout(chatStore?.currentUserPublicId);
          realtime?.disconnectAll();
          disconnectAllRealtimeConnections();
          router.replace('/login');
          router.refresh();
          return;
        }

        const deviceName = formatDisplayDeviceName(
          sessionItem.deviceInfo,
          t('settings.security.sessions.unknownDevice'),
        );
        setNotice({
          variant: 'success',
          title: t('settings.security.sessions.noticeRevokeSuccessTitle'),
          message: t('settings.security.sessions.noticeRevokeSingleSuccess', {
            device: deviceName,
          }),
        });
        const refreshed = await fetchSessions();
        if (refreshed.kind === 'ok') {
          setSessions(refreshed.sessions);
          setHistory(refreshed.history);
        }
        return;
      }

      const errJson = (await response.json().catch(() => ({}))) as ApiErrorPayload;
      setNotice({
        variant: 'destructive',
        title: t('settings.security.sessions.noticeRevokeErrorTitle'),
        message: translateApiError(
          {
            code: errJson.error?.code,
            message: errJson.error?.message,
            fallbackKey: 'settings.security.sessions.noticeRevokeSingleFallback',
          },
          messages,
        ),
      });
    } catch {
      setNotice({
        variant: 'destructive',
        title: t('settings.security.sessions.noticeNetworkErrorTitle'),
        message: t('settings.security.sessions.noticeRevokeNetworkError'),
      });
    } finally {
      setRevokingKey(null);
    }
  }

  async function handleRevokeDeviceGroup(group: ActiveDeviceGroup) {
    if (revokingKey || revokingAll) {
      return;
    }

    // If the group includes the current device -> sign out only the current session (same as direct Sign Out).
    if (group.hasCurrent) {
      await handleRevokeSingleSession(group.primary);
      return;
    }

    // Single session on another device -> revoke that single session.
    if (group.sessions.length === 1) {
      await handleRevokeSingleSession(group.primary);
      return;
    }

    // Multiple parallel sessions on another device -> revoke all sessions in the group.
    setRevokingKey(group.groupKey);
    setNotice(null);

    try {
      let revokedCount = 0;
      for (const item of group.sessions) {
        const res = await authFetch(`/api/v1/auth/sessions/${encodeURIComponent(item.public_id)}`, {
          method: 'DELETE',
        });
        if (res.status === 401) {
          router.replace('/login?next=/settings/devices');
          return;
        }
        if (res.ok) {
          revokedCount += 1;
        }
      }

      if (revokedCount > 0) {
        const deviceName = formatDisplayDeviceName(
          group.deviceInfo,
          t('settings.security.sessions.unknownDevice'),
        );
        setNotice({
          variant: 'success',
          title: t('settings.security.sessions.noticeRevokeSuccessTitle'),
          message: t('settings.security.sessions.noticeRevokeGroupSuccess', {
            count: revokedCount,
            device: deviceName,
          }),
        });
      } else {
        setNotice({
          variant: 'destructive',
          title: t('settings.security.sessions.noticeRevokeErrorTitle'),
          message: t('settings.security.sessions.noticeRevokeGroupEmpty'),
        });
      }

      const refreshed = await fetchSessions();
      if (refreshed.kind === 'ok') {
        setSessions(refreshed.sessions);
        setHistory(refreshed.history);
      }
    } catch {
      setNotice({
        variant: 'destructive',
        title: t('settings.security.sessions.noticeNetworkErrorTitle'),
        message: t('settings.security.sessions.noticeRevokeNetworkError'),
      });
    } finally {
      setRevokingKey(null);
    }
  }

  async function handleRevokeAllOtherSessions() {
    if (revokingAll || revokingKey) {
      return;
    }

    setRevokingAll(true);
    setNotice(null);

    try {
      const response = await authFetch('/api/v1/auth/sessions/revoke-all', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ includeCurrent: false }),
      });

      if (response.status === 401) {
        router.replace('/login?next=/settings/devices');
        return;
      }

      if (response.ok) {
        const data = (await response.json()) as { revokedCount: number };
        setConfirmRevokeAll(false);
        setNotice({
          variant: 'success',
          title: t('settings.security.sessions.noticeRevokeAllSuccessTitle'),
          message:
            data.revokedCount > 0
              ? tCount(
                  'settings.security.sessions.noticeRevokeAllSuccessOne',
                  'settings.security.sessions.noticeRevokeAllSuccessOther',
                  data.revokedCount,
                )
              : t('settings.security.sessions.noticeRevokeAllNone'),
        });
        const refreshed = await fetchSessions();
        if (refreshed.kind === 'ok') {
          setSessions(refreshed.sessions);
          setHistory(refreshed.history);
        }
        return;
      }

      const errJson = (await response.json().catch(() => ({}))) as ApiErrorPayload;
      setNotice({
        variant: 'destructive',
        title: t('settings.security.sessions.noticeRevokeAllErrorTitle'),
        message: translateApiError(
          {
            code: errJson.error?.code,
            message: errJson.error?.message,
            fallbackKey: 'settings.security.sessions.noticeRevokeAllFallback',
          },
          messages,
        ),
      });
    } catch {
      setNotice({
        variant: 'destructive',
        title: t('settings.security.sessions.noticeNetworkErrorTitle'),
        message: t('settings.security.sessions.noticeRevokeAllNetworkError'),
      });
    } finally {
      setRevokingAll(false);
    }
  }

  const { activeGroups, historyGroups } = React.useMemo(
    () => groupDevicesForDisplay(sessions, history),
    [sessions, history],
  );

  if (loading) {
    return (
      <Card className="gap-0 overflow-hidden rounded-2xl border-border/90 py-0 sm:rounded-3xl">
        <CardContent className="flex flex-col items-center justify-center gap-3 px-4 py-14 text-center sm:px-6 sm:py-16">
          <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{t('settings.security.sessions.loading')}</p>
        </CardContent>
      </Card>
    );
  }

  const otherSessionsCount = sessions.filter((item) => !item.isCurrent).length;
  const unknownDeviceLabel = t('settings.security.sessions.unknownDevice');
  const localNetworkLabel = t('settings.security.sessions.localNetwork');

  return (
    <div className="space-y-5 sm:space-y-6">
      <div aria-live="polite">
        {notice ? (
          <Alert variant={notice.variant}>
            {notice.variant === 'success' ? (
              <CheckCircle2 aria-hidden="true" />
            ) : (
              <AlertCircle aria-hidden="true" />
            )}
            <div>
              <AlertTitle>{notice.title}</AlertTitle>
              <AlertDescription>{notice.message}</AlertDescription>
            </div>
          </Alert>
        ) : null}
      </div>

      <Card className="gap-0 overflow-hidden rounded-2xl border-border/90 py-0 sm:rounded-3xl">
        <CardHeader className="flex flex-col gap-3.5 border-b border-border/50 px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-6 sm:py-5">
          <div className="flex min-w-0 items-start gap-3">
            <span
              aria-hidden="true"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
            >
              <MonitorSmartphone className="size-4.5" />
            </span>
            <div className="min-w-0 space-y-1">
              <CardTitle className="text-base sm:text-lg">
                {t('settings.security.sessions.activeTitle', { count: activeGroups.length })}
              </CardTitle>
              <CardDescription className="text-xs leading-relaxed sm:text-sm">
                {t('settings.security.sessions.activeDescription')}
              </CardDescription>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:flex sm:shrink-0 sm:flex-wrap sm:items-center">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleRefreshSessions()}
              disabled={refreshing || revokingAll}
              className="h-10 w-full rounded-xl sm:h-9 sm:w-auto"
            >
              <RefreshCw
                className={refreshing ? 'size-4 animate-spin' : 'size-4'}
                aria-hidden="true"
              />
              {t('common.actions.refresh')}
            </Button>

            {!confirmRevokeAll ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={otherSessionsCount === 0 || revokingAll}
                onClick={() => setConfirmRevokeAll(true)}
                className="h-10 w-full rounded-xl sm:h-9 sm:w-auto"
              >
                <ShieldAlert className="size-4" aria-hidden="true" />
                {t('settings.security.sessions.revokeAllButton')}
              </Button>
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={revokingAll}
                  onClick={handleRevokeAllOtherSessions}
                  className="h-10 w-full rounded-xl sm:h-9 sm:w-auto"
                >
                  {revokingAll ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      {t('settings.security.sessions.revoking')}
                    </>
                  ) : (
                    tCount(
                      'settings.security.sessions.confirmRevokeAllOne',
                      'settings.security.sessions.confirmRevokeAllOther',
                      otherSessionsCount,
                    )
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={revokingAll}
                  onClick={() => setConfirmRevokeAll(false)}
                  className="h-10 w-full rounded-xl sm:h-9 sm:w-auto"
                >
                  {t('common.actions.cancel')}
                </Button>
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent className="divide-y divide-border/50 px-4 py-1 sm:px-6 sm:py-2">
          {activeGroups.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t('settings.security.sessions.emptyActive')}
            </p>
          ) : (
            activeGroups.map((group) => {
              const expandId = `active:${group.groupKey}`;
              const isExpanded = expandedKeys.has(expandId);
              const hasDetails = group.sessions.length > 1 || group.pastLogins.length > 0;
              const isGroupRevoking =
                revokingKey === group.groupKey || revokingKey === group.primary.public_id;
              const isOnline = group.activityStatus === 'online';
              const displayDevice = formatDisplayDeviceName(group.deviceInfo, unknownDeviceLabel);

              return (
                <div key={group.groupKey} className="py-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                        {renderDeviceIcon(group.deviceInfo)}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                          <p className="break-words text-sm font-semibold text-foreground sm:text-base">
                            {displayDevice}
                          </p>
                          {group.hasCurrent ? (
                            <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                              {t('settings.security.sessions.currentDeviceBadge')}
                            </span>
                          ) : null}
                          {group.sessions.length > 1 ? (
                            <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                              {t('settings.security.sessions.openSessionsBadge', {
                                count: group.sessions.length,
                              })}
                            </span>
                          ) : null}
                          {isOnline ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/55 dark:text-emerald-300">
                              <span
                                aria-hidden="true"
                                className="size-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                              />
                              {t('settings.security.sessions.statusOnline')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                              <span
                                aria-hidden="true"
                                className="size-1.5 rounded-full bg-muted-foreground/60"
                              />
                              {t('settings.security.sessions.statusOffline')}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span>
                            {t('settings.security.sessions.ipLabel', {
                              ip: formatDisplayIp(group.ipAddress, localNetworkLabel),
                            })}
                          </span>
                          <span>
                            {t('settings.security.sessions.loggedInAt', {
                              time: formatLocalizedDateTime(group.primary.createdAt, locale),
                            })}
                          </span>
                          <span>
                            {isOnline
                              ? t('settings.security.sessions.lastActiveOnline', {
                                  time: formatLocalizedDateTime(group.primary.lastUsedAt, locale),
                                })
                              : t('settings.security.sessions.lastActiveOffline', {
                                  time: formatLocalizedDateTime(group.primary.lastUsedAt, locale),
                                })}
                          </span>
                        </div>

                        {hasDetails ? (
                          <button
                            type="button"
                            onClick={() => toggleExpanded(expandId)}
                            aria-expanded={isExpanded}
                            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                          >
                            {isExpanded ? (
                              <ChevronDown className="size-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="size-3.5" aria-hidden="true" />
                            )}
                            <span>
                              {group.sessions.length > 1
                                ? t('settings.security.sessions.expandSessions', {
                                    count: group.sessions.length,
                                  })
                                : tCount(
                                    'settings.security.sessions.expandPastLoginsOne',
                                    'settings.security.sessions.expandPastLoginsOther',
                                    group.pastLogins.length,
                                  )}
                            </span>
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center sm:justify-end">
                      <Button
                        type="button"
                        variant={group.hasCurrent ? 'outline' : 'secondary'}
                        size="sm"
                        disabled={isGroupRevoking || revokingAll || Boolean(revokingKey)}
                        onClick={() => void handleRevokeDeviceGroup(group)}
                        className="h-10 w-full rounded-xl sm:h-9 sm:w-auto"
                      >
                        {isGroupRevoking ? (
                          <>
                            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                            {t('settings.security.sessions.revoking')}
                          </>
                        ) : (
                          <>
                            <LogOut className="size-3.5" aria-hidden="true" />
                            {t('settings.security.sessions.logoutButton')}
                          </>
                        )}
                      </Button>
                    </div>
                  </div>

                  {isExpanded && hasDetails ? (
                    <div className="mt-3 ml-0 space-y-2 rounded-2xl border border-border/60 bg-muted/25 p-3 sm:ml-13">
                      {group.sessions.length > 1 ? (
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-foreground">
                            {t('settings.security.sessions.activeSessionsHeading')}
                          </p>
                          {group.sessions.map((sessionItem) => {
                            const isRowRevoking = revokingKey === sessionItem.public_id;
                            return (
                              <div
                                key={sessionItem.public_id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-background/80 px-2.5 py-2 text-xs"
                              >
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                                  <span className="font-medium text-foreground">
                                    {sessionItem.isCurrent
                                      ? t('settings.security.sessions.currentSessionLabel')
                                      : t('settings.security.sessions.otherSessionLabel')}
                                  </span>
                                  <span>
                                    {t('settings.security.sessions.loggedInAt', {
                                      time: formatLocalizedDateTime(sessionItem.createdAt, locale),
                                    })}
                                  </span>
                                  <span>
                                    {t('settings.security.sessions.recentLabel', {
                                      time: formatLocalizedDateTime(sessionItem.lastUsedAt, locale),
                                    })}
                                  </span>
                                </div>
                                {!sessionItem.isCurrent ? (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    disabled={isRowRevoking || revokingAll || Boolean(revokingKey)}
                                    onClick={() => void handleRevokeSingleSession(sessionItem)}
                                    className="h-7 px-2 text-xs"
                                  >
                                    {isRowRevoking ? (
                                      <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                                    ) : (
                                      <LogOut className="size-3" aria-hidden="true" />
                                    )}
                                    {t('settings.security.sessions.logoutButton')}
                                  </Button>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      ) : null}

                      {group.pastLogins.length > 0 ? (
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-foreground">
                            {t('settings.security.sessions.pastLoginsHeading', {
                              count: group.pastLogins.length,
                            })}
                          </p>
                          <ul className="space-y-1">
                            {group.pastLogins.map((entry) => (
                              <li
                                key={entry.public_id}
                                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md bg-background/70 px-2.5 py-1.5 text-xs text-muted-foreground"
                              >
                                <span>
                                  {t('settings.security.sessions.loggedInAt', {
                                    time: formatLocalizedDateTime(entry.createdAt, locale),
                                  })}
                                </span>
                                <span>
                                  {entry.historyStatus === 'logged_out'
                                    ? t('settings.security.sessions.loggedOutPrefix')
                                    : t('settings.security.sessions.expiredPrefix')}{' '}
                                  {formatLocalizedDateTime(entry.endedAt, locale)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Card className="gap-0 overflow-hidden rounded-2xl border-border/90 py-0 sm:rounded-3xl">
        <CardHeader className="border-b border-border/50 px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground"
            >
              <History className="size-4.5" />
            </span>
            <div className="min-w-0 space-y-1">
              <CardTitle className="text-base sm:text-lg">
                {t('settings.security.sessions.historyTitle', { count: historyGroups.length })}
              </CardTitle>
              <CardDescription className="text-xs leading-relaxed sm:text-sm">
                {t('settings.security.sessions.historyDescription')}
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="divide-y divide-border/50 px-4 py-1 sm:px-6 sm:py-2">
          {historyGroups.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t('settings.security.sessions.emptyHistory')}
            </p>
          ) : (
            historyGroups.map((group) => {
              const expandId = `history:${group.groupKey}`;
              const isExpanded = expandedKeys.has(expandId);
              const hasMultiple = group.entries.length > 1;
              const latest = group.latest;
              const displayDevice = formatDisplayDeviceName(group.deviceInfo, unknownDeviceLabel);

              return (
                <div key={group.groupKey} className="py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted">
                        {renderDeviceIcon(group.deviceInfo, true)}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                          <p className="break-words text-sm font-medium text-foreground sm:text-base">
                            {displayDevice}
                          </p>
                          <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                            {latest.historyStatus === 'logged_out'
                              ? t('settings.security.sessions.historyLoggedOutBadge')
                              : t('settings.security.sessions.historyExpiredBadge')}
                          </span>
                          {hasMultiple ? (
                            <span className="inline-flex items-center rounded-full bg-muted/80 px-2 py-0.5 text-xs font-medium text-muted-foreground">
                              {tCount(
                                'settings.security.sessions.historyTimesBadgeOne',
                                'settings.security.sessions.historyTimesBadgeOther',
                                group.entries.length,
                              )}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span>
                            {t('settings.security.sessions.ipLabel', {
                              ip: formatDisplayIp(group.ipAddress, localNetworkLabel),
                            })}
                          </span>
                          <span>
                            {t('settings.security.sessions.loggedInAt', {
                              time: formatLocalizedDateTime(latest.createdAt, locale),
                            })}
                          </span>
                          <span>
                            {latest.historyStatus === 'logged_out'
                              ? t('settings.security.sessions.loggedOutAtPrefix')
                              : t('settings.security.sessions.expiredAtPrefix')}{' '}
                            {formatLocalizedDateTime(latest.endedAt, locale)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {hasMultiple ? (
                      <button
                        type="button"
                        onClick={() => toggleExpanded(expandId)}
                        aria-expanded={isExpanded}
                        aria-label={t('settings.security.sessions.expandHistoryAria', {
                          count: group.entries.length,
                          device: displayDevice,
                        })}
                        className="mt-1 inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      >
                        {isExpanded ? (
                          <ChevronDown className="size-4" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="size-4" aria-hidden="true" />
                        )}
                      </button>
                    ) : null}
                  </div>

                  {isExpanded && hasMultiple ? (
                    <ul className="mt-3 ml-0 space-y-1.5 rounded-2xl border border-border/60 bg-muted/25 p-3 sm:ml-13">
                      {group.entries.map((entry) => (
                        <li
                          key={entry.public_id}
                          className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md bg-background/80 px-2.5 py-1.5 text-xs text-muted-foreground"
                        >
                          <span>
                            {t('settings.security.sessions.loggedInAt', {
                              time: formatLocalizedDateTime(entry.createdAt, locale),
                            })}
                          </span>
                          <span>
                            {entry.historyStatus === 'logged_out'
                              ? t('settings.security.sessions.loggedOutAtPrefix')
                              : t('settings.security.sessions.expiredAtPrefix')}{' '}
                            {formatLocalizedDateTime(entry.endedAt, locale)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
