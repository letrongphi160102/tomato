'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Play } from 'lucide-react';

import flappyOrbsCoverImg from '@/assets/images/games/flappyorbs.png';
import miniFishingCoverImg from '@/assets/images/games/minifishing.webp';
import sudokuCoverImg from '@/assets/images/games/sudoku.png';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n/locale-context';

export function GamesHubView() {
  const t = useT();

  return (
    <section aria-labelledby="games-hub-heading" className="space-y-6">
      <header className="space-y-1">
        <h1
          id="games-hub-heading"
          className="text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]"
        >
          {t('games.hub.heading')}
        </h1>
        <p className="text-sm text-muted-foreground">{t('games.hub.subtitle')}</p>
      </header>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
        <article className="hud-card-interactive group flex flex-col rounded-2xl border border-border/90 bg-card/95 p-5 backdrop-blur-xs">
          <Link
            href="/games/sudoku"
            aria-label={t('games.hub.sudokuOpenAria')}
            className="flex h-52 items-center justify-center rounded-xl p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Image
              src={sudokuCoverImg}
              alt={t('games.hub.sudokuImageAlt')}
              priority
              className="h-44 w-auto rounded-xl object-contain transition-transform duration-200 group-hover:scale-[1.025]"
            />
          </Link>

          <div className="mt-4 flex flex-1 flex-col">
            <h2 className="text-center text-lg font-semibold tracking-tight text-foreground">
              {t('games.hub.sudokuTitle')}
            </h2>

            <div className="mt-auto pt-4">
              <Button asChild className="h-11 w-full sm:h-10">
                <Link href="/games/sudoku">
                  <Play className="size-4 fill-current" aria-hidden="true" />
                  <span>{t('games.hub.playButton')}</span>
                </Link>
              </Button>
            </div>
          </div>
        </article>

        <article className="hud-card-interactive group flex flex-col rounded-2xl border border-border/90 bg-card/95 p-5 backdrop-blur-xs">
          <Link
            href="/games/flappy-orbs"
            aria-label={t('games.hub.flappyOrbsOpenAria')}
            className="flex h-52 items-center justify-center overflow-hidden rounded-xl p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Image
              src={flappyOrbsCoverImg}
              alt={t('games.hub.flappyOrbsImageAlt')}
              priority
              className="h-44 w-44 rounded-xl object-cover shadow-xs transition-transform duration-200 group-hover:scale-[1.025]"
            />
          </Link>

          <div className="mt-4 flex flex-1 flex-col">
            <h2 className="text-center text-lg font-semibold tracking-tight text-foreground">
              {t('games.hub.flappyOrbsTitle')}
            </h2>

            <div className="mt-auto pt-4">
              <Button asChild className="h-11 w-full sm:h-10">
                <Link href="/games/flappy-orbs">
                  <Play className="size-4 fill-current" aria-hidden="true" />
                  <span>{t('games.hub.playButton')}</span>
                </Link>
              </Button>
            </div>
          </div>
        </article>

        <article className="hud-card-interactive group flex flex-col rounded-2xl border border-border/90 bg-card/95 p-5 backdrop-blur-xs">
          <Link
            href="/games/mini-fishing"
            aria-label={t('games.hub.miniFishingOpenAria')}
            className="flex h-52 items-center justify-center overflow-hidden rounded-xl p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Image
              src={miniFishingCoverImg}
              alt={t('games.hub.miniFishingImageAlt')}
              priority
              className="h-44 w-44 rounded-xl object-cover shadow-xs transition-transform duration-200 group-hover:scale-[1.025]"
            />
          </Link>

          <div className="mt-4 flex flex-1 flex-col">
            <h2 className="text-center text-lg font-semibold tracking-tight text-foreground">
              {t('games.hub.miniFishingTitle')}
            </h2>

            <div className="mt-auto pt-4">
              <Button asChild className="h-11 w-full sm:h-10">
                <Link href="/games/mini-fishing">
                  <Play className="size-4 fill-current" aria-hidden="true" />
                  <span>{t('games.hub.playButton')}</span>
                </Link>
              </Button>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}
