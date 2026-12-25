import { neighbors, solve } from "./solver";
import { explain } from "./steps";
import type {
  Cell,
  CellState,
  Mark,
  PatternId,
  Position,
  Puzzle,
  Solution,
} from "./types";
import { PATTERN_IDS } from "./types";

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(pattern: PatternId, seed: number): number {
  const index = PATTERN_IDS.indexOf(pattern) + 1;
  let h = (seed ^ Math.imul(index, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

function buildPosition(
  width: number,
  height: number,
  covered: Uint8Array,
  flagged: Uint8Array,
  mines: Uint8Array,
): Position {
  const total = width * height;
  const cells: CellState[] = new Array(total);
  const pos: Position = { width, height, cells };
  for (let c = 0; c < total; c++) {
    if (flagged[c]) {
      cells[c] = "flag";
    } else if (covered[c]) {
      cells[c] = "covered";
    } else {
      let count = 0;
      for (const n of neighbors(pos, c)) {
        if (mines[n]) count++;
      }
      cells[c] = count;
    }
  }
  return pos;
}

/**
 * Drop blank rows from the bottom, all but one. Drafts have their front at the
 * top, and a tall empty area teaches nothing. A row of zeros touches no mine, so
 * the numbers that stay are still true.
 */
function trimBlank(pos: Position): Position {
  const blank = (row: number) =>
    pos.cells
      .slice(row * pos.width, (row + 1) * pos.width)
      .every((cell) => cell === 0);
  let height = pos.height;
  while (height > 4 && blank(height - 1) && blank(height - 2)) height--;
  return { ...pos, height, cells: pos.cells.slice(0, height * pos.width) };
}

/** Apply one of the 8 dihedral symmetries (4 rotations, optional flip). */
function transformPosition(pos: Position, variant: number): Position {
  const flip = (variant & 4) !== 0;
  const rot = variant & 3;
  const outWidth = rot % 2 === 1 ? pos.height : pos.width;
  const outHeight = rot % 2 === 1 ? pos.width : pos.height;
  const cells: CellState[] = new Array(outWidth * outHeight);

  for (let r = 0; r < pos.height; r++) {
    for (let c = 0; c < pos.width; c++) {
      let nr = r;
      let nc = flip ? pos.width - 1 - c : c;
      let h = pos.height;
      let w = pos.width;
      for (let k = 0; k < rot; k++) {
        const nextR = nc;
        const nextC = h - 1 - nr;
        nr = nextR;
        nc = nextC;
        const tmp = h;
        h = w;
        w = tmp;
      }
      cells[nr * outWidth + nc] = pos.cells[r * pos.width + c];
    }
  }

  return { width: outWidth, height: outHeight, cells };
}

/** Repeatedly apply only `all-mines` and `all-safe`. */
function basicSolve(position: Position): Map<Cell, Mark> {
  const marks = new Map<Cell, Mark>();
  const total = position.cells.length;
  let changed = true;
  while (changed) {
    changed = false;
    for (let c = 0; c < total; c++) {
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

function accepts(pattern: PatternId, position: Position): Solution | undefined {
  if (
    position.width < 4 ||
    position.width > 7 ||
    position.height < 4 ||
    position.height > 7
  ) {
    return undefined;
  }

  const steps = explain(position);
  if (!steps.some((step) => step.pattern === pattern)) return undefined;

  const solution = solve(position);
  if (!solution) return undefined;

  const provable = solution.mines.length + solution.safe.length;
  if (provable < 3 || provable > 14) return undefined;

  const explained = new Map<Cell, Mark>();
  for (const step of steps) {
    for (const c of step.mines) explained.set(c, "mine");
    for (const c of step.safe) explained.set(c, "safe");
  }
  if (explained.size !== provable) return undefined;
  for (const c of solution.mines) {
    if (explained.get(c) !== "mine") return undefined;
  }
  for (const c of solution.safe) {
    if (explained.get(c) !== "safe") return undefined;
  }

  const basic = basicSolve(position);
  const basicSolvesAll = basic.size === provable;
  const isBasic = pattern === "all-mines" || pattern === "all-safe";
  if (isBasic ? !basicSolvesAll : basicSolvesAll) return undefined;

  return solution;
}

function makeDraftGrid(
  width: number,
  height: number,
): {
  covered: Uint8Array;
  flagged: Uint8Array;
  mines: Uint8Array;
} {
  const total = width * height;
  return {
    covered: new Uint8Array(total),
    flagged: new Uint8Array(total),
    mines: new Uint8Array(total),
  };
}

function addRandomFlags(
  rng: () => number,
  width: number,
  height: number,
  covered: Uint8Array,
  flagged: Uint8Array,
  mines: Uint8Array,
  minFlags: number,
  maxFlags: number,
  preferRow?: number,
): void {
  const candidates: Cell[] = [];
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const idx = r * width + c;
      if (covered[idx] || flagged[idx] || mines[idx]) continue;
      if (preferRow !== undefined && r < preferRow) continue;
      candidates.push(idx);
    }
  }
  const target = randInt(rng, minFlags, maxFlags);
  for (let k = 0; k < target && candidates.length > 0; k++) {
    const i = Math.floor(rng() * candidates.length);
    const cell = candidates.splice(i, 1)[0];
    mines[cell] = 1;
    flagged[cell] = 1;
  }
}

/**
 * Make sure no open cell turns into a 0 next to a covered cell, which cannot
 * happen in a real game where opening a 0 reveals its neighbors.
 */
function hasExposedZero(pos: Position): boolean {
  for (let c = 0; c < pos.cells.length; c++) {
    if (
      pos.cells[c] === 0 &&
      neighbors(pos, c).some((n) => pos.cells[n] === "covered")
    ) {
      return true;
    }
  }
  return false;
}

function makeRandomDraft(rng: () => number, biasSafe: boolean): Position {
  const width = randInt(rng, 5, 7);
  const height = randInt(rng, 5, 7);
  const { covered, flagged, mines } = makeDraftGrid(width, height);
  const shape = randInt(rng, 0, 3);

  if (shape === 0) {
    // Strip along top edge, 1-2 cells deep (occasionally 3).
    const baseDepth = randInt(rng, 1, 2);
    for (let c = 0; c < width; c++) {
      let d = baseDepth;
      if (rng() < 0.35) d = Math.max(1, Math.min(2, d + pick(rng, [-1, 1])));
      for (let r = 0; r < d; r++) covered[r * width + c] = 1;
    }
  } else if (shape === 1) {
    // Corner block or staircase.
    const maxR = randInt(rng, 2, Math.min(4, height - 2));
    const maxC = randInt(rng, 2, Math.min(4, width - 2));
    const stair = rng() < 0.5;
    for (let r = 0; r < maxR; r++) {
      const lim = stair ? Math.max(1, maxC - r) : maxC;
      for (let c = 0; c < lim; c++) covered[r * width + c] = 1;
    }
  } else if (shape === 2) {
    // Irregular front.
    let d = randInt(rng, 1, 2);
    for (let c = 0; c < width; c++) {
      d = Math.max(0, Math.min(3, d + pick(rng, [-1, 0, 0, 1])));
      for (let r = 0; r < d; r++) covered[r * width + c] = 1;
    }
    // Guarantee at least some covered cells.
    if (!covered.some((v) => v === 1)) {
      const d0 = randInt(rng, 1, 2);
      for (let c = 0; c < width; c++) {
        for (let r = 0; r < d0; r++) covered[r * width + c] = 1;
      }
    }
  } else {
    // L-front along top and left edge.
    const topD = randInt(rng, 1, 2);
    const leftD = randInt(rng, 1, 2);
    const leftH = randInt(rng, 3, height - 1);
    for (let c = 0; c < width; c++) {
      for (let r = 0; r < topD; r++) covered[r * width + c] = 1;
    }
    for (let r = 0; r < leftH; r++) {
      for (let c = 0; c < leftD; c++) covered[r * width + c] = 1;
    }
  }

  const density = biasSafe ? 0.25 + rng() * 0.2 : 0.28 + rng() * 0.28;
  for (let i = 0; i < width * height; i++) {
    if (covered[i] && rng() < density) mines[i] = 1;
  }

  if (biasSafe) {
    // Plant 1-3 flags right at the frontier so numbers easily reduce to 0.
    const flagCandidates: Cell[] = [];
    const posTmp: Position = { width, height, cells: [] };
    for (let i = 0; i < width * height; i++) {
      if (covered[i] && mines[i]) {
        if (neighbors(posTmp, i).some((n) => !covered[n])) {
          flagCandidates.push(i);
        }
      }
    }
    const want = randInt(rng, 1, 3);
    for (let k = 0; k < want && flagCandidates.length > 0; k++) {
      const idx = Math.floor(rng() * flagCandidates.length);
      const cell = flagCandidates.splice(idx, 1)[0];
      flagged[cell] = 1;
    }
    // Also sometimes add a flag inside the open area.
    if (rng() < 0.35) {
      addRandomFlags(rng, width, height, covered, flagged, mines, 1, 2);
    }
  } else if (rng() < 0.4) {
    addRandomFlags(rng, width, height, covered, flagged, mines, 1, 3);
  }

  return buildPosition(width, height, covered, flagged, mines);
}

/**
 * Carve a clean frontier strip along row 0..`frontRow-1` with numbers on
 * `frontRow`, placing randomized depth behind `frontRow` and optional extra
 * covered cells on the flanks.
 */
function makeLinePatternDraft(
  rng: () => number,
  target: "1-1" | "1-2" | "1-2-1" | "1-2-2-1" | "reduce",
): Position {
  const width = randInt(rng, 5, 7);
  const height = randInt(rng, 5, 7);
  const { covered, flagged, mines } = makeDraftGrid(width, height);

  const subTarget =
    target === "reduce"
      ? pick(rng, ["1-1", "1-2", "1-2-1", "1-2-2-1"] as const)
      : target;

  // Put the pattern on row `frontRow` (1 or 2) with covered cells on `frontRow - 1`.
  const frontRow = rng() < 0.55 ? 1 : 2;
  const mineRow = frontRow - 1;

  // Default covered front: everything above frontRow is covered.
  for (let r = 0; r < frontRow; r++) {
    for (let c = 0; c < width; c++) {
      covered[r * width + c] = 1;
    }
  }

  // Decide the pattern slice [start .. start + len - 1].
  const len = subTarget === "1-2-2-1" ? 4 : subTarget === "1-2-1" ? 3 : 2;
  let start: number;
  if (subTarget === "1-1") {
    // 1-1 needs left edge (or blocked flank) at start.
    start = rng() < 0.75 ? 0 : randInt(rng, 1, width - 3);
  } else if (subTarget === "1-2") {
    // Prefer edge or interior 1-2.
    start = rng() < 0.55 ? 0 : randInt(rng, 1, width - 2);
  } else {
    start = randInt(rng, 0, width - len);
  }

  // Optionally deepen a bit on rows above mineRow (purely visual real-game look).
  if (mineRow > 0) {
    for (let c = 0; c < width; c++) {
      for (let r = 0; r < mineRow; r++) {
        if (rng() < 0.45) mines[r * width + c] = 1;
      }
    }
  }

  // Place mines along mineRow specifically for the chosen pattern.
  const placeMine = (col: number, val: boolean) => {
    if (col >= 0 && col < width) {
      mines[mineRow * width + col] = val ? 1 : 0;
    }
  };

  if (subTarget === "1-2-2-1") {
    placeMine(start - 1, false);
    placeMine(start, false);
    placeMine(start + 1, true);
    placeMine(start + 2, true);
    placeMine(start + 3, false);
    placeMine(start + 4, false);
  } else if (subTarget === "1-2-1") {
    placeMine(start - 1, false);
    placeMine(start, true);
    placeMine(start + 1, false);
    placeMine(start + 2, true);
    placeMine(start + 3, false);
  } else if (subTarget === "1-2") {
    if (start === 0) {
      // Edge 1-2: mines at 1 and 2 (or 0 and 2).
      if (rng() < 0.5) {
        placeMine(0, false);
        placeMine(1, true);
        placeMine(2, true);
      } else {
        placeMine(0, true);
        placeMine(1, false);
        placeMine(2, true);
      }
    } else {
      // Interior 1-2: clear start-1, mine start+2, one of {start, start+1} mine.
      placeMine(start - 1, false);
      if (rng() < 0.5) {
        placeMine(start, true);
        placeMine(start + 1, false);
      } else {
        placeMine(start, false);
        placeMine(start + 1, true);
      }
      placeMine(start + 2, true);
    }
  } else {
    // 1-1: either edge start === 0 or open/flagged cell at (mineRow, start - 1).
    if (start > 0) {
      if (rng() < 0.5) {
        covered[mineRow * width + (start - 1)] = 0;
        mines[mineRow * width + (start - 1)] = 0;
      } else {
        covered[mineRow * width + (start - 1)] = 0;
        mines[mineRow * width + (start - 1)] = 1;
        flagged[mineRow * width + (start - 1)] = 1;
      }
    }
    if (rng() < 0.5) {
      placeMine(start, true);
      placeMine(start + 1, false);
    } else {
      placeMine(start, false);
      placeMine(start + 1, true);
    }
    placeMine(start + 2, false);
  }

  // Randomize mines in mineRow outside the pattern's constrained span.
  for (let c = 0; c < width; c++) {
    const inSpan = c >= start - 1 && c <= start + len;
    if (!inSpan && rng() < 0.42) {
      mines[mineRow * width + c] = 1;
    }
  }

  // Optionally add an extra covered pocket along one far side on frontRow
  // or frontRow+1 (keeping the pattern's own cells strictly on the front line).
  if (rng() < 0.55) {
    const extraCols: number[] = [];
    if (start - 2 >= 0) extraCols.push(0);
    if (start + len + 1 < width) extraCols.push(width - 1);
    for (const ec of extraCols) {
      if (rng() < 0.5) {
        covered[frontRow * width + ec] = 1;
        if (rng() < 0.45) mines[frontRow * width + ec] = 1;
      }
    }
  }

  // For `reduce`, place 1 or 2 flags directly below (on frontRow + 1)
  // adjacent to the pattern so at least one pattern cell's face value is raised.
  if (target === "reduce") {
    const flagRow = frontRow + 1;
    const flagCols: number[] = [];
    for (
      let c = Math.max(0, start - 1);
      c <= Math.min(width - 1, start + len);
      c++
    ) {
      if (!covered[flagRow * width + c]) flagCols.push(c);
    }
    const wantFlags = randInt(rng, 1, 2);
    for (let k = 0; k < wantFlags && flagCols.length > 0; k++) {
      const i = Math.floor(rng() * flagCols.length);
      const fc = flagCols.splice(i, 1)[0];
      mines[flagRow * width + fc] = 1;
      flagged[flagRow * width + fc] = 1;
    }
  } else if (rng() < 0.6) {
    // Often add a flag in the open area away from the pattern so it
    // doesn't turn the pattern itself into `reduce`.
    addRandomFlags(
      rng,
      width,
      height,
      covered,
      flagged,
      mines,
      1,
      2,
      frontRow + 2,
    );
  }

  // Sometimes add a covered bulge/pocket deeper below (row >= frontRow + 2)
  // so boards look like real games rather than flat horizontal strips.
  if (frontRow + 3 < height && rng() < 0.4) {
    const c = randInt(rng, 0, width - 1);
    covered[(height - 1) * width + c] = 1;
    if (rng() < 0.4) mines[(height - 1) * width + c] = 1;
    if (c + 1 < width && rng() < 0.6) {
      covered[(height - 1) * width + c + 1] = 1;
      if (rng() < 0.4) mines[(height - 1) * width + c + 1] = 1;
    }
  }

  return buildPosition(width, height, covered, flagged, mines);
}

/**
 * Build a corner or gap `compare` draft with two overlapping open numbers
 * whose difference equals the extra unknowns touching the higher one.
 */
function makeCompareDraft(rng: () => number): Position {
  const width = randInt(rng, 5, 7);
  const height = randInt(rng, 5, 7);
  const { covered, flagged, mines } = makeDraftGrid(width, height);

  const variant = randInt(rng, 0, 2);
  if (variant === 0) {
    // Corner L-front: top row covered + left col covered.
    // Diagonal open pair A=(1,1), B=(2,2) or A=(1,2), B=(2,1).
    const topD = 1;
    const leftD = 1;
    for (let c = 0; c < width; c++) {
      for (let r = 0; r < topD; r++) covered[r * width + c] = 1;
    }
    for (let r = 0; r < height; r++) {
      for (let c = 0; c < leftD; c++) covered[r * width + c] = 1;
    }
    // Add an extra irregular notch near the top-right or bottom-left.
    if (rng() < 0.5) {
      covered[1 * width + (width - 1)] = 1;
      if (rng() < 0.45) mines[1 * width + (width - 1)] = 1;
    }
    // Place mines along the L-front so corner compares arise naturally.
    mines[0 * width + 0] = 1;
    mines[0 * width + 1] = rng() < 0.5 ? 1 : 0;
    mines[1 * width + 0] = 1 - mines[0 * width + 1];
    mines[0 * width + 2] = rng() < 0.5 ? 1 : 0;
    mines[2 * width + 0] = rng() < 0.5 ? 1 : 0;
    for (let c = 3; c < width; c++) {
      if (rng() < 0.4) mines[0 * width + c] = 1;
    }
    for (let r = 3; r < height; r++) {
      if (rng() < 0.4) mines[r * width + 0] = 1;
    }
  } else if (variant === 1) {
    // Gap along a strip: row 0 covered, row 1 open EXCEPT one covered cell at `gap`.
    const gap = randInt(rng, 2, width - 3);
    for (let c = 0; c < width; c++) covered[0 * width + c] = 1;
    covered[1 * width + gap] = 1;
    for (let c = 0; c < width; c++) {
      if (rng() < 0.45) mines[0 * width + c] = 1;
    }
    if (rng() < 0.5) mines[1 * width + gap] = 1;
  } else {
    // General stepped/diagonal frontier with random mines.
    let d = randInt(rng, 1, 2);
    for (let c = 0; c < width; c++) {
      d = Math.max(1, Math.min(3, d + pick(rng, [-1, 0, 1])));
      for (let r = 0; r < d; r++) covered[r * width + c] = 1;
    }
    for (let i = 0; i < width * height; i++) {
      if (covered[i] && rng() < 0.42) mines[i] = 1;
    }
  }

  if (rng() < 0.4) {
    addRandomFlags(rng, width, height, covered, flagged, mines, 1, 2);
  }
  return buildPosition(width, height, covered, flagged, mines);
}

/** A random position that needs `pattern`. The same arguments give the same puzzle. */
export function generatePuzzle(pattern: PatternId, seed: number): Puzzle {
  const rng = mulberry32(hashSeed(pattern, seed));

  for (;;) {
    let draft: Position;
    if (pattern === "all-mines") {
      draft = makeRandomDraft(rng, false);
    } else if (pattern === "all-safe") {
      draft = makeRandomDraft(rng, true);
    } else if (pattern === "compare") {
      draft = makeCompareDraft(rng);
    } else {
      draft = makeLinePatternDraft(rng, pattern);
    }

    if (hasExposedZero(draft)) continue;

    const oriented = transformPosition(trimBlank(draft), randInt(rng, 0, 7));
    const solution = accepts(pattern, oriented);
    if (solution) {
      return {
        pattern,
        seed,
        position: oriented,
        solution,
      };
    }
  }
}
