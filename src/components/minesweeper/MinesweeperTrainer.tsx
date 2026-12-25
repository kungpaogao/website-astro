import clsx from "clsx";
import {
  batch,
  createEffect,
  createMemo,
  createSignal,
  For,
  Show,
  type Component,
} from "solid-js";
import { generatePuzzle } from "../../lib/minesweeper/generator";
import { LESSONS } from "../../lib/minesweeper/lessons";
import { solve } from "../../lib/minesweeper/solver";
import { explain } from "../../lib/minesweeper/steps";
import {
  PATTERN_IDS,
  type Cell,
  type Mark,
  type PatternId,
  type Position,
  type Puzzle,
  type Solution,
  type Step,
} from "../../lib/minesweeper/types";
import { createAttempt } from "./attempt";
import Board from "./Board";
import {
  FeedbackBar,
  hintLabel,
  primaryButton,
  secondaryButton,
  ToolSwitch,
} from "./Controls";

type PracticeChoice = "mixed" | PatternId;

const EMPTY_SOLUTION: Solution = { mines: [], safe: [], unknown: [] };
const EMPTY_POSITION: Position = { width: 1, height: 1, cells: [0] };

function randomSeed(): number {
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    const buffer = new Uint32Array(1);
    crypto.getRandomValues(buffer);
    return buffer[0];
  }
  return (Math.random() * 0x100000000) >>> 0;
}

function pickMixedPattern(previous: PatternId | undefined): PatternId {
  const choices = PATTERN_IDS.filter((id) => id !== previous);
  return choices[Math.floor(Math.random() * choices.length)];
}

function lessonTitle(id: PatternId): string {
  return LESSONS.find((lesson) => lesson.id === id)?.title ?? id;
}

function solveLessonPosition(position: Position): Solution {
  return solve(position) ?? EMPTY_SOLUTION;
}

function makePuzzle(
  choice: PracticeChoice,
  previousMixed: PatternId | undefined,
): { puzzle: Puzzle; mixedPattern: PatternId | undefined } {
  const pattern = choice === "mixed" ? pickMixedPattern(previousMixed) : choice;
  const puzzle = generatePuzzle(pattern, randomSeed());
  return {
    puzzle,
    mixedPattern: choice === "mixed" ? pattern : previousMixed,
  };
}

const MinesweeperTrainer: Component = () => {
  const initialLesson = LESSONS[0];
  const [lessonIndex, setLessonIndex] = createSignal(0);
  const [learnTool, setLearnTool] = createSignal<Mark>("safe");
  const learnAttempt = createAttempt(
    initialLesson?.position ?? EMPTY_POSITION,
    initialLesson
      ? solveLessonPosition(initialLesson.position)
      : EMPTY_SOLUTION,
  );

  const currentLesson = createMemo(() => LESSONS[lessonIndex()]);
  const isLastLesson = createMemo(() => lessonIndex() >= LESSONS.length - 1);

  const selectLesson = (index: number) => {
    const lesson = LESSONS[index];
    if (!lesson) return;
    setLessonIndex(index);
    learnAttempt.load(lesson.position, solveLessonPosition(lesson.position));
  };

  const [practiceChoice, setPracticeChoice] =
    createSignal<PracticeChoice>("mixed");
  const [practiceTool, setPracticeTool] = createSignal<Mark>("safe");
  let lastMixedPattern: PatternId | undefined;

  const initialPractice = makePuzzle("mixed", lastMixedPattern);
  lastMixedPattern = initialPractice.mixedPattern;

  const [puzzle, setPuzzle] = createSignal<Puzzle>(initialPractice.puzzle);
  const practiceAttempt = createAttempt(
    initialPractice.puzzle.position,
    initialPractice.puzzle.solution,
  );

  const [solvedCount, setSolvedCount] = createSignal(0);
  const [cleanCount, setCleanCount] = createSignal(0);
  const [hoveredStep, setHoveredStep] = createSignal<number | undefined>(
    undefined,
  );

  let countedCurrentPuzzle = false;
  let practiceSection!: HTMLElement;

  createEffect(() => {
    if (practiceAttempt.solved() && !countedCurrentPuzzle) {
      countedCurrentPuzzle = true;
      setSolvedCount((count) => count + 1);
      if (
        practiceAttempt.mistakes() === 0 &&
        practiceAttempt.hintsUsed() === 0
      ) {
        setCleanCount((count) => count + 1);
      }
    }
  });

  const reasoning = createMemo<Step[]>(() => {
    if (!practiceAttempt.solved()) return [];
    return explain(puzzle().position);
  });

  const practiceHighlightedNumbers = createMemo<ReadonlySet<Cell>>(() => {
    const index = hoveredStep();
    if (index !== undefined && practiceAttempt.solved()) {
      const step = reasoning()[index];
      if (step) return new Set(step.numbers);
    }
    return practiceAttempt.highlightedNumbers();
  });

  const practiceHighlightedTargets = createMemo<ReadonlySet<Cell>>(() => {
    const index = hoveredStep();
    if (index !== undefined && practiceAttempt.solved()) {
      const step = reasoning()[index];
      if (step) return new Set([...step.mines, ...step.safe]);
    }
    return practiceAttempt.highlightedTargets();
  });

  const startNewPuzzle = (choice: PracticeChoice = practiceChoice()) => {
    const next = makePuzzle(choice, lastMixedPattern);
    lastMixedPattern = next.mixedPattern;
    countedCurrentPuzzle = false;
    batch(() => {
      setHoveredStep(undefined);
      setPuzzle(next.puzzle);
      practiceAttempt.load(next.puzzle.position, next.puzzle.solution);
    });
  };

  const selectPracticeChoice = (choice: PracticeChoice) => {
    setPracticeChoice(choice);
    startNewPuzzle(choice);
  };

  const practiceThisPattern = () => {
    const lesson = currentLesson();
    if (!lesson) return;
    selectPracticeChoice(lesson.id);
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    practiceSection?.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      block: "start",
    });
  };

  return (
    <div class="flex flex-col gap-8">
      <section aria-labelledby="patterns-heading" class="flex flex-col gap-4">
        <h2
          id="patterns-heading"
          class="font-serif text-2xl leading-tight text-stone-900"
        >
          Patterns
        </h2>

        <div
          role="group"
          aria-label="Choose a pattern"
          class="flex flex-wrap gap-1.5"
        >
          <For each={LESSONS}>
            {(lesson, index) => (
              <button
                type="button"
                aria-pressed={lessonIndex() === index()}
                onClick={() => selectLesson(index())}
                class={clsx(
                  "min-h-10 cursor-pointer border px-3 text-sm font-medium transition-colors motion-reduce:transition-none",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900",
                  lessonIndex() === index()
                    ? "border-stone-900 bg-stone-900 text-white"
                    : "border-stone-300 bg-white text-stone-800 hover:border-stone-800 hover:bg-stone-50",
                )}
              >
                {lesson.title}
              </button>
            )}
          </For>
        </div>

        <Show when={currentLesson()}>
          {(lesson) => (
            <div class="flex flex-col gap-4 border border-stone-200 bg-white/80 p-3 sm:p-4">
              <div class="flex flex-col gap-1.5">
                <h3 class="font-serif text-xl leading-snug text-stone-900">
                  {lesson().title}
                </h3>
                <p class="text-sm font-medium text-stone-900">
                  {lesson().rule}
                </p>
                <p class="text-sm leading-relaxed text-stone-600">
                  {lesson().why}
                </p>
              </div>

              <ToolSwitch
                value={learnTool()}
                onChange={setLearnTool}
                label="Lesson mark tool"
              />

              <Board
                position={learnAttempt.position()}
                marks={learnAttempt.marks()}
                activeTool={learnTool()}
                highlightedNumbers={learnAttempt.highlightedNumbers()}
                highlightedTargets={learnAttempt.highlightedTargets()}
                wrongCell={learnAttempt.wrongCell()}
                solved={learnAttempt.solved()}
                onMark={(cell, kind) => learnAttempt.mark(cell, kind)}
                disabled={learnAttempt.solved()}
                label={`${lesson().title} example board`}
              />

              <FeedbackBar
                message={learnAttempt.message()}
                tone={learnAttempt.messageTone()}
              />

              <div class="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={learnAttempt.solved()}
                  onClick={() => learnAttempt.hint()}
                  class={secondaryButton}
                >
                  {hintLabel(learnAttempt.hintStage())}
                </button>
                <button
                  type="button"
                  onClick={() => learnAttempt.reset()}
                  class={secondaryButton}
                >
                  Start over
                </button>
                <button
                  type="button"
                  disabled={isLastLesson()}
                  onClick={() => selectLesson(lessonIndex() + 1)}
                  class={secondaryButton}
                >
                  Next pattern
                </button>
                <button
                  type="button"
                  onClick={practiceThisPattern}
                  class={primaryButton}
                >
                  Practice this pattern
                </button>
              </div>
            </div>
          )}
        </Show>
      </section>

      <section
        id="practice"
        ref={practiceSection}
        aria-labelledby="practice-heading"
        class="flex scroll-mt-16 flex-col gap-4"
      >
        <h2
          id="practice-heading"
          class="font-serif text-2xl leading-tight text-stone-900"
        >
          Practice
        </h2>

        <div
          role="group"
          aria-label="Choose a practice pattern"
          class="flex flex-wrap gap-1.5"
        >
          <button
            type="button"
            aria-pressed={practiceChoice() === "mixed"}
            onClick={() => selectPracticeChoice("mixed")}
            class={clsx(
              "min-h-10 cursor-pointer border px-3 text-sm font-medium transition-colors motion-reduce:transition-none",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900",
              practiceChoice() === "mixed"
                ? "border-stone-900 bg-stone-900 text-white"
                : "border-stone-300 bg-white text-stone-800 hover:border-stone-800 hover:bg-stone-50",
            )}
          >
            Mixed
          </button>
          <For each={LESSONS}>
            {(lesson) => (
              <button
                type="button"
                aria-pressed={practiceChoice() === lesson.id}
                onClick={() => selectPracticeChoice(lesson.id)}
                class={clsx(
                  "min-h-10 cursor-pointer border px-3 text-sm font-medium transition-colors motion-reduce:transition-none",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900",
                  practiceChoice() === lesson.id
                    ? "border-stone-900 bg-stone-900 text-white"
                    : "border-stone-300 bg-white text-stone-800 hover:border-stone-800 hover:bg-stone-50",
                )}
              >
                {lesson.title}
              </button>
            )}
          </For>
        </div>

        <div class="flex flex-col gap-4 border border-stone-200 bg-white/80 p-3 sm:p-4">
          <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p class="text-sm font-medium text-stone-900 tabular-nums">
              {practiceAttempt.foundCount()} of {practiceAttempt.totalCount()}{" "}
              found
            </p>
            <p class="text-xs text-stone-500 tabular-nums">
              Solved {solvedCount()}, {cleanCount()} without a mistake or hint
            </p>
          </div>

          <ToolSwitch
            value={practiceTool()}
            onChange={setPracticeTool}
            label="Practice mark tool"
          />

          <Board
            position={practiceAttempt.position()}
            marks={practiceAttempt.marks()}
            activeTool={practiceTool()}
            highlightedNumbers={practiceHighlightedNumbers()}
            highlightedTargets={practiceHighlightedTargets()}
            wrongCell={practiceAttempt.wrongCell()}
            solved={practiceAttempt.solved()}
            onMark={(cell, kind) => practiceAttempt.mark(cell, kind)}
            disabled={practiceAttempt.solved()}
            label="Practice board"
          />

          <FeedbackBar
            message={practiceAttempt.message()}
            tone={practiceAttempt.messageTone()}
          />

          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={practiceAttempt.solved()}
              onClick={() => practiceAttempt.hint()}
              class={secondaryButton}
            >
              {hintLabel(practiceAttempt.hintStage())}
            </button>
            <button
              type="button"
              onClick={() => {
                setHoveredStep(undefined);
                practiceAttempt.reset();
              }}
              class={secondaryButton}
            >
              Start over
            </button>
            <button
              type="button"
              onClick={() => startNewPuzzle()}
              class={practiceAttempt.solved() ? primaryButton : secondaryButton}
            >
              New puzzle
            </button>
          </div>

          <Show when={practiceAttempt.solved()}>
            <div class="flex flex-col gap-2 border-t border-stone-200 pt-3">
              <Show when={practiceChoice() === "mixed"}>
                <p class="text-sm font-medium text-stone-900">
                  Pattern: {lessonTitle(puzzle().pattern)}
                </p>
              </Show>
              <Show when={reasoning().length > 0}>
                <p class="text-xs font-medium tracking-wider text-stone-500 uppercase">
                  Reasoning
                </p>
                <ol
                  class="flex list-decimal flex-col gap-1 pl-5 text-sm text-stone-700"
                  onMouseLeave={() => setHoveredStep(undefined)}
                >
                  <For each={reasoning()}>
                    {(step, index) => (
                      <li
                        tabIndex={0}
                        onMouseEnter={() => setHoveredStep(index())}
                        onFocus={() => setHoveredStep(index())}
                        onBlur={() => setHoveredStep(undefined)}
                        class={clsx(
                          "cursor-default px-2 py-1.5 leading-snug transition-colors motion-reduce:transition-none",
                          "hover:bg-stone-100 focus-visible:bg-stone-100 focus-visible:outline-2 focus-visible:outline-stone-900",
                          hoveredStep() === index() && "bg-stone-100",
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
    </div>
  );
};

export default MinesweeperTrainer;
