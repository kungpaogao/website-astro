/**
 * The vocabulary shared by the minesweeper engine and its UI.
 *
 * A puzzle is a frozen position, not a game. Marking a cell never reveals a new
 * number, so the set of cells that can be proved is fixed from the start. The
 * edges of a position are real board edges.
 */

/** Index into `Position.cells`, counted row by row: `row * width + column`. */
export type Cell = number;

/**
 * What is printed on a cell before the player starts: an open cell with its
 * number of neighboring mines (0 draws as blank), a covered cell, or a mine
 * that is already flagged. Given flags are always correct.
 */
export type CellState = number | "covered" | "flag";

export interface Position {
  width: number;
  height: number;
  cells: readonly CellState[];
}

/** Every covered cell is in exactly one of these lists, each in ascending order. */
export interface Solution {
  /** Mines in every arrangement that fits the numbers. */
  mines: Cell[];
  /** Clear in every arrangement that fits the numbers. */
  safe: Cell[];
  /** A mine in some arrangements and clear in others. */
  unknown: Cell[];
}

export type Mark = "mine" | "safe";
export type Marks = ReadonlyMap<Cell, Mark>;

/** The things the page teaches, in teaching order. */
export const PATTERN_IDS = [
  "all-mines",
  "all-safe",
  "1-1",
  "1-2",
  "1-2-1",
  "1-2-2-1",
  "1-3",
  "1-4",
  "1-3-1",
  "2-2-2",
  "reduce",
  "compare",
] as const;
export type PatternId = (typeof PATTERN_IDS)[number];

/** One deduction, small enough to explain in a sentence or two. */
export interface Step {
  pattern: PatternId;
  /** The open cells the deduction reads. */
  numbers: Cell[];
  /** Covered cells it proves are mines. Never already marked. */
  mines: Cell[];
  /** Covered cells it proves are clear. Never already marked. */
  safe: Cell[];
  /** Plain English, about this position: why these cells follow. */
  text: string;
}

export interface Puzzle {
  /** The pattern the position was chosen to need. */
  pattern: PatternId;
  seed: number;
  position: Position;
  solution: Solution;
}

export interface Lesson {
  id: PatternId;
  /** Short enough for a button, e.g. "1-2-1". */
  title: string;
  /** The rule in one sentence. */
  rule: string;
  /** Why the rule holds, in two or three sentences. */
  why: string;
  /** A hand-made example in which the pattern does the work. */
  position: Position;
}
