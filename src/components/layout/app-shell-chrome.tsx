'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

import { isFullscreenAppRoute } from '@/components/layout/app-shell-routes';

export interface AppShellChromeProps {
  readonly topBar: ReactNode;
  readonly floatingLauncher: ReactNode;
  readonly children: ReactNode;
}

export function AppShellChrome({ topBar, floatingLauncher, children }: AppShellChromeProps) {
  const pathname = usePathname();

  if (isFullscreenAppRoute(pathname)) {
    return <main className="h-dvh w-full min-w-0 overflow-hidden bg-[#102937]">{children}</main>;
  }

  return (
    <div className="tomato-canvas-atmosphere flex min-h-dvh flex-1 flex-col bg-canvas">
      {topBar}
      <div className="flex flex-1">
        <main className="mx-auto w-full min-w-0 max-w-5xl flex-1 px-3.5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6 md:py-7">
          {children}
        </main>
      </div>
      {floatingLauncher}
    </div>
  );
}
