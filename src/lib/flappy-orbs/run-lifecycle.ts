import type { FlappyOrbsPhase } from '@/lib/flappy-orbs/render/engine';

export const GAME_OVER_RESTART_GUARD_MS = 400;

export interface RestartGuardInput {
  readonly phase: FlappyOrbsPhase;
  readonly submittingScore: boolean;
  readonly nowMs: number;
  readonly gameOverAtMs: number;
}

export function canTriggerGameOverRestart(input: RestartGuardInput): boolean {
  if (input.phase !== 'game_over') {
    return false;
  }
  if (input.submittingScore) {
    return false;
  }
  return input.nowMs - input.gameOverAtMs >= GAME_OVER_RESTART_GUARD_MS;
}

export interface FinishResponseCheckInput {
  readonly requestSeq: number;
  readonly currentSeq: number;
  readonly currentPhase: FlappyOrbsPhase;
}

export interface FinishResponseDecision {
  readonly applyUiResult: boolean;
  readonly armNextRun: boolean;
}

export function shouldApplyFinishResponse(input: FinishResponseCheckInput): FinishResponseDecision {
  if (input.requestSeq !== input.currentSeq) {
    return {
      applyUiResult: false,
      armNextRun: false,
    };
  }
  return {
    applyUiResult: input.currentPhase === 'game_over',
    armNextRun: input.currentPhase === 'game_over' || input.currentPhase === 'ready',
  };
}

export interface KeyboardTargetLike {
  readonly tagName?: string;
  readonly isContentEditable?: boolean;
  readonly closest?: (selector: string) => unknown;
}

const INTERACTIVE_SELECTOR = 'button, a, input, textarea, select, [role="button"]';

export function shouldIgnoreGameKeyboardTarget(
  target: KeyboardTargetLike | null | undefined,
): boolean {
  if (!target) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tag = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
  if (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    tag === 'BUTTON' ||
    tag === 'A'
  ) {
    return true;
  }
  if (typeof target.closest === 'function' && target.closest(INTERACTIVE_SELECTOR)) {
    return true;
  }
  return false;
}
