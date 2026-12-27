import { describe, expect, it } from "vitest";
import { chord } from "../minesweeper/chord";
import type { CellState, Mark, Marks, Position } from "../minesweeper/types";

function parseBoard(rows: readonly string[]): Position {
  const parsed = rows.map((row) => row.trim().split(/\s+/));
  const height = parsed.length;
  const width = parsed[0].length;
  const cells: CellState[] = [];
  for (const row of parsed) {
    if (row.length !== width) throw new Error("Inconsistent row width");
    for (const token of row) {
      if (token === ".") cells.push("covered");
      else if (token === "F") cells.push("flag");
      else cells.push(Number(token));
    }
  }
  return { width, height, cells };
}

function marksOf(entries: readonly [number, Mark][]): Marks {
  return new Map(entries);
}

describe("chord", () => {
  it("is not ready while mines are still unmarked", () => {
    const position = parseBoard([". 1 .", ". . ."]);
    expect(chord(position, new Map(), 1)).toEqual({
      unmarked: [0, 2, 3, 4, 5],
      missing: 1,
    });
  });

  it("is ready when given flags fill the number", () => {
    const position = parseBoard(["F 1 .", ". . ."]);
    expect(chord(position, new Map(), 1)).toEqual({
      unmarked: [2, 3, 4, 5],
      missing: 0,
    });
  });

  it("is ready when marked mines fill the number", () => {
    const position = parseBoard([". 1 .", ". . ."]);
    expect(chord(position, marksOf([[0, "mine"]]), 1)).toEqual({
      unmarked: [2, 3, 4, 5],
      missing: 0,
    });
  });

  it("counts given flags and marked mines together", () => {
    const position = parseBoard(["F 2 .", ". . ."]);
    expect(chord(position, marksOf([[2, "mine"]]), 1)).toEqual({
      unmarked: [3, 4, 5],
      missing: 0,
    });
  });

  it("does not return cells already marked safe", () => {
    const position = parseBoard(["F 1 .", ". . ."]);
    expect(chord(position, marksOf([[2, "safe"]]), 1)).toEqual({
      unmarked: [3, 4, 5],
      missing: 0,
    });
  });

  it("gives undefined for zero, covered, and flag cells", () => {
    const position = parseBoard(["0 . F", "1 1 1"]);
    const marks = new Map();
    expect(chord(position, marks, 0)).toBeUndefined();
    expect(chord(position, marks, 1)).toBeUndefined();
    expect(chord(position, marks, 2)).toBeUndefined();
  });

  it("gives undefined when nothing is left to chord", () => {
    const position = parseBoard(["F 1 .", ". . ."]);
    expect(
      chord(
        position,
        marksOf([
          [2, "safe"],
          [3, "safe"],
          [4, "safe"],
          [5, "safe"],
        ]),
        1,
      ),
    ).toBeUndefined();
  });

  it("chords a corner from its three neighbors", () => {
    const position = parseBoard(["1 F", ". ."]);
    expect(chord(position, new Map(), 0)).toEqual({
      unmarked: [2, 3],
      missing: 0,
    });
  });
});
