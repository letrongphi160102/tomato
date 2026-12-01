'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { CheckCircle2, KeyRound, Loader2, ShieldCheck } from 'lucide-react';

import { useChatStore } from '@/components/messages/chat-store-context';
import type {
  PinBackupModalMode,
  PinOperationCompletedPayload,
} from '@/components/messages/pin-backup-modal';

const PinBackupModal = dynamic(
  () => import('@/components/messages/pin-backup-modal').then((m) => m.PinBackupModal),
  { ssr: false },
);
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useT } from '@/lib/i18n/locale-context';

export function MessagePinCard() {
  const t = useT();
  const chatStore = useChatStore();
  const [modalMode, setModalMode] = React.useState<PinBackupModalMode | null>(null);
  const [feedbackKey, setFeedbackKey] = React.useState<
    | 'settings.security.messagePin.feedbackCreated'
    | 'settings.security.messagePin.feedbackRestored'
    | 'settings.security.messagePin.feedbackChanged'
    | 'settings.security.messagePin.feedbackReset'
    | null
  >(null);

  const refreshOwnE2eeStatus = chatStore?.refreshOwnE2eeStatus;
  React.useEffect(() => {
    if (!refreshOwnE2eeStatus) {
      return;
    }
    void refreshOwnE2eeStatus();
  }, [refreshOwnE2eeStatus]);

  const pinSyncState = chatStore?.pinSyncState ?? 'loading';
  const hasKeyBackup = chatStore?.ownKeyBundle?.hasKeyBackup ?? false;
  const currentUserPublicId = chatStore?.currentUserPublicId ?? '';

  async function handlePinOperationCompleted(payload: PinOperationCompletedPayload) {
    await chatStore?.syncAfterPinOperation(payload);
    if (payload.mode === 'created') {
      setFeedbackKey('settings.security.messagePin.feedbackCreated');
    } else if (payload.mode === 'restored') {
      setFeedbackKey('settings.security.messagePin.feedbackRestored');
    } else if (payload.mode === 'changed') {
      setFeedbackKey('settings.security.messagePin.feedbackChanged');
    } else if (payload.mode === 'reset') {
      setFeedbackKey('settings.security.messagePin.feedbackReset');
    }
  }

  return (
    <>
      <Card className="shadow-sm">
        <CardHeader className="border-b pb-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <KeyRound className="size-5 text-primary" aria-hidden="true" />
              <CardTitle className="text-lg">{t('settings.security.messagePin.title')}</CardTitle>
            </div>

            {pinSyncState !== 'loading' ? (
              <span
                className={
                  hasKeyBackup
                    ? 'inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300'
                    : 'inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground'
                }
              >
                {hasKeyBackup ? (
                  <>
                    <ShieldCheck className="size-3.5" aria-hidden="true" />
                    <span>{t('settings.security.messagePin.statusEnabled')}</span>
                  </>
                ) : (
                  <span>{t('settings.security.messagePin.statusNotSet')}</span>
                )}
              </span>
            ) : null}
          </div>
          <CardDescription>{t('settings.security.messagePin.description')}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-4 pt-5">
          {feedbackKey ? (
            <Alert variant="success">
              <CheckCircle2 aria-hidden="true" />
              <AlertDescription className="mt-0">{t(feedbackKey)}</AlertDescription>
            </Alert>
          ) : null}

          {pinSyncState === 'loading' ? (
            <div className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
              <span>{t('settings.security.messagePin.loading')}</span>
            </div>
          ) : !hasKeyBackup ? (
            <div className="flex flex-col gap-3 rounded-xl border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5 text-sm">
                <p className="font-medium text-foreground">
                  {t('settings.security.messagePin.notCreatedTitle')}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t('settings.security.messagePin.notCreatedDescription')}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setFeedbackKey(null);
                  setModalMode('create_mandatory');
                }}
                className="shrink-0"
              >
                <KeyRound className="size-4" aria-hidden="true" />
                <span>{t('settings.security.messagePin.createPinButton')}</span>
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {pinSyncState === 'needs_restore' ? (
                <div className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs leading-relaxed text-foreground">
                    {t('settings.security.messagePin.needsRestoreNotice')}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setFeedbackKey(null);
                      setModalMode('restore');
                    }}
                    className="shrink-0"
                  >
                    {t('settings.security.messagePin.enterPinButton')}
                  </Button>
                </div>
              ) : null}

              <div className="flex flex-col gap-3 rounded-xl border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-0.5 text-sm">
                  <p className="font-medium text-foreground">
                    {t('settings.security.messagePin.manageTitle')}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t('settings.security.messagePin.manageDescription')}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setFeedbackKey(null);
                      setModalMode('change');
                    }}
                  >
                    {t('settings.security.messagePin.changePinButton')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setFeedbackKey(null);
                      setModalMode('forgot');
                    }}
                    className="text-primary hover:text-primary"
                  >
                    {t('settings.security.messagePin.forgotPinButton')}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {currentUserPublicId ? (
        <PinBackupModal
          key={modalMode ?? 'settings-pin-closed'}
          open={modalMode !== null}
          initialMode={modalMode ?? 'change'}
          allowClose
          currentUserPublicId={currentUserPublicId}
          existingBackup={chatStore?.serverKeyBackup ?? null}
          onClose={() => setModalMode(null)}
          onCompleted={handlePinOperationCompleted}
        />
      ) : null}
    </>
  );
}
