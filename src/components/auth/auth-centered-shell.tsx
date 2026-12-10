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
    <div className="tomato-canvas-atmosphere relative flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 pt-16 pb-[calc(2.5rem+env(safe-area-inset-bottom))] sm:py-12">
      <div className="absolute top-4 right-4 z-10 sm:top-6 sm:right-6">
        <AuthLanguageSwitcher />
      </div>

      <div className="mb-6 flex flex-col items-center gap-2 text-center">
        <Link
          href="/"
          aria-label={t('common.brandHomeAria')}
          className="inline-flex items-center rounded-xl px-2 py-1 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <TomatoLogo size="md" priority />
        </Link>
        <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
          {t('common.brandTagline')}
        </p>
      </div>

      <main className="w-full max-w-md">{children}</main>
    </div>
  );
}
