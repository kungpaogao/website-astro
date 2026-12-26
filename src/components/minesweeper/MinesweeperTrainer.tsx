import {
  batch,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  Show,
  type Component,
} from "solid-js";
import { generatePuzzle } from "../../lib/minesweeper/generator";
import { LESSONS } from "../../lib/minesweeper/lessons";
import { solve } from "../../lib/minesweeper/solver";
import { explain } from "../../lib/minesweeper/steps";
import {
  type Cell,
  type Mark,
  type PatternId,
  type Position,
  type Puzzle,
  type Solution,
  type Step,
} from "../../lib/minesweeper/types";
import { createAttempt } from "./attempt";
import LessonPanel from "./LessonPanel";
import PatternGallery from "./PatternGallery";
import PracticePanel, { type PracticeChoice } from "./PracticePanel";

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
  const ids = LESSONS.map((lesson) => lesson.id);
  const choices = ids.filter((id) => id !== previous);
  const pool = choices.length > 0 ? choices : ids;
  return pool[Math.floor(Math.random() * pool.length)];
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

function lessonById(id: string | undefined) {
  if (!id) return undefined;
  return LESSONS.find((lesson) => lesson.id === id);
}

function patternIdFromHash(hash: string): PatternId | undefined {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!raw) return undefined;
  return lessonById(raw)?.id;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const MinesweeperTrainer: Component = () => {
  const startId =
    typeof window === "undefined"
      ? undefined
      : patternIdFromHash(window.location.hash);
  const startLesson = lessonById(startId) ?? LESSONS[0];

  const [openId, setOpenId] = createSignal<PatternId | undefined>(startId);
  const [learnTool, setLearnTool] = createSignal<Mark>("safe");
  const learnAttempt = createAttempt(
    startLesson?.position ?? EMPTY_POSITION,
    startLesson ? solveLessonPosition(startLesson.position) : EMPTY_SOLUTION,
  );

  const currentLesson = createMemo(() => lessonById(openId()));
  const nextLessonId = createMemo(() => {
    const id = openId();
    if (!id) return undefined;
    const index = LESSONS.findIndex((lesson) => lesson.id === id);
    return index >= 0 ? LESSONS[index + 1]?.id : undefined;
  });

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
  let practiceSection: HTMLElement | undefined;
  let patternsSection: HTMLElement | undefined;
  let lessonHeading: HTMLHeadingElement | undefined;
  let lastCardId: PatternId | undefined = startId;
  const cardEls = new Map<PatternId, HTMLAnchorElement>();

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

  const scrollIfNeeded = (section: HTMLElement | undefined) => {
    if (!section) return;
    const top = section.getBoundingClientRect().top;
    if (top >= 0 && top < window.innerHeight) return;
    section.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });
  };

  const focusLesson = () => {
    lessonHeading?.focus({ preventScroll: true });
    scrollIfNeeded(patternsSection);
  };

  const focusGalleryCard = () => {
    const id = lastCardId;
    if (!id) return;
    cardEls.get(id)?.focus({ preventScroll: true });
    scrollIfNeeded(patternsSection);
  };

  const showLesson = (id: PatternId, focus: boolean) => {
    const lesson = lessonById(id);
    if (!lesson) return;
    lastCardId = lesson.id;
    batch(() => {
      setOpenId(lesson.id);
      learnAttempt.load(lesson.position, solveLessonPosition(lesson.position));
    });
    if (focus) queueMicrotask(focusLesson);
  };

  const showGallery = (focus: boolean) => {
    setOpenId(undefined);
    if (focus) queueMicrotask(focusGalleryCard);
  };

  const applyHash = (hash: string, focus: boolean) => {
    const id = patternIdFromHash(hash);
    if (id) showLesson(id, focus);
    else showGallery(focus);
  };

  onMount(() => {
    const onHashChange = () => applyHash(window.location.hash, true);
    window.addEventListener("hashchange", onHashChange);
    onCleanup(() => window.removeEventListener("hashchange", onHashChange));
  });

  /** Drops the hash without the jump to the top that `#` would cause. */
  const goToGallery = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    history.pushState(null, "", window.location.pathname);
    showGallery(true);
  };

  const practiceThisPattern = () => {
    const lesson = currentLesson();
    if (!lesson) return;
    selectPracticeChoice(lesson.id);
    practiceSection?.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });
  };

  return (
    <div class="flex flex-col gap-8">
      <section
        ref={(el) => {
          patternsSection = el;
        }}
        aria-labelledby="patterns-heading"
        class="flex scroll-mt-16 flex-col gap-4"
      >
        <h2
          id="patterns-heading"
          class="font-serif text-2xl leading-tight text-stone-900"
        >
          Patterns
        </h2>

        <Show
          when={currentLesson()}
          fallback={
            <PatternGallery
              cardRef={(id, el) => {
                cardEls.set(id, el);
              }}
            />
          }
        >
          {(lesson) => (
            <LessonPanel
              lesson={lesson()}
              nextId={nextLessonId()}
              attempt={learnAttempt}
              tool={learnTool()}
              onTool={setLearnTool}
              headingRef={(el) => {
                lessonHeading = el;
              }}
              onBack={goToGallery}
              onPractice={practiceThisPattern}
            />
          )}
        </Show>
      </section>

      <PracticePanel
        sectionRef={(el) => {
          practiceSection = el;
        }}
        choice={practiceChoice()}
        onChoice={selectPracticeChoice}
        tool={practiceTool()}
        onTool={setPracticeTool}
        puzzle={puzzle()}
        attempt={practiceAttempt}
        solvedCount={solvedCount()}
        cleanCount={cleanCount()}
        reasoning={reasoning()}
        hoveredStep={hoveredStep()}
        onHoverStep={setHoveredStep}
        highlightedNumbers={practiceHighlightedNumbers()}
        highlightedTargets={practiceHighlightedTargets()}
        onNewPuzzle={() => startNewPuzzle()}
        onReset={() => {
          setHoveredStep(undefined);
          practiceAttempt.reset();
        }}
      />
    </div>
  );
};

export default MinesweeperTrainer;
