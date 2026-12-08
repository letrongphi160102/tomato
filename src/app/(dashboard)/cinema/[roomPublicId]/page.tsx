import * as React from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Loader2 } from 'lucide-react';

import { CinemaRoomClientLoader } from '@/components/cinema/cinema-room-client-loader';
import { resolveServerAuthState } from '@/modules/auth/server-session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Phòng chiếu · Tomato',
  description: 'Phòng chiếu video đồng bộ trực tiếp trên Tomato.',
};

interface CinemaRoomPageProps {
  readonly params: Promise<{ readonly roomPublicId: string }>;
  readonly searchParams: Promise<{ readonly code?: string }>;
}

export default async function CinemaRoomPage({ params, searchParams }: CinemaRoomPageProps) {
  const { roomPublicId } = await params;
  const { code } = await searchParams;

  const authState = await resolveServerAuthState();
  if (authState.status !== 'authenticated') {
    const nextPath = code
      ? `/cinema/${encodeURIComponent(roomPublicId)}?code=${encodeURIComponent(code)}`
      : `/cinema/${encodeURIComponent(roomPublicId)}`;
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }

  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-[65vh] items-center justify-center">
          <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
        </div>
      }
    >
      <CinemaRoomClientLoader
        roomPublicId={roomPublicId}
        initialInviteCode={typeof code === 'string' ? code : null}
        currentUserPublicId={authState.user.public_id}
      />
    </React.Suspense>
  );
}
