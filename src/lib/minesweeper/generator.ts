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

/** More covered cells than this that cannot be known only hide the pattern. */
const MAX_UNKNOWN = 10;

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

/**
 * Drop outer rows and columns that no number touches. Nothing can be proved
 * there, and the numbers that stay count the same mines.
 */
function trimUntouched(pos: Position): Position {
  const reach = pos.cells.map((_, cell) =>
    [cell, ...neighbors(pos, cell)].some(
      (n) => typeof pos.cells[n] === "number",
    ),
  );
  const rowReached = (row: number) =>
    reach.slice(row * pos.width, (row + 1) * pos.width).some(Boolean);
  const colReached = (col: number) =>
    reach.some((value, cell) => value && cell % pos.width === col);

  let top = 0;
  let bottom = pos.height;
  let left = 0;
  let right = pos.width;
  while (bottom - top > 4 && !rowReached(top)) top++;
  while (bottom - top > 4 && !rowReached(bottom - 1)) bottom--;
  while (right - left > 4 && !colReached(left)) left++;
  while (right - left > 4 && !colReached(right - 1)) right--;

  return {
    width: right - left,
    height: bottom - top,
    cells: pos.cells.filter((_, cell) => {
      const row = Math.floor(cell / pos.width);
      const col = cell % pos.width;
      return row >= top && row < bottom && col >= left && col < right;
    }),
  };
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
  if (solution.unknown.length > MAX_UNKNOWN) return undefined;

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

  const variant = randInt(rng, 0, 3);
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
  } else if (variant === 2) {
    // General stepped/diagonal frontier with random mines.
    let d = randInt(rng, 1, 2);
    for (let c = 0; c < width; c++) {
      d = Math.max(1, Math.min(3, d + pick(rng, [-1, 0, 1])));
      for (let r = 0; r < d; r++) covered[r * width + c] = 1;
    }
    for (let i = 0; i < width * height; i++) {
      if (covered[i] && rng() < 0.42) mines[i] = 1;
    }
  } else {
    // Protruding open cell or diagonal pair where one number's covered set
    // overlaps the other's without matching the named line/corner patterns.
    const idx = (r: number, c: number) => r * width + c;
    const dummy: Position = { width, height, cells: [] };
    covered.fill(1);
    let aCell: Cell;
    let bCell: Cell;
    if (rng() < 0.5) {
      const r = randInt(rng, 2, height - 1);
      const c = randInt(rng, 1, width - 2);
      for (let cc = 0; cc < width; cc++) covered[idx(r, cc)] = 0;
      covered[idx(r - 1, c)] = 0;
      if (r + 1 < height && rng() < 0.4) {
        for (let cc = 0; cc < width; cc++) covered[idx(r + 1, cc)] = 0;
      }
      aCell = idx(r - 1, c);
      bCell = idx(r, c);
    } else {
      const r = randInt(rng, 1, height - 2);
      const c = randInt(rng, 1, width - 2);
      covered[idx(r, c)] = 0;
      covered[idx(r + 1, c + 1)] = 0;
      if (rng() < 0.5) covered[idx(r, c + 1)] = 0;
      if (rng() < 0.5) covered[idx(r + 1, c)] = 0;
      if (c - 1 >= 0 && rng() < 0.5) covered[idx(r + 1, c - 1)] = 0;
      if (c + 2 < width && rng() < 0.5) covered[idx(r, c + 2)] = 0;
      aCell = idx(r, c);
      bCell = idx(r + 1, c + 1);
    }
    const aCov = neighbors(dummy, aCell).filter((n) => covered[n]);
    const bCov = neighbors(dummy, bCell).filter((n) => covered[n]);
    const aSet = new Set(aCov);
    const bSet = new Set(bCov);
    const shared = aCov.filter((n) => bSet.has(n));
    const onlyA = aCov.filter((n) => !bSet.has(n));
    const onlyB = bCov.filter((n) => !aSet.has(n));
    if (shared.length >= 1 && (onlyA.length >= 1 || onlyB.length >= 1)) {
      const touched = new Set<Cell>([...aCov, ...bCov]);
      for (let i = 0; i < width * height; i++) {
        if (covered[i] && !touched.has(i) && rng() < 0.4) mines[i] = 1;
      }
      for (const u of shared) mines[u] = 0;
      mines[pick(rng, shared)] = 1;
      for (const u of onlyA) mines[u] = 0;
      const fillOnlyB = onlyB.length >= 1 && rng() < 0.5;
      for (const u of onlyB) mines[u] = fillOnlyB ? 1 : 0;
    }
  }

  if (rng() < 0.4) {
    addRandomFlags(rng, width, height, covered, flagged, mines, 1, 2);
  }
  return buildPosition(width, height, covered, flagged, mines);
}

function makeDiffPairDraft(rng: () => number, target: "1-3" | "1-4"): Position {
  const is14 = target === "1-4";
  const width = randInt(rng, 4, 6);
  const height = randInt(rng, 4, 6);
  const { covered, flagged, mines } = makeDraftGrid(width, height);
  const total = width * height;
  const dummy: Position = { width, height, cells: [] };
  const idx = (r: number, c: number) => r * width + c;
  const inBounds = (r: number, c: number) =>
    r >= 0 && r < height && c >= 0 && c < width;

  // Pick a pair of horizontally adjacent open cells B=(r, c), A=(r, c+1).
  let r: number;
  let c: number;

  const shape = randInt(rng, 0, 2);
  if (is14) {
    if (shape === 0) {
      // Open island (2x2 to 3x2) surrounded by covered cells.
      const islandW = randInt(rng, 2, Math.min(3, width - 2));
      const islandH = randInt(rng, 2, Math.min(3, height - 2));
      const r0 = randInt(rng, 1, height - islandH - 1);
      const c0 = randInt(rng, 1, width - islandW - 1);
      covered.fill(1);
      for (let rr = r0; rr < r0 + islandH; rr++) {
        for (let cc = c0; cc < c0 + islandW; cc++) {
          covered[idx(rr, cc)] = 0;
        }
      }
      // Optionally carve one extra open cell on the right/bottom flank.
      if (rng() < 0.5 && c0 + islandW < width) {
        const er = randInt(rng, r0, r0 + islandH - 1);
        covered[idx(er, c0 + islandW)] = 0;
      }
      r = r0;
      c = c0;
    } else if (shape === 1) {
      // L-shaped wall along top and left, open below-right (plus varied edge notches).
      r = randInt(rng, 1, Math.min(2, height - 3));
      c = randInt(rng, 1, Math.min(2, width - 3));
      for (let rr = 0; rr < r; rr++) {
        for (let cc = 0; cc < width; cc++) covered[idx(rr, cc)] = 1;
      }
      for (let rr = 0; rr < height; rr++) {
        for (let cc = 0; cc < c; cc++) covered[idx(rr, cc)] = 1;
      }
      // Optionally cover an extra bottom row or right edge to keep provable bounded.
      if (height >= 5 && rng() < 0.5) {
        for (let cc = 0; cc < width; cc++) covered[idx(height - 1, cc)] = 1;
      }
      if (width >= 5 && rng() < 0.55) {
        for (let rr = 0; rr < height; rr++) covered[idx(rr, width - 1)] = 1;
      }
    } else {
      // Horizontal corridor dead-ending into a wall at col c-1.
      const corridorW = randInt(rng, 2, Math.min(4, width - 1));
      r = randInt(rng, 1, height - 2);
      c = randInt(rng, 1, width - corridorW);
      covered.fill(1);
      for (let cc = c; cc < c + corridorW; cc++) {
        covered[idx(r, cc)] = 0;
      }
      if (r + 1 < height && rng() < 0.45) {
        for (let cc = c; cc < Math.min(width, c + corridorW); cc++) {
          if (rng() < 0.6) covered[idx(r + 1, cc)] = 0;
        }
      }
    }
  } else {
    if (shape === 0) {
      // Corridor strip between two covered rows (1-1-3-2 style).
      const stripW = randInt(rng, 3, width);
      const startC = randInt(rng, 0, width - stripW);
      r = randInt(rng, 1, height - 2);
      covered.fill(1);
      for (let cc = startC; cc < startC + stripW; cc++) {
        covered[idx(r, cc)] = 0;
      }
      c = randInt(rng, startC + 1, startC + stripW - 2);
    } else if (shape === 1) {
      // Stepped / open island where (r+1, c-1) is open so |B \ A| = 2.
      const islandW = randInt(rng, 3, Math.min(4, width - 1));
      const islandH = randInt(rng, 2, Math.min(3, height - 2));
      const r0 = randInt(rng, 1, height - islandH - 1);
      const c0 = randInt(rng, 1, width - islandW);
      covered.fill(1);
      for (let rr = r0; rr < r0 + islandH; rr++) {
        for (let cc = c0; cc < c0 + islandW; cc++) {
          covered[idx(rr, cc)] = 0;
        }
      }
      r = r0;
      c = c0 + 1;
      // Exactly two of the three cells left of B are covered.
      if (inBounds(r + 1, c - 1)) covered[idx(r + 1, c - 1)] = 0;
      if (inBounds(r, c - 1)) covered[idx(r, c - 1)] = 1;
      if (inBounds(r - 1, c - 1)) covered[idx(r - 1, c - 1)] = 1;
    } else {
      // Top wall + bottom covered strip with B=(r, c) and A=(r, c+1) in the interior.
      r = randInt(rng, 1, height - 2);
      c = randInt(rng, 1, width - 2);
      covered.fill(1);
      for (let cc = 0; cc < width; cc++) {
        covered[idx(r, cc)] = 0;
      }
      // Optionally carve a small bulge above/below away from (B, A).
      for (const ec of [0, width - 1]) {
        if (Math.abs(ec - c) >= 2 && Math.abs(ec - (c + 1)) >= 2) {
          if (rng() < 0.45 && inBounds(r + 1, ec)) covered[idx(r + 1, ec)] = 0;
          if (rng() < 0.35 && inBounds(r - 1, ec)) covered[idx(r - 1, ec)] = 0;
        }
      }
    }
  }

  const bCell = idx(r, c);
  const aCell = idx(r, c + 1);
  covered[bCell] = 0;
  covered[aCell] = 0;

  const bCov = neighbors(dummy, bCell).filter((n) => covered[n]);
  const aCov = neighbors(dummy, aCell).filter((n) => covered[n]);
  const aSet = new Set(aCov);
  const bSet = new Set(bCov);
  const onlyB = bCov.filter((n) => !aSet.has(n));
  const shared = bCov.filter((n) => aSet.has(n));
  const onlyA = aCov.filter((n) => !bSet.has(n));

  const touched = new Set<Cell>([...bCov, ...aCov]);

  // Randomize mines everywhere outside A and B's covered neighbors first.
  const density = 0.25 + rng() * 0.4;
  for (let i = 0; i < total; i++) {
    if (covered[i] && !touched.has(i) && rng() < density) {
      mines[i] = 1;
    }
  }

  // Exact mines for the target pair: all of onlyB, one of shared, none of onlyA.
  const needDiff = is14 ? 3 : 2;
  if (onlyB.length === needDiff && shared.length >= 1) {
    for (const u of onlyB) mines[u] = 1;
    for (const u of shared) mines[u] = 0;
    mines[pick(rng, shared)] = 1;
    for (const u of onlyA) mines[u] = 0;
  }

  // Occasionally add a flag in an uncovered cell away from A and B.
  if (rng() < 0.25) {
    const flagCands: Cell[] = [];
    for (let i = 0; i < total; i++) {
      if (covered[i] || i === aCell || i === bCell) continue;
      const distA =
        Math.abs(Math.floor(i / width) - r) + Math.abs((i % width) - (c + 1));
      const distB =
        Math.abs(Math.floor(i / width) - r) + Math.abs((i % width) - c);
      if (distA >= 2 && distB >= 2) flagCands.push(i);
    }
    if (flagCands.length > 0) {
      const fc = pick(rng, flagCands);
      mines[fc] = 1;
      flagged[fc] = 1;
    }
  }

  return buildPosition(width, height, covered, flagged, mines);
}

function makeCorner131Draft(rng: () => number): Position {
  const width = randInt(rng, 4, 7);
  const height = randInt(rng, 4, 7);
  const { covered, flagged, mines } = makeDraftGrid(width, height);
  const total = width * height;
  const dummy: Position = { width, height, cells: [] };
  const idx = (r: number, c: number) => r * width + c;

  covered.fill(1);
  const shape = randInt(rng, 0, 2);
  let mr: number;
  let mc: number;

  if (shape === 0) {
    // Open island (2x2 to 4x4) surrounded by covered cells.
    const islandW = randInt(rng, 2, Math.min(4, width - 2));
    const islandH = randInt(rng, 2, Math.min(4, height - 2));
    mr = randInt(rng, 1, height - islandH - 1);
    mc = randInt(rng, 1, width - islandW - 1);
    for (let rr = mr; rr < mr + islandH; rr++) {
      for (let cc = mc; cc < mc + islandW; cc++) {
        covered[idx(rr, cc)] = 0;
      }
    }
  } else if (shape === 1) {
    // L-shaped open region tucked into a corner wall.
    mr = randInt(rng, 1, Math.min(2, height - 3));
    mc = randInt(rng, 1, Math.min(2, width - 3));
    for (let rr = mr; rr < height - (rng() < 0.5 ? 1 : 0); rr++) {
      for (let cc = mc; cc < width - (rng() < 0.5 ? 1 : 0); cc++) {
        covered[idx(rr, cc)] = 0;
      }
    }
  } else {
    // Stepped open pocket: 2x2 around M plus randomized extra open cells.
    mr = randInt(rng, 1, height - 3);
    mc = randInt(rng, 1, width - 3);
    covered[idx(mr, mc)] = 0;
    covered[idx(mr, mc + 1)] = 0;
    covered[idx(mr + 1, mc)] = 0;
    covered[idx(mr + 1, mc + 1)] = 0;
    if (mc + 2 < width && rng() < 0.6) covered[idx(mr, mc + 2)] = 0;
    if (mc + 2 < width && rng() < 0.5) covered[idx(mr + 1, mc + 2)] = 0;
    if (mr + 2 < height && rng() < 0.6) covered[idx(mr + 2, mc)] = 0;
    if (mr + 2 < height && rng() < 0.5) covered[idx(mr + 2, mc + 1)] = 0;
  }

  // Often cover one open cell away from the 2x2 block, which notches the wall.
  if (rng() < 0.6) {
    const notches: Cell[] = [];
    for (let i = 0; i < total; i++) {
      const row = Math.floor(i / width);
      const col = i % width;
      if (!covered[i] && (row > mr + 1 || col > mc + 1)) notches.push(i);
    }
    if (notches.length > 0) covered[pick(rng, notches)] = 1;
  }

  // A bare 2x2 block is accepted far more often than any other shape, so
  // without this most puzzles would be the same few boards.
  if (covered.filter((v) => v === 0).length === 4 && rng() < 0.9) {
    const sides = [
      [mr, mc + 2],
      [mr + 1, mc + 2],
      [mr + 2, mc],
      [mr + 2, mc + 1],
    ].filter(([row, col]) => row < height && col < width);
    for (let k = randInt(rng, 1, 2); k > 0; k--) {
      const [row, col] = pick(rng, sides);
      covered[idx(row, col)] = 0;
    }
  }

  const mCell = idx(mr, mc);
  const aCell = idx(mr, mc + 1);
  const bCell = idx(mr + 1, mc);

  const mCov = neighbors(dummy, mCell).filter((n) => covered[n]);
  const aCov = neighbors(dummy, aCell).filter((n) => covered[n]);
  const bCov = neighbors(dummy, bCell).filter((n) => covered[n]);
  const aSet = new Set(aCov);
  const bSet = new Set(bCov);
  const mSet = new Set(mCov);

  const mA = mCov.filter((n) => aSet.has(n) && !bSet.has(n));
  const mB = mCov.filter((n) => bSet.has(n) && !aSet.has(n));
  const rest = mCov.filter((n) => !aSet.has(n) && !bSet.has(n));
  const aOnly = aCov.filter((n) => !mSet.has(n));
  const bOnly = bCov.filter((n) => !mSet.has(n));
  const touched = new Set<Cell>([...mCov, ...aCov, ...bCov]);

  const density = 0.25 + rng() * 0.45;
  for (let i = 0; i < total; i++) {
    if (covered[i] && !touched.has(i) && rng() < density) {
      mines[i] = 1;
    }
  }

  if (rest.length === 1 && mA.length >= 1 && mB.length >= 1) {
    mines[rest[0]] = 1;
    for (const u of mA) mines[u] = 0;
    mines[pick(rng, mA)] = 1;
    for (const u of mB) mines[u] = 0;
    mines[pick(rng, mB)] = 1;
    for (const u of aOnly) mines[u] = 0;
    for (const u of bOnly) mines[u] = 0;
  }

  return buildPosition(width, height, covered, flagged, mines);
}

function makeCorner222Draft(rng: () => number): Position {
  const width = randInt(rng, 5, 7);
  const height = randInt(rng, 5, 7);
  const { covered, flagged, mines } = makeDraftGrid(width, height);
  const total = width * height;
  const dummy: Position = { width, height, cells: [] };
  const idx = (r: number, c: number) => r * width + c;
  const inBounds = (r: number, c: number) =>
    r >= 0 && r < height && c >= 0 && c < width;

  // M sits at top-right corner of an open bay; A is left of M, B is below M.
  covered.fill(1);
  const mc = randInt(rng, 3, width - 2);
  const mr = randInt(rng, 1, height - 4);
  const bayW = randInt(rng, 3, Math.min(4, mc));
  const bayH = randInt(rng, 3, Math.min(4, height - mr - 1));
  const r0 = mr;
  const c0 = mc - bayW + 1;

  for (let rr = r0; rr < r0 + bayH; rr++) {
    for (let cc = c0; cc < c0 + bayW; cc++) {
      covered[idx(rr, cc)] = 0;
    }
  }

  // Ensure A=(mr, mc-1) has exactly one covered cell outside M: (mr-1, mc-2).
  // Ensure B=(mr+1, mc) has exactly one covered cell outside M: (mr+2, mc+1).
  if (inBounds(mr, mc - 2)) covered[idx(mr, mc - 2)] = 0;
  if (inBounds(mr + 1, mc - 2)) covered[idx(mr + 1, mc - 2)] = 0;
  if (inBounds(mr - 1, mc - 2)) covered[idx(mr - 1, mc - 2)] = 1;
  if (inBounds(mr + 2, mc - 1)) covered[idx(mr + 2, mc - 1)] = 0;
  if (inBounds(mr + 2, mc)) covered[idx(mr + 2, mc)] = 0;
  if (inBounds(mr + 2, mc + 1)) covered[idx(mr + 2, mc + 1)] = 1;

  // Vary the far bottom-left flank so boards don't all look identical and
  // flanking numbers don't accidentally form a 1-2 before 2-2-2.
  if (inBounds(r0 + bayH - 1, c0 - 1) && rng() < 0.7) {
    covered[idx(r0 + bayH - 1, c0 - 1)] = 0;
  }
  if (inBounds(r0 + bayH, c0) && rng() < 0.45) {
    covered[idx(r0 + bayH, c0)] = 0;
  }
  if (inBounds(r0 + bayH, c0 + 1) && rng() < 0.35) {
    covered[idx(r0 + bayH, c0 + 1)] = 0;
  }
  if (bayW >= 4 && inBounds(r0 + 1, c0) && rng() < 0.3) {
    covered[idx(r0 + 1, c0)] = 1;
  }

  const mCell = idx(mr, mc);
  const aCell = idx(mr, mc - 1);
  const bCell = idx(mr + 1, mc);

  const mCov = neighbors(dummy, mCell).filter((n) => covered[n]);
  const aCov = neighbors(dummy, aCell).filter((n) => covered[n]);
  const bCov = neighbors(dummy, bCell).filter((n) => covered[n]);
  const aSet = new Set(aCov);
  const bSet = new Set(bCov);
  const mSet = new Set(mCov);

  const mA = mCov.filter((n) => aSet.has(n) && !bSet.has(n));
  const mB = mCov.filter((n) => bSet.has(n) && !aSet.has(n));
  const rest = mCov.filter((n) => !aSet.has(n) && !bSet.has(n));
  const aOnly = aCov.filter((n) => !mSet.has(n));
  const bOnly = bCov.filter((n) => !mSet.has(n));
  const touched = new Set<Cell>([...mCov, ...aCov, ...bCov]);

  const density = 0.28 + rng() * 0.42;
  for (let i = 0; i < total; i++) {
    if (covered[i] && !touched.has(i) && rng() < density) {
      mines[i] = 1;
    }
  }

  if (
    rest.length >= 1 &&
    mA.length >= 1 &&
    mB.length >= 1 &&
    aOnly.length === 1 &&
    bOnly.length === 1
  ) {
    for (const u of rest) mines[u] = 0;
    for (const u of mA) mines[u] = 0;
    mines[pick(rng, mA)] = 1;
    for (const u of mB) mines[u] = 0;
    mines[pick(rng, mB)] = 1;
    mines[aOnly[0]] = 1;
    mines[bOnly[0]] = 1;
  }

  return buildPosition(width, height, covered, flagged, mines);
}

/** Far above what any pattern needs, so that a bug fails instead of hanging. */
const MAX_ATTEMPTS = 200000;

/** A random position that needs `pattern`. The same arguments give the same puzzle. */
export function generatePuzzle(pattern: PatternId, seed: number): Puzzle {
  const rng = mulberry32(hashSeed(pattern, seed));

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let draft: Position;
    if (pattern === "all-mines") {
      draft = makeRandomDraft(rng, false);
    } else if (pattern === "all-safe") {
      draft = makeRandomDraft(rng, true);
    } else if (pattern === "compare") {
      draft = trimUntouched(makeCompareDraft(rng));
    } else if (pattern === "1-3" || pattern === "1-4") {
      draft = trimUntouched(makeDiffPairDraft(rng, pattern));
    } else if (pattern === "1-3-1") {
      draft = trimUntouched(makeCorner131Draft(rng));
    } else if (pattern === "2-2-2") {
      draft = trimUntouched(makeCorner222Draft(rng));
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

  throw new Error(
    `Could not generate puzzle for pattern "${pattern}" with seed ${seed}`,
  );
}
