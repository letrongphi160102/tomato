'use client';

import Image from 'next/image';
import { ArrowRight } from 'lucide-react';

import dearDiaryNotebook from '@/assets/images/diary/dear-diary-notebook.png';
import { useI18n } from '@/lib/i18n/locale-context';

export interface DiarySideRailProps {
  readonly onOpenArchive: () => void;
}

export function DiarySideRail({ onOpenArchive }: DiarySideRailProps) {
  const { t } = useI18n();

  return (
    <aside className="flex flex-col gap-5">
      {/* Dear Diary Illustrated Card */}
      <div className="flex flex-col items-center justify-center rounded-3xl border border-border/75 bg-card px-6 py-7 text-center shadow-[0_1px_2px_rgba(0,0,0,0.04),0_6px_20px_-10px_rgba(0,0,0,0.08)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.35)]">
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

        <button
          type="button"
          onClick={onOpenArchive}
          className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-2xl bg-primary/10 px-5 py-2.5 text-sm font-semibold text-primary transition-[background-color,transform] duration-150 hover:bg-primary/16 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>{t('diary.nav.yourDiary')}</span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </button>
      </div>

      {/* Warm Peach Reminder Card */}
      <div className="rounded-3xl border border-[#F5E0D5] bg-[#FFF5F0] p-6 shadow-2xs dark:border-orange-900/35 dark:bg-orange-950/25">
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
