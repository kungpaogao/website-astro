import {
  batch,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  Show,
  type Component,
} from "solid-js";
import { generatePuzzle } from "../../lib/minesweeper/generator";
import { LESSONS } from "../../lib/minesweeper/lessons";
import {
  decodePuzzleId,
  encodePuzzleId,
} from "../../lib/minesweeper/puzzle-id";
import { solve } from "../../lib/minesweeper/solver";
import { explain, stepsForCell } from "../../lib/minesweeper/steps";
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

function puzzleFromSearch(): {
  puzzle: Puzzle;
  mixedPattern: PatternId | undefined;
} {
  if (typeof window !== "undefined") {
    const raw = new URLSearchParams(window.location.search).get("p");
    const decoded = raw ? decodePuzzleId(raw) : undefined;
    if (decoded) {
      return {
        puzzle: generatePuzzle(decoded.pattern, decoded.seed),
        mixedPattern: decoded.pattern,
      };
    }
  }
  return makePuzzle("mixed", undefined);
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

function urlWithPuzzle(puzzle: Puzzle, hash: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set("p", encodePuzzleId(puzzle.pattern, puzzle.seed));
  url.hash = hash;
  return `${url.pathname}${url.search}${url.hash}`;
}

function currentUrl(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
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

  const initialPractice = puzzleFromSearch();
  lastMixedPattern = initialPractice.mixedPattern;

  const [puzzle, setPuzzle] = createSignal<Puzzle>(initialPractice.puzzle);
  const practiceAttempt = createAttempt(
    initialPractice.puzzle.position,
    initialPractice.puzzle.solution,
  );

  const [hoveredStep, setHoveredStep] = createSignal<number | undefined>(
    undefined,
  );
  const [selectedStep, setSelectedStep] = createSignal<number | undefined>(
    undefined,
  );
  const activeStep = createMemo(() => hoveredStep() ?? selectedStep());

  let practiceSection: HTMLElement | undefined;
  let practiceHeading: HTMLHeadingElement | undefined;
  let reasoningList: HTMLOListElement | undefined;
  let patternsSection: HTMLElement | undefined;
  let lessonHeading: HTMLHeadingElement | undefined;
  let lastCardId: PatternId | undefined = startId;
  const cardEls = new Map<PatternId, HTMLAnchorElement>();

  const reasoning = createMemo<Step[]>(() => {
    if (!practiceAttempt.solved()) return [];
    return explain(puzzle().position);
  });

  const practiceHighlightedNumbers = createMemo<ReadonlySet<Cell>>(() => {
    const index = activeStep();
    if (index !== undefined && practiceAttempt.solved()) {
      const step = reasoning()[index];
      if (step) return new Set(step.numbers);
    }
    return practiceAttempt.highlightedNumbers();
  });

  const practiceHighlightedTargets = createMemo<ReadonlySet<Cell>>(() => {
    const index = activeStep();
    if (index !== undefined && practiceAttempt.solved()) {
      const step = reasoning()[index];
      if (step) return new Set([...step.mines, ...step.safe]);
    }
    return practiceAttempt.highlightedTargets();
  });

  const clearStepHighlight = () => {
    setHoveredStep(undefined);
    setSelectedStep(undefined);
  };

  const stepsAt = (cell: Cell) =>
    stepsForCell(puzzle().position, reasoning(), cell);

  /** Clicking a number again moves to the next step that reads it. */
  const inspectCell = (cell: Cell) => {
    const steps = stepsAt(cell);
    const current = steps.indexOf(selectedStep() ?? -1);
    const next = steps[(current + 1) % steps.length];
    batch(() => {
      setHoveredStep(undefined);
      setSelectedStep(next);
    });
    if (next === undefined) return;
    reasoningList?.children[next]?.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "nearest",
    });
  };

  /** Callers must update the address bar afterwards. */
  const loadNewPuzzle = (choice: PracticeChoice) => {
    const next = makePuzzle(choice, lastMixedPattern);
    lastMixedPattern = next.mixedPattern;
    batch(() => {
      setPracticeChoice(choice);
      clearStepHighlight();
      setPuzzle(next.puzzle);
      practiceAttempt.load(next.puzzle.position, next.puzzle.solution);
    });
  };

  /** The board on screen is the source of truth; the address bar mirrors it. */
  const syncUrl = () => {
    const next = urlWithPuzzle(puzzle(), window.location.hash);
    if (next !== currentUrl()) {
      history.replaceState(null, "", next);
    }
  };

  const startNewPuzzle = (choice: PracticeChoice) => {
    loadNewPuzzle(choice);
    syncUrl();
  };

  const scrollIfNeeded = (section: HTMLElement | undefined) => {
    if (!section) return;
    const top = section.getBoundingClientRect().top;
    if (top >= 0 && top < window.innerHeight / 2) return;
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

  const showLesson = (id: PatternId) => {
    const lesson = lessonById(id);
    if (!lesson) return;
    lastCardId = lesson.id;
    batch(() => {
      setOpenId(lesson.id);
      learnAttempt.load(lesson.position, solveLessonPosition(lesson.position));
    });
    queueMicrotask(focusLesson);
  };

  const showGallery = (focus: boolean) => {
    setOpenId(undefined);
    if (focus) queueMicrotask(focusGalleryCard);
  };

  onMount(() => {
    syncUrl();
    if (startId) {
      requestAnimationFrame(() => {
        patternsSection?.scrollIntoView({ behavior: "auto", block: "start" });
      });
    }
    // Both events, because replacing the URL during popstate makes Chrome skip
    // the hashchange that would follow.
    const onNavigate = () => {
      const id = patternIdFromHash(window.location.hash);
      if (id !== openId()) {
        if (id) showLesson(id);
        else showGallery(true);
      }
      syncUrl();
    };
    window.addEventListener("hashchange", onNavigate);
    window.addEventListener("popstate", onNavigate);
    onCleanup(() => {
      window.removeEventListener("hashchange", onNavigate);
      window.removeEventListener("popstate", onNavigate);
    });
  });

  /** Drops the hash without the jump to the top that `#` would cause. */
  const goToGallery = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    history.pushState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`,
    );
    showGallery(true);
  };

  const practiceThisPattern = () => {
    const lesson = currentLesson();
    if (!lesson) return;
    loadNewPuzzle(lesson.id);
    // A new entry, so that Back returns to the lesson.
    history.pushState(null, "", urlWithPuzzle(puzzle(), ""));
    showGallery(false);
    practiceHeading?.focus({ preventScroll: true });
    practiceSection?.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });
  };

  return (
    <div class="flex flex-col gap-8">
      <PracticePanel
        sectionRef={(el) => {
          practiceSection = el;
        }}
        headingRef={(el) => {
          practiceHeading = el;
        }}
        choice={practiceChoice()}
        onChoice={startNewPuzzle}
        tool={practiceTool()}
        onTool={setPracticeTool}
        puzzle={puzzle()}
        attempt={practiceAttempt}
        reasoning={reasoning()}
        activeStep={activeStep()}
        onHoverStep={setHoveredStep}
        onSelectStep={setSelectedStep}
        reasoningRef={(el) => {
          reasoningList = el;
        }}
        isInspectable={(cell) => stepsAt(cell).length > 0}
        onInspect={inspectCell}
        highlightedNumbers={practiceHighlightedNumbers()}
        highlightedTargets={practiceHighlightedTargets()}
        onNewPuzzle={() => startNewPuzzle(practiceChoice())}
        onReset={() => {
          clearStepHighlight();
          practiceAttempt.reset();
        }}
      />

      <section
        ref={(el) => {
          patternsSection = el;
        }}
        aria-labelledby="patterns-heading"
        class="flex scroll-mt-16 flex-col gap-4"
      >
        <h2
          id="patterns-heading"
          class="font-serif text-2xl leading-tight text-neutral-900"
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
    </div>
  );
};

export default MinesweeperTrainer;
