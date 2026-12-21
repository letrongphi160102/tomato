'use client';

import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';

import { useT } from '@/lib/i18n/locale-context';

function HumanMuseumLoadingFallback() {
  const t = useT();

  return (
    <div
      role="status"
      aria-live="polite"
      className="museum-wall-backdrop flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center"
    >
      <Loader2
        className="size-6 animate-spin text-[var(--evo-accent-primary)] motion-reduce:animate-none"
        aria-hidden="true"
      />
      <p className="text-sm font-medium text-[var(--evo-text-muted)]">{t('museum.boot.loading')}</p>
    </div>
  );
}

const DynamicHumanMuseumExperience = dynamic(
  () =>
    import('@/components/science-museum/experience/human-museum-experience').then(
      (mod) => mod.HumanMuseumExperience,
    ),
  {
    ssr: false,
    loading: () => <HumanMuseumLoadingFallback />,
  },
);

export function HumanMuseumLoader() {
  return <DynamicHumanMuseumExperience />;
}
