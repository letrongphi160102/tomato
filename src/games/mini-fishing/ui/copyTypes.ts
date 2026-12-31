export type MiniFishingLocale = 'vi' | 'en';

export interface MiniFishingCopy {
  readonly title: string;
  readonly backToGames: string;
  readonly backToGamesAria: string;
  readonly canvasAria: string;
  readonly loading: string;
  readonly loadingProgress: string;
  readonly cast: string;
  readonly pull: string;
  readonly bait: string;
  readonly baits: {
    readonly trun_dat: string;
    readonly cam: string;
    readonly tep: string;
    readonly bap: string;
  };
  readonly diary: string;
  readonly diaryToday: string;
  readonly diaryEmpty: string;
  readonly diarySaveError: string;
  readonly diaryUnknownSpecies: string;
  readonly settings: string;
  readonly quality: string;
  readonly qualityOptions: {
    readonly auto: string;
    readonly low: string;
    readonly medium: string;
    readonly high: string;
  };
  readonly sound: string;
  readonly soundOn: string;
  readonly soundOff: string;
  readonly close: string;
  readonly retry: string;
  readonly rotate: string;
  readonly graphicsUnavailableTitle: string;
  readonly graphicsUnavailableDescription: string;
  readonly contextLostTitle: string;
  readonly contextLostDescription: string;
  readonly loadErrorTitle: string;
  readonly loadErrorDescription: string;
}

export function formatLoadingPercent(template: string, percent: number): string {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  return template.replace('{percent}', String(clamped));
}
