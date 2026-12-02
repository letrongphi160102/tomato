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

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <article className="group flex flex-col rounded-2xl border border-border/70 bg-card p-5 shadow-xs transition-shadow hover:shadow-md">
          <Link
            href="/games/sudoku"
            aria-label={t('games.hub.sudokuOpenAria')}
            className="flex h-52 items-center justify-center rounded-xl bg-muted/20 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Image
              src={sudokuCoverImg}
              alt={t('games.hub.sudokuImageAlt')}
              priority
              className="h-44 w-auto object-contain transition-transform duration-200 group-hover:scale-[1.03]"
            />
          </Link>

          <div className="mt-4 flex flex-1 flex-col">
            <h2 className="text-center text-lg font-bold text-foreground">
              {t('games.hub.sudokuTitle')}
            </h2>

            <div className="mt-auto pt-4">
              <Link
                href="/games/sudoku"
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Play className="size-4 fill-current" aria-hidden="true" />
                <span>{t('games.hub.playButton')}</span>
              </Link>
            </div>
          </div>
        </article>

        <article className="group flex flex-col rounded-2xl border border-border/70 bg-card p-5 shadow-xs transition-shadow hover:shadow-md">
          <Link
            href="/games/flappy-orbs"
            aria-label={t('games.hub.flappyOrbsOpenAria')}
            className="flex h-52 items-center justify-center overflow-hidden rounded-xl bg-muted/20 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Image
              src={flappyOrbsCoverImg}
              alt={t('games.hub.flappyOrbsImageAlt')}
              priority
              className="h-44 w-44 rounded-xl object-cover shadow-xs transition-transform duration-200 group-hover:scale-[1.03]"
            />
          </Link>

          <div className="mt-4 flex flex-1 flex-col">
            <h2 className="text-center text-lg font-bold text-foreground">
              {t('games.hub.flappyOrbsTitle')}
            </h2>

            <div className="mt-auto pt-4">
              <Link
                href="/games/flappy-orbs"
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
