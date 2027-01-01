import clsx from "clsx";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Show,
  type Component,
} from "solid-js";
import { chord } from "../../lib/minesweeper/chord";
import type { Cell, Mark, Marks, Position } from "../../lib/minesweeper/types";

export interface BoardProps {
  position: Position;
  marks: Marks;
  activeTool: Mark;
  highlightedNumbers?: ReadonlySet<Cell>;
  highlightedTargets?: ReadonlySet<Cell>;
  wrongCell?: Cell;
  solved?: boolean;
  onMark: (cell: Cell, kind: Mark) => void;
  onChord: (cell: Cell) => void;
  /** On a solved board, cells that answer a click by showing their reasoning. */
  isInspectable?: (cell: Cell) => boolean;
  onInspect?: (cell: Cell) => void;
  disabled?: boolean;
  label: string;
}

/**
 * Classic number order with >= 4.5:1 contrast on neutral-50 / amber-50.
 * Hex values so the SVG pattern cards can share the same colors.
 */
export const NUMBER_HEX: Record<number, string> = {
  1: "#1d4ed8",
  2: "#166534",
  3: "#b91c1c",
  4: "#312e81",
  5: "#7f1d1d",
  6: "#115e59",
  7: "#171717",
  8: "#404040",
};

const MAX_COLUMNS = 7;
const EMPTY_CELLS: ReadonlySet<Cell> = new Set();

export const PlayerFlagIcon: Component<{
  class?: string;
  inverted?: boolean;
}> = (props) => (
  <svg
    viewBox="0 0 20 20"
    aria-hidden="true"
    class={clsx("h-4 w-4 sm:h-[1.15rem] sm:w-[1.15rem]", props.class)}
  >
    <path
      d="M5.5 3v13.5"
      stroke={props.inverted ? "#ffffff" : "#171717"}
      stroke-width="1.8"
    />
    <path
      d="M3.5 16.5h7"
      stroke={props.inverted ? "#ffffff" : "#171717"}
      stroke-width="1.8"
    />
    <path
      d="M6 3.5l9.5 3.75L6 11z"
      fill={props.inverted ? "#fca5a5" : "#b91c1c"}
    />
  </svg>
);

const GivenFlagIcon: Component = () => (
  <svg
    viewBox="0 0 20 20"
    aria-hidden="true"
    class="h-4 w-4 text-neutral-600 sm:h-[1.15rem] sm:w-[1.15rem]"
  >
    <path d="M5.5 3v13.5" stroke="currentColor" stroke-width="1.6" />
    <path d="M3.5 16.5h6" stroke="currentColor" stroke-width="1.6" />
    <path
      d="M6 4l8.5 3.25L6 10.5z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linejoin="round"
    />
  </svg>
);

export const ClearCheckIcon: Component<{ class?: string }> = (props) => (
  <svg
    viewBox="0 0 20 20"
    aria-hidden="true"
    class={clsx("h-4 w-4 sm:h-[1.1rem] sm:w-[1.1rem]", props.class)}
  >
    <path
      d="M4.5 10.5l3.5 3.5 7.5-8"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
);

function firstInteractiveCell(position: Position): Cell {
  const index = position.cells.indexOf("covered");
  return index >= 0 ? index : 0;
}

const Board: Component<BoardProps> = (props) => {
  const [activeCell, setActiveCell] = createSignal<Cell>(
    firstInteractiveCell(props.position),
  );
  const [heldNumber, setHeldNumber] = createSignal<Cell | undefined>(undefined);
  let grid!: HTMLDivElement;

  createEffect(() => {
    setActiveCell(firstInteractiveCell(props.position));
    setHeldNumber(undefined);
  });

  const columns = createMemo(() => Math.min(MAX_COLUMNS, props.position.width));
  const rowIndices = createMemo(() =>
    Array.from({ length: props.position.height }, (_, i) => i),
  );
  const colIndices = createMemo(() =>
    Array.from({ length: columns() }, (_, i) => i),
  );

  const maxWidthPx = createMemo(() => {
    const count = columns();
    return count * 44 + Math.max(0, count - 1) + 2;
  });

  const pressedCells = createMemo<ReadonlySet<Cell>>(() => {
    const held = heldNumber();
    if (held === undefined) return EMPTY_CELLS;
    return new Set(chord(props.position, props.marks, held)?.unmarked);
  });

  const canInspect = (cell: Cell) =>
    props.solved === true && (props.isInspectable?.(cell) ?? false);

  /** Also for cells that explain nothing, so that they clear the highlight. */
  const inspect = (cell: Cell) => {
    if (props.solved) props.onInspect?.(cell);
  };

  const focusCell = (cell: Cell) => {
    setActiveCell(cell);
    // Looked up by index, because a cell's element is reused for another index
    // when the next board has a different width.
    grid.querySelector<HTMLElement>(`[data-cell="${cell}"]`)?.focus();
  };

  const handleKeyDown = (
    event: KeyboardEvent,
    row: number,
    col: number,
    cell: Cell,
  ) => {
    // Leave browser shortcuts such as find and copy alone.
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const width = columns();
    const height = props.position.height;

    let nextRow = row;
    let nextCol = col;
    let moved = false;

    if (event.key === "ArrowUp") {
      nextRow = Math.max(0, row - 1);
      moved = true;
    } else if (event.key === "ArrowDown") {
      nextRow = Math.min(height - 1, row + 1);
      moved = true;
    } else if (event.key === "ArrowLeft") {
      nextCol = Math.max(0, col - 1);
      moved = true;
    } else if (event.key === "ArrowRight") {
      nextCol = Math.min(width - 1, col + 1);
      moved = true;
    } else if (event.key === "Home") {
      nextCol = 0;
      moved = true;
    } else if (event.key === "End") {
      nextCol = width - 1;
      moved = true;
    }

    if (moved) {
      event.preventDefault();
      focusCell(nextRow * props.position.width + nextCol);
      return;
    }

    if (props.solved) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        inspect(cell);
      }
      return;
    }

    const state = props.position.cells[cell];
    if (typeof state === "number" && state > 0) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (!props.disabled) props.onChord(cell);
      }
      return;
    }

    const canMark =
      !props.disabled && state === "covered" && !props.marks.has(cell);
    if (!canMark) return;

    const lower = event.key.toLowerCase();
    if (lower === "f") {
      event.preventDefault();
      props.onMark(cell, "mine");
    } else if (lower === "c") {
      event.preventDefault();
      props.onMark(cell, "safe");
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      props.onMark(cell, props.activeTool);
    }
  };

  const cellAriaLabel = (row: number, col: number, cell: Cell): string => {
    const prefix = `Row ${row + 1}, column ${col + 1}`;
    const state = props.position.cells[cell];
    if (state === "flag") return `${prefix}, given flag`;
    if (typeof state === "number") {
      return state === 0 ? `${prefix}, empty` : `${prefix}, ${state}`;
    }
    const mark = props.marks.get(cell);
    if (mark === "mine") return `${prefix}, marked mine`;
    if (mark === "safe") return `${prefix}, marked clear`;
    if (props.solved) return `${prefix}, covered, cannot be known`;
    return `${prefix}, covered`;
  };

  return (
    <div
      ref={grid}
      role="grid"
      aria-label={props.label}
      class="flex w-full flex-col gap-px border border-neutral-300 bg-neutral-300 select-none"
      style={{ "max-width": `${maxWidthPx()}px` }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <For each={rowIndices()}>
        {(row) => (
          <div
            role="row"
            class="grid gap-px"
            style={{
              "grid-template-columns": `repeat(${columns()}, minmax(0, 1fr))`,
            }}
          >
            <For each={colIndices()}>
              {(col) => {
                const cell = () => row * props.position.width + col;
                const state = () => props.position.cells[cell()];
                const mark = () => props.marks.get(cell());
                const isCovered = () => state() === "covered";
                const isInteractive = () =>
                  isCovered() && !mark() && !props.disabled;
                const isHighlightedNumber = () =>
                  props.highlightedNumbers?.has(cell()) ?? false;
                const isHighlightedTarget = () =>
                  props.highlightedTargets?.has(cell()) ?? false;
                const isWrong = () => props.wrongCell === cell();
                const isUnknowableFade = () =>
                  props.solved === true && isCovered() && !mark();
                const isChordPressed = () => pressedCells().has(cell());
                const canChord = () =>
                  !props.disabled &&
                  chord(props.position, props.marks, cell()) !== undefined;
                const tabIndex = () => (activeCell() === cell() ? 0 : -1);

                const cellRingClasses = () =>
                  clsx(
                    isHighlightedNumber() && "ring-2 ring-inset ring-amber-700",
                    isHighlightedTarget() &&
                      "outline-2 outline-dashed -outline-offset-3 outline-sky-800",
                    isWrong() && "ring-2 ring-inset ring-red-700",
                  );

                const staticBg = () => {
                  if (isWrong()) return "bg-red-100";
                  if (isHighlightedTarget()) return "bg-sky-100";
                  if (isHighlightedNumber()) return "bg-amber-100";
                  return state() === "flag" ? "bg-stone-100" : "bg-neutral-50";
                };

                const coveredBg = () => {
                  if (isWrong()) return "bg-red-100";
                  if (isHighlightedTarget()) return "bg-sky-100";
                  if (isHighlightedNumber()) return "bg-amber-100";
                  if (mark() === "mine") return "bg-red-50/75";
                  if (mark() === "safe") return "bg-neutral-50";
                  if (isUnknowableFade()) return "bg-neutral-200/50";
                  if (isChordPressed()) return "bg-stone-100";
                  return "bg-neutral-200";
                };

                return (
                  <Show
                    when={isCovered()}
                    fallback={
                      <div
                        role="gridcell"
                        data-cell={cell()}
                        tabIndex={tabIndex()}
                        aria-label={cellAriaLabel(row, col, cell())}
                        onFocus={() => setActiveCell(cell())}
                        onClick={() => {
                          setActiveCell(cell());
                          if (!props.disabled) props.onChord(cell());
                          else inspect(cell());
                        }}
                        onPointerDown={(event) => {
                          if (event.button !== 0 || !canChord()) return;
                          setHeldNumber(cell());
                        }}
                        onPointerUp={() => setHeldNumber(undefined)}
                        onPointerCancel={() => setHeldNumber(undefined)}
                        onPointerLeave={() => setHeldNumber(undefined)}
                        onKeyDown={(event) =>
                          handleKeyDown(event, row, col, cell())
                        }
                        class={clsx(
                          "relative flex aspect-square w-full items-center justify-center text-base font-semibold tabular-nums",
                          "focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-neutral-900",
                          staticBg(),
                          canChord() || canInspect(cell())
                            ? "cursor-pointer"
                            : "cursor-default",
                          cellRingClasses(),
                        )}
                      >
                        <Show when={state() === "flag"}>
                          <GivenFlagIcon />
                        </Show>
                        <Show
                          when={
                            typeof state() === "number" &&
                            (state() as number) > 0
                          }
                        >
                          <span
                            aria-hidden="true"
                            style={{ color: NUMBER_HEX[state() as number] }}
                          >
                            {state() as number}
                          </span>
                        </Show>
                      </div>
                    }
                  >
                    <div role="gridcell" class="aspect-square w-full">
                      <button
                        data-cell={cell()}
                        type="button"
                        tabIndex={tabIndex()}
                        aria-disabled={!isInteractive() && !canInspect(cell())}
                        aria-label={cellAriaLabel(row, col, cell())}
                        onFocus={() => setActiveCell(cell())}
                        onClick={() => {
                          setActiveCell(cell());
                          if (isInteractive()) {
                            props.onMark(cell(), props.activeTool);
                          } else {
                            inspect(cell());
                          }
                        }}
                        onContextMenu={(event) => {
                          event.preventDefault();
                          setActiveCell(cell());
                          if (isInteractive()) {
                            props.onMark(cell(), "mine");
                          }
                        }}
                        onKeyDown={(event) =>
                          handleKeyDown(event, row, col, cell())
                        }
                        class={clsx(
                          "relative flex h-full w-full items-center justify-center",
                          "focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-neutral-900",
                          coveredBg(),
                          !mark() &&
                            !isUnknowableFade() &&
                            !isChordPressed() &&
                            "shadow-[inset_1.5px_1.5px_0_rgba(255,255,255,0.85),inset_-1.5px_-1.5px_0_rgba(120,113,108,0.3)]",
                          isInteractive() &&
                            "cursor-pointer hover:bg-stone-100 active:bg-neutral-200/80 active:shadow-none",
                          !isInteractive() &&
                            (canInspect(cell())
                              ? "cursor-pointer"
                              : "cursor-default"),
                          isUnknowableFade() && "text-neutral-400 opacity-55",
                          cellRingClasses(),
                        )}
                      >
                        <Show when={mark() === "mine"}>
                          <PlayerFlagIcon />
                        </Show>
                        <Show when={mark() === "safe"}>
                          <ClearCheckIcon class="text-green-800" />
                        </Show>
                      </button>
                    </div>
                  </Show>
                );
              }}
            </For>
          </div>
        )}
      </For>
    </div>
  );
};

export default Board;
