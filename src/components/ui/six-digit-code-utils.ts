export const SIX_DIGIT_LENGTH = 6;

export type SixDigitSlots = readonly [string, string, string, string, string, string];

export interface SixDigitTransitionResult {
  readonly nextValue: string;
  readonly nextFocusIndex: number;
}

function clampSlotIndex(index: number): number {
  return Math.max(0, Math.min(SIX_DIGIT_LENGTH - 1, index));
}

function extractDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

function slotsToCode(slots: readonly string[]): string {
  // Compact trailing empty slots while keeping positional digits cleanly ordered.
  // Because users enter sequentially or overwrite individual positions, preserve non-empty digits in slot order.
  return slots.join('').slice(0, SIX_DIGIT_LENGTH);
}

/**
 * Splits a raw string into exactly 6 single-digit (`0-9`) slots.
 */
export function toSixDigitSlots(value: string): SixDigitSlots {
  const digits = extractDigits(value).slice(0, SIX_DIGIT_LENGTH);
  return [
    digits[0] ?? '',
    digits[1] ?? '',
    digits[2] ?? '',
    digits[3] ?? '',
    digits[4] ?? '',
    digits[5] ?? '',
  ];
}

export function isSixDigitCodeComplete(value: string): boolean {
  return /^\d{6}$/.test(value);
}

/**
 * Handles typing a single digit (or browser SMS autofill) into `slotIndex`.
 * - Non-digits are ignored without moving focus.
 * - Single digit replaces `slotIndex` and advances focus to `min(slotIndex + 1, 5)`.
 * - Multi-digit autofill (len >= 3) populates across slots from `slotIndex` (or index 0 when 6 digits).
 */
export function applyDigitAtSlot(
  currentValue: string,
  slotIndex: number,
  rawInput: string,
): SixDigitTransitionResult {
  const safeIndex = clampSlotIndex(slotIndex);
  const digits = extractDigits(rawInput);
  if (digits.length === 0) {
    return {
      nextValue: extractDigits(currentValue).slice(0, SIX_DIGIT_LENGTH),
      nextFocusIndex: safeIndex,
    };
  }

  const slots = [...toSixDigitSlots(currentValue)];
  const prevDigit = slots[safeIndex] ?? '';

  if (digits.length >= 3) {
    return applyPasteAtSlot(currentValue, safeIndex, digits);
  }

  // Handle typing over a filled input where browser appended or prepended the new digit
  let chosenDigit = digits[0]!;
  if (digits.length === 2 && prevDigit) {
    chosenDigit = digits[0] === prevDigit ? digits[1]! : digits[0]!;
  } else if (digits.length === 2) {
    chosenDigit = digits[1]!;
  }

  slots[safeIndex] = chosenDigit;
  const nextValue = slotsToCode(slots);
  const nextFocusIndex = Math.min(SIX_DIGIT_LENGTH - 1, safeIndex + 1);
  return { nextValue, nextFocusIndex };
}

/**
 * Handles Backspace inside `slotIndex`:
 * - If `slotIndex` currently holds a digit, clear it and keep focus on `slotIndex`.
 * - If `slotIndex` is empty and `slotIndex > 0`, move focus to `slotIndex - 1` and clear that digit.
 */
export function applyBackspaceAtSlot(
  currentValue: string,
  slotIndex: number,
): SixDigitTransitionResult {
  const safeIndex = clampSlotIndex(slotIndex);
  const slots = [...toSixDigitSlots(currentValue)];

  if (slots[safeIndex] !== '') {
    slots[safeIndex] = '';
    return {
      nextValue: slotsToCode(slots),
      nextFocusIndex: safeIndex,
    };
  }

  if (safeIndex > 0) {
    const prevIndex = safeIndex - 1;
    slots[prevIndex] = '';
    return {
      nextValue: slotsToCode(slots),
      nextFocusIndex: prevIndex,
    };
  }

  return {
    nextValue: slotsToCode(slots),
    nextFocusIndex: 0,
  };
}

/**
 * Handles pasting formatted or raw digits (e.g. `12-34 56` or `482910`) at `slotIndex`.
 */
export function applyPasteAtSlot(
  currentValue: string,
  slotIndex: number,
  pastedText: string,
): SixDigitTransitionResult {
  const safeIndex = clampSlotIndex(slotIndex);
  const digits = extractDigits(pastedText).slice(0, SIX_DIGIT_LENGTH);
  if (digits.length === 0) {
    return {
      nextValue: extractDigits(currentValue).slice(0, SIX_DIGIT_LENGTH),
      nextFocusIndex: safeIndex,
    };
  }

  const slots = [...toSixDigitSlots(currentValue)];
  // Full 6-digit paste always populates from slot 0 regardless of focused box
  const startIndex = digits.length >= SIX_DIGIT_LENGTH ? 0 : safeIndex;
  let lastWritten = startIndex;

  for (let i = 0; i < digits.length && startIndex + i < SIX_DIGIT_LENGTH; i += 1) {
    slots[startIndex + i] = digits[i]!;
    lastWritten = startIndex + i;
  }

  const nextValue = slotsToCode(slots);
  const nextFocusIndex = Math.min(SIX_DIGIT_LENGTH - 1, lastWritten + 1);
  return {
    nextValue,
    nextFocusIndex: nextValue.length >= SIX_DIGIT_LENGTH ? SIX_DIGIT_LENGTH - 1 : nextFocusIndex,
  };
}
