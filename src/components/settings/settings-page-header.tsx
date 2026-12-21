'use client';

import { Settings } from 'lucide-react';

import { useT } from '@/lib/i18n/locale-context';

export function SettingsPageHeader() {
  const t = useT();

  return (
    <header className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="hud-pill inline-flex size-10 shrink-0 items-center justify-center rounded-2xl text-hud-foreground sm:size-11"
      >
        <Settings className="size-5 text-primary" strokeWidth={1.75} />
      </span>
      <h1 className="min-w-0 font-display text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
        {t('settings.layout.heading')}
      </h1>
    </header>
  );
}
