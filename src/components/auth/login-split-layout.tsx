'use client';

import Image from 'next/image';
import type { ReactNode } from 'react';

import { AuthLanguageSwitcher } from '@/components/auth/auth-language-switcher';
import { TomatoLogo } from '@/components/brand/tomato-logo';
import { useT } from '@/lib/i18n/locale-context';

const HOMELAND_WIDTH = 700;
const HOMELAND_HEIGHT = 525;

export interface LoginSplitLayoutProps {
  readonly children: ReactNode;
}

export function LoginSplitLayout({ children }: LoginSplitLayoutProps) {
  const t = useT();

  return (
    <div className="relative min-h-dvh bg-background">
      <div className="absolute top-4 right-4 z-10 sm:top-6 sm:right-6">
        <AuthLanguageSwitcher />
      </div>

      <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <section
          aria-label={t('common.brandIntroAria')}
          className="hidden flex-col justify-between border-r border-border/70 bg-background px-10 py-6 lg:flex xl:px-16 xl:py-8"
        >
          <div>
            <TomatoLogo size="md" priority />
          </div>

          <div className="my-auto flex flex-col items-center gap-5 py-3 xl:gap-6">
            <div className="flex w-full max-w-xl justify-center">
              <Image
                src="/images/brand/homeland.png"
                alt={t('common.brandIllustrationAlt')}
                width={HOMELAND_WIDTH}
                height={HOMELAND_HEIGHT}
                priority
                unoptimized
                draggable={false}
                className="mx-auto h-auto max-h-[min(46dvh,380px)] w-auto max-w-[min(100%,480px)] select-none object-contain"
              />
            </div>

            <div className="max-w-xl text-center">
              <h1 className="text-2xl font-bold tracking-tight text-foreground xl:text-3xl 2xl:text-4xl">
                {t('common.brandHeroLead')}{' '}
                <span className="text-primary">{t('common.brandHeroHighlight')}</span>
              </h1>
            </div>
          </div>
        </section>

        <main className="flex flex-col items-center justify-center px-4 py-6 sm:px-8 lg:px-12">
          <div className="mb-6 flex flex-col items-center gap-2 text-center lg:hidden">
            <TomatoLogo size="md" priority />
            <p className="text-sm text-muted-foreground">{t('common.brandTagline')}</p>
          </div>

          <div className="w-full max-w-md">{children}</div>
        </main>
      </div>
    </div>
  );
}
