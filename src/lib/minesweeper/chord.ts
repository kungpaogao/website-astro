import { neighbors } from "./solver";
import type { Cell, Marks, Position } from "./types";

export interface Chord {
  /** Covered neighbors without a mark. All are clear once `missing` is 0. */
  unmarked: Cell[];
  /** Mines around the number that are not flagged or marked yet. */
  missing: number;
}

/**
 * What clicking an open number would do. Undefined when the cell is not a
 * number above 0, or when every covered neighbor is already marked.
 */
export function chord(
  position: Position,
  marks: Marks,
  cell: Cell,
): Chord | undefined {
  const state = position.cells[cell];
  if (typeof state !== "number" || state <= 0) return undefined;

  const unmarked: Cell[] = [];
  let knownMines = 0;

  for (const neighbor of neighbors(position, cell)) {
    const neighborState = position.cells[neighbor];
    if (neighborState === "flag") {
      knownMines++;
      continue;
    }
    if (neighborState !== "covered") continue;
    const mark = marks.get(neighbor);
    if (mark === "mine") knownMines++;
    else if (mark === undefined) unmarked.push(neighbor);
  }

  if (unmarked.length === 0) return undefined;

  return { unmarked, missing: state - knownMines };
}
