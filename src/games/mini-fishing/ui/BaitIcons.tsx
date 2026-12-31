'use client';

import type { BaitId } from '@/games/mini-fishing/config/balance';

export interface BaitIconProps {
  readonly bait: BaitId;
  readonly className?: string;
}

/**
 * Custom hand-drawn cozy vector SVG icons for all 4 baits (`03-du-lieu.md` Section 3 — zero emoji).
 */
export function BaitIcon({ bait, className = 'size-5 shrink-0' }: BaitIconProps) {
  switch (bait) {
    case 'trun_dat':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4.5 16.5C4.5 13.4 7.3 12.2 10 12.2C12.7 12.2 13.2 9.4 15.8 7.8C17.6 6.7 19.6 7.3 19.5 9.2C19.4 11.4 16.6 11.8 14.9 13.4C13.3 14.9 12.7 17.8 9.2 18.2C6.8 18.5 4.5 17.9 4.5 16.5Z"
            fill="#E2847E"
            stroke="#9B4642"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M9.6 12.4C10.1 13.3 10.6 14.2 10.7 15.2M13.2 10.3C13.8 11 14.4 11.6 15.1 12.2M16.1 8.1C16.7 8.6 17.1 9.2 17.4 9.8"
            stroke="#9B4642"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'cam':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12.5" r="6.8" fill="#D8AC63" stroke="#8B6328" strokeWidth="1.5" />
          <path
            d="M8.5 9.4C9.5 8.1 11.2 7.5 12.8 7.7"
            stroke="#F6E3B4"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <circle cx="9.6" cy="12.6" r="0.95" fill="#8B6328" />
          <circle cx="13.8" cy="10.8" r="0.9" fill="#8B6328" />
          <circle cx="14.9" cy="14.4" r="1.0" fill="#8B6328" />
          <circle cx="11.2" cy="15.8" r="0.85" fill="#8B6328" />
        </svg>
      );

    case 'tep':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M17.8 9.2C16.4 6.5 12.6 5.8 9.7 7.3C6.8 8.8 5.7 12.3 7.2 15.1C8.3 17.2 10.9 18.2 13.1 17.7L11.6 15.2C10.3 15.3 9.2 14.5 9.0 13.2C8.7 11.6 9.8 10.1 11.5 9.8C13.3 9.5 14.8 10.4 15.6 11.8L17.8 9.2Z"
            fill="#F2A47E"
            stroke="#A85334"
            strokeWidth="1.45"
            strokeLinejoin="round"
          />
          <path
            d="M17.2 8.2L20.2 6.2M17.7 9.6L20.8 9.8"
            stroke="#A85334"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <path
            d="M13 17.7L15.6 19.2L14.5 16.4"
            fill="#F2A47E"
            stroke="#A85334"
            strokeWidth="1.25"
            strokeLinejoin="round"
          />
          <circle cx="15.1" cy="8.4" r="0.85" fill="#1E2B33" />
        </svg>
      );

    case 'bap':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M6.4 14.5C5.9 12.2 7.5 10.2 9.8 10.2C11.9 10.2 13.2 12.1 12.6 14.4C12.1 16.3 10.7 17.6 9.2 17.6C7.7 17.6 6.8 16.4 6.4 14.5Z"
            fill="#F4CA4D"
            stroke="#9E731A"
            strokeWidth="1.45"
          />
          <path
            d="M11.6 15.1C11.2 12.9 12.8 11 15 11C17.1 11 18.4 12.8 17.8 15.1C17.3 16.9 15.9 18.2 14.4 18.2C12.9 18.2 12 17 11.6 15.1Z"
            fill="#F8D869"
            stroke="#9E731A"
            strokeWidth="1.45"
          />
          <path
            d="M9.1 9.8C8.8 7.6 10.4 5.8 12.6 5.8C14.7 5.8 16 7.6 15.4 9.8C14.9 11.6 13.6 12.8 12.1 12.8C10.6 12.8 9.5 11.6 9.1 9.8Z"
            fill="#FCE07E"
            stroke="#9E731A"
            strokeWidth="1.45"
          />
        </svg>
      );
  }
}
