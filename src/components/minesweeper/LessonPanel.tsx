import clsx from "clsx";
import { Show, type Component } from "solid-js";
import type { Lesson, Mark, PatternId } from "../../lib/minesweeper/types";
import type { Attempt } from "./attempt";
import Board from "./Board";
import {
  FeedbackBar,
  hintLabel,
  primaryButton,
  secondaryButton,
  ToolSwitch,
} from "./Controls";

const LessonPanel: Component<{
  lesson: Lesson;
  nextId: PatternId | undefined;
  attempt: Attempt;
  tool: Mark;
  onTool: (tool: Mark) => void;
  headingRef: (el: HTMLHeadingElement) => void;
  onBack: (event: MouseEvent) => void;
  onPractice: () => void;
}> = (props) => (
  <div class="flex flex-col gap-4 border border-stone-200 bg-white/80 p-3 sm:p-4">
    <a
      href={window.location.pathname}
      onClick={props.onBack}
      class="self-start text-sm text-stone-700 underline decoration-stone-300 underline-offset-2 hover:text-stone-900 hover:decoration-stone-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
    >
      All patterns
    </a>

    <div class="flex flex-col gap-1.5">
      <h3
        ref={props.headingRef}
        tabIndex={-1}
        class="font-serif text-xl leading-snug text-stone-900 outline-none"
      >
        {props.lesson.title}
      </h3>
      <p class="text-sm font-medium text-stone-900">{props.lesson.rule}</p>
      <p class="text-sm leading-relaxed text-stone-600">{props.lesson.why}</p>
    </div>

    <ToolSwitch
      value={props.tool}
      onChange={props.onTool}
      label="Lesson mark tool"
    />

    <Board
      position={props.attempt.position()}
      marks={props.attempt.marks()}
      activeTool={props.tool}
      highlightedNumbers={props.attempt.highlightedNumbers()}
      highlightedTargets={props.attempt.highlightedTargets()}
      wrongCell={props.attempt.wrongCell()}
      solved={props.attempt.solved()}
      onMark={(cell, kind) => props.attempt.mark(cell, kind)}
      onChord={(cell) => props.attempt.chord(cell)}
      disabled={props.attempt.solved()}
      label={`${props.lesson.title} example board`}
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
      <button
        type="button"
        onClick={() => props.attempt.reset()}
        class={secondaryButton}
      >
        Start over
      </button>
      <Show when={props.nextId}>
        {(nextId) => (
          <a
            href={`#${nextId()}`}
            class={clsx(secondaryButton, "inline-flex items-center")}
          >
            Next pattern
          </a>
        )}
      </Show>
      <button type="button" onClick={props.onPractice} class={primaryButton}>
        Practice this pattern
      </button>
    </div>
  </div>
);

export default LessonPanel;
