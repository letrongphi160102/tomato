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
    <div className="tomato-canvas-atmosphere relative min-h-dvh bg-canvas">
      <div className="absolute top-4 right-4 z-10 sm:top-6 sm:right-6">
        <AuthLanguageSwitcher />
      </div>

      <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <section
          aria-label={t('common.brandIntroAria')}
          className="hidden flex-col justify-between border-r border-border/80 bg-background/75 px-10 py-7 backdrop-blur-xs lg:flex xl:px-16 xl:py-9"
        >
          <div>
            <TomatoLogo size="md" priority />
          </div>

          <div className="my-auto flex flex-col items-center gap-6 py-4 xl:gap-7">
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

            <div className="max-w-lg text-center">
              <h1 className="text-2xl font-semibold leading-snug tracking-tight text-foreground xl:text-3xl 2xl:text-[2.125rem]">
                {t('common.brandHeroLead')}{' '}
                <span className="text-primary">{t('common.brandHeroHighlight')}</span>
              </h1>
            </div>
          </div>
        </section>

        <main className="flex flex-col items-center justify-center px-4 pt-16 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:px-8 lg:px-12 lg:py-10">
          <div className="mb-6 flex flex-col items-center gap-2 text-center lg:hidden">
            <TomatoLogo size="md" priority />
            <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
              {t('common.brandTagline')}
            </p>
          </div>

          <div className="w-full max-w-md">{children}</div>
        </main>
      </div>
    </div>
  );
}
