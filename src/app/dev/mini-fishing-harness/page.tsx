import { notFound } from 'next/navigation';

import { MiniFishingClientLoader } from '@/app/(dashboard)/games/mini-fishing/mini-fishing-client-loader';
import { isDevHarnessEnabled } from '@/games/mini-fishing/core/debugGate';
import { getServerLocale } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

/**
 * Local development visual & gallery harness (`/dev/mini-fishing-harness`).
 * Returns HTTP 404 on Vercel Preview and Production (`NODE_ENV !== 'development'`).
 */
export default async function MiniFishingDevHarnessPage() {
  if (!isDevHarnessEnabled(process.env.NODE_ENV)) {
    notFound();
  }

  const locale = await getServerLocale();

  return (
    <main className="h-dvh w-full min-w-0 overflow-hidden bg-[#102937]">
      <MiniFishingClientLoader
        userKey="dev-harness-user"
        initialLocale={locale}
        allowDebug
        backHref="/games"
      />
    </main>
  );
}
