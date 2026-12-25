import type { Cell, Position, Solution } from "./types";

/** The up to eight cells around `cell`, in ascending order. */
export function neighbors(position: Position, cell: Cell): Cell[] {
  const { width, height } = position;
  const row = Math.floor(cell / width);
  const col = cell % width;
  const result: Cell[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    const nr = row + dr;
    if (nr < 0 || nr >= height) continue;
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nc = col + dc;
      if (nc < 0 || nc >= width) continue;
      result.push(nr * width + nc);
    }
  }
  return result;
}

interface Constraint {
  vars: number[];
  needed: number;
}

/**
 * Ground truth by exhaustive search over the covered cells next to numbers,
 * split into independent connected components. Undefined when no arrangement fits.
 */
export function solve(position: Position): Solution | undefined {
  const { cells } = position;
  const total = cells.length;
  const cellToVar = new Int32Array(total).fill(-1);
  const varToCell: Cell[] = [];
  const constraints: Constraint[] = [];

  for (let c = 0; c < total; c++) {
    const state = cells[c];
    if (typeof state !== "number") continue;
    const adj = neighbors(position, c);
    let flags = 0;
    const vars: number[] = [];
    for (const n of adj) {
      const ns = cells[n];
      if (ns === "flag") {
        flags++;
      } else if (ns === "covered") {
        let v = cellToVar[n];
        if (v === -1) {
          v = varToCell.length;
          cellToVar[n] = v;
          varToCell.push(n);
        }
        vars.push(v);
      }
    }
    const needed = state - flags;
    if (needed < 0 || needed > vars.length) return undefined;
    if (vars.length > 0) {
      constraints.push({ vars, needed });
    }
  }

  const numVars = varToCell.length;
  const varConstraints: number[][] = Array.from({ length: numVars }, () => []);
  for (let ci = 0; ci < constraints.length; ci++) {
    for (const v of constraints[ci].vars) {
      varConstraints[v].push(ci);
    }
  }

  const mines: Cell[] = [];
  const safe: Cell[] = [];
  const unknown: Cell[] = [];

  // Unconstrained covered cells can be either mine or safe in any valid board.
  for (let c = 0; c < total; c++) {
    if (cells[c] === "covered" && cellToVar[c] === -1) {
      unknown.push(c);
    }
  }

  const visitedVar = new Uint8Array(numVars);
  const visitedConstraint = new Uint8Array(constraints.length);

  for (let start = 0; start < numVars; start++) {
    if (visitedVar[start]) continue;

    // Gather connected component via BFS over shared constraints.
    const compVars: number[] = [];
    const compConstraints: number[] = [];
    const queue: number[] = [start];
    visitedVar[start] = 1;
    let head = 0;
    while (head < queue.length) {
      const v = queue[head++];
      compVars.push(v);
      for (const ci of varConstraints[v]) {
        if (!visitedConstraint[ci]) {
          visitedConstraint[ci] = 1;
          compConstraints.push(ci);
          for (const u of constraints[ci].vars) {
            if (!visitedVar[u]) {
              visitedVar[u] = 1;
              queue.push(u);
            }
          }
        }
      }
    }

    const result = solveComponent(
      compVars,
      compConstraints,
      constraints,
      varConstraints,
    );
    if (!result) return undefined;

    for (let i = 0; i < compVars.length; i++) {
      const cell = varToCell[compVars[i]];
      const canMine = result.seenMine[i] === 1;
      const canSafe = result.seenSafe[i] === 1;
      if (canMine && !canSafe) mines.push(cell);
      else if (!canMine && canSafe) safe.push(cell);
      else unknown.push(cell);
    }
  }

  mines.sort((a, b) => a - b);
  safe.sort((a, b) => a - b);
  unknown.sort((a, b) => a - b);
  return { mines, safe, unknown };
}

function solveComponent(
  compVars: number[],
  compConstraints: number[],
  globalConstraints: Constraint[],
  globalVarConstraints: number[][],
): { seenMine: Uint8Array; seenSafe: Uint8Array } | undefined {
  const n = compVars.length;
  const m = compConstraints.length;

  const globalToLocalVar = new Map<number, number>();
  for (let i = 0; i < n; i++) globalToLocalVar.set(compVars[i], i);

  const globalToLocalConstraint = new Map<number, number>();
  for (let i = 0; i < m; i++)
    globalToLocalConstraint.set(compConstraints[i], i);

  const cVars: number[][] = Array.from({ length: m }, (_, i) =>
    globalConstraints[compConstraints[i]].vars.map(
      (gv) => globalToLocalVar.get(gv)!,
    ),
  );
  const cNeeded = Int32Array.from(
    compConstraints,
    (gc) => globalConstraints[gc].needed,
  );
  const cUnassigned = Int32Array.from(cVars, (vs) => vs.length);
  const vConstraints: number[][] = Array.from({ length: n }, (_, i) =>
    globalVarConstraints[compVars[i]].map(
      (gc) => globalToLocalConstraint.get(gc)!,
    ),
  );

  // -1 unassigned, 0 safe, 1 mine
  const assign = new Int8Array(n).fill(-1);
  const seenMine = new Uint8Array(n);
  const seenSafe = new Uint8Array(n);
  const trail: number[] = [];
  let foundAny = false;
  let undecidedCount = n;

  function assignVar(v: number, val: 0 | 1): boolean {
    if (assign[v] !== -1) return assign[v] === val;
    assign[v] = val;
    trail.push(v);
    let ok = true;
    for (const ci of vConstraints[v]) {
      cUnassigned[ci]--;
      if (val === 1) cNeeded[ci]--;
      if (cNeeded[ci] < 0 || cNeeded[ci] > cUnassigned[ci]) ok = false;
    }
    return ok;
  }

  function undoTo(mark: number): void {
    while (trail.length > mark) {
      const v = trail.pop()!;
      const val = assign[v];
      assign[v] = -1;
      for (const ci of vConstraints[v]) {
        cUnassigned[ci]++;
        if (val === 1) cNeeded[ci]++;
      }
    }
  }

  function propagate(): boolean {
    let changed = true;
    while (changed) {
      changed = false;
      for (let ci = 0; ci < m; ci++) {
        const rem = cUnassigned[ci];
        if (rem === 0) {
          if (cNeeded[ci] !== 0) return false;
          continue;
        }
        const need = cNeeded[ci];
        if (need < 0 || need > rem) return false;
        if (need === 0 || need === rem) {
          const val: 0 | 1 = need === 0 ? 0 : 1;
          for (const u of cVars[ci]) {
            if (assign[u] === -1) {
              if (!assignVar(u, val)) return false;
              changed = true;
            }
          }
        }
      }
    }
    return true;
  }

  function recordSolution(): void {
    foundAny = true;
    for (let i = 0; i < n; i++) {
      const prevBoth = seenMine[i] === 1 && seenSafe[i] === 1;
      if (assign[i] === 1) seenMine[i] = 1;
      else seenSafe[i] = 1;
      if (!prevBoth && seenMine[i] === 1 && seenSafe[i] === 1) {
        undecidedCount--;
      }
    }
  }

  function pickNextVar(): number {
    // Prefer an undecided variable in the tightest active constraint, breaking
    // ties by constraint degree so forced branches prune quickly.
    let best = -1;
    let bestRem = Infinity;
    let bestDeg = -1;
    for (let i = 0; i < n; i++) {
      if (assign[i] !== -1) continue;
      let minRem = Infinity;
      for (const ci of vConstraints[i]) {
        if (cUnassigned[ci] < minRem) minRem = cUnassigned[ci];
      }
      const deg = vConstraints[i].length;
      // Slightly prefer variables whose domain isn't already completely known.
      const bonus = seenMine[i] === 1 && seenSafe[i] === 1 ? 1000 : 0;
      const scoreRem = minRem + bonus;
      if (scoreRem < bestRem || (scoreRem === bestRem && deg > bestDeg)) {
        best = i;
        bestRem = scoreRem;
        bestDeg = deg;
      }
    }
    return best;
  }

  function search(): void {
    if (undecidedCount === 0) return;

    const v = pickNextVar();
    if (v === -1) {
      recordSolution();
      return;
    }

    // Try whichever value hasn't been seen for `v` first to shrink undecidedCount faster.
    const order: (0 | 1)[] = seenMine[v] === 0 ? [1, 0] : [0, 1];
    for (const val of order) {
      if (undecidedCount === 0) return;
      const mark = trail.length;
      if (assignVar(v, val) && propagate()) {
        search();
      }
      undoTo(mark);
    }
  }

  if (!propagate()) return undefined;
  search();
  if (!foundAny) return undefined;
  return { seenMine, seenSafe };
}
