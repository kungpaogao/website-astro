import { describe, expect, it } from "vitest";
import { generatePuzzle } from "../minesweeper/generator";
import { decodePuzzleId, encodePuzzleId } from "../minesweeper/puzzle-id";
import { PATTERN_IDS } from "../minesweeper/types";

const SEEDS = [0, 1, 4294967295] as const;

describe("puzzle ids", () => {
  it("round trips every pattern at the ends of the seed range", () => {
    for (const pattern of PATTERN_IDS) {
      for (const seed of SEEDS) {
        const id = encodePuzzleId(pattern, seed);
        expect(id).toMatch(/^[0-9a-z]+$/);
        expect(decodePuzzleId(id)).toEqual({ pattern, seed });
      }
    }
  });

  it("rejects ids that are not a canonical encoding", () => {
    const valid = encodePuzzleId("1-2-1", 42);
    expect(decodePuzzleId("")).toBeUndefined();
    expect(decodePuzzleId("1")).toBeUndefined();
    expect(decodePuzzleId(`2${valid.slice(1)}`)).toBeUndefined();
    expect(decodePuzzleId(valid.toUpperCase())).toBeUndefined();
    expect(decodePuzzleId(`10${valid.slice(1)}`)).toBeUndefined();
    expect(decodePuzzleId("1v")).toBeUndefined();
    expect(
      decodePuzzleId(`1${(4294967296 * 32).toString(36)}`),
    ).toBeUndefined();
    expect(decodePuzzleId(`1${"z".repeat(20)}`)).toBeUndefined();
  });

  // A failure here means shared links broke and VERSION needs a bump.
  it("pins two ids to the boards they open", () => {
    const first = decodePuzzleId("111g");
    expect(first).toEqual({ pattern: "1-2-1", seed: 42 });
    const firstPuzzle = generatePuzzle(first!.pattern, first!.seed);
    expect({
      width: firstPuzzle.position.width,
      height: firstPuzzle.position.height,
      cells: firstPuzzle.position.cells,
    }).toMatchInlineSnapshot(`
      {
        "cells": [
          0,
          0,
          1,
          1,
          "covered",
          "covered",
          0,
          0,
          1,
          "flag",
          2,
          1,
          0,
          0,
          1,
          1,
          1,
          0,
          1,
          2,
          1,
          2,
          1,
          1,
          "covered",
          "covered",
          "covered",
          "covered",
          "covered",
          "covered",
        ],
        "height": 5,
        "width": 6,
      }
    `);

    const second = decodePuzzleId("16j");
    expect(second).toEqual({ pattern: "compare", seed: 7 });
    const secondPuzzle = generatePuzzle(second!.pattern, second!.seed);
    expect({
      width: secondPuzzle.position.width,
      height: secondPuzzle.position.height,
      cells: secondPuzzle.position.cells,
    }).toMatchInlineSnapshot(`
      {
        "cells": [
          "covered",
          "covered",
          "covered",
          "covered",
          2,
          "covered",
          6,
          "covered",
          "covered",
          1,
          "covered",
          "covered",
          "covered",
          "covered",
          "covered",
          "covered",
        ],
        "height": 4,
        "width": 4,
      }
    `);
  });
});
