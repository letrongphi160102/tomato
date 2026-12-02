import { describe, expect, it } from 'vitest';

import {
  SIX_DIGIT_LENGTH,
  applyBackspaceAtSlot,
  applyDigitAtSlot,
  applyPasteAtSlot,
  isSixDigitCodeComplete,
  toSixDigitSlots,
} from '@/components/ui/six-digit-code-utils';

describe('Unit: SixDigitCodeInput pure state transitions', () => {
  it('splits and sanitizes code values into exactly 6 single-digit slots', () => {
    expect(SIX_DIGIT_LENGTH).toBe(6);
    expect(toSixDigitSlots('')).toEqual(['', '', '', '', '', '']);
    expect(toSixDigitSlots('123')).toEqual(['1', '2', '3', '', '', '']);
    expect(toSixDigitSlots('12a34b5678')).toEqual(['1', '2', '3', '4', '5', '6']);
  });

  it('accepts only digits 0-9 per slot and auto-advances focus cleanly', () => {
    const step1 = applyDigitAtSlot('', 0, '4');
    expect(step1).toEqual({ nextValue: '4', nextFocusIndex: 1 });

    // Non-digits must be ignored without shifting focus
    const ignored = applyDigitAtSlot(step1.nextValue, 1, 'a');
    expect(ignored).toEqual({ nextValue: '4', nextFocusIndex: 1 });

    // Typing sequentially fills slots and stops advancing at index 5
    const step6 = applyDigitAtSlot('48291', 5, '0');
    expect(step6).toEqual({ nextValue: '482910', nextFocusIndex: 5 });
    expect(isSixDigitCodeComplete(step6.nextValue)).toBe(true);
    expect(isSixDigitCodeComplete('48291')).toBe(false);

    // Replacing a middle digit replaces only that slot and advances focus by 1
    const replaced = applyDigitAtSlot('482910', 2, '7');
    expect(replaced).toEqual({ nextValue: '487910', nextFocusIndex: 3 });

    // Multi-digit autofill (e.g. mobile SMS one-time-code) fills across all 6 boxes
    const autofilled = applyDigitAtSlot('', 0, '905124');
    expect(autofilled).toEqual({ nextValue: '905124', nextFocusIndex: 5 });
  });

  it('moves cursor to previous slot on Backspace in an empty field and clears filled field in place', () => {
    // Cursor sits in empty slot 3 right after typing "123": Backspace moves to slot 2 and clears "3"
    const fromEmpty = applyBackspaceAtSlot('123', 3);
    expect(fromEmpty).toEqual({ nextValue: '12', nextFocusIndex: 2 });

    // Cursor sits in filled slot 5 of "123456": Backspace clears slot 5 and keeps focus on slot 5
    const fromFilled = applyBackspaceAtSlot('123456', 5);
    expect(fromFilled).toEqual({ nextValue: '12345', nextFocusIndex: 5 });

    // Second Backspace on now-empty slot 5 moves to slot 4 and clears "5"
    const secondBackspace = applyBackspaceAtSlot(fromFilled.nextValue, 5);
    expect(secondBackspace).toEqual({ nextValue: '1234', nextFocusIndex: 4 });

    // Empty slot 0 stays at 0 safely
    const atZero = applyBackspaceAtSlot('', 0);
    expect(atZero).toEqual({ nextValue: '', nextFocusIndex: 0 });
  });

  it('supports pasting full or partial formatted codes across slots', () => {
    expect(applyPasteAtSlot('', 0, '12-34 56')).toEqual({
      nextValue: '123456',
      nextFocusIndex: 5,
    });

    // Full 6-digit paste fills from index 0 even if pasted while focused mid-row
    expect(applyPasteAtSlot('11', 3, '654321')).toEqual({
      nextValue: '654321',
      nextFocusIndex: 5,
    });

    // Partial paste fills starting from current slot
    expect(applyPasteAtSlot('12', 2, '98')).toEqual({
      nextValue: '1298',
      nextFocusIndex: 4,
    });

    // Non-numeric paste does not mutate state
    expect(applyPasteAtSlot('123', 3, 'hello!')).toEqual({
      nextValue: '123',
      nextFocusIndex: 3,
    });
  });
});
