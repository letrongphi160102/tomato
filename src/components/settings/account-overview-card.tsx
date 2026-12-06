'use client';

import Link from 'next/link';
import { ArrowRight, CheckCircle2, KeyRound, MonitorSmartphone, Pencil } from 'lucide-react';

import { UserAvatar } from '@/components/profile/user-avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useT } from '@/lib/i18n/locale-context';
import type { PublicUserProfile } from '@/modules/auth/session.service';

export interface AccountOverviewCardProps {
  readonly user: PublicUserProfile;
  readonly avatarUrl?: string | null;
}

export function AccountOverviewCard({ user, avatarUrl = null }: AccountOverviewCardProps) {
  const t = useT();

  const genderLabel =
    user.gender === 'male'
      ? t('common.gender.male')
      : user.gender === 'female'
        ? t('common.gender.female')
        : t('common.gender.other');

  const statusLabel =
    user.status === 'active'
      ? t('common.accountStatus.active')
      : user.status === 'pending_verification'
        ? t('common.accountStatus.pendingVerification')
        : user.status === 'locked'
          ? t('common.accountStatus.locked')
          : user.status === 'suspended'
            ? t('common.accountStatus.suspended')
            : t('common.accountStatus.deleted');

  return (
    <div className="space-y-5 sm:space-y-6">
      <Card className="gap-0 overflow-hidden rounded-2xl border-border/60 py-0 shadow-xs sm:rounded-3xl">
        <CardHeader className="flex flex-col gap-3 border-b border-border/50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-5">
          <div className="min-w-0 space-y-1">
            <CardTitle className="text-base sm:text-lg">{t('settings.account.title')}</CardTitle>
            <CardDescription className="text-xs leading-relaxed sm:text-sm">
              {t('settings.account.description')}
            </CardDescription>
          </div>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-10 w-full shrink-0 rounded-xl sm:h-9 sm:w-fit"
          >
            <Link href="/settings/profile">
              <Pencil className="size-3.5" aria-hidden="true" />
              <span>{t('settings.account.editProfile')}</span>
            </Link>
          </Button>
        </CardHeader>

        <CardContent className="space-y-5 px-4 py-4 sm:space-y-6 sm:px-6 sm:py-6">
          <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
              <UserAvatar fullName={user.fullName} avatarUrl={avatarUrl} size="lg" />
              <div className="min-w-0">
                <p className="truncate text-base font-semibold text-foreground sm:text-lg">
                  {user.fullName}
                </p>
                <p className="truncate text-sm text-muted-foreground">@{user.username}</p>
              </div>
            </div>

            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald-600/30 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/50 dark:text-emerald-300">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              {statusLabel}
            </span>
          </div>

          <dl className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/60 bg-muted/20">
            <div className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-xs text-muted-foreground sm:text-sm">
                {t('settings.account.fullNameLabel')}
              </dt>
              <dd className="break-words text-sm font-medium text-foreground">{user.fullName}</dd>
            </div>
            <div className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-xs text-muted-foreground sm:text-sm">
                {t('settings.account.handleLabel')}
              </dt>
              <dd className="break-words text-sm font-medium text-foreground">@{user.username}</dd>
            </div>
            <div className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-xs text-muted-foreground sm:text-sm">
                {t('settings.account.genderLabel')}
              </dt>
              <dd className="text-sm font-medium text-foreground">{genderLabel}</dd>
            </div>
            <div className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-xs text-muted-foreground sm:text-sm">
                {t('settings.account.statusLabel')}
              </dt>
              <dd className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
                {statusLabel}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="gap-0 overflow-hidden rounded-2xl border-border/60 py-0 shadow-xs sm:rounded-3xl">
          <CardHeader className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
              >
                <KeyRound className="size-4" />
              </span>
              <div className="min-w-0 space-y-1">
                <CardTitle className="text-base">
                  {t('settings.account.securityCardTitle')}
                </CardTitle>
                <CardDescription className="text-xs leading-relaxed">
                  {t('settings.account.securityCardDescription')}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-10 w-full justify-between rounded-xl sm:h-9"
            >
              <Link href="/settings/security">
                <span>{t('settings.account.changePasswordLink')}</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="gap-0 overflow-hidden rounded-2xl border-border/60 py-0 shadow-xs sm:rounded-3xl">
          <CardHeader className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
              >
                <MonitorSmartphone className="size-4" />
              </span>
              <div className="min-w-0 space-y-1">
                <CardTitle className="text-base">
                  {t('settings.account.devicesCardTitle')}
                </CardTitle>
                <CardDescription className="text-xs leading-relaxed">
                  {t('settings.account.devicesCardDescription')}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="px-4 pb-4 sm:px-5 sm:pb-5">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-10 w-full justify-between rounded-xl sm:h-9"
            >
              <Link href="/settings/devices">
                <span>{t('settings.account.manageDevicesLink')}</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
