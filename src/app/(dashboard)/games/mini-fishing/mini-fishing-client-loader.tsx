'use client';

import dynamic from 'next/dynamic';

import type { MiniFishingCopy, MiniFishingLocale } from '@/games/mini-fishing/ui/copyTypes';
import { LoadingScreen } from '@/games/mini-fishing/ui/LoadingScreen';
import { useLocale } from '@/lib/i18n/locale-context';

export interface MiniFishingClientLoaderProps {
  readonly userKey: string;
  readonly initialLocale: MiniFishingLocale;
  readonly allowDebug: boolean;
  readonly backHref?: string;
}

function MiniFishingChunkFallback() {
  const { messages } = useLocale();
  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#16394a]">
      <LoadingScreen copy={messages.games.miniFishing} progress={12} />
    </div>
  );
}

const LazyMiniFishingGame = dynamic(
  () => import('@/games/mini-fishing').then((mod) => mod.MiniFishingGame),
  {
    ssr: false,
    loading: () => <MiniFishingChunkFallback />,
  },
);

export function MiniFishingClientLoader({
  userKey,
  initialLocale,
  allowDebug,
  backHref = '/games',
}: MiniFishingClientLoaderProps) {
  const { locale, messages } = useLocale();
  const effectiveLocale: MiniFishingLocale =
    locale === 'en' || locale === 'vi' ? locale : initialLocale;
  const copy: MiniFishingCopy = messages.games.miniFishing;

  return (
    <LazyMiniFishingGame
      userKey={userKey}
      locale={effectiveLocale}
      allowDebug={allowDebug}
      copy={copy}
      backHref={backHref}
    />
  );
}
