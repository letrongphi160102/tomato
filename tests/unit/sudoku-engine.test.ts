import { describe, expect, it } from 'vitest';

import {
  SUDOKU_CELL_COUNT,
  SUDOKU_DIFFICULTIES,
  SUDOKU_DIFFICULTY_META,
  areSudokuPeerCells,
  clearPeerCandidateNotes,
  computeAutoCandidateNotes,
  countRemainingDigits,
  countSudokuSolutions,
  formatSudokuDurationClock,
  generateUniqueSudoku,
  gradeSudokuLogicComplexity,
  hasCandidateNote,
  isValidPuzzleFormat,
  isValidSolvedSudokuGrid,
  parseSudokuBoard,
  solveUniqueSudoku,
  toggleCandidateNote,
  type RandomFn,
} from '@/lib/sudoku/engine';

function createMulberry32(seed: number): RandomFn {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

describe('Sudoku Engine — Sinh bảng nghiệm duy nhất 6 độ khó & tiện ích bàn chơi', () => {
  it('sinh bảng hợp lệ và đảm bảo đúng 1 nghiệm duy nhất trên cả 6 cấp độ (Dễ -> Cực khó)', () => {
    const rng = createMulberry32(20261127);
    const givensByDiff: Record<string, number> = {};

    for (const diff of SUDOKU_DIFFICULTIES) {
      const generated = generateUniqueSudoku(diff, rng);
      const meta = SUDOKU_DIFFICULTY_META[diff];

      expect(generated.difficulty).toBe(diff);
      expect(isValidPuzzleFormat(generated.puzzle)).toBe(true);
      expect(isValidSolvedSudokuGrid(generated.solution)).toBe(true);

      // Every given clue in the puzzle must exactly match the solution board.
      const puzzleCells = parseSudokuBoard(generated.puzzle);
      const solutionCells = parseSudokuBoard(generated.solution);
      let actualGivens = 0;
      for (let i = 0; i < SUDOKU_CELL_COUNT; i += 1) {
        const clue = puzzleCells[i]!;
        if (clue !== 0) {
          actualGivens += 1;
          expect(clue).toBe(solutionCells[i]);
        }
      }

      expect(actualGivens).toBe(generated.givensCount);
      // Must have EXACTLY 1 unique solution that solves back to the original solution board.
      expect(countSudokuSolutions(generated.puzzle, 2)).toBe(1);
      expect(solveUniqueSudoku(generated.puzzle)).toBe(generated.solution);

      // Ensure the clue count stays within the target range (allowing up to +2 on Expert if the minimal unique-solution threshold is hit).
      expect(actualGivens).toBeGreaterThanOrEqual(meta.minGivens);
      expect(actualGivens).toBeLessThanOrEqual(meta.maxGivens + 2);

      const grade = gradeSudokuLogicComplexity(puzzleCells);
      expect(grade.complexityScore).toBeGreaterThan(0);
      givensByDiff[diff] = actualGivens;
    }

    expect(givensByDiff.easy!).toBeGreaterThan(givensByDiff.hard!);
    expect(givensByDiff.hard!).toBeGreaterThan(givensByDiff.extreme!);
  });

  it('từ chối giải các bảng đa nghiệm hoặc vi phạm luật trùng chữ số trên cùng hàng/cột/khối 3x3', () => {
    const emptyBoard = '0'.repeat(81);
    expect(countSudokuSolutions(emptyBoard, 2)).toBe(2);
    expect(solveUniqueSudoku(emptyBoard)).toBeNull();

    // Two 5s in the first row -> unsolvable (0 solutions).
    const invalidBoard = `55${'0'.repeat(79)}`;
    expect(countSudokuSolutions(invalidBoard, 2)).toBe(0);
    expect(solveUniqueSudoku(invalidBoard)).toBeNull();
    expect(isValidSolvedSudokuGrid('1'.repeat(81))).toBe(false);
  });

  it('bật/tắt Ghi chú ứng viên và tự động xóa số ứng viên trùng ở hàng, cột, khối 3x3 khi điền đúng', () => {
    let mask = 0;
    mask = toggleCandidateNote(mask, 4);
    mask = toggleCandidateNote(mask, 9);
    expect(hasCandidateNote(mask, 4)).toBe(true);
    expect(hasCandidateNote(mask, 9)).toBe(true);
    expect(hasCandidateNote(mask, 1)).toBe(false);

    // Pressing 4 again toggles off candidate note 4 while keeping 9.
    mask = toggleCandidateNote(mask, 4);
    expect(hasCandidateNote(mask, 4)).toBe(false);
    expect(hasCandidateNote(mask, 9)).toBe(true);

    // Simulate notes grid: place notes {5, 7} in all 81 cells, then enter the correct digit 5 at (row=4, col=4 -> idx=40, center box).
    const initialNotes = new Array<number>(SUDOKU_CELL_COUNT).fill((1 << 5) | (1 << 7));
    const afterPlace = clearPeerCandidateNotes(initialNotes, 40, 5);

    // Cell 40 itself must have all candidate notes cleared.
    expect(afterPlace[40]).toBe(0);

    for (let idx = 0; idx < SUDOKU_CELL_COUNT; idx += 1) {
      if (idx === 40) {
        continue;
      }
      if (areSudokuPeerCells(40, idx)) {
        // Peers in row 4, col 4, or the center box lose candidate 5 while keeping candidate 7.
        expect(hasCandidateNote(afterPlace[idx]!, 5)).toBe(false);
        expect(hasCandidateNote(afterPlace[idx]!, 7)).toBe(true);
      } else {
        // Non-peer cells keep both 5 and 7 intact.
        expect(hasCandidateNote(afterPlace[idx]!, 5)).toBe(true);
        expect(hasCandidateNote(afterPlace[idx]!, 7)).toBe(true);
      }
    }
  });

  it('tính chính xác số lượng chữ số còn thiếu trên bàn phím 1–9 và định dạng đồng hồ thời gian', () => {
    const rng = createMulberry32(99);
    const sample = generateUniqueSudoku('easy', rng);
    const puzzleCells = parseSudokuBoard(sample.puzzle);
    const solutionCells = parseSudokuBoard(sample.solution);

    const initialRemaining = countRemainingDigits(puzzleCells, solutionCells);
    const totalMissing = Object.values(initialRemaining).reduce((acc, v) => acc + v, 0);
    expect(totalMissing).toBe(SUDOKU_CELL_COUNT - sample.givensCount);

    // Once all 81 cells are solved correctly -> all 9 digits have 0 remaining.
    const solvedRemaining = countRemainingDigits(solutionCells, solutionCells);
    for (let d = 1; d <= 9; d += 1) {
      expect(solvedRemaining[d]).toBe(0);
    }

    expect(formatSudokuDurationClock(0)).toBe('00:00');
    expect(formatSudokuDurationClock(65)).toBe('01:05');
    expect(formatSudokuDurationClock(3661)).toBe('1:01:01');
  });

  it('tính Tự động ghi chú (Auto Note) thuần theo hàng/cột/khối 3x3 cho mọi ô trống, không điền đáp án và không áp dụng kỹ thuật giải nâng cao', () => {
    const samplePuzzle =
      '530070000600195000098000060800060003400803001700020006060000280000419005000080079';
    const cells = parseSudokuBoard(samplePuzzle);
    const snapshotBefore = [...cells];

    const autoMasks = computeAutoCandidateNotes(cells);
    // Input board must never be mutated (Auto Note never fills answers).
    expect(cells).toEqual(snapshotBefore);
    expect(autoMasks).toHaveLength(SUDOKU_CELL_COUNT);

    for (let idx = 0; idx < SUDOKU_CELL_COUNT; idx += 1) {
      if (cells[idx] !== 0) {
        expect(autoMasks[idx]).toBe(0);
        continue;
      }

      // Independently compute forbidden digits from same row, column, and 3x3 block.
      const forbidden = new Set<number>();
      for (let peer = 0; peer < SUDOKU_CELL_COUNT; peer += 1) {
        if (areSudokuPeerCells(idx, peer) && cells[peer] !== 0) {
          forbidden.add(cells[peer]!);
        }
      }

      for (let d = 1; d <= 9; d += 1) {
        expect(hasCandidateNote(autoMasks[idx]!, d)).toBe(!forbidden.has(d));
      }
    }

    // Verify zero advanced solving techniques (e.g. Naked Pairs are NOT eliminated):
    // Row 0 has {3,4,5,6,7,8,9} placed except cols 0,1,2 -> wait, construct a direct Naked Pair:
    // Row 0: [0, 0, 0, 3, 4, 5, 6, 7, 8] -> cols 0,1,2 all miss {1, 2, 9}.
    // Place 9 in col 0 (row 3) and col 1 (row 4) so cols 0 & 1 form a Naked Pair {1, 2},
    // while col 2 (row 0) has NO 1, 2, or 9 in its row/col/box -> basic Auto Note MUST keep 1, 2, AND 9 in (0,2).
    const nakedPairBoard = new Array<number>(SUDOKU_CELL_COUNT).fill(0);
    nakedPairBoard[3] = 3;
    nakedPairBoard[4] = 4;
    nakedPairBoard[5] = 5;
    nakedPairBoard[6] = 6;
    nakedPairBoard[7] = 7;
    nakedPairBoard[8] = 8;
    nakedPairBoard[3 * 9 + 0] = 9; // eliminates 9 from (0,0)
    nakedPairBoard[4 * 9 + 1] = 9; // eliminates 9 from (0,1)

    const pairMasks = computeAutoCandidateNotes(nakedPairBoard);
    expect(pairMasks[0]).toBe((1 << 1) | (1 << 2));
    expect(pairMasks[1]).toBe((1 << 1) | (1 << 2));
    // Cell (0,2) must STILL list 1, 2, and 9 (proving Naked Pair elimination is NOT performed).
    expect(pairMasks[2]).toBe((1 << 1) | (1 << 2) | (1 << 9));

    // Empty board lists all digits 1..9 in every cell; solved board lists 0 in every cell.
    const emptyMasks = computeAutoCandidateNotes(new Array<number>(SUDOKU_CELL_COUNT).fill(0));
    expect(emptyMasks.every((m) => m === 0x3fe)).toBe(true);
    const solvedMasks = computeAutoCandidateNotes(
      parseSudokuBoard(solveUniqueSudoku(samplePuzzle)!),
    );
    expect(solvedMasks.every((m) => m === 0)).toBe(true);
  });
});
