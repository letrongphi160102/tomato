'use client';

import * as React from 'react';

import {
  SIX_DIGIT_LENGTH,
  applyBackspaceAtSlot,
  applyDigitAtSlot,
  applyPasteAtSlot,
  toSixDigitSlots,
} from '@/components/ui/six-digit-code-utils';
import { useT } from '@/lib/i18n/locale-context';
import { cn } from '@/lib/utils';

export interface SixDigitCodeInputProps {
  readonly id: string;
  readonly name?: string;
  readonly value: string;
  readonly onChange: (nextValue: string) => void;
  readonly disabled?: boolean;
  /** Masks entered digits (`•`) for Message E2EE PIN fields; shows plain `0-9` digits for Email OTP fields. */
  readonly masked?: boolean;
  /** Compact height and tighter gap for embedded narrow containers such as the floating messages window. */
  readonly compact?: boolean;
  readonly autoFocus?: boolean;
  readonly autoComplete?: 'one-time-code' | 'off';
  readonly ariaInvalid?: boolean;
  readonly ariaDescribedBy?: string;
  readonly groupAriaLabel?: string;
  readonly className?: string;
}

const SLOT_INDICES = [0, 1, 2, 3, 4, 5] as const;

export function SixDigitCodeInput({
  id,
  name,
  value,
  onChange,
  disabled = false,
  masked = false,
  compact = false,
  autoFocus = false,
  autoComplete = masked ? 'off' : 'one-time-code',
  ariaInvalid = false,
  ariaDescribedBy,
  groupAriaLabel,
  className,
}: SixDigitCodeInputProps) {
  const t = useT();
  const inputRefs = React.useRef<Array<HTMLInputElement | null>>([
    null,
    null,
    null,
    null,
    null,
    null,
  ]);
  const slots = toSixDigitSlots(value);

  const focusSlot = React.useCallback((index: number) => {
    const clamped = Math.max(0, Math.min(SIX_DIGIT_LENGTH - 1, index));
    const el = inputRefs.current[clamped];
    if (el) {
      el.focus();
      el.select();
    }
  }, []);

  React.useEffect(() => {
    if (!autoFocus || disabled) {
      return;
    }
    const timer = window.requestAnimationFrame(() => {
      focusSlot(0);
    });
    return () => window.cancelAnimationFrame(timer);
  }, [autoFocus, disabled, focusSlot]);

  function handleSlotChange(slotIndex: number, rawInput: string) {
    if (disabled) {
      return;
    }
    // If input became empty (e.g. mobile soft-keyboard backspace firing onChange instead of keydown)
    if (rawInput === '') {
      const result = applyBackspaceAtSlot(value, slotIndex);
      onChange(result.nextValue);
      focusSlot(result.nextFocusIndex);
      return;
    }

    const result = applyDigitAtSlot(value, slotIndex, rawInput);
    if (result.nextValue !== value) {
      onChange(result.nextValue);
    }
    if (result.nextFocusIndex !== slotIndex) {
      focusSlot(result.nextFocusIndex);
    }
  }

  function handleSlotKeyDown(slotIndex: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (disabled) {
      return;
    }

    if (event.key === 'Backspace') {
      event.preventDefault();
      const result = applyBackspaceAtSlot(value, slotIndex);
      onChange(result.nextValue);
      focusSlot(result.nextFocusIndex);
      return;
    }

    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (slotIndex > 0) {
        focusSlot(slotIndex - 1);
      }
      return;
    }

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (slotIndex < SIX_DIGIT_LENGTH - 1) {
        focusSlot(slotIndex + 1);
      }
      return;
    }

    if (event.key === 'Home') {
      event.preventDefault();
      focusSlot(0);
      return;
    }

    if (event.key === 'End') {
      event.preventDefault();
      focusSlot(SIX_DIGIT_LENGTH - 1);
      return;
    }

    // Block single printable non-digit keys immediately while preserving shortcuts (Ctrl/Cmd+V/C/A, Tab, Enter)
    if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !/^\d$/.test(event.key)
    ) {
      event.preventDefault();
    }
  }

  function handleSlotPaste(slotIndex: number, event: React.ClipboardEvent<HTMLInputElement>) {
    if (disabled) {
      return;
    }
    event.preventDefault();
    const pastedText = event.clipboardData.getData('text');
    const result = applyPasteAtSlot(value, slotIndex, pastedText);
    if (result.nextValue !== value) {
      onChange(result.nextValue);
    }
    focusSlot(result.nextFocusIndex);
  }

  return (
    <div
      role="group"
      aria-label={groupAriaLabel}
      className={cn('grid w-full grid-cols-6', compact ? 'gap-1.5' : 'gap-2 sm:gap-2.5', className)}
    >
      {name ? <input type="hidden" name={name} value={value} /> : null}
      {SLOT_INDICES.map((slotIndex) => {
        const slotValue = slots[slotIndex] ?? '';
        const isFilled = slotValue !== '';

        return (
          <input
            key={slotIndex}
            ref={(el) => {
              inputRefs.current[slotIndex] = el;
            }}
            id={slotIndex === 0 ? id : `${id}-digit-${slotIndex + 1}`}
            type={masked ? 'password' : 'text'}
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={slotIndex === 0 ? autoComplete : 'off'}
            enterKeyHint={slotIndex === SIX_DIGIT_LENGTH - 1 ? 'done' : 'next'}
            maxLength={SIX_DIGIT_LENGTH}
            value={slotValue}
            disabled={disabled}
            aria-label={t('common.codeInput.digitSlotAria', { index: slotIndex + 1 })}
            aria-invalid={ariaInvalid}
            aria-describedby={ariaDescribedBy}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => handleSlotChange(slotIndex, event.target.value)}
            onKeyDown={(event) => handleSlotKeyDown(slotIndex, event)}
            onPaste={(event) => handleSlotPaste(slotIndex, event)}
            className={cn(
              'hud-input w-full min-w-0 border bg-background/92 text-center font-mono font-semibold tabular-nums text-foreground outline-none transition-[color,box-shadow,border-color,background-color] duration-150 dark:bg-input/30',
              'selection:bg-primary selection:text-primary-foreground',
              'focus-visible:border-primary/75 focus-visible:bg-background focus-visible:ring-[3px] focus-visible:ring-primary/20',
              'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
              ariaInvalid
                ? 'border-destructive ring-destructive/20 dark:ring-destructive/40'
                : isFilled
                  ? 'border-primary/65 bg-primary/[0.04] shadow-[inset_0_1px_0_var(--surface-bevel),0_0_0_1px_color-mix(in_oklch,var(--primary)_22%,transparent)]'
                  : 'border-input',
              compact ? 'h-10 rounded-lg text-base' : 'h-12 rounded-xl text-xl sm:text-2xl',
            )}
          />
        );
      })}
    </div>
  );
}
