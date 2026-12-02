import 'server-only';

import { FlappyOrbsDomainError } from '@/modules/games/flappy-orbs.errors';
import { FLAPPY_ORBS_MESSAGES } from '@/modules/games/flappy-orbs.messages';
import {
  assertFlappyOrbsAuthorized,
  authorizeFlappyOrbsAction,
} from '@/modules/games/flappy-orbs.policy';
import {
  FlappyOrbsRepository,
  type FlappyOrbsLeaderboardRowRecord,
} from '@/modules/games/flappy-orbs.repository';
import {
  FLAPPY_ORBS_MAX_RUN_AGE_MS,
  FlappyOrbsService,
  type FinishFlappyOrbsRunResult,
  type FlappyOrbsLeaderboardEntryDto,
  type FlappyOrbsLeaderboardResult,
  type FlappyOrbsNextRunDto,
  type FlappyOrbsPersonalRecordDto,
  type FlappyOrbsPersonalRecordResult,
  type FlappyOrbsServiceOptions,
  type StartFlappyOrbsRunResult,
} from '@/modules/games/flappy-orbs.service';
import { SudokuDomainError } from '@/modules/games/sudoku.errors';
import { SUDOKU_MESSAGES } from '@/modules/games/sudoku.messages';
import { assertSudokuAuthorized, authorizeSudokuAction } from '@/modules/games/sudoku.policy';
import {
  SudokuRepository,
  type SudokuLeaderboardRowRecord,
} from '@/modules/games/sudoku.repository';
import {
  SudokuService,
  type CompleteSudokuGameResult,
  type StartSudokuGameResult,
  type SudokuLeaderboardEntryDto,
  type SudokuLeaderboardResult,
  type SudokuPersonalDifficultyRecordDto,
  type SudokuPersonalRecordsResult,
  type SudokuServiceOptions,
} from '@/modules/games/sudoku.service';

export {
  FLAPPY_ORBS_MAX_RUN_AGE_MS,
  FLAPPY_ORBS_MESSAGES,
  FlappyOrbsDomainError,
  FlappyOrbsRepository,
  FlappyOrbsService,
  SUDOKU_MESSAGES,
  SudokuDomainError,
  SudokuRepository,
  SudokuService,
  assertFlappyOrbsAuthorized,
  assertSudokuAuthorized,
  authorizeFlappyOrbsAction,
  authorizeSudokuAction,
};
export type {
  CompleteSudokuGameResult,
  FinishFlappyOrbsRunResult,
  FlappyOrbsLeaderboardEntryDto,
  FlappyOrbsLeaderboardResult,
  FlappyOrbsLeaderboardRowRecord,
  FlappyOrbsNextRunDto,
  FlappyOrbsPersonalRecordDto,
  FlappyOrbsPersonalRecordResult,
  FlappyOrbsServiceOptions,
  StartFlappyOrbsRunResult,
  StartSudokuGameResult,
  SudokuLeaderboardEntryDto,
  SudokuLeaderboardResult,
  SudokuLeaderboardRowRecord,
  SudokuPersonalDifficultyRecordDto,
  SudokuPersonalRecordsResult,
  SudokuServiceOptions,
};

const globalForGames = globalThis as typeof globalThis & {
  __tomatoSudokuService?: SudokuService;
  __tomatoFlappyOrbsService?: FlappyOrbsService;
};

export function getSudokuService(): SudokuService {
  if (!globalForGames.__tomatoSudokuService) {
    globalForGames.__tomatoSudokuService = new SudokuService();
  }
  return globalForGames.__tomatoSudokuService;
}

export function setSudokuServiceForTesting(service: SudokuService): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('setSudokuServiceForTesting chỉ được phép gọi trong môi trường test');
  }
  globalForGames.__tomatoSudokuService = service;
}

export function resetSudokuServiceForTesting(): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('resetSudokuServiceForTesting chỉ được phép gọi trong môi trường test');
  }
  globalForGames.__tomatoSudokuService = undefined;
}

export function getFlappyOrbsService(): FlappyOrbsService {
  if (!globalForGames.__tomatoFlappyOrbsService) {
    globalForGames.__tomatoFlappyOrbsService = new FlappyOrbsService();
  }
  return globalForGames.__tomatoFlappyOrbsService;
}

export function setFlappyOrbsServiceForTesting(service: FlappyOrbsService): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('setFlappyOrbsServiceForTesting chỉ được phép gọi trong môi trường test');
  }
  globalForGames.__tomatoFlappyOrbsService = service;
}

export function resetFlappyOrbsServiceForTesting(): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('resetFlappyOrbsServiceForTesting chỉ được phép gọi trong môi trường test');
  }
  globalForGames.__tomatoFlappyOrbsService = undefined;
}
