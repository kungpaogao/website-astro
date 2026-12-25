import { neighbors } from "./solver";
import type { Cell, Mark, Marks, PatternId, Position, Step } from "./types";

interface NumberInfo {
  cell: Cell;
  row: number;
  col: number;
  face: number;
  knownMines: number;
  reduced: number;
  unknowns: Cell[];
  unknownSet: Set<Cell>;
}

const DIRECTIONS: readonly {
  dr: number;
  dc: number;
  nr: number;
  nc: number;
}[] = [
  // Horizontal left-to-right, front above and below
  { dr: 0, dc: 1, nr: -1, nc: 0 },
  { dr: 0, dc: 1, nr: 1, nc: 0 },
  // Horizontal right-to-left, front above and below
  { dr: 0, dc: -1, nr: -1, nc: 0 },
  { dr: 0, dc: -1, nr: 1, nc: 0 },
  // Vertical top-to-bottom, front left and right
  { dr: 1, dc: 0, nr: 0, nc: -1 },
  { dr: 1, dc: 0, nr: 0, nc: 1 },
  // Vertical bottom-to-top, front left and right
  { dr: -1, dc: 0, nr: 0, nc: -1 },
  { dr: -1, dc: 0, nr: 0, nc: 1 },
];

const NUMBER_WORDS: readonly string[] = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
];

function word(n: number): string {
  return NUMBER_WORDS[n] ?? String(n);
}

function plural(
  n: number,
  singular: string,
  pluralForm = `${singular}s`,
): string {
  return n === 1 ? singular : pluralForm;
}

function cellAt(
  position: Position,
  row: number,
  col: number,
): Cell | undefined {
  if (row < 0 || row >= position.height || col < 0 || col >= position.width) {
    return undefined;
  }
  return row * position.width + col;
}

function buildInfo(
  position: Position,
  marks: Marks,
): (NumberInfo | undefined)[] {
  const { width, cells } = position;
  const info: (NumberInfo | undefined)[] = new Array(cells.length);
  for (let c = 0; c < cells.length; c++) {
    const face = cells[c];
    if (typeof face !== "number") continue;
    let knownMines = 0;
    const unknowns: Cell[] = [];
    for (const n of neighbors(position, c)) {
      const ns = cells[n];
      if (ns === "flag" || marks.get(n) === "mine") {
        knownMines++;
      } else if (ns === "covered" && !marks.has(n)) {
        unknowns.push(n);
      }
    }
    const reduced = face - knownMines;
    if (reduced < 0 || reduced > unknowns.length) continue;
    info[c] = {
      cell: c,
      row: Math.floor(c / width),
      col: c % width,
      face,
      knownMines,
      reduced,
      unknowns,
      unknownSet: new Set(unknowns),
    };
  }
  return info;
}

function allMinesText(item: NumberInfo): string {
  const count = item.unknowns.length;
  const amount =
    count === 2 ? "both" : count === 1 ? "it" : `all ${word(count)}`;
  const verb = count === 1 ? "is a mine" : "are mines";
  if (item.knownMines === 0) {
    return `This ${item.face} touches ${count === 1 ? "one" : `exactly ${word(count)}`} covered ${plural(count, "cell")}, so ${amount} ${verb}.`;
  }
  return `This ${item.face} already has ${word(item.knownMines)} known ${plural(item.knownMines, "mine")}, leaving ${word(count)} unmarked ${plural(count, "cell")}, so ${amount} ${verb}.`;
}

function allSafeText(item: NumberInfo): string {
  const count = item.unknowns.length;
  const which =
    count === 1
      ? "the last unmarked cell is"
      : count === 2
        ? "both remaining cells are"
        : `all ${word(count)} remaining cells are`;
  if (item.knownMines === 0) {
    return `This 0 touches ${word(count)} covered ${plural(count, "cell")}, so ${count === 1 ? "it is" : "they are"} clear.`;
  }
  const known =
    item.knownMines === 1
      ? "its mine"
      : item.knownMines === 2
        ? "both of its mines"
        : `all ${word(item.knownMines)} of its mines`;
  return `This ${item.face} already has ${known}, so ${which} clear.`;
}

function findAllMines(info: (NumberInfo | undefined)[]): Step | undefined {
  for (const item of info) {
    if (!item || item.reduced <= 0 || item.reduced !== item.unknowns.length) {
      continue;
    }
    return {
      pattern: "all-mines",
      numbers: [item.cell],
      mines: [...item.unknowns],
      safe: [],
      text: allMinesText(item),
    };
  }
  return undefined;
}

function findAllSafe(info: (NumberInfo | undefined)[]): Step | undefined {
  for (const item of info) {
    if (!item || item.reduced !== 0 || item.unknowns.length === 0) continue;
    return {
      pattern: "all-safe",
      numbers: [item.cell],
      mines: [],
      safe: [...item.unknowns],
      text: allSafeText(item),
    };
  }
  return undefined;
}

function unknownsLieOnFront(
  position: Position,
  item: NumberInfo,
  dr: number,
  nr: number,
  nc: number,
): boolean {
  if (item.unknowns.length === 0) return false;
  const targetRow = item.row + nr;
  const targetCol = item.col + nc;
  const horizontal = dr === 0;
  for (const u of item.unknowns) {
    const ur = Math.floor(u / position.width);
    const uc = u % position.width;
    if (horizontal ? ur !== targetRow : uc !== targetCol) return false;
  }
  return true;
}

function diffSets(a: Cell[], b: Set<Cell>): Cell[] {
  const out: Cell[] = [];
  for (const cell of a) {
    if (!b.has(cell)) out.push(cell);
  }
  return out;
}

function sortedUnique(cells: Cell[]): Cell[] {
  return [...new Set(cells)].sort((a, b) => a - b);
}

function formatFaces(run: NumberInfo[]): string {
  return run.map((r) => r.face).join("-");
}

function reducePrefix(run: NumberInfo[], targetPattern: string): string {
  return `With known mines subtracted, this ${formatFaces(run)} becomes a ${targetPattern}. `;
}

function linePatternStep(
  position: Position,
  info: (NumberInfo | undefined)[],
  id: "1-2-2-1" | "1-2-1" | "1-2" | "1-1",
): Step | undefined {
  const target =
    id === "1-2-2-1"
      ? [1, 2, 2, 1]
      : id === "1-2-1"
        ? [1, 2, 1]
        : id === "1-2"
          ? [1, 2]
          : [1, 1];
  const len = target.length;
  const symmetric = id === "1-2-2-1" || id === "1-2-1";
  const dirs = symmetric
    ? DIRECTIONS.filter((d) => d.dr > 0 || d.dc > 0)
    : DIRECTIONS;

  let reducedMatch: Step | undefined;

  for (let start = 0; start < info.length; start++) {
    const first = info[start];
    if (!first || first.reduced !== target[0]) continue;

    for (const { dr, dc, nr, nc } of dirs) {
      if (!unknownsLieOnFront(position, first, dr, nr, nc)) continue;

      const run: NumberInfo[] = [first];
      let valid = true;
      for (let i = 1; i < len; i++) {
        const c = cellAt(position, first.row + i * dr, first.col + i * dc);
        if (c === undefined) {
          valid = false;
          break;
        }
        const item = info[c];
        if (
          !item ||
          item.reduced !== target[i] ||
          !unknownsLieOnFront(position, item, dr, nr, nc)
        ) {
          valid = false;
          break;
        }
        run.push(item);
      }
      if (!valid) continue;

      const step = verifyLinePattern(position, run, id, dr, dc, nr, nc);
      if (!step) continue;
      if (step.pattern === id) return step;
      if (!reducedMatch) reducedMatch = step;
    }
  }

  return reducedMatch;
}

function verifyLinePattern(
  position: Position,
  run: NumberInfo[],
  id: "1-2-2-1" | "1-2-1" | "1-2" | "1-1",
  dr: number,
  dc: number,
  nr: number,
  nc: number,
): Step | undefined {
  const wasReduced = run.some((r) => r.knownMines > 0);
  const pattern: PatternId = wasReduced ? "reduce" : id;
  const numbers = run.map((r) => r.cell);
  const frontOf = (r: NumberInfo): Cell | undefined =>
    cellAt(position, r.row + nr, r.col + nc);

  if (id === "1-2-2-1") {
    const [a, b, c, d] = run;
    const f1 = frontOf(b);
    const f2 = frontOf(c);
    if (f1 === undefined || f2 === undefined) return undefined;
    if (!a.unknownSet.has(f1) || !d.unknownSet.has(f2)) return undefined;
    // b - a = 1 forces only (b \ a) = {f2} to be a mine and clears (a \ b).
    const bOnly = diffSets(b.unknowns, a.unknownSet);
    const cOnly = diffSets(c.unknowns, d.unknownSet);
    if (bOnly.length !== 1 || bOnly[0] !== f2) return undefined;
    if (cOnly.length !== 1 || cOnly[0] !== f1) return undefined;
    const aRest = a.unknowns.filter((u) => u !== f1);
    const dRest = d.unknowns.filter((u) => u !== f2);
    const mines = sortedUnique([f1, f2]);
    const safe = sortedUnique([...aRest, ...dRest]);
    if (mines.length === 0 && safe.length === 0) return undefined;
    const outerCount = safe.filter(
      (u) => u !== frontOf(a) && u !== frontOf(d),
    ).length;
    const safeDesc =
      outerCount === 0
        ? "both cells beside the 1s are clear"
        : outerCount === 1
          ? "both cells beside the 1s and the cell beyond the end are clear"
          : "both cells beside the 1s and the two cells beyond them are clear";
    const body = `Each 2 needs one more mine than its neighboring 1, forcing mines in the two cells beside the 2s. That fills both 1s, so ${safeDesc}.`;
    return {
      pattern,
      numbers,
      mines,
      safe,
      text: wasReduced ? `${reducePrefix(run, "1-2-2-1")}${body}` : body,
    };
  }

  if (id === "1-2-1") {
    const [a, b, c] = run;
    const f0 = frontOf(a);
    const f1 = frontOf(b);
    const f2 = frontOf(c);
    if (f0 === undefined || f1 === undefined || f2 === undefined) {
      return undefined;
    }
    // Check exact algebraic identity: a + c - b cancels f0 and f2, leaving
    // f1 and any outer cells equal to 0, which then forces f0 and f2 to 1.
    if (
      !b.unknownSet.has(f0) ||
      !b.unknownSet.has(f1) ||
      !b.unknownSet.has(f2)
    ) {
      return undefined;
    }
    if (!a.unknownSet.has(f0) || !a.unknownSet.has(f1)) return undefined;
    if (!c.unknownSet.has(f1) || !c.unknownSet.has(f2)) return undefined;
    const fLeft = cellAt(position, a.row - dr + nr, a.col - dc + nc);
    const fRight = cellAt(position, c.row + dr + nr, c.col + dc + nc);
    const mines = sortedUnique([f0, f2]);
    const safeCandidates: Cell[] = [f1];
    if (fLeft !== undefined && a.unknownSet.has(fLeft)) {
      safeCandidates.push(fLeft);
    }
    if (fRight !== undefined && c.unknownSet.has(fRight)) {
      safeCandidates.push(fRight);
    }
    const safe = sortedUnique(safeCandidates);
    const outerCount = safe.length - 1;
    const beyond =
      outerCount === 0
        ? ""
        : outerCount === 1
          ? " That fills the 1s, so the cell beyond the end is clear too."
          : " That fills the 1s, so the cells beyond them are clear too.";
    const body = `A mine beside the 2 would use up both 1s and leave the 2 one short. So that cell is clear, and the mines are beside the 1s.${beyond}`;
    return {
      pattern,
      numbers,
      mines,
      safe,
      text: wasReduced ? `${reducePrefix(run, "1-2-1")}${body}` : body,
    };
  }

  if (id === "1-2") {
    const [a, b] = run;
    const onlyB = diffSets(b.unknowns, a.unknownSet);
    if (onlyB.length !== 1) return undefined;
    const onlyA = diffSets(a.unknowns, b.unknownSet);
    const mines = onlyB;
    const safe = onlyA;
    const extraSafe =
      safe.length === 0
        ? "."
        : safe.length === 1
          ? ", and the cell only the 1 touches is clear."
          : `, and the ${word(safe.length)} cells only the 1 touches are clear.`;
    const body = `The 2 needs one more mine than the neighboring 1, and it touches only one extra cell. That cell must be a mine${extraSafe}`;
    return {
      pattern,
      numbers,
      mines,
      safe,
      text: wasReduced ? `${reducePrefix(run, "1-2")}${body}` : body,
    };
  }

  // id === "1-1"
  const [a, b] = run;
  for (const u of a.unknowns) {
    if (!b.unknownSet.has(u)) return undefined;
  }
  const onlyB = diffSets(b.unknowns, a.unknownSet);
  if (onlyB.length === 0) return undefined;
  const body = `Every unmarked cell beside one of these 1s is also beside the other, so they share a mine. That fills both, so the extra ${onlyB.length === 1 ? "cell is" : "cells are"} clear.`;
  return {
    pattern,
    numbers,
    mines: [],
    safe: onlyB,
    text: wasReduced ? `${reducePrefix(run, "1-1")}${body}` : body,
  };
}

function compareText(
  a: NumberInfo,
  b: NumberInfo,
  onlyB: Cell[],
  onlyA: Cell[],
): string {
  const diff = b.reduced - a.reduced;
  const anyReduced = a.knownMines > 0 || b.knownMines > 0;
  const sameFace = a.face === b.face;
  const bLabel = sameFace
    ? `${b.face} that needs ${b.reduced}`
    : String(b.face);
  const aLabel = sameFace
    ? diff > 0
      ? `${a.face} that needs ${a.reduced}`
      : "other"
    : String(a.face);

  if (onlyB.length > 0) {
    const intro = anyReduced
      ? `After subtracting known mines, ${sameFace ? "one" : "this"} ${a.face} needs ${a.reduced} and ${sameFace ? "another" : `this ${b.face}`} needs ${b.reduced}. `
      : `Compare this ${a.face} and this ${b.face}. `;
    const minesClause =
      onlyB.length === 1
        ? "that cell is a mine"
        : `those ${word(onlyB.length)} cells are mines`;
    const safeClause =
      onlyA.length === 0
        ? "."
        : onlyA.length === 1
          ? ` and the cell only the ${aLabel} touches is clear.`
          : ` and the ${word(onlyA.length)} cells only the ${aLabel} touches are clear.`;
    return `${intro}The ${bLabel} needs ${word(diff)} more ${plural(diff, "mine")} and touches ${word(onlyB.length)} extra ${plural(onlyB.length, "cell")}, so ${minesClause}${safeClause}`;
  }

  const rest =
    onlyA.length === 1
      ? `the remaining cell only the ${aLabel} touches is clear.`
      : `the ${word(onlyA.length)} remaining cells only the ${aLabel} touches are clear.`;
  if (anyReduced) {
    if (a.face === b.face) {
      return `After subtracting known mines, both of these ${a.face}s need ${a.reduced}. Every unmarked cell beside one is also beside the other, so ${rest}`;
    }
    return `After subtracting known mines, both this ${a.face} and this ${b.face} need ${a.reduced}. Every unmarked cell beside the ${bLabel} is also beside the ${aLabel}, so ${rest}`;
  }
  if (a.face === b.face) {
    return `Every unmarked cell beside one ${b.face} is also beside the other ${a.face}, so ${rest}`;
  }
  return `Every unmarked cell beside this ${b.face} is also beside this ${a.face}, and both need ${a.reduced}, so ${rest}`;
}

function findCompare(info: (NumberInfo | undefined)[]): Step | undefined {
  const active = info.filter(
    (item): item is NumberInfo =>
      item !== undefined && item.unknowns.length > 0,
  );
  for (let i = 0; i < active.length; i++) {
    const a = active[i];
    for (let j = 0; j < active.length; j++) {
      if (i === j) continue;
      const b = active[j];
      if (Math.abs(a.row - b.row) > 2 || Math.abs(a.col - b.col) > 2) continue;
      const diff = b.reduced - a.reduced;
      if (diff < 0) continue;

      let overlaps = false;
      for (const u of a.unknowns) {
        if (b.unknownSet.has(u)) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) continue;

      const onlyB = diffSets(b.unknowns, a.unknownSet);
      if (diff !== onlyB.length) continue;
      const onlyA = diffSets(a.unknowns, b.unknownSet);
      if (onlyB.length === 0 && onlyA.length === 0) continue;

      return {
        pattern: "compare",
        numbers: [a.cell, b.cell].sort((x, y) => x - y),
        mines: onlyB,
        safe: onlyA,
        text: compareText(a, b, onlyB, onlyA),
      };
    }
  }
  return undefined;
}

/**
 * The next deduction a person would make, given correct marks so far.
 * Undefined when the taught patterns prove nothing more.
 */
export function nextStep(position: Position, marks: Marks): Step | undefined {
  const info = buildInfo(position, marks);
  return (
    findAllMines(info) ??
    findAllSafe(info) ??
    linePatternStep(position, info, "1-2-2-1") ??
    linePatternStep(position, info, "1-2-1") ??
    linePatternStep(position, info, "1-2") ??
    linePatternStep(position, info, "1-1") ??
    findCompare(info)
  );
}

/** Every deduction in order, starting from no marks. */
export function explain(position: Position): Step[] {
  const marks = new Map<Cell, Mark>();
  const steps: Step[] = [];
  for (;;) {
    const step = nextStep(position, marks);
    if (!step) break;
    for (const c of step.mines) marks.set(c, "mine");
    for (const c of step.safe) marks.set(c, "safe");
    steps.push(step);
  }
  return steps;
}
