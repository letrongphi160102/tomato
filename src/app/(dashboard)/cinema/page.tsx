import * as React from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Loader2 } from 'lucide-react';

import { CinemaHubView } from '@/components/cinema/cinema-hub-view';
import { resolveServerAuthState } from '@/modules/auth/server-session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Phòng chiếu chung · Tomato',
  description: 'Xem video YouTube đồng bộ cùng bạn bè trên Tomato.',
};

export default async function CinemaHubPage() {
  const authState = await resolveServerAuthState();
  if (authState.status !== 'authenticated') {
    redirect('/login?next=%2Fcinema');
  }

  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
        </div>
      }
    >
      <CinemaHubView
        currentUserPublicId={authState.user.public_id}
        currentUserDisplayName={authState.profile.fullName}
      />
    </React.Suspense>
  );
}
