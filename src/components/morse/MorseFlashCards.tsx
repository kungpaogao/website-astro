import clsx from "clsx";
import {
  batch,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
  type Component,
} from "solid-js";
import {
  DECKS,
  describeCode,
  gradeFirst,
  shuffle,
  toneTimings,
  type DeckId,
} from "../../lib/morse";
import { createPlayer } from "./player";

type Front = "symbol" | "code";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900";

const button = clsx(
  "min-h-11 cursor-pointer border px-2 text-sm font-medium transition-colors motion-reduce:transition-none disabled:cursor-default",
  focusRing,
);

const secondaryButton = clsx(
  button,
  "border-black/20 bg-white text-neutral-900 enabled:hover:border-neutral-900 disabled:border-black/10 disabled:bg-transparent disabled:text-black/40",
);

const primaryButton = clsx(
  button,
  "border-neutral-900 bg-neutral-900 text-white enabled:hover:bg-neutral-700 disabled:border-black/10 disabled:bg-black/10 disabled:text-black/40",
);

const select = clsx(
  "min-h-11 w-full border border-black/20 bg-white px-2 text-base text-neutral-900 transition-colors hover:border-neutral-900 motion-reduce:transition-none sm:text-sm",
  focusRing,
);

const CodeMarks: Component<{ code: string }> = (props) => {
  const tones = () => toneTimings(props.code);
  const width = () => tones().reduce((sum, t) => sum + t.duration + 1, -1);

  return (
    <svg
      viewBox={`0 0 ${width()} 1`}
      fill="currentColor"
      aria-hidden="true"
      class="h-3 w-auto sm:h-5"
    >
      <For each={tones()}>
        {(tone) => (
          <rect
            x={tone.start}
            width={tone.duration}
            height="1"
            rx={tone.duration === 1 ? 0.5 : 0}
          />
        )}
      </For>
    </svg>
  );
};

const MorseFlashCards: Component = () => {
  const [deck, setDeck] = createSignal<DeckId>("letters");
  const [front, setFront] = createSignal<Front>("symbol");
  const [queue, setQueue] = createSignal(shuffle(DECKS.letters));
  const [revealed, setRevealed] = createSignal(false);
  const player = createPlayer();

  let cardButton: HTMLButtonElement | undefined;
  let restartButton: HTMLButtonElement | undefined;

  const total = () => DECKS[deck()].length;
  const card = () => queue()[0];
  const codeVisible = () =>
    card() !== undefined && (front() === "code" || revealed());

  const start = (id: DeckId) => {
    player.stop();
    batch(() => {
      setDeck(id);
      setQueue(shuffle(DECKS[id]));
      setRevealed(false);
    });
  };

  const changeFront = (next: Front) => {
    player.stop();
    batch(() => {
      setFront(next);
      setRevealed(false);
    });
  };

  const grade = (knewIt: boolean) => {
    if (!revealed()) return;
    player.stop();
    batch(() => {
      setQueue(gradeFirst(queue(), knewIt));
      setRevealed(false);
    });
    // The button just pressed is now disabled, which would drop the focus.
    (card() ? cardButton : restartButton)?.focus({ preventScroll: true });
  };

  const play = () => {
    const current = card();
    if (current && codeVisible()) player.play(current.code);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
    const target = event.target as Element;
    if (target.closest("select, input, textarea")) return;

    if (event.key === "ArrowLeft" && revealed()) grade(false);
    else if (event.key === "ArrowRight" && revealed()) grade(true);
    else if (event.key.toLowerCase() === "p") play();
    else if (event.key === " " && card() && !target.closest("button, a"))
      setRevealed(true);
    else return;
    event.preventDefault();
  };

  onMount(() => window.addEventListener("keydown", onKeyDown));
  onCleanup(() => {
    window.removeEventListener("keydown", onKeyDown);
    player.close();
  });

  return (
    <div class="flex flex-col gap-4">
      <div class="grid grid-cols-2 gap-3">
        <label class="flex flex-col gap-1">
          <span class="text-sm font-medium text-neutral-900">Cards</span>
          <select
            class={select}
            value={deck()}
            onChange={(event) => start(event.currentTarget.value as DeckId)}
          >
            <option value="letters">Letters</option>
            <option value="numbers">Numbers</option>
            <option value="all">Both</option>
          </select>
        </label>
        <label class="flex flex-col gap-1">
          <span class="text-sm font-medium text-neutral-900">Show first</span>
          <select
            class={select}
            value={front()}
            onChange={(event) =>
              changeFront(event.currentTarget.value as Front)
            }
          >
            <option value="symbol">Character</option>
            <option value="code">Morse code</option>
          </select>
        </label>
      </div>

      <p class="text-sm text-black/60 tabular-nums">
        {total() - queue().length} of {total()} learned
      </p>

      <Show
        when={card()}
        fallback={
          <div class="flex h-72 flex-col items-center justify-center gap-4 border border-black/10 bg-white p-4 text-center sm:h-80">
            <p class="text-xl font-medium text-neutral-900">
              You got all {total()} cards.
            </p>
            <button
              ref={restartButton}
              type="button"
              class={clsx(primaryButton, "min-w-32")}
              onClick={() => {
                start(deck());
                cardButton?.focus({ preventScroll: true });
              }}
            >
              Start again
            </button>
          </div>
        }
      >
        {(current) => {
          const symbol = () => (
            <span class="text-7xl leading-none font-medium sm:text-8xl">
              {current().symbol}
            </span>
          );
          const code = () => <CodeMarks code={current().code} />;
          const spoken = (side: Front) =>
            side === "symbol" ? current().symbol : describeCode(current().code);
          const back = (): Front => (front() === "symbol" ? "code" : "symbol");

          return (
            <>
              <button
                ref={cardButton}
                type="button"
                aria-label={
                  revealed()
                    ? `${spoken(front())}: ${spoken(back())}`
                    : `${spoken(front())}. Show answer`
                }
                onClick={() => setRevealed(true)}
                class={clsx(
                  "grid h-72 w-full grid-rows-2 border border-black/10 bg-white text-neutral-900 transition-colors motion-reduce:transition-none sm:h-80",
                  focusRing,
                  revealed()
                    ? "cursor-default"
                    : "cursor-pointer hover:border-neutral-900",
                )}
              >
                <span class="flex items-center justify-center">
                  {front() === "symbol" ? symbol() : code()}
                </span>
                <span class="mx-4 flex items-center justify-center border-t border-black/10">
                  <Show
                    when={revealed()}
                    fallback={
                      <span class="text-sm text-black/60">Show answer</span>
                    }
                  >
                    {front() === "symbol" ? code() : symbol()}
                  </Show>
                </span>
              </button>
              <p class="sr-only" aria-live="polite">
                {revealed() ? spoken(back()) : ""}
              </p>

              <div class="grid grid-cols-3 gap-3">
                <button
                  type="button"
                  class={secondaryButton}
                  disabled={!codeVisible()}
                  onClick={play}
                >
                  Play
                </button>
                <button
                  type="button"
                  class={secondaryButton}
                  disabled={!revealed()}
                  onClick={() => grade(false)}
                >
                  Missed it
                </button>
                <button
                  type="button"
                  class={primaryButton}
                  disabled={!revealed()}
                  onClick={() => grade(true)}
                >
                  Got it
                </button>
              </div>

              <p class="hidden text-sm text-black/60 pointer-fine:block">
                Keys: Space shows the answer, ← missed it, → got it, P plays the
                sound.
              </p>
            </>
          );
        }}
      </Show>
    </div>
  );
};

export default MorseFlashCards;
