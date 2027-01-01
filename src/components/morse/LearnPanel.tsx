import clsx from "clsx";
import {
  batch,
  createSignal,
  For,
  Match,
  onCleanup,
  onMount,
  Show,
  Switch,
  type Component,
} from "solid-js";
import { describeCode, type MorseCard } from "../../lib/morse";
import {
  LESSON_CARDS,
  newProgress,
  PASS,
  pickCard,
  recordAnswer,
  rightCount,
  WINDOW,
  type Progress,
} from "../../lib/morse-lessons";
import { createPlayer } from "./player";
import { CodeMarks, focusRing, primaryButton, secondaryButton } from "./ui";

/**
 * `idle` waits for a tap, because browsers refuse sound before one. `missed`
 * waits for the right key, so that the sound and the key meet once more.
 */
type Phase = "idle" | "intro" | "listen" | "right" | "missed";

const NEXT_DELAY_MS = 900;

const LearnPanel: Component<{
  progress: Progress;
  onProgress: (progress: Progress) => void;
}> = (props) => {
  const [phase, setPhase] = createSignal<Phase>("idle");
  const [card, setCard] = createSignal<MorseCard>(LESSON_CARDS[0]);
  const [pressed, setPressed] = createSignal("");
  const player = createPlayer();

  let panel: HTMLDivElement | undefined;
  let timer: number | undefined;

  const keys = () => LESSON_CARDS.slice(0, props.progress.introduced);
  const started = () => props.progress.introduced > 0;
  const upcoming = () => LESSON_CARDS[props.progress.unlocked];
  const answered = () => phase() === "right" || phase() === "missed";

  const play = () => player.play(card().code);

  const present = (next: MorseCard, nextPhase: Phase) => {
    batch(() => {
      setCard(next);
      setPressed("");
      setPhase(nextPhase);
    });
    play();
  };

  const advance = () => {
    const { introduced, unlocked } = props.progress;
    if (introduced < unlocked) present(LESSON_CARDS[introduced], "intro");
    else present(pickCard(props.progress), "listen");
  };

  /** Moves on from a button that is about to disappear. */
  const proceed = () => {
    if (phase() === "intro") {
      props.onProgress({
        ...props.progress,
        introduced: props.progress.introduced + 1,
      });
    }
    advance();
    panel?.focus({ preventScroll: true });
  };

  const answer = (symbol: string) => {
    if (phase() !== "listen" && phase() !== "missed") return;
    if (!keys().some((key) => key.symbol === symbol)) return;

    const right = symbol === card().symbol;
    if (phase() === "listen") {
      props.onProgress(
        recordAnswer(props.progress, { symbol: card().symbol, right }),
      );
    }
    batch(() => {
      setPressed(symbol);
      setPhase(right ? "right" : "missed");
    });
    if (right) timer = window.setTimeout(advance, NEXT_DELAY_MS);
    else play();
  };

  const reset = () => {
    if (!window.confirm("Forget your progress and start from K and M?")) return;
    props.onProgress(newProgress());
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
    const onControl = (event.target as Element).closest("button, a") !== null;

    if (event.key === " " && !onControl && phase() !== "idle") {
      play();
    } else if (
      event.key === "Enter" &&
      !onControl &&
      (phase() === "idle" || phase() === "intro")
    ) {
      proceed();
    } else if (event.key.length === 1 && event.key !== " ") {
      answer(event.key.toUpperCase());
      return;
    } else {
      return;
    }
    event.preventDefault();
  };

  onMount(() => window.addEventListener("keydown", onKeyDown));
  onCleanup(() => {
    window.removeEventListener("keydown", onKeyDown);
    window.clearTimeout(timer);
    player.close();
  });

  const announcement = () => {
    const { symbol, code } = card();
    if (phase() === "intro") return `New: ${symbol}, ${describeCode(code)}`;
    if (phase() === "right") return `Correct, ${symbol}`;
    if (phase() === "missed") return `That was ${symbol}. Press ${symbol}.`;
    return "";
  };

  const PlayButton: Component = () => (
    <button
      type="button"
      class={clsx(secondaryButton, "min-w-28")}
      onClick={play}
    >
      Play again
    </button>
  );

  return (
    <div
      ref={panel}
      tabIndex={-1}
      class="flex touch-manipulation flex-col gap-4 outline-none"
    >
      <Show when={started()}>
        <div class="flex justify-between gap-4 text-sm text-black/60 tabular-nums">
          <p>
            {props.progress.introduced} of {LESSON_CARDS.length} characters
          </p>
          <p>
            {rightCount(props.progress)} of last {WINDOW} right
          </p>
        </div>
      </Show>

      <div class="flex h-56 flex-col items-center justify-center gap-4 border border-black/10 bg-white p-4 text-center text-neutral-900">
        <Switch>
          <Match when={phase() === "idle"}>
            <p class="max-w-xs text-base">
              {started()
                ? "Turn your sound on, then tap the character you hear."
                : "Learn by sound. You start with two letters, and get one more each time you know them."}
            </p>
            <button
              type="button"
              class={clsx(primaryButton, "min-w-32")}
              onClick={proceed}
            >
              {started() ? "Continue" : "Start with sound on"}
            </button>
          </Match>
          <Match when={phase() === "intro"}>
            <p class="text-sm text-black/60">New character</p>
            <p class="text-6xl leading-none font-medium">{card().symbol}</p>
            <CodeMarks code={card().code} />
            <div class="flex gap-3">
              <PlayButton />
              <button
                type="button"
                class={clsx(primaryButton, "min-w-28")}
                onClick={proceed}
              >
                Next
              </button>
            </div>
          </Match>
          <Match when={true}>
            <div
              class={clsx(
                "flex h-24 flex-col items-center justify-center gap-4",
                phase() === "right" && "text-green-800",
              )}
            >
              <Show
                when={answered()}
                fallback={<p class="text-lg">Which one is it?</p>}
              >
                <p class="text-5xl leading-none font-medium">{card().symbol}</p>
                <CodeMarks code={card().code} />
              </Show>
            </div>
            <PlayButton />
          </Match>
        </Switch>
      </div>

      <p class="sr-only" aria-live="polite">
        {announcement()}
      </p>

      <Show when={phase() !== "idle" && phase() !== "intro"}>
        <div
          role="group"
          aria-label="Your answer"
          class="grid gap-2"
          style={{
            "grid-template-columns": `repeat(${Math.min(keys().length, 6)}, minmax(0, 1fr))`,
          }}
        >
          <For each={keys()}>
            {(key) => {
              const isTarget = () => answered() && key.symbol === card().symbol;
              const isWrong = () =>
                phase() === "missed" && key.symbol === pressed();
              return (
                <button
                  type="button"
                  // A clicked key must not take Space away from the replay.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => answer(key.symbol)}
                  class={clsx(
                    "h-12 cursor-pointer border text-xl font-medium select-none",
                    focusRing,
                    isTarget() && phase() === "right"
                      ? "border-green-800 bg-green-800 text-white"
                      : isTarget()
                        ? "border-neutral-900 bg-neutral-900 text-white"
                        : isWrong()
                          ? "border-red-800 bg-white text-red-800"
                          : "border-black/20 bg-white text-neutral-900",
                  )}
                >
                  {key.symbol}
                </button>
              );
            }}
          </For>
        </div>
        <p class="min-h-10 text-sm text-black/60">
          {phase() === "missed"
            ? `That was ${card().symbol}. Tap ${card().symbol} to go on.`
            : upcoming()
              ? `Get ${PASS} of the last ${WINDOW} right to unlock ${upcoming().symbol}.`
              : "You have every letter and number."}
        </p>
        <p class="hidden text-sm text-black/60 pointer-fine:block">
          You can also type the character. Space plays it again.
        </p>
      </Show>

      <Show when={phase() === "idle" && started()}>
        <button
          type="button"
          onClick={reset}
          class={clsx(
            "min-h-11 cursor-pointer self-center px-3 text-sm text-black/60 hover:text-neutral-900",
            focusRing,
          )}
        >
          Reset progress
        </button>
      </Show>
    </div>
  );
};

export default LearnPanel;
