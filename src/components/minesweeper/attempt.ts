import {
  batch,
  createMemo,
  createSignal,
  onCleanup,
  type Accessor,
} from "solid-js";
import { chord as readChord } from "../../lib/minesweeper/chord";
import { nextStep } from "../../lib/minesweeper/steps";
import type {
  Cell,
  Mark,
  Marks,
  Position,
  Solution,
  Step,
} from "../../lib/minesweeper/types";

export type MessageTone = "neutral" | "error" | "hint" | "done";
export type HintStage = 0 | 1 | 2;

export interface Attempt {
  position: Accessor<Position>;
  solution: Accessor<Solution>;
  marks: Accessor<Marks>;
  solved: Accessor<boolean>;
  mistakes: Accessor<number>;
  hintsUsed: Accessor<number>;
  hintStage: Accessor<HintStage>;
  highlightedNumbers: Accessor<ReadonlySet<Cell>>;
  highlightedTargets: Accessor<ReadonlySet<Cell>>;
  wrongCell: Accessor<Cell | undefined>;
  message: Accessor<string>;
  messageTone: Accessor<MessageTone>;
  foundCount: Accessor<number>;
  totalCount: Accessor<number>;
  mark: (cell: Cell, kind: Mark) => boolean;
  chord: (cell: Cell) => void;
  hint: () => void;
  reset: () => void;
  load: (position: Position, solution: Solution) => void;
}

const WRONG_FLASH_MS = 550;
const EMPTY_CELLS: ReadonlySet<Cell> = new Set();

function makeSolutionSets(solution: Solution) {
  return {
    mines: new Set(solution.mines),
    safe: new Set(solution.safe),
    unknown: new Set(solution.unknown),
  };
}

function isSolved(solution: Solution, marks: Marks): boolean {
  if (solution.mines.length === 0 && solution.safe.length === 0) return false;
  for (const cell of solution.mines) {
    if (marks.get(cell) !== "mine") return false;
  }
  for (const cell of solution.safe) {
    if (marks.get(cell) !== "safe") return false;
  }
  return true;
}

function solvedMessage(solution: Solution): string {
  if (solution.unknown.length > 0) {
    return "All provable cells found. The gray cells cannot be known.";
  }
  return "All provable cells found.";
}

export function createAttempt(
  initialPosition: Position,
  initialSolution: Solution,
): Attempt {
  const [position, setPosition] = createSignal<Position>(initialPosition);
  const [solution, setSolution] = createSignal<Solution>(initialSolution);
  const [marks, setMarks] = createSignal<Marks>(new Map());
  const [mistakes, setMistakes] = createSignal(0);
  const [hintsUsed, setHintsUsed] = createSignal(0);
  const [hintStage, setHintStage] = createSignal<HintStage>(0);
  const [activeStep, setActiveStep] = createSignal<Step | undefined>(undefined);
  const [wrongCell, setWrongCell] = createSignal<Cell | undefined>(undefined);
  const [message, setMessage] = createSignal("");
  const [messageTone, setMessageTone] = createSignal<MessageTone>("neutral");

  let wrongTimer: ReturnType<typeof setTimeout> | undefined;

  const clearWrongFlash = () => {
    if (wrongTimer !== undefined) {
      clearTimeout(wrongTimer);
      wrongTimer = undefined;
    }
    setWrongCell(undefined);
  };

  onCleanup(clearWrongFlash);

  const flashWrong = (cell: Cell) => {
    clearWrongFlash();
    setWrongCell(cell);
    wrongTimer = setTimeout(() => {
      wrongTimer = undefined;
      setWrongCell(undefined);
    }, WRONG_FLASH_MS);
  };

  const sets = createMemo(() => makeSolutionSets(solution()));
  const totalCount = createMemo(
    () => solution().mines.length + solution().safe.length,
  );
  const foundCount = createMemo(() => marks().size);
  const solved = createMemo(() => isSolved(solution(), marks()));

  const highlightedNumbers = createMemo<ReadonlySet<Cell>>(() => {
    const step = activeStep();
    if (!step || hintStage() === 0) return EMPTY_CELLS;
    return new Set(step.numbers);
  });

  const highlightedTargets = createMemo<ReadonlySet<Cell>>(() => {
    const step = activeStep();
    if (!step || hintStage() < 2) return EMPTY_CELLS;
    return new Set([...step.mines, ...step.safe]);
  });

  const clearHint = () => {
    setHintStage(0);
    setActiveStep(undefined);
  };

  /** Mistakes and hints stay on the record: this is still the same board. */
  const reset = () => {
    clearWrongFlash();
    clearHint();
    setMarks(new Map());
    setMessage("");
    setMessageTone("neutral");
  };

  const load = (nextPosition: Position, nextSolution: Solution) => {
    // Together, so that no render sees one board with another's marks.
    batch(() => {
      setPosition(nextPosition);
      setSolution(nextSolution);
      setMistakes(0);
      setHintsUsed(0);
      reset();
    });
  };

  const mark = (cell: Cell, kind: Mark): boolean => {
    const pos = position();
    if (solved()) return false;
    if (pos.cells[cell] !== "covered") return false;
    if (marks().has(cell)) return false;

    clearHint();

    const truth = sets();
    if (truth.unknown.has(cell)) {
      setMistakes((count) => count + 1);
      flashWrong(cell);
      setMessage(
        "That cell cannot be known. Both a mine and a clear cell fit the numbers.",
      );
      setMessageTone("error");
      return false;
    }

    const isMine = truth.mines.has(cell);
    const isSafe = truth.safe.has(cell);
    if ((kind === "mine" && isSafe) || (kind === "safe" && isMine)) {
      setMistakes((count) => count + 1);
      flashWrong(cell);
      setMessage(
        kind === "mine"
          ? "That cell is provably clear."
          : "That cell is provably a mine.",
      );
      setMessageTone("error");
      return false;
    }

    if (!isMine && !isSafe) return false;

    const next = new Map(marks());
    next.set(cell, kind);
    finishMarks(next);
    return true;
  };

  const finishMarks = (next: Marks, incompleteMessage = "") => {
    clearWrongFlash();
    setMarks(next);
    if (isSolved(solution(), next)) {
      setMessage(solvedMessage(solution()));
      setMessageTone("done");
    } else {
      setMessage(incompleteMessage);
      setMessageTone("neutral");
    }
  };

  const chord = (cell: Cell) => {
    if (solved()) return;
    const result = readChord(position(), marks(), cell);
    if (!result) return;

    if (result.missing === 0) {
      clearHint();
      const next = new Map(marks());
      for (const target of result.unmarked) {
        next.set(target, "safe");
      }
      finishMarks(next);
      return;
    }

    // An open hint keeps its text for as long as its cells are highlighted.
    if (result.missing > 0 && hintStage() === 0) {
      const number = position().cells[cell];
      const noun = result.missing === 1 ? "mine" : "mines";
      setMessage(
        `This ${number} still needs ${result.missing} ${noun} marked.`,
      );
      setMessageTone("neutral");
    }
  };

  const hint = () => {
    if (solved()) return;

    const stage = hintStage();
    if (stage === 0) {
      const step = nextStep(position(), marks());
      if (!step) {
        setMessage("No hint is available for this position.");
        setMessageTone("neutral");
        return;
      }
      setActiveStep(step);
      setHintStage(1);
      setHintsUsed((count) => count + 1);
      setMessage("Look at the highlighted numbers.");
      setMessageTone("hint");
      return;
    }

    const step = activeStep();
    if (!step) {
      clearHint();
      return;
    }

    if (stage === 1) {
      setHintStage(2);
      setMessage(step.text);
      setMessageTone("hint");
      return;
    }

    const pos = position();
    const next = new Map(marks());
    for (const cell of step.mines) {
      if (pos.cells[cell] === "covered" && !next.has(cell)) {
        next.set(cell, "mine");
      }
    }
    for (const cell of step.safe) {
      if (pos.cells[cell] === "covered" && !next.has(cell)) {
        next.set(cell, "safe");
      }
    }
    clearHint();
    finishMarks(next, "Hint applied.");
  };

  return {
    position,
    solution,
    marks,
    solved,
    mistakes,
    hintsUsed,
    hintStage,
    highlightedNumbers,
    highlightedTargets,
    wrongCell,
    message,
    messageTone,
    foundCount,
    totalCount,
    mark,
    chord,
    hint,
    reset,
    load,
  };
}
