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
  headingRef: (el: HTMLHeadingElement) => void;
  choice: PracticeChoice;
  onChoice: (choice: PracticeChoice) => void;
  tool: Mark;
  onTool: (tool: Mark) => void;
  puzzle: Puzzle;
  attempt: Attempt;
  reasoning: Step[];
  activeStep: number | undefined;
  onHoverStep: (index: number | undefined) => void;
  onSelectStep: (index: number) => void;
  reasoningRef: (el: HTMLOListElement) => void;
  isInspectable: (cell: Cell) => boolean;
  onInspect: (cell: Cell) => void;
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
      ref={props.headingRef}
      tabIndex={-1}
      class="font-serif text-2xl leading-tight text-neutral-900 outline-none"
    >
      Practice
    </h2>

    <label class="flex max-w-xs flex-col gap-1">
      <span class="text-sm font-medium text-neutral-900">Pattern</span>
      <select
        value={props.choice}
        onChange={(event) =>
          props.onChoice(event.currentTarget.value as PracticeChoice)
        }
        class="min-h-10 border border-neutral-300 bg-white px-3 text-base text-neutral-800 transition-colors hover:border-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900 motion-reduce:transition-none sm:text-sm"
      >
        <option value="mixed">Mixed</option>
        <For each={LESSONS}>
          {(lesson) => <option value={lesson.id}>{lesson.title}</option>}
        </For>
      </select>
    </label>

    <div class="flex flex-col gap-4 border border-neutral-200 bg-white/80 p-3 sm:p-4">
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
        isInspectable={props.isInspectable}
        onInspect={props.onInspect}
        disabled={props.attempt.solved()}
        label="Practice board"
      />

      <FeedbackBar
        class="tabular-nums"
        message={
          props.attempt.message() ||
          `${props.attempt.foundCount()} of ${props.attempt.totalCount()} found`
        }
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
        <div class="flex flex-col gap-2 border-t border-neutral-200 pt-3">
          <Show when={props.choice === "mixed"}>
            <p class="text-sm font-medium text-neutral-900">
              Pattern: {lessonTitle(props.puzzle.pattern)}
            </p>
          </Show>
          <Show when={props.reasoning.length > 0}>
            <p class="text-xs font-medium tracking-wider text-neutral-500 uppercase">
              Reasoning
            </p>
            <ol
              ref={props.reasoningRef}
              class="flex list-none flex-col gap-1 text-sm text-neutral-700"
              role="list"
              onMouseLeave={() => props.onHoverStep(undefined)}
            >
              <For each={props.reasoning}>
                {(step, index) => (
                  <li
                    tabIndex={0}
                    onMouseEnter={() => props.onHoverStep(index())}
                    aria-current={
                      props.activeStep === index() ? "true" : undefined
                    }
                    onFocus={() => props.onSelectStep(index())}
                    onClick={() => props.onSelectStep(index())}
                    class={clsx(
                      "flex cursor-default scroll-mt-20 scroll-mb-4 gap-2 px-2 py-1.5 leading-snug",
                      "focus-visible:outline-2 focus-visible:outline-neutral-900",
                      props.activeStep === index() && "bg-neutral-200",
                    )}
                  >
                    <span class="shrink-0 tabular-nums" aria-hidden="true">
                      {index() + 1}.
                    </span>
                    <span class="min-w-0">{step.text}</span>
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
