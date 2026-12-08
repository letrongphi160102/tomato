'use client';

import { Settings } from 'lucide-react';

import { useT } from '@/lib/i18n/locale-context';

export function SettingsPageHeader() {
  const t = useT();

  return (
    <header className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/15 sm:size-11"
      >
        <Settings className="size-5" />
      </span>
      <h1 className="min-w-0 text-xl font-bold tracking-tight text-foreground sm:text-2xl">
        {t('settings.layout.heading')}
      </h1>
    </header>
  );
}
