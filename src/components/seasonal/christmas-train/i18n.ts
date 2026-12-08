import type { Locale } from '@/lib/i18n/config';

export interface ChristmasSceneLabels {
  readonly sceneAria: string;
  readonly soundOnAria: string;
  readonly soundOffAria: string;
  readonly carriageSantaAria: string;
  readonly carriageReindeerAria: string;
  readonly carriageElfBearAria: string;
  readonly carriageSnowmenAria: string;
}

const CHRISTMAS_LABELS: Readonly<Record<Locale, ChristmasSceneLabels>> = {
  vi: {
    sceneAria: 'Đoàn tàu Giáng Sinh mùa đông trên trang chủ Tomato',
    soundOnAria: 'Tắt nhạc Giáng Sinh',
    soundOffAria: 'Bật nhạc Giáng Sinh',
    carriageSantaAria: 'Đầu tàu cùng Ông già Noel đang vẫy tay chào',
    carriageReindeerAria: 'Toa tuần lộc, hộp quà và chim cánh cụt đang vẫy tay',
    carriageElfBearAria: 'Toa yêu tinh Giáng Sinh và gấu trắng đang vẫy tay chào',
    carriageSnowmenAria: 'Toa hai người tuyết mùa đông đang đung đưa vui vẻ',
  },
  en: {
    sceneAria: 'Winter Christmas train illustration on the Tomato homepage',
    soundOnAria: 'Mute Christmas music',
    soundOffAria: 'Play Christmas music',
    carriageSantaAria: 'Locomotive with Santa Claus waving hello',
    carriageReindeerAria: 'Carriage with reindeer, gifts, and penguin waving',
    carriageElfBearAria: 'Carriage with Christmas elf and polar bear waving hello',
    carriageSnowmenAria: 'Carriage with two snowmen swaying cheerfully',
  },
};

export function getChristmasSceneLabels(locale: Locale): ChristmasSceneLabels {
  return CHRISTMAS_LABELS[locale] ?? CHRISTMAS_LABELS.vi;
}
