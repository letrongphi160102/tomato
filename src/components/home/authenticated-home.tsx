'use client';

import Image from 'next/image';

import tomatoIcon from '@/assets/images/brand/tomato-icon.png';
import { ENABLE_NEW_YEAR_2027_SCENE } from '@/components/home/newyear-2027/config';
import { NewYear2027Scene } from '@/components/home/newyear-2027/newyear-2027-scene';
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

  if (ENABLE_NEW_YEAR_2027_SCENE) {
    return <NewYear2027Scene />;
  }

  return (
    <div className="flex min-h-[calc(100dvh-7.5rem)] flex-col items-center justify-center px-4 text-center md:min-h-[calc(100dvh-9rem)]">
      <div className="hud-card flex flex-col items-center rounded-3xl border border-border/90 bg-card/95 px-8 py-9 backdrop-blur-xs">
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
