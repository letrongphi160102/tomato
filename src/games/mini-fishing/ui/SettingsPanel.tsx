'use client';

import * as React from 'react';
import { Volume2, VolumeX, X } from 'lucide-react';

import type { QualitySetting } from '@/games/mini-fishing/data/settingsStorage';
import type { MiniFishingCopy } from '@/games/mini-fishing/ui/copyTypes';

export interface SettingsPanelProps {
  readonly open: boolean;
  readonly copy: Pick<
    MiniFishingCopy,
    'settings' | 'quality' | 'qualityOptions' | 'sound' | 'soundOn' | 'soundOff' | 'close'
  >;
  readonly qualitySetting: QualitySetting;
  readonly soundEnabled: boolean;
  readonly onSelectQuality: (setting: QualitySetting) => void;
  readonly onToggleSound: (enabled: boolean) => void;
  readonly onClose: () => void;
}

const QUALITY_SETTING_ORDER: readonly QualitySetting[] = ['auto', 'low', 'medium', 'high'];

/**
 * Serene settings modal (`PR-08`, `B8`, `TK-32`):
 * - Graphics quality: Auto / Low / Medium / High (persisted in localStorage)
 * - Sound: On / Off (persisted in localStorage)
 * - Closes cleanly via X button, backdrop click, or Escape key; focus restores on close.
 */
export function SettingsPanel({
  open,
  copy,
  qualitySetting,
  soundEnabled,
  onSelectQuality,
  onToggleSound,
  onClose,
}: SettingsPanelProps) {
  const closeButtonRef = React.useRef<HTMLButtonElement | null>(null);

  React.useEffect(() => {
    if (!open) {
      return;
    }
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      data-mf-settings-backdrop="true"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-[#06131b]/55 p-4 backdrop-blur-sm"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="mf-settings-heading"
        data-mf-settings-panel="true"
        className="flex w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-white/20 bg-[#0e2430]/92 text-[#f3f7f4] shadow-[0_20px_60px_rgba(4,14,22,0.55)] backdrop-blur-xl"
      >
        <header className="flex items-center justify-between border-b border-white/15 px-5 py-4">
          <h2 id="mf-settings-heading" className="mf-font-button text-lg font-bold tracking-wide">
            {copy.settings}
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label={copy.close}
            data-mf-settings-close="true"
            onClick={onClose}
            className="inline-flex size-9 items-center justify-center rounded-full border border-white/20 bg-white/10 text-[#f3f7f4] transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9b26f]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </header>

        <div className="space-y-5 px-5 py-5">
          {/* Graphics Quality Setting */}
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-semibold tracking-wider text-[#d9b26f]/95 uppercase">
              {copy.quality}
            </legend>
            <div role="radiogroup" aria-label={copy.quality} className="grid grid-cols-2 gap-2">
              {QUALITY_SETTING_ORDER.map((option) => {
                const selected = qualitySetting === option;
                return (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    data-mf-quality-option={option}
                    onClick={() => onSelectQuality(option)}
                    className={`inline-flex min-h-[42px] items-center justify-center rounded-xl border px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9b26f] ${
                      selected
                        ? 'border-[#d9b26f] bg-[#d9b26f] text-[#16394a] shadow-sm'
                        : 'border-white/15 bg-white/6 text-[#f3f7f4]/90 hover:bg-white/12'
                    }`}
                  >
                    {copy.qualityOptions[option]}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Sound On / Off Setting (B8) */}
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-semibold tracking-wider text-[#d9b26f]/95 uppercase">
              {copy.sound}
            </legend>
            <div role="radiogroup" aria-label={copy.sound} className="grid grid-cols-2 gap-2">
              <button
                type="button"
                role="radio"
                aria-checked={soundEnabled}
                data-mf-sound-option="on"
                onClick={() => onToggleSound(true)}
                className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9b26f] ${
                  soundEnabled
                    ? 'border-[#d9b26f] bg-[#d9b26f] text-[#16394a] shadow-sm'
                    : 'border-white/15 bg-white/6 text-[#f3f7f4]/90 hover:bg-white/12'
                }`}
              >
                <Volume2 className="size-4 shrink-0" aria-hidden="true" />
                <span>{copy.soundOn}</span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={!soundEnabled}
                data-mf-sound-option="off"
                onClick={() => onToggleSound(false)}
                className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d9b26f] ${
                  !soundEnabled
                    ? 'border-[#d9b26f] bg-[#d9b26f] text-[#16394a] shadow-sm'
                    : 'border-white/15 bg-white/6 text-[#f3f7f4]/90 hover:bg-white/12'
                }`}
              >
                <VolumeX className="size-4 shrink-0" aria-hidden="true" />
                <span>{copy.soundOff}</span>
              </button>
            </div>
          </fieldset>
        </div>
      </section>
    </div>
  );
}
