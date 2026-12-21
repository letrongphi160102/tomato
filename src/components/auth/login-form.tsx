'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, CheckCircle2, Clock, Loader2, ShieldAlert } from 'lucide-react';

import { PasswordInput } from '@/components/auth/password-input';
import { savePendingVerificationHint } from '@/components/auth/pending-verification-storage';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { markAccessTokenFresh } from '@/lib/auth-client';
import { translateApiError, translateFieldDetails, translateValidationMessage } from '@/lib/i18n';
import { useI18n, useT } from '@/lib/i18n/locale-context';
import { loginInputSchema } from '@/modules/auth/auth.schemas';

function SecurityCheckPlaceholder() {
  const t = useT();
  return (
    <div
      aria-hidden="true"
      className="flex min-h-[65px] items-center justify-center rounded-md border border-dashed border-border/70 bg-muted/20 p-2 text-xs text-muted-foreground"
    >
      {t('auth.securityCheck.loading')}
    </div>
  );
}

const TurnstileWidget = dynamic(
  () => import('@/components/auth/turnstile-widget').then((m) => m.TurnstileWidget),
  {
    ssr: false,
    loading: () => <SecurityCheckPlaceholder />,
  },
);

interface ApiErrorPayload {
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
    readonly requireCaptcha?: boolean;
    readonly details?: readonly { readonly field?: string; readonly message: string }[];
  };
}

type FormStatus = 'idle' | 'loading' | 'success' | 'error' | 'rate_limited';
type FieldErrors = Partial<Record<'email' | 'password' | 'captchaToken', string>>;

export interface LoginFormProps {
  readonly nextPath: string;
  readonly turnstileSiteKey: string;
  readonly cspNonce?: string;
}

export function LoginForm({ nextPath, turnstileSiteKey, cspNonce }: LoginFormProps) {
  const router = useRouter();
  const { messages, t, tCount } = useI18n();

  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [requireCaptcha, setRequireCaptcha] = React.useState(false);
  const [captchaToken, setCaptchaToken] = React.useState('');
  const [turnstileResetSignal, setTurnstileResetSignal] = React.useState(0);

  const [status, setStatus] = React.useState<FormStatus>('idle');
  const [errorCode, setErrorCode] = React.useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = React.useState('');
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

    const clientParsed = loginInputSchema.safeParse({
      email,
      password,
      ...(requireCaptcha ? { captchaToken } : {}),
    });
    if (!clientParsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of clientParsed.error.issues) {
        const key = issue.path[0] as keyof FieldErrors | undefined;
        if (key && !nextErrors[key]) {
          nextErrors[key] = translateValidationMessage(issue.message, messages);
        }
      }
      setFieldErrors(nextErrors);
      setStatus('error');
      setBannerMessage(t('auth.login.clientMissingCredentials'));
      return;
    }

    if (requireCaptcha && !captchaToken.trim()) {
      const notice = t('auth.login.captchaRequiredNotice');
      setFieldErrors({ captchaToken: notice });
      setStatus('error');
      setErrorCode('CAPTCHA_REQUIRED');
      setBannerMessage(notice);
      return;
    }

    setStatus('loading');

    try {
      const response = await fetch('/api/v1/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email,
          password,
          ...(requireCaptcha && captchaToken ? { captchaToken } : {}),
        }),
      });

      if (response.ok) {
        await response.json().catch(() => null);
        markAccessTokenFresh();
        setStatus('success');
        setBannerMessage(t('auth.login.successTitle'));
        if (nextPath === '/science_museum' || nextPath.startsWith('/science_museum/')) {
          // Crosses scoped CSP boundary so /science_museum/** acquires 'wasm-unsafe-eval' + blob: connect-src.
          window.location.assign(nextPath);
          return;
        }
        router.replace(nextPath);
        router.refresh();
        return;
      }

      const errorBody = (await response.json().catch(() => ({}))) as ApiErrorPayload;
      const serverCode = errorBody.error?.code ?? null;
      const serverRequiresCaptcha =
        errorBody.error?.requireCaptcha === true ||
        serverCode === 'CAPTCHA_REQUIRED' ||
        serverCode === 'CAPTCHA_INVALID';

      if (serverRequiresCaptcha) {
        setRequireCaptcha(true);
      }
      if (requireCaptcha || serverRequiresCaptcha) {
        setTurnstileResetSignal((prev) => prev + 1);
      }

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

      // If the account email is unverified, stash the email in sessionStorage and redirect straight to the OTP page.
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

      const translatedMessage = translateApiError(
        {
          code: serverCode,
          message: errorBody.error?.message,
          fallbackKey: 'auth.login.fallbackError',
        },
        messages,
      );

      const nextErrors = translateFieldDetails<keyof FieldErrors>(
        errorBody.error?.details,
        messages,
      );
      if (serverCode === 'CAPTCHA_REQUIRED' || serverCode === 'CAPTCHA_INVALID') {
        nextErrors.captchaToken = translatedMessage;
      }

      setFieldErrors(nextErrors);
      setErrorCode(serverCode);
      setStatus('error');
      setBannerMessage(translatedMessage);
    } catch {
      if (requireCaptcha) {
        setTurnstileResetSignal((prev) => prev + 1);
      }
      setStatus('error');
      setErrorCode(null);
      setBannerMessage(t('auth.common.networkError'));
    }
  }

  const isSubmitting = status === 'loading';
  const isBlocked = isSubmitting || retryAfterSeconds > 0 || status === 'success';

  return (
    <div className="w-full space-y-5 rounded-2xl border border-border/75 bg-card p-6 shadow-[0_2px_18px_-8px_rgba(0,0,0,0.09)] dark:shadow-[0_2px_16px_-4px_rgba(0,0,0,0.4)] sm:p-7">
      <div className="space-y-1">
        <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-[22px]">
          {t('auth.login.heading')}
        </h2>
      </div>

      <div aria-live="polite" className="space-y-3 empty:hidden">
        {status === 'success' ? (
          <Alert variant="success">
            <CheckCircle2 aria-hidden="true" />
            <div>
              <AlertTitle>{t('auth.login.successTitle')}</AlertTitle>
              <AlertDescription>{t('auth.login.successDescription')}</AlertDescription>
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
          <Alert variant={errorCode === 'ACCOUNT_LOCKED' ? 'warning' : 'destructive'}>
            <AlertCircle aria-hidden="true" />
            <div>
              <AlertTitle>
                {errorCode === 'ACCOUNT_LOCKED'
                  ? t('auth.login.errorTitleLocked')
                  : errorCode === 'ACCOUNT_SUSPENDED'
                    ? t('auth.login.errorTitleSuspended')
                    : t('auth.login.errorTitleDefault')}
              </AlertTitle>
              <AlertDescription>
                {bannerMessage}
                {errorCode === 'ACCOUNT_LOCKED' ? (
                  <span className="mt-1.5 block">
                    <Link href="/forgot-password" className="font-medium underline">
                      {t('auth.login.unlockViaResetLink')}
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
          <Label htmlFor="login-email">{t('auth.common.emailLabel')}</Label>
          <Input
            id="login-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder={t('auth.common.emailPlaceholder')}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              clearFieldError('email');
            }}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
            className="h-11 rounded-xl"
            required
          />
          {fieldErrors.email ? (
            <p id="login-email-error" role="alert" className="text-xs text-destructive">
              {fieldErrors.email}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="login-password">{t('auth.common.passwordLabel')}</Label>
          <PasswordInput
            id="login-password"
            name="password"
            autoComplete="current-password"
            placeholder={t('auth.common.passwordPlaceholder')}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              clearFieldError('password');
            }}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.password)}
            aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
            className="h-11 rounded-xl"
            required
          />
          {fieldErrors.password ? (
            <p id="login-password-error" role="alert" className="text-xs text-destructive">
              {fieldErrors.password}
            </p>
          ) : null}
        </div>

        {requireCaptcha ? (
          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-500/35 dark:bg-amber-950/40">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-900 dark:text-amber-200">
              <ShieldAlert
                className="size-4 shrink-0 text-amber-700 dark:text-amber-400"
                aria-hidden="true"
              />
              <span>{t('auth.login.captchaPromptBanner')}</span>
            </div>
            <TurnstileWidget
              siteKey={turnstileSiteKey}
              nonce={cspNonce}
              resetSignal={turnstileResetSignal}
              onTokenChange={(token) => {
                setCaptchaToken(token);
                if (token) {
                  clearFieldError('captchaToken');
                }
              }}
            />
            {fieldErrors.captchaToken ? (
              <p id="login-captcha-error" role="alert" className="text-xs text-destructive">
                {fieldErrors.captchaToken}
              </p>
            ) : null}
          </div>
        ) : null}

        <Button type="submit" size="lg" className="h-11 w-full rounded-full" disabled={isBlocked}>
          {isSubmitting ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              {t('auth.login.submitting')}
            </>
          ) : retryAfterSeconds > 0 ? (
            t('auth.common.retryInSeconds', { seconds: retryAfterSeconds })
          ) : (
            t('auth.login.submit')
          )}
        </Button>

        <div className="pt-1 text-center">
          <Link
            href="/forgot-password"
            className="text-sm font-medium text-foreground transition-colors hover:text-primary hover:underline"
          >
            {t('auth.login.forgotPasswordLink')}
          </Link>
        </div>
      </form>

      <div className="border-t pt-5">
        <Button asChild variant="outline" size="lg" className="h-11 w-full rounded-full">
          <Link href="/register">{t('auth.login.createAccountLink')}</Link>
        </Button>
      </div>
    </div>
  );
}
