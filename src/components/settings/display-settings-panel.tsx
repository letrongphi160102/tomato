'use client';

import * as React from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  Monitor,
  Moon,
  Sun,
} from 'lucide-react';

import { useDisplayPreferences } from '@/components/settings/display-preferences-context';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { authFetch } from '@/lib/auth-client';
import type { I18nKey, Locale } from '@/lib/i18n';
import { translateApiError } from '@/lib/i18n/error-translator';
import { formatLocalizedDateTime } from '@/lib/i18n/formatters';
import { useI18n } from '@/lib/i18n/locale-context';
import type { UiThemeMode } from '@/lib/ui-preferences';
import { cn } from '@/lib/utils';

interface TimezoneResponseDto {
  readonly timezone: string | null;
  readonly effectiveTimezone: string;
  readonly timezoneChangedAt: string | null;
  readonly canChangeTimezoneAt: string | null;
}

interface ApiErrorPayload {
  readonly error?: {
    readonly code?: string;
    readonly message?: string;
  };
}

const CURATED_TIMEZONE_VALUES: readonly string[] = [
  'Asia/Ho_Chi_Minh',
  'Asia/Bangkok',
  'Asia/Singapore',
  'Asia/Jakarta',
  'Asia/Manila',
  'Asia/Hong_Kong',
  'Asia/Taipei',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Asia/Kolkata',
  'Asia/Dubai',
  'Australia/Sydney',
  'Australia/Melbourne',
  'Pacific/Auckland',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Moscow',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Sao_Paulo',
  'UTC',
] as const;

function formatTimezoneOptionLabel(tz: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      timeZoneName: 'shortOffset',
    }).formatToParts(new Date());
    const offset = parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
    const prettyName = tz.replaceAll('_', ' ');
    return offset ? `${prettyName} (${offset})` : prettyName;
  } catch {
    return tz.replaceAll('_', ' ');
  }
}

interface ThemeOptionCardSpec {
  readonly mode: UiThemeMode;
  readonly labelKey: I18nKey;
  readonly descriptionKey: I18nKey;
  readonly icon: React.ComponentType<{ readonly className?: string }>;
}

const THEME_OPTIONS: readonly ThemeOptionCardSpec[] = [
  {
    mode: 'light',
    labelKey: 'settings.display.themeLightLabel',
    descriptionKey: 'settings.display.themeLightDescription',
    icon: Sun,
  },
  {
    mode: 'dark',
    labelKey: 'settings.display.themeDarkLabel',
    descriptionKey: 'settings.display.themeDarkDescription',
    icon: Moon,
  },
  {
    mode: 'system',
    labelKey: 'settings.display.themeSystemLabel',
    descriptionKey: 'settings.display.themeSystemDescription',
    icon: Monitor,
  },
] as const;

interface LanguageOptionCardSpec {
  readonly locale: Locale;
  readonly codeBadge: 'VI' | 'EN';
  readonly nativeLabel: string;
  readonly sampleGreeting: string;
  readonly descriptionKey: I18nKey;
}

const LANGUAGE_OPTIONS: readonly LanguageOptionCardSpec[] = [
  {
    locale: 'vi',
    codeBadge: 'VI',
    nativeLabel: 'Tiếng Việt',
    sampleGreeting: 'Xin chào!',
    descriptionKey: 'settings.display.languageViDescription',
  },
  {
    locale: 'en',
    codeBadge: 'EN',
    nativeLabel: 'English',
    sampleGreeting: 'Hello!',
    descriptionKey: 'settings.display.languageEnDescription',
  },
] as const;

function ThemeMiniPreview({ mode }: { readonly mode: UiThemeMode }) {
  if (mode === 'system') {
    return (
      <div
        aria-hidden="true"
        className="grid h-20 w-full grid-cols-2 overflow-hidden rounded-lg border border-border/80 shadow-2xs"
      >
        <div className="flex flex-col justify-between bg-[#ffffff] p-2">
          <div className="h-2 w-8 rounded-full bg-[#e5e7eb]" />
          <div className="space-y-1">
            <div className="h-2.5 w-11 rounded-md bg-[#f3f4f6]" />
            <div className="ml-auto h-2.5 w-9 rounded-md bg-[#dc2626]" />
          </div>
        </div>
        <div className="flex flex-col justify-between border-l border-white/10 bg-[#181a20] p-2">
          <div className="h-2 w-8 rounded-full bg-[#2b2f3a]" />
          <div className="space-y-1">
            <div className="h-2.5 w-11 rounded-md bg-[#262a34]" />
            <div className="ml-auto h-2.5 w-9 rounded-md bg-[#e0483d]" />
          </div>
        </div>
      </div>
    );
  }

  const isDark = mode === 'dark';
  return (
    <div
      aria-hidden="true"
      className={cn(
        'flex h-20 w-full flex-col justify-between overflow-hidden rounded-lg border p-2.5 shadow-2xs',
        isDark ? 'border-white/15 bg-[#181a20]' : 'border-black/10 bg-[#ffffff]',
      )}
    >
      <div className="flex items-center justify-between">
        <div className={cn('h-2 w-12 rounded-full', isDark ? 'bg-[#2e3340]' : 'bg-[#e5e7eb]')} />
        <div className={cn('size-3 rounded-full', isDark ? 'bg-[#e0483d]' : 'bg-[#dc2626]')} />
      </div>
      <div className="space-y-1.5">
        <div className={cn('h-2.5 w-3/5 rounded-md', isDark ? 'bg-[#262a34]' : 'bg-[#f3f4f6]')} />
        <div
          className={cn('ml-auto h-2.5 w-2/5 rounded-md', isDark ? 'bg-[#e0483d]' : 'bg-[#dc2626]')}
        />
      </div>
    </div>
  );
}

function LanguageMiniPreview({
  codeBadge,
  sampleGreeting,
  isSelected,
}: {
  readonly codeBadge: 'VI' | 'EN';
  readonly sampleGreeting: string;
  readonly isSelected: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      className="flex h-16 w-full items-center justify-between overflow-hidden rounded-lg border border-border/80 bg-muted/35 px-3.5 shadow-2xs"
    >
      <div className="flex items-center gap-2.5">
        <span
          className={cn(
            'inline-flex h-8 min-w-10 items-center justify-center rounded-lg border px-2 font-mono text-xs font-bold tracking-wider transition-colors',
            isSelected
              ? 'border-primary/40 bg-primary text-primary-foreground'
              : 'border-border bg-background text-foreground',
          )}
        >
          {codeBadge}
        </span>
        <span className="text-sm font-medium leading-relaxed text-foreground">
          {sampleGreeting}
        </span>
      </div>

      <div className="flex flex-col items-end gap-1.5">
        <div className="h-2 w-10 rounded-full bg-muted-foreground/20" />
        <div
          className={cn(
            'h-2 w-6 rounded-full transition-colors',
            isSelected ? 'bg-primary/70' : 'bg-muted-foreground/30',
          )}
        />
      </div>
    </div>
  );
}

function isFutureIsoTimestamp(iso: string | null | undefined): boolean {
  if (!iso) {
    return false;
  }
  const targetMs = Date.parse(iso);
  return Number.isFinite(targetMs) && targetMs > Date.now();
}

export function DisplaySettingsPanel() {
  const { preferences, resolvedTheme, setThemeMode } = useDisplayPreferences();
  const { locale, messages, setLocale, t } = useI18n();
  const messagesRef = React.useRef(messages);
  React.useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const [timezoneState, setTimezoneState] = React.useState<TimezoneResponseDto | null>(null);
  const [selectedTimezone, setSelectedTimezone] = React.useState<string>('Asia/Ho_Chi_Minh');
  const [cooldownActive, setCooldownActive] = React.useState(false);
  const [loadingTimezone, setLoadingTimezone] = React.useState(true);
  const [savingTimezone, setSavingTimezone] = React.useState(false);
  const [timezoneNotice, setTimezoneNotice] = React.useState<{
    readonly variant: 'success' | 'destructive';
    readonly message: string;
  } | null>(null);

  const detectedBrowserTz = React.useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
    } catch {
      return null;
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    async function loadTimezone() {
      try {
        const res = await authFetch('/api/v1/users/me/timezone', { method: 'GET' });
        if (!active) {
          return;
        }
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as ApiErrorPayload;
          setTimezoneNotice({
            variant: 'destructive',
            message: translateApiError(
              {
                code: errJson.error?.code,
                message: errJson.error?.message,
                fallbackKey: 'settings.display.timezoneLoadError',
              },
              messagesRef.current,
            ),
          });
          return;
        }
        const data = (await res.json()) as TimezoneResponseDto;
        setTimezoneState(data);
        setSelectedTimezone(data.effectiveTimezone);
        setCooldownActive(isFutureIsoTimestamp(data.canChangeTimezoneAt));
      } catch {
        if (active) {
          setTimezoneNotice({
            variant: 'destructive',
            message: messagesRef.current.settings.display.timezoneLoadError,
          });
        }
      } finally {
        if (active) {
          setLoadingTimezone(false);
        }
      }
    }
    void loadTimezone();
    return () => {
      active = false;
    };
  }, []);

  const effectiveTimezone = timezoneState?.effectiveTimezone ?? null;

  const timezoneOptions = React.useMemo(() => {
    const ordered = new Set<string>();
    if (effectiveTimezone) {
      ordered.add(effectiveTimezone);
    }
    if (detectedBrowserTz) {
      ordered.add(detectedBrowserTz);
    }
    for (const tz of CURATED_TIMEZONE_VALUES) {
      ordered.add(tz);
    }
    return Array.from(ordered).map((tz) => ({
      value: tz,
      label: formatTimezoneOptionLabel(tz),
    }));
  }, [detectedBrowserTz, effectiveTimezone]);

  async function handleSaveTimezone(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingTimezone || !selectedTimezone) {
      return;
    }
    setSavingTimezone(true);
    setTimezoneNotice(null);
    try {
      const res = await authFetch('/api/v1/users/me/timezone', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ timezone: selectedTimezone, mode: 'manual' }),
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as ApiErrorPayload;
        setTimezoneNotice({
          variant: 'destructive',
          message: translateApiError(
            {
              code: errJson.error?.code,
              message: errJson.error?.message,
              fallbackKey: 'settings.display.timezoneSaveError',
            },
            messages,
          ),
        });
        return;
      }
      const updated = (await res.json()) as TimezoneResponseDto;
      setTimezoneState(updated);
      setSelectedTimezone(updated.effectiveTimezone);
      setCooldownActive(isFutureIsoTimestamp(updated.canChangeTimezoneAt));
      setTimezoneNotice({
        variant: 'success',
        message: t('settings.display.timezoneSavedSuccess'),
      });
    } catch {
      setTimezoneNotice({
        variant: 'destructive',
        message: t('settings.display.timezoneSaveError'),
      });
    } finally {
      setSavingTimezone(false);
    }
  }

  const handleThemeKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      event.key !== 'ArrowRight' &&
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp'
    ) {
      return;
    }
    event.preventDefault();
    const currentIndex = THEME_OPTIONS.findIndex((opt) => opt.mode === preferences.theme);
    const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const nextIndex = (currentIndex + delta + THEME_OPTIONS.length) % THEME_OPTIONS.length;
    const nextOption = THEME_OPTIONS[nextIndex];
    if (nextOption) {
      setThemeMode(nextOption.mode);
    }
  };

  const handleLanguageKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      event.key !== 'ArrowRight' &&
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp'
    ) {
      return;
    }
    event.preventDefault();
    const currentIndex = LANGUAGE_OPTIONS.findIndex((opt) => opt.locale === locale);
    const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const nextIndex = (currentIndex + delta + LANGUAGE_OPTIONS.length) % LANGUAGE_OPTIONS.length;
    const nextOption = LANGUAGE_OPTIONS[nextIndex];
    if (nextOption) {
      void setLocale(nextOption.locale);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="shadow-sm">
        <CardHeader className="border-b pb-4">
          <CardTitle className="text-lg">{t('settings.display.themeTitle')}</CardTitle>
          <CardDescription>{t('settings.display.themeDescription')}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-4 pt-6">
          <div
            role="radiogroup"
            aria-label={t('settings.display.themeRadioGroupAria')}
            onKeyDown={handleThemeKeyDown}
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-3"
          >
            {THEME_OPTIONS.map((option) => {
              const isSelected = preferences.theme === option.mode;
              const Icon = option.icon;
              return (
                <button
                  key={option.mode}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setThemeMode(option.mode)}
                  className={cn(
                    'group relative flex flex-col rounded-2xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected
                      ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                      : 'border-border/80 bg-card hover:border-border hover:bg-muted/40',
                  )}
                >
                  <ThemeMiniPreview mode={option.mode} />

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold leading-relaxed text-foreground">
                      <Icon
                        className={cn(
                          'size-4 shrink-0',
                          isSelected ? 'text-primary' : 'text-muted-foreground',
                        )}
                      />
                      <span>{t(option.labelKey)}</span>
                    </span>

                    <span
                      aria-hidden="true"
                      className={cn(
                        'inline-flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                        isSelected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-muted-foreground/35 bg-background',
                      )}
                    >
                      {isSelected ? <Check className="size-3" /> : null}
                    </span>
                  </div>

                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {t(option.descriptionKey)}
                  </p>
                </button>
              );
            })}
          </div>

          {preferences.theme === 'system' ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t('settings.display.systemFollowingPrefix')}{' '}
              <strong className="font-semibold text-foreground">
                {resolvedTheme === 'dark'
                  ? t('settings.display.themeDarkLabel')
                  : t('settings.display.themeLightLabel')}
              </strong>{' '}
              {t('settings.display.systemFollowingSuffix')}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card className="shadow-sm">
        <CardHeader className="border-b pb-4">
          <div className="flex items-center gap-2">
            <Globe className="size-5 text-primary" aria-hidden="true" />
            <CardTitle className="text-lg">{t('settings.display.languageTitle')}</CardTitle>
          </div>
          <CardDescription>{t('settings.display.languageDescription')}</CardDescription>
        </CardHeader>

        <CardContent className="pt-6">
          <div
            role="radiogroup"
            aria-label={t('settings.display.languageRadioGroupAria')}
            onKeyDown={handleLanguageKeyDown}
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2"
          >
            {LANGUAGE_OPTIONS.map((option) => {
              const isSelected = locale === option.locale;
              return (
                <button
                  key={option.locale}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => void setLocale(option.locale)}
                  className={cn(
                    'group relative flex flex-col rounded-2xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected
                      ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                      : 'border-border/80 bg-card hover:border-border hover:bg-muted/40',
                  )}
                >
                  <LanguageMiniPreview
                    codeBadge={option.codeBadge}
                    sampleGreeting={option.sampleGreeting}
                    isSelected={isSelected}
                  />

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold leading-relaxed text-foreground">
                      {option.nativeLabel}
                    </span>

                    <span
                      aria-hidden="true"
                      className={cn(
                        'inline-flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                        isSelected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-muted-foreground/35 bg-background',
                      )}
                    >
                      {isSelected ? <Check className="size-3" /> : null}
                    </span>
                  </div>

                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {t(option.descriptionKey)}
                  </p>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-sm">
        <CardHeader className="border-b pb-4">
          <div className="flex items-center gap-2">
            <Clock className="size-5 text-primary" aria-hidden="true" />
            <CardTitle className="text-lg">{t('settings.display.timezoneTitle')}</CardTitle>
          </div>
          <CardDescription>{t('settings.display.timezoneDescription')}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-4 pt-6">
          {timezoneNotice ? (
            <Alert variant={timezoneNotice.variant}>
              {timezoneNotice.variant === 'success' ? (
                <CheckCircle2 aria-hidden="true" />
              ) : (
                <AlertCircle aria-hidden="true" />
              )}
              <AlertDescription>{timezoneNotice.message}</AlertDescription>
            </Alert>
          ) : null}

          {loadingTimezone ? (
            <div className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
              <span>{t('common.actions.loading')}</span>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSaveTimezone(e)} className="space-y-4">
              <div className="space-y-2">
                <label
                  htmlFor="display-timezone-select"
                  className="block text-sm font-medium text-foreground"
                >
                  {t('settings.display.timezoneSelectLabel')}
                </label>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <select
                    id="display-timezone-select"
                    value={selectedTimezone}
                    disabled={savingTimezone || cooldownActive}
                    onChange={(event) => {
                      setSelectedTimezone(event.target.value);
                      setTimezoneNotice(null);
                    }}
                    className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground shadow-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60 sm:max-w-md"
                  >
                    {timezoneOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>

                  <Button
                    type="submit"
                    disabled={
                      savingTimezone ||
                      cooldownActive ||
                      selectedTimezone === timezoneState?.effectiveTimezone
                    }
                    className="shrink-0"
                  >
                    {savingTimezone ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        {t('settings.display.timezoneSaving')}
                      </>
                    ) : (
                      t('settings.display.timezoneSaveButton')
                    )}
                  </Button>
                </div>
              </div>

              {timezoneState ? (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t('settings.display.timezoneCurrentHint', {
                    timezone: formatTimezoneOptionLabel(timezoneState.effectiveTimezone),
                  })}
                </p>
              ) : null}

              {cooldownActive && timezoneState?.canChangeTimezoneAt ? (
                <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-300">
                  {t('settings.display.timezoneCooldownHint', {
                    time: formatLocalizedDateTime(timezoneState.canChangeTimezoneAt, locale),
                  })}
                </p>
              ) : null}
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
