'use client';

import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';

import type { CinemaRoomViewProps } from '@/components/cinema/cinema-room-view';

const CinemaRoomView = dynamic(
  () => import('@/components/cinema/cinema-room-view').then((mod) => mod.CinemaRoomView),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-[65vh] items-center justify-center">
        <Loader2 className="size-7 animate-spin text-primary" aria-hidden="true" />
      </div>
    ),
  },
);

export function CinemaRoomClientLoader(props: CinemaRoomViewProps) {
  return <CinemaRoomView {...props} />;
}
