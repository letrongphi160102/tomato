'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

import { AuthLanguageSwitcher } from '@/components/auth/auth-language-switcher';
import { TomatoLogo } from '@/components/brand/tomato-logo';
import { useT } from '@/lib/i18n/locale-context';

export interface AuthCenteredShellProps {
  readonly children: ReactNode;
}

export function AuthCenteredShell({ children }: AuthCenteredShellProps) {
  const t = useT();

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-muted/50 via-background to-background px-4 py-10">
      <div className="absolute top-4 right-4 z-10 sm:top-6 sm:right-6">
        <AuthLanguageSwitcher />
      </div>

      <div className="mb-6 flex flex-col items-center gap-1.5 text-center">
        <Link
          href="/"
          aria-label={t('common.brandHomeAria')}
          className="inline-flex items-center rounded-lg px-2 py-1 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <TomatoLogo size="md" priority />
        </Link>
        <p className="text-sm text-muted-foreground">{t('common.brandTagline')}</p>
      </div>

      <main className="w-full max-w-md">{children}</main>
    </div>
  );
}
