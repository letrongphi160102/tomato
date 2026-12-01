'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, Clock, KeyRound, Loader2, MailCheck } from 'lucide-react';

import { savePendingVerificationHint } from '@/components/auth/pending-verification-storage';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { translateApiError, translateFieldDetails, translateValidationMessage } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/locale-context';
import { forgotPasswordInputSchema } from '@/modules/auth/auth.schemas';

interface ApiErrorPayload {
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
    readonly details?: readonly { readonly field?: string; readonly message: string }[];
  };
}

interface ForgotPasswordSuccessPayload {
  readonly message: string;
  readonly expiresInMinutes: number;
}

type FormStatus = 'idle' | 'loading' | 'success' | 'error' | 'rate_limited';
type FieldErrors = Partial<Record<'email', string>>;

export function ForgotPasswordForm() {
  const router = useRouter();
  const { messages, t, tCount } = useI18n();

  const [email, setEmail] = React.useState('');
  const [submittedEmail, setSubmittedEmail] = React.useState('');
  const [status, setStatus] = React.useState<FormStatus>('idle');
  const [errorCode, setErrorCode] = React.useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = React.useState('');
  const [expiresInMinutes, setExpiresInMinutes] = React.useState(15);
  const [fieldErrors, setFieldErrors] = React.useState<FieldErrors>({});
  const [retryAfterSeconds, setRetryAfterSeconds] = React.useState(0);

  React.useEffect(() => {
    if (retryAfterSeconds <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setRetryAfterSeconds((prev) => {
        if (prev <= 1) {
          setStatus((current) => (current === 'rate_limited' ? 'idle' : current));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryAfterSeconds]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'loading' || retryAfterSeconds > 0) {
      return;
    }

    setFieldErrors({});
    setBannerMessage('');
    setErrorCode(null);

    const clientParsed = forgotPasswordInputSchema.safeParse({ email });
    if (!clientParsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of clientParsed.error.issues) {
        if (issue.path[0] === 'email' && !nextErrors.email) {
          nextErrors.email = translateValidationMessage(issue.message, messages);
        }
      }
      setFieldErrors(nextErrors);
      setStatus('error');
      setBannerMessage(nextErrors.email ?? t('auth.forgotPassword.clientInvalidEmail'));
      return;
    }

    setStatus('loading');

    try {
      const response = await fetch('/api/v1/auth/forgot-password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: clientParsed.data.email,
        }),
      });

      if (response.ok) {
        const data = (await response.json()) as ForgotPasswordSuccessPayload;
        const minutes = data.expiresInMinutes || 15;
        setSubmittedEmail(clientParsed.data.email);
        setExpiresInMinutes(minutes);
        setStatus('success');
        setBannerMessage(t('auth.forgotPassword.successAlertBody', { minutes }));
        return;
      }

      const errorBody = (await response.json().catch(() => ({}))) as ApiErrorPayload;
      const serverCode = errorBody.error?.code ?? null;

      if (response.status === 429 || serverCode === 'RATE_LIMITED') {
        const retryHeader = Number(response.headers.get('Retry-After') ?? '60');
        const waitSeconds =
          Number.isFinite(retryHeader) && retryHeader > 0 ? Math.ceil(retryHeader) : 60;
        setRetryAfterSeconds(waitSeconds);
        setStatus('rate_limited');
        setErrorCode('RATE_LIMITED');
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

      if (serverCode === 'EMAIL_NOT_VERIFIED') {
        savePendingVerificationHint({
          email: clientParsed.data.email,
          savedAt: Date.now(),
          sentAt: 0,
          notice: errorBody.error?.message ?? '',
        });
        router.push('/verify-email');
        return;
      }

      const nextErrors = translateFieldDetails<'email'>(errorBody.error?.details, messages);
      setFieldErrors(nextErrors);
      setErrorCode(serverCode);
      setStatus('error');
      setBannerMessage(
        translateApiError(
          {
            code: serverCode,
            message: errorBody.error?.message,
            fallbackKey: 'auth.forgotPassword.fallbackError',
          },
          messages,
        ),
      );
    } catch {
      setStatus('error');
      setErrorCode(null);
      setBannerMessage(t('auth.common.networkError'));
    }
  }

  if (status === 'success') {
    return (
      <Card className="w-full shadow-md">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <MailCheck className="size-6" aria-hidden="true" />
          </div>
          <CardTitle>{t('auth.forgotPassword.successHeading')}</CardTitle>
          <CardDescription>
            {t('auth.forgotPassword.successSubtitlePrefix')}{' '}
            <span className="font-medium text-foreground">{submittedEmail}</span>.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <Alert variant="success" aria-live="polite">
            <CheckCircle2 aria-hidden="true" />
            <div>
              <AlertTitle>{t('auth.forgotPassword.successAlertTitle')}</AlertTitle>
              <AlertDescription>
                {t('auth.forgotPassword.successAlertBody', { minutes: expiresInMinutes })}
              </AlertDescription>
            </div>
          </Alert>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button asChild className="w-full px-3">
              <Link href="/login">{t('auth.common.backToLogin')}</Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full px-3"
              onClick={() => {
                setStatus('idle');
                setBannerMessage('');
                setErrorCode(null);
              }}
            >
              {t('auth.forgotPassword.tryAnotherEmail')}
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const isSubmitting = status === 'loading';
  const isBlocked = isSubmitting || retryAfterSeconds > 0;

  return (
    <Card className="w-full shadow-md">
      <CardHeader className="space-y-1 text-center">
        <CardTitle>{t('auth.forgotPassword.heading')}</CardTitle>
        <CardDescription>{t('auth.forgotPassword.description')}</CardDescription>
      </CardHeader>

      <CardContent>
        <div aria-live="polite" className="mb-4 space-y-3">
          {status === 'rate_limited' ? (
            <Alert variant="warning">
              <Clock aria-hidden="true" />
              <div>
                <AlertTitle>{t('auth.common.rateLimitTitle')}</AlertTitle>
                <AlertDescription>
                  {bannerMessage}
                  {retryAfterSeconds > 0 ? (
                    <span className="mt-1 block font-medium">
                      {tCount(
                        'auth.common.rateLimitRemainingOne',
                        'auth.common.rateLimitRemainingOther',
                        retryAfterSeconds,
                        { seconds: retryAfterSeconds },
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
                <AlertTitle>
                  {errorCode === 'NOT_FOUND'
                    ? t('auth.forgotPassword.errorTitleNotFound')
                    : errorCode === 'ACCOUNT_SUSPENDED'
                      ? t('auth.forgotPassword.errorTitleSuspended')
                      : t('auth.forgotPassword.errorTitleDefault')}
                </AlertTitle>
                <AlertDescription>
                  {bannerMessage}
                  {errorCode === 'NOT_FOUND' ? (
                    <span className="mt-1.5 block">
                      {t('auth.forgotPassword.noAccountPrompt')}{' '}
                      <Link href="/register" className="font-medium underline">
                        {t('auth.forgotPassword.registerNow')}
                      </Link>
                    </span>
                  ) : null}
                </AlertDescription>
              </div>
            </Alert>
          ) : null}
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="forgot-email">{t('auth.common.emailLabel')}</Label>
            <Input
              id="forgot-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder={t('auth.common.emailPlaceholder')}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (fieldErrors.email) {
                  setFieldErrors({});
                }
              }}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'forgot-email-error' : undefined}
              required
            />
            {fieldErrors.email ? (
              <p id="forgot-email-error" role="alert" className="text-xs text-destructive">
                {fieldErrors.email}
              </p>
            ) : null}
          </div>

          <Button type="submit" size="lg" className="w-full" disabled={isBlocked}>
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                {t('auth.forgotPassword.submitting')}
              </>
            ) : retryAfterSeconds > 0 ? (
              t('auth.common.retryInSeconds', { seconds: retryAfterSeconds })
            ) : (
              <>
                <KeyRound className="size-4" aria-hidden="true" />
                {t('auth.forgotPassword.submit')}
              </>
            )}
          </Button>
        </form>
      </CardContent>

      <CardFooter className="flex flex-col gap-2 border-t pt-4 text-center text-sm text-muted-foreground">
        <p>
          {t('auth.forgotPassword.rememberedPrompt')}{' '}
          <Link href="/login" className="font-medium text-primary hover:underline">
            {t('auth.common.backToLogin')}
          </Link>
        </p>
      </CardFooter>
    </Card>
  );
}
