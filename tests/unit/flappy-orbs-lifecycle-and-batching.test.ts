import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  GAME_OVER_RESTART_GUARD_MS,
  canTriggerGameOverRestart,
  shouldApplyFinishResponse,
  shouldIgnoreGameKeyboardTarget,
} from '@/lib/flappy-orbs/run-lifecycle';

describe('Flappy Orbs Run Lifecycle & Keyboard Guards (Review Fixes #1 & #3)', () => {
  it('blocks Play Again / quick-restart while POST /finish is in flight or within 400ms guard', () => {
    const gameOverAtMs = 10_000;

    // Blocked while submittingScore === true even after 400ms
    expect(
      canTriggerGameOverRestart({
        phase: 'game_over',
        submittingScore: true,
        nowMs: gameOverAtMs + GAME_OVER_RESTART_GUARD_MS + 500,
        gameOverAtMs,
      }),
    ).toBe(false);

    // Blocked within 400ms anti-accidental-tap guard
    expect(
      canTriggerGameOverRestart({
        phase: 'game_over',
        submittingScore: false,
        nowMs: gameOverAtMs + GAME_OVER_RESTART_GUARD_MS - 1,
        gameOverAtMs,
      }),
    ).toBe(false);

    // Allowed once submission settled and guard elapsed
    expect(
      canTriggerGameOverRestart({
        phase: 'game_over',
        submittingScore: false,
        nowMs: gameOverAtMs + GAME_OVER_RESTART_GUARD_MS,
        gameOverAtMs,
      }),
    ).toBe(true);

    // Never allowed outside game_over
    expect(
      canTriggerGameOverRestart({
        phase: 'playing',
        submittingScore: false,
        nowMs: gameOverAtMs + 2_000,
        gameOverAtMs,
      }),
    ).toBe(false);
  });

  it('ignores stale /finish responses when a newer run session has superseded them', () => {
    expect(
      shouldApplyFinishResponse({
        requestSeq: 3,
        currentSeq: 3,
        currentPhase: 'game_over',
      }),
    ).toEqual({
      applyUiResult: true,
      armNextRun: true,
    });

    // Superseded by a newer start/playAgain sequence -> never overwrite activeRankedRun or UI
    expect(
      shouldApplyFinishResponse({
        requestSeq: 2,
        currentSeq: 3,
        currentPhase: 'playing',
      }),
    ).toEqual({
      applyUiResult: false,
      armNextRun: false,
    });

    // Same sequence while already back in ready (shouldn't show Game Over fanfare)
    expect(
      shouldApplyFinishResponse({
        requestSeq: 4,
        currentSeq: 4,
        currentPhase: 'ready',
      }),
    ).toEqual({
      applyUiResult: false,
      armNextRun: true,
    });
  });

  it('exempts interactive controls (button, a, input, role=button) from global game keyboard shortcuts', () => {
    const makeEl = (
      tagName: string,
      attrs: { role?: string; editable?: boolean; ancestorTag?: string } = {},
    ) => ({
      tagName,
      isContentEditable: Boolean(attrs.editable),
      closest: (selector: string) => {
        const lower = tagName.toLowerCase();
        if (selector.includes(lower)) return {};
        if (attrs.role === 'button' && selector.includes('[role="button"]')) return {};
        if (attrs.ancestorTag && selector.includes(attrs.ancestorTag.toLowerCase())) return {};
        return null;
      },
    });

    expect(shouldIgnoreGameKeyboardTarget(makeEl('BUTTON'))).toBe(true);
    expect(shouldIgnoreGameKeyboardTarget(makeEl('A'))).toBe(true);
    expect(shouldIgnoreGameKeyboardTarget(makeEl('INPUT'))).toBe(true);
    expect(shouldIgnoreGameKeyboardTarget(makeEl('TEXTAREA'))).toBe(true);
    expect(shouldIgnoreGameKeyboardTarget(makeEl('SELECT'))).toBe(true);
    expect(shouldIgnoreGameKeyboardTarget(makeEl('SPAN', { ancestorTag: 'BUTTON' }))).toBe(true);
    expect(shouldIgnoreGameKeyboardTarget(makeEl('DIV', { role: 'button' }))).toBe(true);
    expect(shouldIgnoreGameKeyboardTarget(makeEl('DIV', { editable: true }))).toBe(true);

    // Non-interactive stage/canvas/body targets DO allow Space/Up/W/Enter shortcuts
    expect(shouldIgnoreGameKeyboardTarget(makeEl('CANVAS'))).toBe(false);
    expect(shouldIgnoreGameKeyboardTarget(makeEl('BODY'))).toBe(false);
    expect(shouldIgnoreGameKeyboardTarget(null)).toBe(false);
  });
});

describe('Flappy Orbs Star Halo/Body WebGL Batch Separation (Review Fix #2)', () => {
  it('separates additive star halos and normal star bodies into distinct layers so blend modes never interleave', () => {
    const engineSrc = readFileSync(
      join(process.cwd(), 'src/lib/flappy-orbs/render/engine.ts'),
      'utf8',
    );
    expect(engineSrc).toContain('starHaloContainer');
    expect(engineSrc).toContain('starBodyContainer');
    expect(engineSrc).not.toContain('starContainer.addChild(halo, star)');
  });
});
