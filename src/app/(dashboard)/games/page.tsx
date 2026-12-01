import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { GamesHubView } from '@/components/games/games-hub-view';
import { resolveServerAuthState } from '@/modules/auth/server-session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Trò chơi · Tomato',
  description: 'Thư giãn một chút, thử thách trí tuệ trên Tomato.',
};

export default async function GamesHubPage() {
  const authState = await resolveServerAuthState();
  if (authState.status !== 'authenticated') {
    redirect('/login?next=%2Fgames');
  }

  return <GamesHubView />;
}
