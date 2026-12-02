import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { FlappyOrbsGameView } from '@/components/games/flappy-orbs/flappy-orbs-game-view';
import { resolveServerAuthState } from '@/modules/auth/server-session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Flappy Orbs · Tomato',
  description: 'Bay qua chướng ngại, săn sao thưởng và chinh phục 11 bản đồ trên Tomato.',
};

export default async function FlappyOrbsGamePage() {
  const authState = await resolveServerAuthState();
  if (authState.status !== 'authenticated') {
    redirect('/login?next=%2Fgames%2Fflappy-orbs');
  }

  return <FlappyOrbsGameView />;
}
