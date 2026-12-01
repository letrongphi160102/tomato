'use client';

import * as React from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Clock, KeyRound, Loader2, ShieldAlert } from 'lucide-react';

import { PasswordInput } from '@/components/auth/password-input';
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
import { translateApiError, translateFieldDetails, translateValidationMessage } from '@/lib/i18n';
import { useI18n } from '@/lib/i18n/locale-context';
import { resetPasswordInputSchema } from '@/modules/auth/auth.schemas';

interface ApiErrorPayload {
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
    readonly details?: readonly { readonly field?: string; readonly message: string }[];
  };
}

type FormStatus = 'idle' | 'loading' | 'success' | 'error' | 'rate_limited';
type FieldErrors = Partial<Record<'newPassword' | 'confirmPassword', string>>;

// Keep the password reset token exclusively in JS memory (never in localStorage or sessionStorage)
// so `useSyncExternalStore` can read it synchronously and strip `?token=` from browser history without cascading renders.
let inMemoryResetToken: string | null = null;
const resetTokenListeners = new Set<() => void>();

function notifyResetTokenListeners(): void {
  for (const listener of resetTokenListeners) {
    listener();
  }
}

function subscribeResetToken(listener: () => void): () => void {
  resetTokenListeners.add(listener);
  return () => {
    resetTokenListeners.delete(listener);
  };
}

function getClientResetTokenSnapshot(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const params = new URLSearchParams(window.location.search);
  const tokenFromQuery = params.get('token')?.trim() ?? '';
  if (tokenFromQuery) {
    inMemoryResetToken = tokenFromQuery;
  } else if (inMemoryResetToken === null) {
    inMemoryResetToken = '';
  }
  return inMemoryResetToken;
}

function clearInMemoryResetToken(): void {
  inMemoryResetToken = '';
  notifyResetTokenListeners();
}

const getServerResetTokenSnapshot = (): string | null => null;

export function ResetPasswordForm() {
  const { messages, t, tCount } = useI18n();
  const tokenSnapshot = React.useSyncExternalStore(
    subscribeResetToken,
    getClientResetTokenSnapshot,
    getServerResetTokenSnapshot,
  );
  const tokenInitialized = tokenSnapshot !== null;
  const resetToken = tokenSnapshot ?? '';

  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');

  const [status, setStatus] = React.useState<FormStatus>('idle');
  const [errorCode, setErrorCode] = React.useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<FieldErrors>({});
  const [retryAfterSeconds, setRetryAfterSeconds] = React.useState(0);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('token')) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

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

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'loading' || retryAfterSeconds > 0 || status === 'success') {
      return;
    }

    setFieldErrors({});
    setBannerMessage('');
    setErrorCode(null);

    if (newPassword !== confirmPassword) {
      setFieldErrors({ confirmPassword: t('auth.common.confirmPasswordMismatchField') });
      setStatus('error');
      setBannerMessage(t('auth.common.confirmPasswordMismatchBanner'));
      return;
    }

    const clientParsed = resetPasswordInputSchema.safeParse({
      token: resetToken,
      newPassword,
    });
    if (!clientParsed.success) {
      const nextErrors: FieldErrors = {};
      let tokenIssueMessage: string | null = null;
      for (const issue of clientParsed.error.issues) {
        if (issue.path[0] === 'newPassword' && !nextErrors.newPassword) {
          nextErrors.newPassword = translateValidationMessage(issue.message, messages);
        } else if (issue.path[0] === 'token' && !tokenIssueMessage) {
          tokenIssueMessage = translateValidationMessage(issue.message, messages);
        }
      }
      setFieldErrors(nextErrors);
      setErrorCode(tokenIssueMessage ? 'TOKEN_INVALID' : 'VALIDATION_ERROR');
      setStatus('error');
      setBannerMessage(
        nextErrors.newPassword ?? tokenIssueMessage ?? t('errors.api.VALIDATION_ERROR'),
      );
      return;
    }

    setStatus('loading');

    try {
      const response = await fetch('/api/v1/auth/reset-password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          token: resetToken,
          newPassword,
        }),
      });

      if (response.ok) {
        await response.json().catch(() => null);
        clearInMemoryResetToken();
        setNewPassword('');
        setConfirmPassword('');
        setStatus('success');
        setBannerMessage(t('auth.resetPassword.successAlertBody'));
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

      const nextErrors = translateFieldDetails<'newPassword'>(errorBody.error?.details, messages);
      setFieldErrors(nextErrors);
      setErrorCode(serverCode);
      setStatus('error');
      setBannerMessage(
        translateApiError(
          {
            code: serverCode,
            message: errorBody.error?.message,
            fallbackKey: 'auth.resetPassword.fallbackError',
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

  if (!tokenInitialized) {
    return (
      <Card className="w-full shadow-md">
        <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
          <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{t('common.actions.loading')}</p>
        </CardContent>
      </Card>
    );
  }

  if (status === 'success') {
    return (
      <Card className="w-full shadow-md">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 className="size-6" aria-hidden="true" />
          </div>
          <CardTitle>{t('auth.resetPassword.successHeading')}</CardTitle>
          <CardDescription>{t('auth.resetPassword.successSubtitle')}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <Alert variant="success" aria-live="polite">
            <CheckCircle2 aria-hidden="true" />
            <div>
              <AlertTitle>{t('auth.resetPassword.successAlertTitle')}</AlertTitle>
              <AlertDescription>{t('auth.resetPassword.successAlertBody')}</AlertDescription>
            </div>
          </Alert>

          <Button asChild size="lg" className="w-full">
            <Link href="/login" rel="noreferrer">
              {t('auth.resetPassword.loginWithNewPassword')}
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!resetToken) {
    return (
      <Card className="w-full shadow-md">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
            <ShieldAlert className="size-6" aria-hidden="true" />
          </div>
          <CardTitle>{t('auth.resetPassword.invalidLinkTitle')}</CardTitle>
          <CardDescription>{t('auth.resetPassword.invalidLinkDescription')}</CardDescription>
        </CardHeader>

        <CardContent className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Button asChild className="w-full px-3">
            <Link href="/forgot-password" rel="noreferrer">
              {t('auth.resetPassword.requestNewLink')}
            </Link>
          </Button>
          <Button asChild variant="outline" className="w-full px-3">
            <Link href="/login" rel="noreferrer">
              {t('auth.common.backToLogin')}
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const isSubmitting = status === 'loading';
  const isBlocked = isSubmitting || retryAfterSeconds > 0;
  const isTokenError = errorCode === 'TOKEN_INVALID' || errorCode === 'TOKEN_EXPIRED';

  return (
    <Card className="w-full shadow-md">
      <CardHeader className="space-y-1 text-center">
        <CardTitle>{t('auth.resetPassword.heading')}</CardTitle>
        <CardDescription>{t('auth.resetPassword.description')}</CardDescription>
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
                  {errorCode === 'TOKEN_EXPIRED'
                    ? t('auth.resetPassword.errorTitleExpired')
                    : errorCode === 'TOKEN_INVALID'
                      ? t('auth.resetPassword.errorTitleInvalid')
                      : t('auth.resetPassword.errorTitleDefault')}
                </AlertTitle>
                <AlertDescription>
                  {bannerMessage}
                  {isTokenError ? (
                    <span className="mt-1.5 block">
                      <Link
                        href="/forgot-password"
                        rel="noreferrer"
                        className="font-medium underline"
                      >
                        {t('auth.resetPassword.requestNewLinkFull')}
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
            <Label htmlFor="reset-new-password">{t('auth.common.newPasswordLabel')}</Label>
            <PasswordInput
              id="reset-new-password"
              name="newPassword"
              autoComplete="new-password"
              placeholder={t('auth.common.newPasswordPlaceholder')}
              value={newPassword}
              onChange={(event) => {
                setNewPassword(event.target.value);
                clearFieldError('newPassword');
              }}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.newPassword)}
              aria-describedby={
                fieldErrors.newPassword ? 'reset-new-password-error' : 'reset-new-password-hint'
              }
              required
            />
            <p
              id="reset-new-password-hint"
              className="text-xs leading-relaxed text-muted-foreground"
            >
              {t('auth.common.passwordPolicyHint')}
            </p>
            {fieldErrors.newPassword ? (
              <p id="reset-new-password-error" role="alert" className="text-xs text-destructive">
                {fieldErrors.newPassword}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reset-confirm-password">
              {t('auth.common.confirmNewPasswordLabel')}
            </Label>
            <PasswordInput
              id="reset-confirm-password"
              name="confirmPassword"
              autoComplete="new-password"
              placeholder={t('auth.common.confirmNewPasswordPlaceholder')}
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                clearFieldError('confirmPassword');
              }}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              aria-describedby={
                fieldErrors.confirmPassword ? 'reset-confirm-password-error' : undefined
              }
              required
            />
            {fieldErrors.confirmPassword ? (
              <p
                id="reset-confirm-password-error"
                role="alert"
                className="text-xs text-destructive"
              >
                {fieldErrors.confirmPassword}
              </p>
            ) : null}
          </div>

          <Button type="submit" size="lg" className="w-full" disabled={isBlocked}>
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                {t('auth.resetPassword.submitting')}
              </>
            ) : retryAfterSeconds > 0 ? (
              t('auth.common.retryInSeconds', { seconds: retryAfterSeconds })
            ) : (
              <>
                <KeyRound className="size-4" aria-hidden="true" />
                {t('auth.resetPassword.submit')}
              </>
            )}
          </Button>
        </form>
      </CardContent>

      <CardFooter className="flex justify-center border-t pt-4 text-sm text-muted-foreground">
        <Link href="/login" rel="noreferrer" className="font-medium text-primary hover:underline">
          {t('auth.common.backToLoginPage')}
        </Link>
      </CardFooter>
    </Card>
  );
}
