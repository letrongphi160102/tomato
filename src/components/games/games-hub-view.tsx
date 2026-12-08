'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Play } from 'lucide-react';

import flappyOrbsCoverImg from '@/assets/images/games/flappyorbs.png';
import sudokuCoverImg from '@/assets/images/games/sudoku.png';
import { useT } from '@/lib/i18n/locale-context';

export function GamesHubView() {
  const t = useT();

  return (
    <section aria-labelledby="games-hub-heading" className="space-y-6">
      <header className="space-y-1">
        <h1
          id="games-hub-heading"
          className="text-2xl font-bold tracking-tight text-foreground sm:text-[26px]"
        >
          {t('games.hub.heading')}
        </h1>
        <p className="text-sm text-muted-foreground">{t('games.hub.subtitle')}</p>
      </header>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
        <article className="group flex flex-col rounded-2xl border border-border/75 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_6px_20px_-10px_rgba(0,0,0,0.08)] transition-[border-color,box-shadow] duration-200 hover:border-border hover:shadow-md dark:bg-card dark:shadow-[0_1px_3px_rgba(0,0,0,0.35)]">
          <Link
            href="/games/sudoku"
            aria-label={t('games.hub.sudokuOpenAria')}
            className="flex h-52 items-center justify-center rounded-xl p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Image
              src={sudokuCoverImg}
              alt={t('games.hub.sudokuImageAlt')}
              priority
              className="h-44 w-auto rounded-xl object-contain transition-transform duration-200 group-hover:scale-[1.03]"
            />
          </Link>

          <div className="mt-4 flex flex-1 flex-col">
            <h2 className="text-center text-lg font-bold tracking-tight text-foreground">
              {t('games.hub.sudokuTitle')}
            </h2>

            <div className="mt-auto pt-4">
              <Link
                href="/games/sudoku"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-xs transition-[background-color,box-shadow,transform] duration-150 hover:bg-primary/92 hover:shadow-sm active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-10"
              >
                <Play className="size-4 fill-current" aria-hidden="true" />
                <span>{t('games.hub.playButton')}</span>
              </Link>
            </div>
          </div>
        </article>

        <article className="group flex flex-col rounded-2xl border border-border/75 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_6px_20px_-10px_rgba(0,0,0,0.08)] transition-[border-color,box-shadow] duration-200 hover:border-border hover:shadow-md dark:bg-card dark:shadow-[0_1px_3px_rgba(0,0,0,0.35)]">
          <Link
            href="/games/flappy-orbs"
            aria-label={t('games.hub.flappyOrbsOpenAria')}
            className="flex h-52 items-center justify-center overflow-hidden rounded-xl p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Image
              src={flappyOrbsCoverImg}
              alt={t('games.hub.flappyOrbsImageAlt')}
              priority
              className="h-44 w-44 rounded-xl object-cover shadow-xs transition-transform duration-200 group-hover:scale-[1.03]"
            />
          </Link>

          <div className="mt-4 flex flex-1 flex-col">
            <h2 className="text-center text-lg font-bold tracking-tight text-foreground">
              {t('games.hub.flappyOrbsTitle')}
            </h2>

            <div className="mt-auto pt-4">
              <Link
                href="/games/flappy-orbs"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-xs transition-[background-color,box-shadow,transform] duration-150 hover:bg-primary/92 hover:shadow-sm active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-10"
              >
                <Play className="size-4 fill-current" aria-hidden="true" />
                <span>{t('games.hub.playButton')}</span>
              </Link>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}
