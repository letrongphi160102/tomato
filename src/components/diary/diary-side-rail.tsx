'use client';

import Image from 'next/image';
import { ArrowRight } from 'lucide-react';

import dearDiaryNotebook from '@/assets/images/diary/dear-diary-notebook.png';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/lib/i18n/locale-context';

export interface DiarySideRailProps {
  readonly onOpenArchive: () => void;
}

export function DiarySideRail({ onOpenArchive }: DiarySideRailProps) {
  const { t } = useI18n();

  return (
    <aside className="flex flex-col gap-5">
      {/* Dear Diary Illustrated Card */}
      <div className="hud-card flex flex-col items-center justify-center rounded-3xl border border-border/90 bg-card/95 px-6 py-7 text-center backdrop-blur-xs">
        <Image
          src={dearDiaryNotebook}
          alt={t('diary.sideRail.notebookAlt')}
          width={216}
          height={216}
          priority
          unoptimized
          draggable={false}
          className="h-auto w-[184px] select-none object-contain sm:w-[208px]"
        />

        <Button
          type="button"
          variant="outline"
          onClick={onOpenArchive}
          className="mt-4 min-h-10 rounded-xl px-5 text-primary hover:text-primary"
        >
          <span>{t('diary.nav.yourDiary')}</span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      </div>

      {/* Warm Peach Reminder Card */}
      <div className="hud-card rounded-3xl border border-[#F2DACD] bg-[#FFF6F2] p-6 dark:border-orange-500/20 dark:bg-orange-950/25">
        <p className="text-xs font-semibold text-[#B67A68] dark:text-orange-300/85">
          {t('diary.sideRail.reminderEyebrow')}
        </p>
        <p className="mt-2.5 text-[17px] leading-snug font-semibold text-[#5C433B] dark:text-orange-100">
          {t('diary.sideRail.reminderHeadline')}
        </p>
        <p className="mt-2 text-xs leading-relaxed text-[#9A7A6E] dark:text-orange-200/70">
          {t('diary.sideRail.reminderSubtext')}
        </p>
      </div>
    </aside>
  );
}
