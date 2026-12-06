'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
} from 'lucide-react';

import { PasswordInput } from '@/components/auth/password-input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { SixDigitCodeInput } from '@/components/ui/six-digit-code-input';
import { authFetch } from '@/lib/auth-client';
import {
  translateApiError,
  translateFieldDetails,
  translateValidationMessage,
} from '@/lib/i18n/error-translator';
import { useI18n } from '@/lib/i18n/locale-context';
import {
  changePasswordInputSchema,
  verifyPasswordChangeOtpInputSchema,
} from '@/modules/auth/auth.schemas';

interface ApiErrorPayload {
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
    readonly details?: readonly { readonly field?: string; readonly message: string }[];
  };
}

interface RequestOtpSuccessPayload {
  readonly message: string;
  readonly cooldownSeconds: number;
  readonly expiresInMinutes: number;
}

interface VerifyOtpSuccessPayload {
  readonly verified: true;
  readonly expiresInMinutes: number;
  readonly message: string;
}

interface ChangePasswordSuccessPayload {
  readonly changed: true;
  readonly revokedOtherSessionsCount: number;
  readonly message: string;
}

type ChangePasswordPhase = 'verify_otp' | 'update_password';
type SubmitStatus = 'idle' | 'loading' | 'success' | 'error' | 'rate_limited';
type FieldErrors = Partial<
  Record<'otpCode' | 'currentPassword' | 'newPassword' | 'confirmPassword', string>
>;

export interface ChangePasswordCardProps {
  readonly onPasswordChanged?: () => Promise<void> | void;
}

const DEFAULT_OTP_COOLDOWN_SECONDS = 60;
const DEFAULT_TICKET_TTL_MINUTES = 10;

function formatCountdown(totalSeconds: number): string {
  const safeSeconds = Math.max(0, totalSeconds);
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ChangePasswordCard({ onPasswordChanged }: ChangePasswordCardProps) {
  const { messages, t, tCount } = useI18n();
  const messagesRef = React.useRef(messages);
  React.useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  const router = useRouter();

  const [phase, setPhase] = React.useState<ChangePasswordPhase>('verify_otp');

  // Step 1: Email verification via 6-digit code (revealed only after code is requested & sent)
  const [otpSent, setOtpSent] = React.useState(false);
  const [otpCode, setOtpCode] = React.useState('');
  const [otpRequesting, setOtpRequesting] = React.useState(false);
  const [otpCooldownSeconds, setOtpCooldownSeconds] = React.useState(0);
  const [otpNotice, setOtpNotice] = React.useState<{
    readonly variant: 'success' | 'warning' | 'destructive';
    readonly text: string;
  } | null>(null);

  // Step 2: Set new password (unlocked only after the server issues a single-use HttpOnly ticket)
  const [ticketRemainingSeconds, setTicketRemainingSeconds] = React.useState(0);
  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');

  const [status, setStatus] = React.useState<SubmitStatus>('idle');
  const [bannerMessage, setBannerMessage] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<FieldErrors>({});
  const [submitRetryAfterSeconds, setSubmitRetryAfterSeconds] = React.useState(0);

  const resetToVerification = React.useCallback((warningMessage?: string) => {
    setPhase('verify_otp');
    setOtpSent(false);
    setTicketRemainingSeconds(0);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setOtpCode('');
    setFieldErrors({});
    if (warningMessage) {
      setStatus('error');
      setBannerMessage(warningMessage);
    } else {
      setStatus('idle');
      setBannerMessage('');
    }
  }, []);

  React.useEffect(() => {
    if (otpCooldownSeconds <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setOtpCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpCooldownSeconds]);

  React.useEffect(() => {
    if (submitRetryAfterSeconds <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setSubmitRetryAfterSeconds((prev) => {
        if (prev <= 1) {
          setStatus((current) => (current === 'rate_limited' ? 'idle' : current));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [submitRetryAfterSeconds]);

  React.useEffect(() => {
    if (phase !== 'update_password' || ticketRemainingSeconds <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setTicketRemainingSeconds((prev) => {
        if (prev <= 1) {
          resetToVerification(
            messagesRef.current.settings.security.changePassword.ticketExpiredNotice,
          );
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, ticketRemainingSeconds, resetToVerification]);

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

  async function handleRequestOtp() {
    if (otpRequesting || otpCooldownSeconds > 0 || status === 'loading') {
      return;
    }

    setOtpRequesting(true);
    setOtpNotice(null);
    if (status === 'success' || status === 'error') {
      setStatus('idle');
      setBannerMessage('');
    }

    try {
      const response = await authFetch('/api/v1/auth/change-password/request-otp', {
        method: 'POST',
      });

      if (response.status === 401) {
        router.replace('/login?next=/settings/security');
        return;
      }

      if (response.ok) {
        const data = (await response.json()) as RequestOtpSuccessPayload;
        setOtpSent(true);
        setOtpCode('');
        setOtpCooldownSeconds(data.cooldownSeconds || DEFAULT_OTP_COOLDOWN_SECONDS);
        setOtpNotice({
          variant: 'success',
          text: t('settings.security.changePassword.otpSentSuccess'),
        });
        return;
      }

      const errorBody = (await response.json().catch(() => ({}))) as ApiErrorPayload;
      const serverMessage = translateApiError(
        {
          code: errorBody.error?.code,
          message: errorBody.error?.message,
          fallbackKey: 'settings.security.changePassword.otpSendError',
        },
        messages,
      );

      if (response.status === 429 || errorBody.error?.code === 'RATE_LIMITED') {
        const retryHeader = Number(response.headers.get('Retry-After') ?? '60');
        const waitSeconds =
          Number.isFinite(retryHeader) && retryHeader > 0 ? Math.ceil(retryHeader) : 60;
        setOtpCooldownSeconds(waitSeconds);
        setOtpNotice({
          variant: 'warning',
          text: serverMessage,
        });
        return;
      }

      setOtpNotice({
        variant: 'destructive',
        text: serverMessage,
      });
    } catch {
      setOtpNotice({
        variant: 'destructive',
        text: t('settings.security.changePassword.networkError'),
      });
    } finally {
      setOtpRequesting(false);
    }
  }

  async function handleVerifyOtpSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'loading' || submitRetryAfterSeconds > 0) {
      return;
    }

    setFieldErrors({});
    setBannerMessage('');

    const parsed = verifyPasswordChangeOtpInputSchema.safeParse({ otpCode });
    if (!parsed.success) {
      const otpError = parsed.error.issues[0]?.message
        ? translateValidationMessage(parsed.error.issues[0].message, messages)
        : t('settings.security.changePassword.otpClientRequired');
      setFieldErrors({ otpCode: otpError });
      setStatus('error');
      setBannerMessage(otpError);
      return;
    }

    setStatus('loading');

    try {
      const response = await authFetch('/api/v1/auth/change-password/verify-otp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ otpCode: parsed.data.otpCode }),
      });

      if (response.status === 401) {
        router.replace('/login?next=/settings/security');
        return;
      }

      if (response.ok) {
        const data = (await response.json()) as VerifyOtpSuccessPayload;
        const ttlMinutes = data.expiresInMinutes || DEFAULT_TICKET_TTL_MINUTES;
        setOtpCode('');
        setOtpSent(false);
        setOtpNotice(null);
        setFieldErrors({});
        setBannerMessage('');
        setStatus('idle');
        setTicketRemainingSeconds(ttlMinutes * 60);
        setPhase('update_password');
        return;
      }

      const errorBody = (await response.json().catch(() => ({}))) as ApiErrorPayload;
      const serverCode = errorBody.error?.code;
      const serverMessage = translateApiError(
        {
          code: errorBody.error?.code,
          message: errorBody.error?.message,
          fallbackKey: 'settings.security.changePassword.verifyFallbackError',
        },
        messages,
      );

      if (response.status === 429 || serverCode === 'RATE_LIMITED') {
        const retryHeader = Number(response.headers.get('Retry-After') ?? '60');
        const waitSeconds =
          Number.isFinite(retryHeader) && retryHeader > 0 ? Math.ceil(retryHeader) : 60;
        setSubmitRetryAfterSeconds(waitSeconds);
        setStatus('rate_limited');
        setBannerMessage(serverMessage);
        return;
      }

      const translatedDetails = translateFieldDetails(errorBody.error?.details, messages);
      const nextErrors: FieldErrors = {};
      if (translatedDetails.otpCode) {
        nextErrors.otpCode = translatedDetails.otpCode;
      }
      setFieldErrors(nextErrors);
      setStatus('error');
      setBannerMessage(serverMessage);
    } catch {
      setStatus('error');
      setBannerMessage(t('auth.common.networkError'));
    }
  }

  async function handleChangePasswordSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'loading' || submitRetryAfterSeconds > 0) {
      return;
    }

    setFieldErrors({});
    setBannerMessage('');

    if (newPassword !== confirmPassword) {
      setFieldErrors({ confirmPassword: t('auth.common.confirmPasswordMismatchField') });
      setStatus('error');
      setBannerMessage(t('auth.common.confirmPasswordMismatchBanner'));
      return;
    }

    const clientParsed = changePasswordInputSchema.safeParse({
      currentPassword,
      newPassword,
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
      setBannerMessage(t('settings.security.changePassword.clientCheckFields'));
      return;
    }

    setStatus('loading');

    try {
      const response = await authFetch('/api/v1/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });

      if (response.status === 401) {
        router.replace('/login?next=/settings/security');
        return;
      }

      if (response.ok) {
        const data = (await response.json()) as ChangePasswordSuccessPayload;
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setOtpCode('');
        setOtpSent(false);
        setOtpNotice(null);
        setTicketRemainingSeconds(0);
        setPhase('verify_otp');
        setStatus('success');
        setBannerMessage(
          data.revokedOtherSessionsCount > 0
            ? tCount(
                'settings.security.changePassword.updateSuccessWithCountOne',
                'settings.security.changePassword.updateSuccessWithCountOther',
                data.revokedOtherSessionsCount,
              )
            : t('settings.security.changePassword.updateSuccessBody'),
        );
        await onPasswordChanged?.();
        return;
      }

      const errorBody = (await response.json().catch(() => ({}))) as ApiErrorPayload;
      const serverCode = errorBody.error?.code;
      const serverMessage = translateApiError(
        {
          code: errorBody.error?.code,
          message: errorBody.error?.message,
          fallbackKey: 'settings.security.changePassword.updateFallbackError',
        },
        messages,
      );

      if (response.status === 429 || serverCode === 'RATE_LIMITED') {
        const retryHeader = Number(response.headers.get('Retry-After') ?? '60');
        const waitSeconds =
          Number.isFinite(retryHeader) && retryHeader > 0 ? Math.ceil(retryHeader) : 60;
        setSubmitRetryAfterSeconds(waitSeconds);
        setStatus('rate_limited');
        setBannerMessage(serverMessage);
        return;
      }

      // If the ticket is expired, invalid, or exceeded current-password attempts -> require email re-verification.
      if (response.status === 403) {
        resetToVerification(serverMessage);
        return;
      }

      const translatedDetails = translateFieldDetails(errorBody.error?.details, messages);
      const nextErrors: FieldErrors = {};
      for (const field of [
        'otpCode',
        'currentPassword',
        'newPassword',
        'confirmPassword',
      ] as const) {
        if (translatedDetails[field]) {
          nextErrors[field] = translatedDetails[field];
        }
      }

      setFieldErrors(nextErrors);
      setStatus('error');
      setBannerMessage(serverMessage);
    } catch {
      setStatus('error');
      setBannerMessage(t('auth.common.networkError'));
    }
  }

  const isSubmitting = status === 'loading';
  const isBlocked = isSubmitting || submitRetryAfterSeconds > 0;
  const isUpdatingPassword = phase === 'update_password';

  return (
    <Card className="gap-0 overflow-hidden rounded-2xl border-border/60 py-0 shadow-xs sm:rounded-3xl">
      <CardHeader className="border-b border-border/50 px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
          >
            <KeyRound className="size-4.5" />
          </span>
          <div className="min-w-0 space-y-1">
            <CardTitle className="text-base sm:text-lg">
              {t('settings.security.changePassword.title')}
            </CardTitle>
            <CardDescription className="text-xs leading-relaxed sm:text-sm">
              {t('settings.security.changePassword.description')}
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-5 px-4 py-4 sm:px-6 sm:py-5">
        <div aria-live="polite" className="space-y-3">
          {otpNotice ? (
            <Alert variant={otpNotice.variant}>
              {otpNotice.variant === 'success' ? (
                <CheckCircle2 aria-hidden="true" />
              ) : otpNotice.variant === 'warning' ? (
                <Clock aria-hidden="true" />
              ) : (
                <AlertCircle aria-hidden="true" />
              )}
              <AlertDescription className="mt-0">{otpNotice.text}</AlertDescription>
            </Alert>
          ) : null}

          {status === 'success' && bannerMessage ? (
            <Alert variant="success">
              <ShieldCheck aria-hidden="true" />
              <div>
                <AlertTitle>{t('settings.security.changePassword.updateSuccessTitle')}</AlertTitle>
                <AlertDescription>{bannerMessage}</AlertDescription>
              </div>
            </Alert>
          ) : null}

          {status === 'rate_limited' && bannerMessage ? (
            <Alert variant="warning">
              <Clock aria-hidden="true" />
              <div>
                <AlertTitle>{t('auth.common.rateLimitTitle')}</AlertTitle>
                <AlertDescription>
                  {bannerMessage}
                  {submitRetryAfterSeconds > 0 ? (
                    <span className="mt-1 block font-medium">
                      {tCount(
                        'auth.common.rateLimitRemainingOne',
                        'auth.common.rateLimitRemainingOther',
                        submitRetryAfterSeconds,
                        { seconds: submitRetryAfterSeconds },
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
                  {isUpdatingPassword
                    ? t('settings.security.changePassword.updateErrorTitle')
                    : t('settings.security.changePassword.verifyErrorTitle')}
                </AlertTitle>
                <AlertDescription>{bannerMessage}</AlertDescription>
              </div>
            </Alert>
          ) : null}
        </div>

        {!isUpdatingPassword ? (
          <div className="space-y-5">
            <div className="flex flex-col gap-3 rounded-2xl border border-border/60 bg-muted/25 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4">
              <div className="min-w-0 space-y-0.5 text-sm">
                <p className="font-medium text-foreground">
                  {t('settings.security.changePassword.step1Title')}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t('settings.security.changePassword.step1Description')}
                </p>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleRequestOtp()}
                disabled={otpRequesting || otpCooldownSeconds > 0 || isSubmitting}
                className="h-10 w-full shrink-0 rounded-xl sm:h-9 sm:w-auto"
              >
                {otpRequesting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    {t('settings.security.changePassword.sendingOtpButton')}
                  </>
                ) : otpCooldownSeconds > 0 ? (
                  <>
                    <Clock className="size-4" aria-hidden="true" />
                    {t('settings.security.changePassword.resendOtpCooldown', {
                      seconds: otpCooldownSeconds,
                    })}
                  </>
                ) : (
                  <>
                    <Mail className="size-4" aria-hidden="true" />
                    {t('settings.security.changePassword.sendOtpButton')}
                  </>
                )}
              </Button>
            </div>

            {otpSent ? (
              <form onSubmit={handleVerifyOtpSubmit} noValidate className="space-y-4">
                <div className="space-y-2 sm:max-w-sm">
                  <Label htmlFor="change-otp-code">
                    {t('settings.security.changePassword.otpLabel')}
                  </Label>
                  <SixDigitCodeInput
                    id="change-otp-code"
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
                    ariaDescribedBy={fieldErrors.otpCode ? 'change-otp-code-error' : undefined}
                    groupAriaLabel={t('settings.security.changePassword.otpLabel')}
                  />
                  {fieldErrors.otpCode ? (
                    <p id="change-otp-code-error" role="alert" className="text-xs text-destructive">
                      {fieldErrors.otpCode}
                    </p>
                  ) : null}
                </div>

                <div className="flex justify-end pt-1">
                  <Button
                    type="submit"
                    disabled={isBlocked || otpCode.length !== 6}
                    className="h-10 w-full rounded-xl sm:h-9 sm:w-auto"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        {t('settings.security.changePassword.verifyingButton')}
                      </>
                    ) : submitRetryAfterSeconds > 0 ? (
                      t('auth.common.retryInSeconds', { seconds: submitRetryAfterSeconds })
                    ) : (
                      <>
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                        {t('settings.security.changePassword.verifyButton')}
                      </>
                    )}
                  </Button>
                </div>
              </form>
            ) : null}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-center gap-2 rounded-xl border border-emerald-600/30 bg-emerald-50/80 p-3.5 text-sm text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-950/45 dark:text-emerald-200">
              <CheckCircle2
                className="size-4 shrink-0 text-emerald-700 dark:text-emerald-400"
                aria-hidden="true"
              />
              <span>
                {t('settings.security.changePassword.ticketRemainingBanner')}{' '}
                <strong className="font-mono">{formatCountdown(ticketRemainingSeconds)}</strong>
              </span>
            </div>

            <form onSubmit={handleChangePasswordSubmit} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="change-current-password">
                  {t('settings.security.changePassword.currentPasswordLabel')}
                </Label>
                <PasswordInput
                  id="change-current-password"
                  name="currentPassword"
                  autoComplete="current-password"
                  placeholder={t('settings.security.changePassword.currentPasswordPlaceholder')}
                  className="h-10 rounded-xl text-base sm:text-sm"
                  value={currentPassword}
                  onChange={(event) => {
                    setCurrentPassword(event.target.value);
                    clearFieldError('currentPassword');
                  }}
                  disabled={isSubmitting}
                  aria-invalid={Boolean(fieldErrors.currentPassword)}
                  aria-describedby={
                    fieldErrors.currentPassword ? 'change-current-password-error' : undefined
                  }
                  required
                />
                {fieldErrors.currentPassword ? (
                  <p
                    id="change-current-password-error"
                    role="alert"
                    className="text-xs text-destructive"
                  >
                    {fieldErrors.currentPassword}
                  </p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="change-new-password">
                    {t('settings.security.changePassword.newPasswordLabel')}
                  </Label>
                  <PasswordInput
                    id="change-new-password"
                    name="newPassword"
                    autoComplete="new-password"
                    placeholder={t('settings.security.changePassword.newPasswordPlaceholder')}
                    className="h-10 rounded-xl text-base sm:text-sm"
                    value={newPassword}
                    onChange={(event) => {
                      setNewPassword(event.target.value);
                      clearFieldError('newPassword');
                    }}
                    disabled={isSubmitting}
                    aria-invalid={Boolean(fieldErrors.newPassword)}
                    aria-describedby={
                      fieldErrors.newPassword
                        ? 'change-new-password-error'
                        : 'change-new-password-hint'
                    }
                    required
                  />
                  {fieldErrors.newPassword ? (
                    <p
                      id="change-new-password-error"
                      role="alert"
                      className="text-xs text-destructive"
                    >
                      {fieldErrors.newPassword}
                    </p>
                  ) : (
                    <p id="change-new-password-hint" className="text-xs text-muted-foreground">
                      {t('settings.security.changePassword.newPasswordHint')}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="change-confirm-password">
                    {t('settings.security.changePassword.confirmPasswordLabel')}
                  </Label>
                  <PasswordInput
                    id="change-confirm-password"
                    name="confirmPassword"
                    autoComplete="new-password"
                    placeholder={t('settings.security.changePassword.confirmPasswordPlaceholder')}
                    className="h-10 rounded-xl text-base sm:text-sm"
                    value={confirmPassword}
                    onChange={(event) => {
                      setConfirmPassword(event.target.value);
                      clearFieldError('confirmPassword');
                    }}
                    disabled={isSubmitting}
                    aria-invalid={Boolean(fieldErrors.confirmPassword)}
                    aria-describedby={
                      fieldErrors.confirmPassword ? 'change-confirm-password-error' : undefined
                    }
                    required
                  />
                  {fieldErrors.confirmPassword ? (
                    <p
                      id="change-confirm-password-error"
                      role="alert"
                      className="text-xs text-destructive"
                    >
                      {fieldErrors.confirmPassword}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <Button
                  type="submit"
                  disabled={isBlocked}
                  className="h-10 w-full rounded-xl sm:h-9 sm:w-auto"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      {t('settings.security.changePassword.updatingButton')}
                    </>
                  ) : submitRetryAfterSeconds > 0 ? (
                    t('auth.common.retryInSeconds', { seconds: submitRetryAfterSeconds })
                  ) : (
                    <>
                      <KeyRound className="size-4" aria-hidden="true" />
                      {t('settings.security.changePassword.updateButton')}
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
