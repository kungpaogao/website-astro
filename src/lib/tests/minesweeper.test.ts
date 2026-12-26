import { describe, expect, it } from "vitest";
import { generatePuzzle } from "../minesweeper/generator";
import { LESSONS } from "../minesweeper/lessons";
import { neighbors, solve } from "../minesweeper/solver";
import { explain, nextStep, stepsForCell } from "../minesweeper/steps";
import type {
  Cell,
  CellState,
  Mark,
  PatternId,
  Position,
  Solution,
} from "../minesweeper/types";
import { PATTERN_IDS } from "../minesweeper/types";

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

function rotate90(pos: Position): Position {
  const { width, height, cells } = pos;
  const out: CellState[] = new Array(width * height);
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const nr = c;
      const nc = height - 1 - r;
      out[nr * height + nc] = cells[r * width + c];
    }
  }
  return { width: height, height: width, cells: out };
}

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function bruteForceSolve(position: Position): Solution | undefined {
  const covered: Cell[] = [];
  for (let c = 0; c < position.cells.length; c++) {
    if (position.cells[c] === "covered") covered.push(c);
  }
  const n = covered.length;
  const seenMine = new Uint8Array(n);
  const seenSafe = new Uint8Array(n);
  const indexOf = new Map<Cell, number>();
  for (let i = 0; i < n; i++) indexOf.set(covered[i], i);

  let found = false;
  const total = 1 << n;
  for (let mask = 0; mask < total; mask++) {
    let ok = true;
    for (let c = 0; c < position.cells.length; c++) {
      const state = position.cells[c];
      if (typeof state !== "number") continue;
      let count = 0;
      for (const adj of neighbors(position, c)) {
        const as = position.cells[adj];
        if (as === "flag") {
          count++;
        } else if (as === "covered") {
          const idx = indexOf.get(adj)!;
          if ((mask & (1 << idx)) !== 0) count++;
        }
      }
      if (count !== state) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    found = true;
    for (let i = 0; i < n; i++) {
      if ((mask & (1 << i)) !== 0) seenMine[i] = 1;
      else seenSafe[i] = 1;
    }
  }

  if (!found) return undefined;
  const mines: Cell[] = [];
  const safe: Cell[] = [];
  const unknown: Cell[] = [];
  for (let i = 0; i < n; i++) {
    if (seenMine[i] && !seenSafe[i]) mines.push(covered[i]);
    else if (!seenMine[i] && seenSafe[i]) safe.push(covered[i]);
    else unknown.push(covered[i]);
  }
  return { mines, safe, unknown };
}

function basicSolve(position: Position): Map<Cell, Mark> {
  const marks = new Map<Cell, Mark>();
  let changed = true;
  while (changed) {
    changed = false;
    for (let c = 0; c < position.cells.length; c++) {
      const face = position.cells[c];
      if (typeof face !== "number") continue;
      let known = 0;
      const unknowns: Cell[] = [];
      for (const n of neighbors(position, c)) {
        const ns = position.cells[n];
        if (ns === "flag" || marks.get(n) === "mine") known++;
        else if (ns === "covered" && !marks.has(n)) unknowns.push(n);
      }
      if (unknowns.length === 0) continue;
      const reduced = face - known;
      if (reduced === 0) {
        for (const u of unknowns) marks.set(u, "safe");
        changed = true;
      } else if (reduced === unknowns.length) {
        for (const u of unknowns) marks.set(u, "mine");
        changed = true;
      }
    }
  }
  return marks;
}

function hasConsistentNumbers(position: Position): boolean {
  const sol = solve(position);
  if (!sol) return false;
  for (const c of sol.mines) {
    if (position.cells[c] !== "covered") return false;
  }
  for (const c of sol.safe) {
    if (position.cells[c] !== "covered") return false;
  }
  for (const c of sol.unknown) {
    if (position.cells[c] !== "covered") return false;
  }
  return true;
}

function hasTrueNumbersFromBoard(position: Position): boolean {
  // Check every open cell's value is within [flagCount, flagCount + coveredCount]
  // and consistent with at least one full arrangement (plus `solve` verified).
  for (let c = 0; c < position.cells.length; c++) {
    const face = position.cells[c];
    if (typeof face !== "number") continue;
    let flags = 0;
    let covered = 0;
    for (const n of neighbors(position, c)) {
      if (position.cells[n] === "flag") flags++;
      else if (position.cells[n] === "covered") covered++;
    }
    if (face < flags || face > flags + covered) return false;
  }
  return solve(position) !== undefined;
}

function explainMarks(position: Position): Map<Cell, Mark> {
  const marks = new Map<Cell, Mark>();
  for (const step of explain(position)) {
    for (const c of step.mines) marks.set(c, "mine");
    for (const c of step.safe) marks.set(c, "safe");
  }
  return marks;
}

function boardSignature(position: Position): string {
  return `${position.width}x${position.height}:${position.cells.join(",")}`;
}

function checkStepTextRules(text: string): void {
  expect(text.length).toBeGreaterThan(0);
  expect(text).not.toMatch(/!/);
  expect(text).not.toMatch(/—/);
  expect(text).not.toMatch(/\(\s*\d+\s*,\s*\d+\s*\)/);
}

describe("solver", () => {
  it("returns neighbors in ascending order across corners, edges, and interior", () => {
    const pos: Position = {
      width: 4,
      height: 3,
      cells: new Array(12).fill(0),
    };
    expect(neighbors(pos, 0)).toEqual([1, 4, 5]);
    expect(neighbors(pos, 1)).toEqual([0, 2, 4, 5, 6]);
    expect(neighbors(pos, 5)).toEqual([0, 1, 2, 4, 6, 8, 9, 10]);
    expect(neighbors(pos, 11)).toEqual([6, 7, 10]);
  });

  it("matches brute-force over all 2^n arrangements on many small random boards", () => {
    const rng = makeRng(2026);
    let validCount = 0;
    let invalidCount = 0;

    for (let trial = 0; trial < 250; trial++) {
      const width = 2 + Math.floor(rng() * 3); // 2..4
      const height = 2 + Math.floor(rng() * 3); // 2..4
      const total = width * height;
      const cells: CellState[] = new Array(total);
      const mines = new Uint8Array(total);
      const covered = new Uint8Array(total);
      const flagged = new Uint8Array(total);

      for (let i = 0; i < total; i++) {
        const roll = rng();
        if (roll < 0.55) {
          covered[i] = 1;
          if (rng() < 0.45) mines[i] = 1;
        } else if (roll < 0.65) {
          flagged[i] = 1;
          mines[i] = 1;
        }
      }

      const pos: Position = { width, height, cells };
      for (let i = 0; i < total; i++) {
        if (flagged[i]) cells[i] = "flag";
        else if (covered[i]) cells[i] = "covered";
        else {
          let count = 0;
          for (const n of neighbors(pos, i)) {
            if (mines[n]) count++;
          }
          // Occasionally corrupt a number to verify unsatisfiable handling.
          if (trial % 7 === 0 && rng() < 0.15) {
            count = Math.min(8, count + 1);
          }
          cells[i] = count;
        }
      }

      const got = solve(pos);
      const expected = bruteForceSolve(pos);
      expect(got).toEqual(expected);
      if (got) validCount++;
      else invalidCount++;
    }

    expect(validCount).toBeGreaterThan(150);
    expect(invalidCount).toBeGreaterThan(10);
  });

  it("treats unconstrained covered cells as unknown", () => {
    const pos = parseBoard(["0 0 0 .", "0 0 0 .", "0 0 0 0"]);
    // Put a wall of covered cells behind another covered cell.
    const walled = parseBoard(["1 . .", "1 . .", "1 . ."]);
    expect(solve(pos)).toEqual({
      mines: [],
      safe: [3, 7],
      unknown: [],
    });
    expect(solve(walled)).toEqual({
      mines: [4],
      safe: [1, 7],
      unknown: [2, 5, 8],
    });
  });

  it("returns undefined for contradictory boards", () => {
    expect(solve(parseBoard(["2 .", "0 0"]))).toBeUndefined();
    expect(solve(parseBoard(["0 F", "0 0"]))).toBeUndefined();
  });
});

describe("steps soundness and invariants", () => {
  it("never disagrees with solve, never repeats a mark, and works from partial marks", () => {
    const rng = makeRng(9001);

    for (let trial = 0; trial < 160; trial++) {
      const width = 4 + Math.floor(rng() * 3); // 4..6
      const height = 4 + Math.floor(rng() * 3); // 4..6
      const total = width * height;
      const covered = new Uint8Array(total);
      const flagged = new Uint8Array(total);
      const mines = new Uint8Array(total);

      const front = 1 + Math.floor(rng() * 2);
      for (let r = 0; r < height; r++) {
        for (let c = 0; c < width; c++) {
          const i = r * width + c;
          if (r < front || (r === front && rng() < 0.25)) {
            covered[i] = 1;
            if (rng() < 0.4) mines[i] = 1;
          } else if (rng() < 0.08) {
            flagged[i] = 1;
            mines[i] = 1;
          }
        }
      }

      const cells: CellState[] = new Array(total);
      const pos: Position = { width, height, cells };
      for (let i = 0; i < total; i++) {
        if (flagged[i]) cells[i] = "flag";
        else if (covered[i]) cells[i] = "covered";
        else {
          let count = 0;
          for (const n of neighbors(pos, i)) {
            if (mines[n]) count++;
          }
          cells[i] = count;
        }
      }

      const sol = solve(pos);
      expect(sol).toBeDefined();
      const mineSet = new Set(sol!.mines);
      const safeSet = new Set(sol!.safe);

      // Full explain run from empty marks.
      const seen = new Map<Cell, Mark>();
      const steps = explain(pos);
      for (const step of steps) {
        checkStepTextRules(step.text);
        expect(step.mines.length + step.safe.length).toBeGreaterThan(0);
        for (const c of step.mines) {
          expect(seen.has(c)).toBe(false);
          expect(pos.cells[c]).toBe("covered");
          expect(mineSet.has(c)).toBe(true);
          seen.set(c, "mine");
        }
        for (const c of step.safe) {
          expect(seen.has(c)).toBe(false);
          expect(pos.cells[c]).toBe("covered");
          expect(safeSet.has(c)).toBe(true);
          seen.set(c, "safe");
        }
      }

      // Partial correct marks in random order.
      const provable: { cell: Cell; mark: Mark }[] = [
        ...sol!.mines.map((cell) => ({ cell, mark: "mine" as const })),
        ...sol!.safe.map((cell) => ({ cell, mark: "safe" as const })),
      ];
      if (provable.length >= 2) {
        // Shuffle and feed a random prefix.
        for (let i = provable.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [provable[i], provable[j]] = [provable[j], provable[i]];
        }
        const partialCount = 1 + Math.floor(rng() * (provable.length - 1));
        const partial = new Map<Cell, Mark>();
        for (let i = 0; i < partialCount; i++) {
          partial.set(provable[i].cell, provable[i].mark);
        }
        const step = nextStep(pos, partial);
        if (step) {
          checkStepTextRules(step.text);
          for (const c of step.mines) {
            expect(partial.has(c)).toBe(false);
            expect(mineSet.has(c)).toBe(true);
          }
          for (const c of step.safe) {
            expect(partial.has(c)).toBe(false);
            expect(safeSet.has(c)).toBe(true);
          }
        }
      }
    }
  });

  it("stays sound on random dense island boards and triggers every new pattern at least 20 times", () => {
    const rng = makeRng(20261225);
    const hits: Record<"1-3" | "1-4" | "1-3-1" | "2-2-2", number> = {
      "1-3": 0,
      "1-4": 0,
      "1-3-1": 0,
      "2-2-2": 0,
    };

    const verifyPos = (pos: Position) => {
      const sol = solve(pos);
      expect(sol).toBeDefined();
      const mineSet = new Set(sol!.mines);
      const safeSet = new Set(sol!.safe);

      const seen = new Map<Cell, Mark>();
      const steps = explain(pos);
      for (const step of steps) {
        checkStepTextRules(step.text);
        expect(step.mines.length + step.safe.length).toBeGreaterThan(0);
        if (
          step.pattern === "1-3" ||
          step.pattern === "1-4" ||
          step.pattern === "1-3-1" ||
          step.pattern === "2-2-2"
        ) {
          hits[step.pattern]++;
        }
        for (const c of step.mines) {
          expect(seen.has(c)).toBe(false);
          expect(pos.cells[c]).toBe("covered");
          expect(mineSet.has(c)).toBe(true);
          seen.set(c, "mine");
        }
        for (const c of step.safe) {
          expect(seen.has(c)).toBe(false);
          expect(pos.cells[c]).toBe("covered");
          expect(safeSet.has(c)).toBe(true);
          seen.set(c, "safe");
        }
      }
    };

    const buildBoard = (
      width: number,
      height: number,
      covered: Uint8Array,
      flagged: Uint8Array,
      mines: Uint8Array,
    ): Position => {
      const cells: CellState[] = new Array(width * height);
      const pos: Position = { width, height, cells };
      for (let i = 0; i < cells.length; i++) {
        if (flagged[i]) cells[i] = "flag";
        else if (covered[i]) cells[i] = "covered";
        else {
          let count = 0;
          for (const n of neighbors(pos, i)) {
            if (mines[n]) count++;
          }
          cells[i] = count;
        }
      }
      return pos;
    };

    // Random dense islands, corridors, and notched bays with uniform random mines.
    for (
      let trial = 0;
      trial < 12000 &&
      (hits["1-3"] < 20 ||
        hits["1-4"] < 20 ||
        hits["1-3-1"] < 20 ||
        hits["2-2-2"] < 20);
      trial++
    ) {
      const shape = trial % 4;
      const width = shape === 3 ? 5 : 4 + Math.floor(rng() * 2); // 4..5
      const height =
        shape === 0 ? 3 : shape === 3 ? 5 : 4 + Math.floor(rng() * 2);
      const total = width * height;
      const covered = new Uint8Array(total).fill(1);
      const flagged = new Uint8Array(total);
      const mines = new Uint8Array(total);

      if (shape === 0) {
        // Horizontal corridor between two covered rows.
        for (let c = 0; c < width; c++) covered[width + c] = 0;
      } else if (shape === 1) {
        // 2x2 open island surrounded by covered cells.
        const r0 = 1;
        const c0 = 1;
        covered[r0 * width + c0] = 0;
        covered[r0 * width + c0 + 1] = 0;
        covered[(r0 + 1) * width + c0] = 0;
        covered[(r0 + 1) * width + c0 + 1] = 0;
      } else if (shape === 2) {
        // 2x1 open island or L-pocket surrounded by covered cells.
        covered[1 * width + 1] = 0;
        covered[1 * width + 2] = 0;
        covered[2 * width + 1] = 0;
        if (rng() < 0.5) covered[2 * width + 2] = 0;
      } else {
        // 5x5 bay with a corner cutout (natural 2-2-2 arena).
        const open = [
          [1, 1],
          [1, 2],
          [1, 3],
          [2, 1],
          [2, 2],
          [2, 3],
          [3, 0],
          [3, 1],
          [3, 2],
          [3, 3],
        ];
        for (const [r, c] of open) covered[r * width + c] = 0;
        if (rng() < 0.5) covered[0 * width + 0] = 0;
      }

      const density = 0.25 + rng() * 0.5;
      for (let i = 0; i < total; i++) {
        if (covered[i] && rng() < density) mines[i] = 1;
      }
      if (rng() < 0.08) {
        const openCells: Cell[] = [];
        for (let i = 0; i < total; i++) if (!covered[i]) openCells.push(i);
        if (openCells.length > 0) {
          const fc = openCells[Math.floor(rng() * openCells.length)];
          flagged[fc] = 1;
          mines[fc] = 1;
        }
      }

      verifyPos(buildBoard(width, height, covered, flagged, mines));
    }

    expect(hits["1-3"]).toBeGreaterThanOrEqual(20);
    expect(hits["1-4"]).toBeGreaterThanOrEqual(20);
    expect(hits["1-3-1"]).toBeGreaterThanOrEqual(20);
    expect(hits["2-2-2"]).toBeGreaterThanOrEqual(20);
  }, 20_000);
});

describe("stepsForCell", () => {
  it("finds the one step that proves each cell, and none for the rest", () => {
    for (const pattern of PATTERN_IDS) {
      for (let seed = 0; seed < 20; seed++) {
        const { position, solution } = generatePuzzle(pattern, seed);
        const steps = explain(position);
        for (const cell of [...solution.mines, ...solution.safe]) {
          const found = stepsForCell(position, steps, cell);
          expect(found).toHaveLength(1);
          const step = steps[found[0]];
          expect([...step.mines, ...step.safe]).toContain(cell);
        }
        for (const cell of solution.unknown) {
          expect(stepsForCell(position, steps, cell)).toEqual([]);
        }
      }
    }
  });

  it("finds the steps that read a number, or a number beside a flag", () => {
    const position = parseBoard([". 1 F", "0 0 0"]);
    const steps = explain(position);
    expect(steps).toHaveLength(1);
    expect(stepsForCell(position, steps, 1)).toEqual([0]);
    expect(stepsForCell(position, steps, 2)).toEqual([0]);
    expect(stepsForCell(position, steps, 4)).toEqual([]);
  });
});

describe("line patterns in all four directions and lookalikes", () => {
  const cases: { id: PatternId; board: string[] }[] = [
    {
      id: "1-1",
      board: [". . . . .", "1 1 1 1 1", "0 0 0 0 0"],
    },
    {
      id: "1-2",
      board: [". . . . .", "1 2 2 2 1", "0 0 0 0 0"],
    },
    {
      id: "1-2-1",
      board: [". . .", "1 2 1", "0 0 0"],
    },
    {
      id: "1-2-2-1",
      board: [". . . .", "1 2 2 1", "0 0 0 0"],
    },
  ];

  for (const { id, board } of cases) {
    it(`detects ${id} in all four rotations`, () => {
      let pos = parseBoard(board);
      for (let rot = 0; rot < 4; rot++) {
        const step = nextStep(pos, new Map());
        expect(step).toBeDefined();
        expect(step!.pattern).toBe(id);
        checkStepTextRules(step!.text);
        const sol = solve(pos)!;
        for (const c of step!.mines) expect(sol.mines).toContain(c);
        for (const c of step!.safe) expect(sol.safe).toContain(c);
        pos = rotate90(pos);
      }
    });
  }

  it("does not match 1-2-1 when an extra covered cell sits behind the run", () => {
    const lookalike = parseBoard([". . .", "1 2 1", "0 . 0"]);
    const step = nextStep(lookalike, new Map());
    expect(step?.pattern).not.toBe("1-2-1");
  });

  it("does not match 1-2-1 when digits are lowered by a flag", () => {
    const reduced = parseBoard([". . .", "1 2 1", "0 F 0"]);
    const step = nextStep(reduced, new Map());
    expect(step?.pattern).not.toBe("1-2-1");
  });

  it("reports reduce when a flag lowers a 2-3-2 into 1-2-1", () => {
    const pos = parseBoard([". . .", "2 3 2", "1 F 1"]);
    const step = nextStep(pos, new Map());
    expect(step).toBeDefined();
    expect(step!.pattern).toBe("reduce");
    expect(step!.text).toContain("1-2-1");
    checkStepTextRules(step!.text);
  });

  it("does not match bent or gapped 1-2-1 lookalikes as 1-2-1", () => {
    const gapped = parseBoard([". . . .", "1 2 . 1", "0 0 0 0"]);
    expect(nextStep(gapped, new Map())?.pattern).not.toBe("1-2-1");

    const bent = parseBoard([". . .", "1 2 .", "0 1 ."]);
    expect(nextStep(bent, new Map())?.pattern).not.toBe("1-2-1");
  });

  it("does not match 1-1 when neither end is bounded", () => {
    const bounded = parseBoard([". . . . .", "1 1 1 1 1", "0 0 0 0 0"]);
    const center = parseBoard([". . . . .", "2 1 1 2 1", "0 0 0 0 0"]);
    expect(nextStep(bounded, new Map())?.pattern).toBe("1-1");
    expect(nextStep(center, new Map())?.pattern).not.toBe("1-1");
  });
});

describe("new patterns in all four rotations and lookalikes", () => {
  const cases: { id: PatternId; board: string[] }[] = [
    {
      id: "1-3",
      board: [". . . .", "1 1 3 2", ". . . ."],
    },
    {
      id: "1-4",
      board: [". . . .", ". 4 1 .", ". 2 1 .", ". . . ."],
    },
    {
      id: "1-3-1",
      board: [". . . .", ". 3 1 .", ". 1 1 .", ". . . ."],
    },
    {
      id: "2-2-2",
      board: [". . . . .", ". 2 2 2 .", ". 1 0 2 .", "1 1 1 1 .", ". . . . ."],
    },
  ];

  for (const { id, board } of cases) {
    it(`detects ${id} in all four rotations`, () => {
      let pos = parseBoard(board);
      for (let rot = 0; rot < 4; rot++) {
        const step = nextStep(pos, new Map());
        expect(step).toBeDefined();
        expect(step!.pattern).toBe(id);
        checkStepTextRules(step!.text);
        const sol = solve(pos)!;
        for (const c of step!.mines) expect(sol.mines).toContain(c);
        for (const c of step!.safe) expect(sol.safe).toContain(c);
        pos = rotate90(pos);
      }
    });
  }

  it("does not match 1-3-1 in a straight line", () => {
    // An adjacent collinear 1-3-1 is unsatisfiable (the two 1s cover all of
    // the 3's neighbors), so verify it is never misclassified as a 1-3-1 corner.
    const line = parseBoard([". . .", "1 3 1", ". . ."]);
    expect(nextStep(line, new Map())?.pattern).not.toBe("1-3-1");

    const gapped = parseBoard([". . . . .", "1 . 3 . 1", ". . . . ."]);
    expect(solve(gapped)).toBeDefined();
    expect(nextStep(gapped, new Map())?.pattern).not.toBe("1-3-1");
  });

  it("does not match 1-3-1 when rest has two cells", () => {
    const twoRest = parseBoard([
      ". . . . .",
      ". . 3 1 .",
      ". . 1 . .",
      ". . . . .",
    ]);
    expect(solve(twoRest)).toBeDefined();
    expect(nextStep(twoRest, new Map())?.pattern).not.toBe("1-3-1");
  });

  it("does not match 2-2-2 when |A\\M| is 2", () => {
    // M=(1,3)=2, A=(1,2)=2, B=(2,3)=2; A touches (0,1) and (2,1) outside M.
    const wideA = parseBoard([
      ". . . . .",
      ". . 2 2 .",
      ". . 0 2 .",
      "1 1 1 1 .",
      ". . . . .",
    ]);
    expect(solve(wideA)).toBeDefined();
    expect(nextStep(wideA, new Map())?.pattern).not.toBe("2-2-2");
  });

  it("does not match 2-2-2 in a straight line or when rest is empty", () => {
    const line = parseBoard([". . . .", "2 2 2 2", ". . . ."]);
    expect(solve(line)).toBeDefined();
    expect(nextStep(line, new Map())?.pattern).not.toBe("2-2-2");

    // Corner cell (0,4) opened as 2, leaving rest = M \ A \ B empty.
    const noRest = parseBoard([
      ". . . . 2",
      ". 2 2 2 .",
      ". 1 0 2 .",
      "1 1 1 1 .",
      ". . . . .",
    ]);
    expect(solve(noRest)).toBeDefined();
    expect(nextStep(noRest, new Map())?.pattern).not.toBe("2-2-2");
  });

  it("does not match 1-3 when there is no shared unknown or |B\\A| != 2", () => {
    const disjoint = parseBoard([". 1 2 .", ". 1 3 .", ". 1 2 ."]);
    expect(solve(disjoint)).toBeDefined();
    expect(nextStep(disjoint, new Map())?.pattern).not.toBe("1-3");

    const oneFour = parseBoard([". . . .", ". 4 1 .", ". 2 1 .", ". . . ."]);
    expect(nextStep(oneFour, new Map())?.pattern).toBe("1-4");
  });

  it("reports reduce when flags lower 2-4 into 1-3 or 2-5 into 1-4", () => {
    const reduced13 = parseBoard([". . . .", "2 2 4 2", ". F . ."]);
    expect(solve(reduced13)).toBeDefined();
    const step13 = nextStep(reduced13, new Map());
    expect(step13).toBeDefined();
    expect(step13!.pattern).toBe("reduce");
    expect(step13!.text).toContain("1-3");
    checkStepTextRules(step13!.text);

    const reduced14 = parseBoard([". . . .", ". 5 2 .", ". F 2 .", ". . . ."]);
    expect(solve(reduced14)).toBeDefined();
    const step14 = nextStep(reduced14, new Map());
    expect(step14).toBeDefined();
    expect(step14!.pattern).toBe("reduce");
    expect(step14!.text).toContain("1-4");
    checkStepTextRules(step14!.text);
  });

  it("mentions the corner cell in 1-3-1 corner explanations", () => {
    const pos = parseBoard([". . . .", ". 3 1 .", ". 1 1 .", ". . . ."]);
    const sol = solve(pos);
    expect(sol).toBeDefined();
    const step = nextStep(pos, new Map());
    expect(step).toBeDefined();
    expect(step!.pattern).toBe("1-3-1");
    expect(step!.text).toContain("corner cell");
    for (const c of step!.mines) expect(sol!.mines).toContain(c);
    for (const c of step!.safe) expect(sol!.safe).toContain(c);
    checkStepTextRules(step!.text);
  });
});

describe("generator", () => {
  for (const pattern of PATTERN_IDS) {
    it(`produces valid, deterministic, varied puzzles for ${pattern} across 100 seeds`, () => {
      const seenBoards = new Set<string>();
      const isBasic = pattern === "all-mines" || pattern === "all-safe";

      for (let seed = 0; seed < 100; seed++) {
        const puzzle = generatePuzzle(pattern, seed);
        expect(puzzle.pattern).toBe(pattern);
        expect(puzzle.seed).toBe(seed);

        const { position, solution } = puzzle;
        expect(position.width).toBeGreaterThanOrEqual(4);
        expect(position.width).toBeLessThanOrEqual(7);
        expect(position.height).toBeGreaterThanOrEqual(4);
        expect(position.height).toBeLessThanOrEqual(7);
        expect(hasTrueNumbersFromBoard(position)).toBe(true);
        expect(hasConsistentNumbers(position)).toBe(true);

        const provable = solution.mines.length + solution.safe.length;
        expect(provable).toBeGreaterThanOrEqual(3);
        expect(provable).toBeLessThanOrEqual(14);

        const steps = explain(position);
        expect(steps.some((s) => s.pattern === pattern)).toBe(true);
        for (const step of steps) {
          checkStepTextRules(step.text);
        }

        const explained = explainMarks(position);
        expect(explained.size).toBe(provable);
        for (const c of solution.mines) expect(explained.get(c)).toBe("mine");
        for (const c of solution.safe) expect(explained.get(c)).toBe("safe");

        const basic = basicSolve(position);
        if (isBasic) {
          expect(basic.size).toBe(provable);
        } else {
          expect(basic.size).toBeLessThan(provable);
        }

        seenBoards.add(boardSignature(position));
      }

      // Determinism check.
      expect(generatePuzzle(pattern, 42)).toEqual(generatePuzzle(pattern, 42));
      // Variety check.
      expect(seenBoards.size).toBeGreaterThan(80);
    });
  }
});

describe("lessons", () => {
  it("contains twelve lessons in PATTERN_IDS order", () => {
    expect(LESSONS.map((l) => l.id)).toEqual([...PATTERN_IDS]);
  });

  for (const [index, lesson] of LESSONS.entries()) {
    it(`lesson ${lesson.id} is small, valid, and matches its teaching rules`, () => {
      const { position } = lesson;
      expect(position.width).toBeGreaterThanOrEqual(3);
      expect(position.width).toBeLessThanOrEqual(6);
      expect(position.height).toBeGreaterThanOrEqual(3);
      expect(position.height).toBeLessThanOrEqual(5);

      expect(lesson.title.length).toBeGreaterThan(0);
      expect(lesson.rule.length).toBeGreaterThan(0);
      expect(lesson.why.length).toBeGreaterThan(0);
      expect(lesson.rule).not.toMatch(/—/);
      expect(lesson.why).not.toMatch(/—/);

      expect(hasTrueNumbersFromBoard(position)).toBe(true);
      const sol = solve(position);
      expect(sol).toBeDefined();

      const steps = explain(position);
      expect(steps.length).toBeGreaterThan(0);
      expect(steps.some((s) => s.pattern === lesson.id)).toBe(true);
      if (index >= 2) {
        expect(steps[0].pattern).toBe(lesson.id);
      }
      for (const step of steps) {
        checkStepTextRules(step.text);
      }

      const explained = explainMarks(position);
      const provable = sol!.mines.length + sol!.safe.length;
      expect(explained.size).toBe(provable);
      for (const c of sol!.mines) expect(explained.get(c)).toBe("mine");
      for (const c of sol!.safe) expect(explained.get(c)).toBe("safe");

      if (lesson.id === "1-1") {
        // Starts from a board edge.
        const edge = steps[0].numbers.some((c) => {
          const r = Math.floor(c / position.width);
          const col = c % position.width;
          return (
            r === 0 ||
            r === position.height - 1 ||
            col === 0 ||
            col === position.width - 1
          );
        });
        expect(edge).toBe(true);
      }

      if (lesson.id === "reduce") {
        expect(position.cells.includes("flag")).toBe(true);
        expect(steps[0].text).toMatch(/1-2-1|1-2/);
      }
    });
  }
});
