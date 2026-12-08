'use client';

import Image from 'next/image';

import tomatoIcon from '@/assets/images/brand/tomato-icon.png';
import { ChristmasTrainScene } from '@/components/seasonal/christmas-train/christmas-train-scene';
import { ENABLE_CHRISTMAS_HOME_SCENE } from '@/components/seasonal/config';
import { useT } from '@/lib/i18n/locale-context';
import type { PublicUserProfile } from '@/modules/auth/session.service';
import type { UserProfileDto } from '@/modules/profile';

export interface AuthenticatedHomeProps {
  readonly user?: PublicUserProfile;
  readonly profile?: UserProfileDto;
}

export function AuthenticatedHome(props: AuthenticatedHomeProps) {
  void props;
  const t = useT();

  if (ENABLE_CHRISTMAS_HOME_SCENE) {
    return <ChristmasTrainScene />;
  }

  return (
    <div className="flex min-h-[calc(100dvh-11.5rem)] flex-col items-center justify-center px-4 text-center md:min-h-[calc(100dvh-9rem)]">
      <div className="flex flex-col items-center rounded-3xl border border-border/70 bg-card px-8 py-9 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_-12px_rgba(0,0,0,0.08)] dark:shadow-[0_2px_12px_rgba(0,0,0,0.35)]">
        <Image
          src={tomatoIcon}
          alt="Tomato"
          width={56}
          height={56}
          unoptimized
          draggable={false}
          className="size-14 select-none object-contain"
        />
        <p className="mt-4 text-sm font-medium text-muted-foreground">{t('common.comingSoon')}</p>
      </div>
    </div>
  );
}
