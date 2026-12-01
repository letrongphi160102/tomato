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
    <div className="space-y-6">
      <Card className="shadow-sm">
        <CardHeader className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-lg">{t('settings.account.title')}</CardTitle>
            <CardDescription>{t('settings.account.description')}</CardDescription>
          </div>
          <Button asChild variant="outline" size="sm" className="w-fit shrink-0">
            <Link href="/settings/profile">
              <Pencil className="size-3.5" aria-hidden="true" />
              <span>{t('settings.account.editProfile')}</span>
            </Link>
          </Button>
        </CardHeader>

        <CardContent className="space-y-6 pt-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <UserAvatar fullName={user.fullName} avatarUrl={avatarUrl} size="lg" />
              <div className="min-w-0">
                <p className="truncate text-lg font-semibold text-foreground">{user.fullName}</p>
                <p className="truncate text-sm text-muted-foreground">@{user.username}</p>
              </div>
            </div>

            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald-600/30 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/50 dark:text-emerald-300">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              {statusLabel}
            </span>
          </div>

          <dl className="divide-y rounded-xl border bg-muted/20">
            <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-sm text-muted-foreground">
                {t('settings.account.fullNameLabel')}
              </dt>
              <dd className="text-sm font-medium text-foreground">{user.fullName}</dd>
            </div>
            <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-sm text-muted-foreground">{t('settings.account.handleLabel')}</dt>
              <dd className="text-sm font-medium text-foreground">@{user.username}</dd>
            </div>
            <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-sm text-muted-foreground">{t('settings.account.genderLabel')}</dt>
              <dd className="text-sm font-medium text-foreground">{genderLabel}</dd>
            </div>
            <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-sm text-muted-foreground">{t('settings.account.statusLabel')}</dt>
              <dd className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
                {statusLabel}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <KeyRound className="size-4 text-primary" aria-hidden="true" />
              <CardTitle className="text-base">{t('settings.account.securityCardTitle')}</CardTitle>
            </div>
            <CardDescription>{t('settings.account.securityCardDescription')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" size="sm" className="w-full justify-between">
              <Link href="/settings/security">
                <span>{t('settings.account.changePasswordLink')}</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <MonitorSmartphone className="size-4 text-primary" aria-hidden="true" />
              <CardTitle className="text-base">{t('settings.account.devicesCardTitle')}</CardTitle>
            </div>
            <CardDescription>{t('settings.account.devicesCardDescription')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" size="sm" className="w-full justify-between">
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
