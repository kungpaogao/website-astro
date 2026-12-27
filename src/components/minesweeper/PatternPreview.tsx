import { For, Show, type Component } from "solid-js";
import { solve } from "../../lib/minesweeper/solver";
import type {
  Cell,
  Lesson,
  Position,
  Solution,
} from "../../lib/minesweeper/types";
import { NUMBER_HEX } from "./Board";

const MAX_SIZE = 5;
const CELL = 20;
const GAP = 1;
const PAD = 8;
const VIEW = PAD * 2 + boardSize(MAX_SIZE);

const EMPTY_SOLUTION: Solution = { mines: [], safe: [], unknown: [] };

function boardSize(count: number): number {
  return count * CELL + (count - 1) * GAP;
}

function boardOffset(count: number): number {
  return (VIEW - boardSize(count)) / 2;
}

function cellOrigin(position: Position, cell: Cell): { x: number; y: number } {
  const row = Math.floor(cell / position.width);
  const col = cell % position.width;
  return {
    x: boardOffset(position.width) + col * (CELL + GAP),
    y: boardOffset(position.height) + row * (CELL + GAP),
  };
}

const PatternPreview: Component<{ lesson: Lesson }> = (props) => {
  const position = () => props.lesson.position;
  const solution = () => solve(position()) ?? EMPTY_SOLUTION;
  const mines = () => new Set(solution().mines);
  const safe = () => new Set(solution().safe);

  return (
    <svg
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      aria-hidden="true"
      class="h-auto w-full bg-stone-100"
    >
      <rect
        x={boardOffset(position().width) - GAP}
        y={boardOffset(position().height) - GAP}
        width={boardSize(position().width) + GAP * 2}
        height={boardSize(position().height) + GAP * 2}
        fill="#d6d3d1"
      />
      <For each={position().cells}>
        {(state, index) => {
          const cell = () => index();
          const origin = () => cellOrigin(position(), cell());
          const isMine = () =>
            position().cells[cell()] === "covered" && mines().has(cell());
          const isSafe = () =>
            position().cells[cell()] === "covered" && safe().has(cell());
          const isCoveredPlain = () =>
            state === "covered" && !isMine() && !isSafe();
          const fill = () => {
            if (state === "flag") return "#f5f5f4";
            if (isMine()) return "#fef2f2";
            if (isSafe()) return "#fafaf9";
            if (isCoveredPlain()) return "#e7e5e4";
            return "#fafaf9";
          };

          return (
            <g transform={`translate(${origin().x} ${origin().y})`}>
              <rect width={CELL} height={CELL} fill={fill()} />
              <Show when={isCoveredPlain()}>
                <path
                  d={`M0.75 ${CELL - 0.75} V0.75 H${CELL - 0.75}`}
                  fill="none"
                  stroke="rgba(255,255,255,0.85)"
                  stroke-width="1.5"
                />
                <path
                  d={`M${CELL - 0.75} 0.75 V${CELL - 0.75} H0.75`}
                  fill="none"
                  stroke="rgba(120,113,108,0.3)"
                  stroke-width="1.5"
                />
              </Show>
              <Show when={typeof state === "number" && state > 0}>
                <text
                  x={CELL / 2}
                  y={CELL / 2}
                  fill={NUMBER_HEX[state as number]}
                  font-size="12"
                  font-weight="600"
                  text-anchor="middle"
                  dominant-baseline="central"
                >
                  {state as number}
                </text>
              </Show>
              <Show when={state === "flag"}>
                <g
                  fill="none"
                  stroke="#57534e"
                  stroke-width="1.6"
                  stroke-linejoin="round"
                >
                  <path d="M5.5 3v13.5" />
                  <path d="M3.5 16.5h6" />
                  <path d="M6 4l8.5 3.25L6 10.5z" />
                </g>
              </Show>
              <Show when={isMine()}>
                <g>
                  <path
                    d="M5.5 3v13.5"
                    stroke="#1c1917"
                    stroke-width="1.8"
                    fill="none"
                  />
                  <path
                    d="M3.5 16.5h7"
                    stroke="#1c1917"
                    stroke-width="1.8"
                    fill="none"
                  />
                  <path d="M6 3.5l9.5 3.75L6 11z" fill="#b91c1c" />
                </g>
              </Show>
              <Show when={isSafe()}>
                <path
                  d="M4.5 10.5l3.5 3.5 7.5-8"
                  fill="none"
                  stroke="#166534"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </Show>
            </g>
          );
        }}
      </For>
    </svg>
  );
};

export default PatternPreview;
