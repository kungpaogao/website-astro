import clsx from "clsx";
import { For, Show, type Component } from "solid-js";
import { LESSONS } from "../../lib/minesweeper/lessons";
import type {
  Cell,
  Mark,
  PatternId,
  Puzzle,
  Step,
} from "../../lib/minesweeper/types";
import type { Attempt } from "./attempt";
import Board from "./Board";
import {
  FeedbackBar,
  hintLabel,
  primaryButton,
  secondaryButton,
  ToolSwitch,
} from "./Controls";

export type PracticeChoice = "mixed" | PatternId;

function lessonTitle(id: PatternId): string {
  return LESSONS.find((lesson) => lesson.id === id)?.title ?? id;
}

const PracticePanel: Component<{
  sectionRef: (el: HTMLElement) => void;
  choice: PracticeChoice;
  onChoice: (choice: PracticeChoice) => void;
  tool: Mark;
  onTool: (tool: Mark) => void;
  puzzle: Puzzle;
  attempt: Attempt;
  solvedCount: number;
  cleanCount: number;
  reasoning: Step[];
  hoveredStep: number | undefined;
  onHoverStep: (index: number | undefined) => void;
  highlightedNumbers: ReadonlySet<Cell>;
  highlightedTargets: ReadonlySet<Cell>;
  onNewPuzzle: () => void;
  onReset: () => void;
}> = (props) => (
  <section
    id="practice"
    ref={props.sectionRef}
    aria-labelledby="practice-heading"
    class="flex scroll-mt-16 flex-col gap-4"
  >
    <h2
      id="practice-heading"
      class="font-serif text-2xl leading-tight text-stone-900"
    >
      Practice
    </h2>

    <label class="flex max-w-xs flex-col gap-1">
      <span class="text-sm font-medium text-stone-900">Pattern</span>
      <select
        value={props.choice}
        onChange={(event) =>
          props.onChoice(event.currentTarget.value as PracticeChoice)
        }
        class="min-h-10 border border-stone-300 bg-white px-3 text-base text-stone-800 transition-colors hover:border-stone-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 motion-reduce:transition-none sm:text-sm"
      >
        <option value="mixed">Mixed</option>
        <For each={LESSONS}>
          {(lesson) => <option value={lesson.id}>{lesson.title}</option>}
        </For>
      </select>
    </label>

    <div class="flex flex-col gap-4 border border-stone-200 bg-white/80 p-3 sm:p-4">
      <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p class="text-sm font-medium text-stone-900 tabular-nums">
          {props.attempt.foundCount()} of {props.attempt.totalCount()} found
        </p>
        <Show when={props.solvedCount > 0}>
          <p class="text-xs text-stone-500 tabular-nums">
            Solved {props.solvedCount}, {props.cleanCount} clean
          </p>
        </Show>
      </div>

      <ToolSwitch
        value={props.tool}
        onChange={props.onTool}
        label="Practice mark tool"
      />

      <Board
        position={props.attempt.position()}
        marks={props.attempt.marks()}
        activeTool={props.tool}
        highlightedNumbers={props.highlightedNumbers}
        highlightedTargets={props.highlightedTargets}
        wrongCell={props.attempt.wrongCell()}
        solved={props.attempt.solved()}
        onMark={(cell, kind) => props.attempt.mark(cell, kind)}
        onChord={(cell) => props.attempt.chord(cell)}
        disabled={props.attempt.solved()}
        label="Practice board"
      />

      <FeedbackBar
        message={props.attempt.message()}
        tone={props.attempt.messageTone()}
      />

      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={props.attempt.solved()}
          onClick={() => props.attempt.hint()}
          class={secondaryButton}
        >
          {hintLabel(props.attempt.hintStage())}
        </button>
        <button type="button" onClick={props.onReset} class={secondaryButton}>
          Start over
        </button>
        <button
          type="button"
          onClick={props.onNewPuzzle}
          class={props.attempt.solved() ? primaryButton : secondaryButton}
        >
          New puzzle
        </button>
      </div>

      <Show when={props.attempt.solved()}>
        <div class="flex flex-col gap-2 border-t border-stone-200 pt-3">
          <Show when={props.choice === "mixed"}>
            <p class="text-sm font-medium text-stone-900">
              Pattern: {lessonTitle(props.puzzle.pattern)}
            </p>
          </Show>
          <Show when={props.reasoning.length > 0}>
            <p class="text-xs font-medium tracking-wider text-stone-500 uppercase">
              Reasoning
            </p>
            <ol
              class="flex list-decimal flex-col gap-1 pl-5 text-sm text-stone-700"
              onMouseLeave={() => props.onHoverStep(undefined)}
            >
              <For each={props.reasoning}>
                {(step, index) => (
                  <li
                    tabIndex={0}
                    onMouseEnter={() => props.onHoverStep(index())}
                    onFocus={() => props.onHoverStep(index())}
                    onBlur={() => props.onHoverStep(undefined)}
                    class={clsx(
                      "cursor-default px-2 py-1.5 leading-snug transition-colors motion-reduce:transition-none",
                      "hover:bg-stone-100 focus-visible:bg-stone-100 focus-visible:outline-2 focus-visible:outline-stone-900",
                      props.hoveredStep === index() && "bg-stone-100",
                    )}
                  >
                    {step.text}
                  </li>
                )}
              </For>
            </ol>
          </Show>
        </div>
      </Show>
    </div>
  </section>
);

export default PracticePanel;
