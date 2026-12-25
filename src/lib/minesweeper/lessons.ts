import type { CellState, Lesson, Position } from "./types";

/** Numbers are open cells, "." is covered and "F" is a given flag. */
function parseBoard(rows: readonly string[]): Position {
  const parsed = rows.map((row) => row.trim().split(/\s+/));
  const height = parsed.length;
  const width = parsed[0].length;
  const cells: CellState[] = [];
  for (const row of parsed) {
    if (row.length !== width) {
      throw new Error("Inconsistent row width in lesson board");
    }
    for (const token of row) {
      if (token === ".") cells.push("covered");
      else if (token === "F") cells.push("flag");
      else cells.push(Number(token));
    }
  }
  return { width, height, cells };
}

/** One per pattern, in the order of `PATTERN_IDS`. */
export const LESSONS: readonly Lesson[] = [
  {
    id: "all-mines",
    title: "All mines",
    rule: "If a number has exactly as many covered neighbors as mines left to find, all of them are mines.",
    why: "The middle 2 touches three covered cells, so it cannot decide alone. The top 2 touches only two, so both must be mines.",
    position: parseBoard(["0 0 2 .", "0 0 2 .", "0 0 1 ."]),
  },
  {
    id: "all-safe",
    title: "All clear",
    rule: "If a number already touches all of its mines, every other covered neighbor is clear.",
    why: "The top 1 touches the flag, and that is its only mine. Nothing else around it can be a mine.",
    position: parseBoard(["0 0 1 F", "0 0 2 .", "0 0 1 ."]),
  },
  {
    id: "1-1",
    title: "1-1",
    rule: "Two 1s in a row, starting from an edge: the third cell along is clear.",
    why: "The 1 at the edge touches two covered cells, and one of them is a mine. The next 1 touches the same two cells and one more. Its mine is already in the first two, so the third is clear.",
    position: parseBoard([". . . . .", "1 1 1 1 1", "0 0 0 0 0"]),
  },
  {
    id: "1-2",
    title: "1-2",
    rule: "A 1 next to a 2: the cell that only the 2 touches is a mine.",
    why: "The cells they share hold at most one mine, because the 1 allows no more. The 2 needs another, and it has only one other cell to put it in.",
    position: parseBoard([". . . . .", "1 2 2 2 1", "0 0 0 0 0"]),
  },
  {
    id: "1-2-1",
    title: "1-2-1",
    rule: "Along a straight wall, the mines are beside the 1s, and the cell beside the 2 is clear.",
    why: "If the middle cell were a mine, it would use up both 1s, and the 2 could not find a second mine. So the 2 gets its mines from either side, beside the 1s. Those fill the 1s, so the cells beyond them are clear.",
    position: parseBoard([". . . . .", "1 1 2 1 1", "0 0 0 0 0"]),
  },
  {
    id: "1-2-2-1",
    title: "1-2-2-1",
    rule: "Along a straight wall, the mines are beside the 2s, and the cells beside the 1s are clear.",
    why: "This is the 1-2 pattern from both ends. Each 1-2 pair proves a mine beside the far 2, and together those two mines fill every number.",
    position: parseBoard([". . . .", "1 2 2 1", "0 0 0 0"]),
  },
  {
    id: "reduce",
    title: "Subtract known mines",
    rule: "Take away the mines you already know, then look for a pattern in what is left.",
    why: "The flag touches all three numbers in the row, so each has one mine fewer left to find. The 2-3-2 is really a 1-2-1.",
    position: parseBoard([". . .", "2 3 2", "1 F 1"]),
  },
  {
    id: "compare",
    title: "Compare two numbers",
    rule: "Any two numbers that share covered cells can be compared, even around a corner.",
    why: "The upper 1 touches every covered cell that the 1 below it touches, so they share a mine. That fills the upper 1, and the cells only it touches are clear. The 1-1 and 1-2 patterns are both this idea on a straight wall.",
    position: parseBoard([". . . . .", ". . 1 . .", "1 1 1 1 1"]),
  },
];
