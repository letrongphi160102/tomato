import * as React from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Loader2 } from 'lucide-react';

import { DiaryWorkspace } from '@/components/diary/diary-workspace';
import { resolveServerAuthState } from '@/modules/auth/server-session';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Nhật ký · Tomato',
  description: 'Lưu giữ những khoảnh khắc riêng tư mỗi ngày trên Tomato.',
};

export default async function DiaryPage() {
  const authState = await resolveServerAuthState();
  if (authState.status !== 'authenticated') {
    redirect('/login?next=%2Fdiary');
  }

  return (
    <React.Suspense
      fallback={
        <div className="mx-auto flex min-h-[60vh] max-w-[1160px] items-center justify-center">
          <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
        </div>
      }
    >
      <DiaryWorkspace currentUserPublicId={authState.user.public_id} />
    </React.Suspense>
  );
}
