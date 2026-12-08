'use client';

import * as React from 'react';
import Image from 'next/image';
import { BookOpen, ChevronLeft, ChevronRight, Loader2, Search, X } from 'lucide-react';

import tomatoIcon from '@/assets/images/brand/tomato-icon.png';
import { formatDiaryDateDdMmYyyy } from '@/components/diary/diary-types';
import type { DiarySearchMatch } from '@/lib/diary/diary-search';
import { useI18n } from '@/lib/i18n/locale-context';
import type { I18nKey } from '@/lib/i18n/types';
import { cn } from '@/lib/utils';
import type { DiaryCalendarDayDto } from '@/modules/diary/diary.service';

export interface DiaryCalendarPanelProps {
  readonly year: number;
  readonly month: number; // 1..12
  readonly todayDate: string;
  readonly selectedEntryDate: string | null;
  readonly days: readonly DiaryCalendarDayDto[];
  readonly loadingMonth: boolean;
  readonly canGoPrevMonth: boolean;
  readonly canGoNextMonth: boolean;
  readonly onPrevMonth: () => void;
  readonly onNextMonth: () => void;
  readonly onSelectDay: (day: DiaryCalendarDayDto) => void;
  readonly searchOpen: boolean;
  readonly searchQuery: string;
  readonly searchIndexing: boolean;
  readonly searchIndexedCount: number;
  readonly searchMatches: readonly DiarySearchMatch[];
  readonly onToggleSearch: () => void;
  readonly onSearchQueryChange: (value: string) => void;
  readonly onSelectSearchMatch: (match: DiarySearchMatch) => void;
}

const MONTH_KEYS: readonly I18nKey[] = [
  'diary.calendar.month1',
  'diary.calendar.month2',
  'diary.calendar.month3',
  'diary.calendar.month4',
  'diary.calendar.month5',
  'diary.calendar.month6',
  'diary.calendar.month7',
  'diary.calendar.month8',
  'diary.calendar.month9',
  'diary.calendar.month10',
  'diary.calendar.month11',
  'diary.calendar.month12',
] as const;

const WEEKDAY_KEYS: readonly I18nKey[] = [
  'diary.calendar.weekdaySun',
  'diary.calendar.weekdayMon',
  'diary.calendar.weekdayTue',
  'diary.calendar.weekdayWed',
  'diary.calendar.weekdayThu',
  'diary.calendar.weekdayFri',
  'diary.calendar.weekdaySat',
] as const;

export function DiaryCalendarPanel({
  year,
  month,
  todayDate,
  selectedEntryDate,
  days,
  loadingMonth,
  canGoPrevMonth,
  canGoNextMonth,
  onPrevMonth,
  onNextMonth,
  onSelectDay,
  searchOpen,
  searchQuery,
  searchIndexing,
  searchIndexedCount,
  searchMatches,
  onToggleSearch,
  onSearchQueryChange,
  onSelectSearchMatch,
}: DiaryCalendarPanelProps) {
  const { t } = useI18n();

  const dayMap = React.useMemo(() => {
    const map = new Map<string, DiaryCalendarDayDto>();
    for (const d of days) {
      map.set(d.entryDate, d);
    }
    return map;
  }, [days]);

  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0 (Sun) .. 6 (Sat)
  const totalDaysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const paddedMonth = String(month).padStart(2, '0');
  const monthLabelKey = MONTH_KEYS[Math.max(0, Math.min(11, month - 1))] ?? 'diary.calendar.month1';

  const cells: Array<{ readonly dayNumber: number | null; readonly isoDate: string | null }> = [];
  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push({ dayNumber: null, isoDate: null });
  }
  for (let d = 1; d <= totalDaysInMonth; d += 1) {
    const isoDate = `${String(year).padStart(4, '0')}-${paddedMonth}-${String(d).padStart(2, '0')}`;
    cells.push({ dayNumber: d, isoDate });
  }

  return (
    <div className="flex flex-col gap-4 rounded-3xl border border-border/75 bg-card p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_6px_20px_-10px_rgba(0,0,0,0.08)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.35)]">
      {/* Soft Blush Month Header with Winking Tomato Mascot */}
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-primary/10 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-background/90 p-1 shadow-2xs">
            <Image
              src={tomatoIcon}
              alt="Tomato"
              width={36}
              height={36}
              unoptimized
              draggable={false}
              className="size-9 select-none object-contain"
            />
          </div>
          <div>
            <h2 className="text-base leading-tight font-extrabold tracking-tight text-primary">
              {t(monthLabelKey)}
            </h2>
            <p className="text-xs font-medium tabular-nums text-muted-foreground">{year}</p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canGoPrevMonth}
            onClick={onPrevMonth}
            aria-label={t('diary.calendar.prevMonthAria')}
            className="inline-flex size-9 items-center justify-center rounded-xl text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!canGoNextMonth}
            onClick={onNextMonth}
            aria-label={t('diary.calendar.nextMonthAria')}
            className="inline-flex size-9 items-center justify-center rounded-xl text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Collapsible In-Browser Keyword Search */}
      <div>
        {!searchOpen ? (
          <button
            type="button"
            onClick={onToggleSearch}
            className="flex min-h-10 w-full items-center gap-2 rounded-xl border border-border/75 bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Search className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{t('diary.calendar.searchToggle')}</span>
          </button>
        ) : (
          <div className="space-y-2 rounded-2xl border border-border/80 bg-muted/30 p-2.5">
            <div className="flex items-center gap-2">
              <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder={t('diary.calendar.searchPlaceholder')}
                autoFocus
                className="w-full bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none sm:text-xs"
              />
              <button
                type="button"
                aria-label={t('diary.calendar.searchClearAria')}
                onClick={onToggleSearch}
                className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>

            {searchIndexing ? (
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Loader2 className="size-3 animate-spin text-primary" aria-hidden="true" />
                <span>{t('diary.calendar.searchIndexing', { count: searchIndexedCount })}</span>
              </div>
            ) : null}

            {searchQuery.trim().length > 0 && searchQuery.trim().length < 2 ? (
              <p className="text-[11px] text-muted-foreground">
                {t('diary.calendar.searchMinChars')}
              </p>
            ) : null}

            {searchQuery.trim().length >= 2 && !searchIndexing && searchMatches.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                {t('diary.calendar.searchNoResults')}
              </p>
            ) : null}

            {searchMatches.length > 0 ? (
              <ul className="max-h-44 space-y-1 overflow-y-auto pt-1">
                {searchMatches.slice(0, 20).map((match) => (
                  <li key={match.entryPublicId}>
                    <button
                      type="button"
                      onClick={() => onSelectSearchMatch(match)}
                      className="w-full rounded-xl bg-card px-2.5 py-2 text-left transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <p className="text-[11px] font-semibold text-primary">
                        {formatDiaryDateDdMmYyyy(match.entryDate)}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                        {match.snippet}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        )}
      </div>

      {/* Weekday Header Pills */}
      <div className="grid grid-cols-7 gap-1.5">
        {WEEKDAY_KEYS.map((key) => (
          <div
            key={key}
            className="rounded-lg bg-primary/10 py-1.5 text-center text-[10px] font-bold tracking-wider text-primary"
          >
            {t(key)}
          </div>
        ))}
      </div>

      {/* Calendar Day Cells */}
      <div className="relative grid grid-cols-7 gap-1.5">
        {loadingMonth ? (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-card/60 backdrop-blur-[1px]">
            <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
          </div>
        ) : null}

        {cells.map((cell, idx) => {
          if (cell.dayNumber === null || !cell.isoDate) {
            return <div key={`empty-${idx}`} className="h-12 sm:h-[52px]" aria-hidden="true" />;
          }

          const entryDay = dayMap.get(cell.isoDate);
          const hasEntry = Boolean(entryDay);
          const isSelected = selectedEntryDate === cell.isoDate;
          const isToday = todayDate === cell.isoDate;
          const formatted = formatDiaryDateDdMmYyyy(cell.isoDate);

          return (
            <button
              key={cell.isoDate}
              type="button"
              disabled={!hasEntry}
              onClick={() => {
                if (entryDay) {
                  onSelectDay(entryDay);
                }
              }}
              aria-label={
                hasEntry
                  ? t('diary.calendar.dayWithEntryAria', { date: formatted })
                  : t('diary.calendar.dayWithoutEntryAria', { date: formatted })
              }
              aria-pressed={isSelected}
              className={cn(
                'relative flex h-12 flex-col items-start justify-between rounded-xl p-1.5 text-left transition-colors sm:h-[52px]',
                hasEntry
                  ? 'cursor-pointer bg-primary/10 text-primary hover:bg-primary/16 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                  : 'cursor-default bg-muted/35 text-muted-foreground/75',
                isToday && !isSelected ? 'ring-1 ring-primary/40' : '',
                isSelected ? 'bg-primary/18 ring-2 ring-primary/75' : '',
              )}
            >
              <span
                className={cn(
                  'text-[11px] leading-none font-semibold tabular-nums',
                  hasEntry ? 'text-primary' : 'text-muted-foreground',
                )}
              >
                {cell.dayNumber}
              </span>

              {isToday ? (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-primary"
                />
              ) : null}

              {hasEntry ? (
                <span className="flex w-full justify-center pb-0.5">
                  <BookOpen className="size-3.5 text-primary/85" aria-hidden="true" />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Bottom Legend */}
      <div className="flex items-center gap-2 pt-1 text-xs text-muted-foreground">
        <span aria-hidden="true" className="size-2 rounded-full bg-primary" />
        <span>{t('diary.calendar.legendHasEntry')}</span>
      </div>
    </div>
  );
}
