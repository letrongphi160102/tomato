'use client';

import * as React from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Clock, Loader2, Mail, MailCheck, RotateCw } from 'lucide-react';

import {
  clearPendingVerificationHint,
  loadPendingVerificationHint,
  savePendingVerificationHint,
  subscribePendingVerificationHint,
} from '@/components/auth/pending-verification-storage';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { SixDigitCodeInput } from '@/components/ui/six-digit-code-input';
import { translateApiError, translateFieldDetails, translateValidationMessage } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/locale-context';
import { verifyEmailInputSchema } from '@/modules/auth/auth.schemas';

interface ApiErrorPayload {
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
    readonly details?: readonly { readonly field?: string; readonly message: string }[];
  };
}

interface ResendSuccessPayload {
  readonly message: string;
  readonly cooldownSeconds: number;
}

type VerifyStatus = 'idle' | 'loading' | 'success' | 'error' | 'rate_limited';
type FieldErrors = Partial<Record<'otpCode', string>>;

const DEFAULT_COOLDOWN_SECONDS = 60;

const getServerPendingHint = () => null;

export function VerifyEmailForm() {
  const { messages, t, tCount } = useI18n();
  const pendingHint = React.useSyncExternalStore(
    subscribePendingVerificationHint,
    loadPendingVerificationHint,
    getServerPendingHint,
  );

  const [otpCode, setOtpCode] = React.useState('');

  const [status, setStatus] = React.useState<VerifyStatus>('idle');
  const [bannerMessage, setBannerMessage] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<FieldErrors>({});
  const [verifyRetryAfter, setVerifyRetryAfter] = React.useState(0);

  const [resendLoading, setResendLoading] = React.useState(false);
  const [manualCooldownEndsAt, setManualCooldownEndsAt] = React.useState(0);
  const [clockNowMs, setClockNowMs] = React.useState(() => Date.now());
  const [resendNotice, setResendNotice] = React.useState<{
    readonly variant: 'success' | 'warning' | 'destructive';
    readonly text: string;
  } | null>(null);

  const email = pendingHint?.email ?? '';
  const initialNotice = pendingHint?.notice
    ? translateValidationMessage(
        pendingHint.notice,
        messages,
        pendingHint.sentAt > 0 ? 'auth.register.successMessage' : 'errors.api.EMAIL_NOT_VERIFIED',
      )
    : '';

  const hintCooldownEndsAt =
    pendingHint && pendingHint.sentAt > 0
      ? pendingHint.sentAt + DEFAULT_COOLDOWN_SECONDS * 1000
      : 0;
  const effectiveCooldownEndsAt = Math.max(hintCooldownEndsAt, manualCooldownEndsAt);
  const resendCooldown = Math.max(0, Math.ceil((effectiveCooldownEndsAt - clockNowMs) / 1000));

  React.useEffect(() => {
    if (resendCooldown <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setClockNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  React.useEffect(() => {
    if (verifyRetryAfter <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setVerifyRetryAfter((prev) => {
        if (prev <= 1) {
          setStatus((current) => (current === 'rate_limited' ? 'idle' : current));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [verifyRetryAfter]);

  const clearFieldError = React.useCallback((field: keyof FieldErrors) => {
    setFieldErrors((prev) => {
      if (!prev[field]) {
        return prev;
      }
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }, []);

  async function handleVerifySubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'loading' || verifyRetryAfter > 0 || status === 'success') {
      return;
    }

    setFieldErrors({});
    setBannerMessage('');

    const parsed = verifyEmailInputSchema.safeParse({ email, otpCode });
    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'otpCode' && !nextErrors.otpCode) {
          nextErrors.otpCode = translateValidationMessage(issue.message, messages);
        }
      }
      setFieldErrors(nextErrors);
      setStatus('error');
      setBannerMessage(t('auth.verifyEmail.clientMissingOtp'));
      return;
    }

    setStatus('loading');

    try {
      const response = await fetch('/api/v1/auth/verify-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(parsed.data),
      });

      if (response.ok) {
        await response.json().catch(() => null);
        clearPendingVerificationHint();
        setStatus('success');
        setBannerMessage(t('auth.verifyEmail.successDescription'));
        setResendNotice(null);
        return;
      }

      const errorBody = (await response.json().catch(() => ({}))) as ApiErrorPayload;
      const serverCode = errorBody.error?.code;

      if (response.status === 429 || serverCode === 'RATE_LIMITED') {
        const retryHeader = Number(response.headers.get('Retry-After') ?? '60');
        const waitSeconds =
          Number.isFinite(retryHeader) && retryHeader > 0 ? Math.ceil(retryHeader) : 60;
        setVerifyRetryAfter(waitSeconds);
        setStatus('rate_limited');
        setBannerMessage(
          translateApiError(
            {
              code: 'RATE_LIMITED',
              message: errorBody.error?.message,
              retryAfterSeconds: waitSeconds,
            },
            messages,
          ),
        );
        return;
      }

      const nextErrors = translateFieldDetails<'otpCode'>(errorBody.error?.details, messages);
      setFieldErrors(nextErrors);
      setStatus('error');
      setBannerMessage(
        translateApiError(
          {
            code: serverCode,
            message: errorBody.error?.message,
            fallbackKey: 'auth.verifyEmail.fallbackVerifyError',
          },
          messages,
        ),
      );
    } catch {
      setStatus('error');
      setBannerMessage(t('auth.common.networkError'));
    }
  }

  async function handleResendOtp() {
    if (resendLoading || resendCooldown > 0 || status === 'success' || !email.trim()) {
      return;
    }

    setResendNotice(null);
    setResendLoading(true);
    try {
      const response = await fetch('/api/v1/auth/resend-verification', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email }),
      });

      if (response.ok) {
        const data = (await response.json()) as ResendSuccessPayload;
        const now = Date.now();
        setClockNowMs(now);
        setManualCooldownEndsAt(now + (data.cooldownSeconds || DEFAULT_COOLDOWN_SECONDS) * 1000);
        savePendingVerificationHint({
          email,
          savedAt: now,
          sentAt: now,
          notice: data.message,
        });
        setResendNotice({ variant: 'success', text: t('auth.verifyEmail.resendSuccess') });
        setOtpCode('');
        return;
      }

      const errorBody = (await response.json().catch(() => ({}))) as ApiErrorPayload;

      if (response.status === 429 || errorBody.error?.code === 'RATE_LIMITED') {
        const retryHeader = Number(response.headers.get('Retry-After') ?? '60');
        const waitSeconds =
          Number.isFinite(retryHeader) && retryHeader > 0 ? Math.ceil(retryHeader) : 60;
        const now = Date.now();
        setClockNowMs(now);
        setManualCooldownEndsAt(now + waitSeconds * 1000);
        const translated = translateApiError(
          {
            code: 'RATE_LIMITED',
            message: errorBody.error?.message,
            retryAfterSeconds: waitSeconds,
          },
          messages,
        );
        setResendNotice({
          variant: 'warning',
          text: translated,
        });
        return;
      }

      setResendNotice({
        variant: 'destructive',
        text: translateApiError(
          {
            code: errorBody.error?.code,
            message: errorBody.error?.message,
            fallbackKey: 'auth.verifyEmail.fallbackResendError',
          },
          messages,
        ),
      });
    } catch {
      setResendNotice({
        variant: 'destructive',
        text: t('auth.verifyEmail.resendNetworkError'),
      });
    } finally {
      setResendLoading(false);
    }
  }

  if (status === 'success') {
    return (
      <Card className="w-full shadow-md">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <MailCheck className="size-6" aria-hidden="true" />
          </div>
          <CardTitle>{t('auth.verifyEmail.successHeading')}</CardTitle>
          <CardDescription>{t('auth.verifyEmail.successDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert variant="success" aria-live="polite">
            <CheckCircle2 aria-hidden="true" />
            <div>
              <AlertTitle>{t('auth.verifyEmail.successAlertTitle')}</AlertTitle>
              <AlertDescription>{t('auth.verifyEmail.successAlertBody')}</AlertDescription>
            </div>
          </Alert>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button asChild className="w-full px-3">
              <Link href="/login">{t('auth.verifyEmail.loginNow')}</Link>
            </Button>
            <Button asChild variant="outline" className="w-full px-3">
              <Link href="/">{t('auth.verifyEmail.goHome')}</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!pendingHint) {
    return (
      <Card className="w-full shadow-md">
        <CardHeader className="space-y-1">
          <CardTitle>{t('auth.verifyEmail.heading')}</CardTitle>
          <CardDescription>{t('auth.verifyEmail.emptyDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Button asChild className="w-full px-3">
            <Link href="/login">{t('auth.login.submit')}</Link>
          </Button>
          <Button asChild variant="outline" className="w-full px-3">
            <Link href="/register">{t('auth.register.submit')}</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const isSubmitting = status === 'loading';
  const hasSentCode = pendingHint.sentAt > 0;

  return (
    <Card className="w-full shadow-md">
      <CardHeader className="space-y-1">
        <CardTitle>{t('auth.verifyEmail.heading')}</CardTitle>
        <CardDescription>
          {pendingHint.sentAt > 0 ? (
            <>
              {t('auth.verifyEmail.sentDescriptionPrefix')}{' '}
              <span className="font-medium text-foreground">{email}</span>
              {t('auth.verifyEmail.sentDescriptionSuffix')}
            </>
          ) : (
            <>
              {t('auth.verifyEmail.pendingDescriptionPrefix')}{' '}
              <span className="font-medium text-foreground">{email}</span>
              {t('auth.verifyEmail.pendingDescriptionSuffix')}
            </>
          )}
        </CardDescription>
      </CardHeader>

      <CardContent>
        <div aria-live="polite" className="mb-4 space-y-3">
          {initialNotice && status === 'idle' && !resendNotice ? (
            <Alert variant={pendingHint.sentAt > 0 ? 'success' : 'warning'}>
              {pendingHint.sentAt > 0 ? (
                <CheckCircle2 aria-hidden="true" />
              ) : (
                <AlertCircle aria-hidden="true" />
              )}
              <div>
                <AlertTitle>
                  {pendingHint.sentAt > 0
                    ? t('auth.verifyEmail.initialNoticeTitleSent')
                    : t('auth.verifyEmail.initialNoticeTitleUnverified')}
                </AlertTitle>
                <AlertDescription>{initialNotice}</AlertDescription>
              </div>
            </Alert>
          ) : null}

          {status === 'rate_limited' ? (
            <Alert variant="warning">
              <Clock aria-hidden="true" />
              <div>
                <AlertTitle>{t('auth.common.rateLimitTitle')}</AlertTitle>
                <AlertDescription>
                  {bannerMessage}
                  {verifyRetryAfter > 0 ? (
                    <span className="mt-1 block font-medium">
                      {tCount(
                        'auth.common.rateLimitRemainingOne',
                        'auth.common.rateLimitRemainingOther',
                        verifyRetryAfter,
                        { seconds: verifyRetryAfter },
                      )}
                    </span>
                  ) : null}
                </AlertDescription>
              </div>
            </Alert>
          ) : null}

          {status === 'error' && bannerMessage ? (
            <Alert variant="destructive">
              <AlertCircle aria-hidden="true" />
              <div>
                <AlertTitle>{t('auth.verifyEmail.errorTitle')}</AlertTitle>
                <AlertDescription>{bannerMessage}</AlertDescription>
              </div>
            </Alert>
          ) : null}

          {resendNotice ? (
            <Alert variant={resendNotice.variant}>
              {resendNotice.variant === 'success' ? (
                <CheckCircle2 aria-hidden="true" />
              ) : resendNotice.variant === 'warning' ? (
                <Clock aria-hidden="true" />
              ) : (
                <AlertCircle aria-hidden="true" />
              )}
              <AlertDescription className="mt-0">{resendNotice.text}</AlertDescription>
            </Alert>
          ) : null}
        </div>

        {hasSentCode ? (
          <>
            <form onSubmit={handleVerifySubmit} noValidate className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="otpCode">{t('auth.verifyEmail.otpLabel')}</Label>
                <SixDigitCodeInput
                  id="otpCode"
                  name="otpCode"
                  value={otpCode}
                  onChange={(nextValue) => {
                    setOtpCode(nextValue);
                    clearFieldError('otpCode');
                  }}
                  disabled={isSubmitting}
                  masked={false}
                  autoFocus
                  ariaInvalid={Boolean(fieldErrors.otpCode)}
                  ariaDescribedBy={fieldErrors.otpCode ? 'otpCode-error' : undefined}
                  groupAriaLabel={t('auth.verifyEmail.otpLabel')}
                />
                {fieldErrors.otpCode ? (
                  <p id="otpCode-error" role="alert" className="text-xs text-destructive">
                    {fieldErrors.otpCode}
                  </p>
                ) : null}
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={isSubmitting || verifyRetryAfter > 0 || otpCode.length !== 6}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    {t('auth.verifyEmail.submitting')}
                  </>
                ) : verifyRetryAfter > 0 ? (
                  t('auth.common.retryInSeconds', { seconds: verifyRetryAfter })
                ) : (
                  t('auth.verifyEmail.submit')
                )}
              </Button>
            </form>

            <div className="mt-5 flex flex-col items-center gap-2 border-t pt-4">
              <p className="text-xs text-muted-foreground">{t('auth.verifyEmail.resendPrompt')}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResendOtp}
                disabled={resendLoading || resendCooldown > 0 || isSubmitting}
              >
                {resendLoading ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    {t('auth.verifyEmail.resendingButton')}
                  </>
                ) : resendCooldown > 0 ? (
                  <>
                    <Clock className="size-3.5" aria-hidden="true" />
                    {t('auth.verifyEmail.resendCooldownButton', { seconds: resendCooldown })}
                  </>
                ) : (
                  <>
                    <RotateCw className="size-3.5" aria-hidden="true" />
                    {t('auth.verifyEmail.resendButton')}
                  </>
                )}
              </Button>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <Button
              type="button"
              size="lg"
              className="w-full"
              onClick={handleResendOtp}
              disabled={resendLoading || resendCooldown > 0 || isSubmitting}
            >
              {resendLoading ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  {t('auth.verifyEmail.sendingCodeButton')}
                </>
              ) : resendCooldown > 0 ? (
                <>
                  <Clock className="size-4" aria-hidden="true" />
                  {t('auth.verifyEmail.resendCooldownButton', { seconds: resendCooldown })}
                </>
              ) : (
                <>
                  <Mail className="size-4" aria-hidden="true" />
                  {t('auth.verifyEmail.sendCodeButton')}
                </>
              )}
            </Button>
          </div>
        )}
      </CardContent>

      <CardFooter className="flex justify-center border-t pt-4 text-sm text-muted-foreground">
        <Link href="/login" className="font-medium text-primary hover:underline">
          {t('auth.common.backToLoginPage')}
        </Link>
      </CardFooter>
    </Card>
  );
}
