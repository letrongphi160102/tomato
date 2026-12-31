import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { MiniFishingClientLoader } from '@/app/(dashboard)/games/mini-fishing/mini-fishing-client-loader';
import { shouldAllowMiniFishingDebug } from '@/games/mini-fishing/core/debugGate';
import { getServerLocale } from '@/lib/i18n/server';
import { resolveServerAuthState } from '@/modules/auth/server-session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Mini Fishing · Tomato',
  description: 'Thư giãn bên hồ câu yên bình trên Tomato.',
};

export default async function MiniFishingGamePage() {
  const [authState, locale] = await Promise.all([resolveServerAuthState(), getServerLocale()]);
  if (authState.status !== 'authenticated') {
    redirect('/login?next=%2Fgames%2Fmini-fishing');
  }

  const allowDebug = shouldAllowMiniFishingDebug({
    NODE_ENV: process.env.NODE_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
  });

  return (
    <MiniFishingClientLoader
      userKey={authState.user.public_id}
      initialLocale={locale}
      allowDebug={allowDebug}
    />
  );
}
