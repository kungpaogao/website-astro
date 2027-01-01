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
  const [front, setFront] = createSignal<Front>("code");
  const [queue, setQueue] = createSignal(shuffle(DECKS.letters));
  const [revealed, setRevealed] = createSignal(false);
  const [typed, setTyped] = createSignal("");
  const player = createPlayer();

  let cardElement: HTMLDivElement | undefined;
  let answerInput: HTMLInputElement | undefined;
  let revealButton: HTMLButtonElement | undefined;
  let restartButton: HTMLButtonElement | undefined;

  const total = () => DECKS[deck()].length;
  const card = () => queue()[0];
  const codeVisible = () =>
    card() !== undefined && (front() === "code" || revealed());
  const correct = () => typed() === card()?.symbol;
  /** Without a typed answer to check, the character side assumes you knew it. */
  const suggestsGotIt = () => front() === "symbol" || correct();

  const hideAnswer = () => {
    setRevealed(false);
    setTyped("");
  };

  const start = (id: DeckId) => {
    player.stop();
    batch(() => {
      setDeck(id);
      setQueue(shuffle(DECKS[id]));
      hideAnswer();
    });
  };

  const changeFront = (next: Front) => {
    player.stop();
    batch(() => {
      setFront(next);
      hideAnswer();
    });
  };

  const focusCard = () => {
    const target = front() === "code" ? answerInput : revealButton;
    target?.focus({ preventScroll: true });
  };

  const reveal = () => {
    const hadFocus = document.activeElement === revealButton;
    setRevealed(true);
    // The button is gone now, which would drop the focus.
    if (hadFocus) cardElement?.focus({ preventScroll: true });
  };

  const answer = (text: string) => {
    const symbol = text.slice(-1).toUpperCase();
    if (revealed() || !DECKS[deck()].some((item) => item.symbol === symbol))
      return;
    batch(() => {
      setTyped(symbol);
      setRevealed(true);
    });
  };

  const grade = (knewIt: boolean) => {
    if (!revealed()) return;
    player.stop();
    batch(() => {
      setQueue(gradeFirst(queue(), knewIt));
      hideAnswer();
    });
    if (card()) focusCard();
    else restartButton?.focus({ preventScroll: true });
  };

  const play = () => {
    const current = card();
    if (current && codeVisible()) player.play(current.code);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
    const target = event.target as Element;
    if (!card() || target.closest("select")) return;
    const onControl = target.closest("button, a") !== null;

    if (event.key === "ArrowLeft" && revealed()) {
      grade(false);
    } else if (event.key === "ArrowRight" && revealed()) {
      grade(true);
    } else if (event.key === "Enter" && !onControl) {
      if (revealed()) grade(suggestsGotIt());
      else reveal();
    } else if (event.key === " ") {
      if (onControl) return;
      if (codeVisible()) play();
      else reveal();
    } else if (
      event.key.length === 1 &&
      front() === "code" &&
      target !== answerInput
    ) {
      answer(event.key);
    } else {
      return;
    }
    event.preventDefault();
  };

  onMount(() => window.addEventListener("keydown", onKeyDown));
  onCleanup(() => {
    window.removeEventListener("keydown", onKeyDown);
    player.close();
  });

  const ShowAnswer: Component<{ class?: string }> = (props) => (
    <button
      ref={revealButton}
      type="button"
      onClick={reveal}
      class={clsx(
        "min-h-11 cursor-pointer px-3 text-sm text-black/60 hover:text-neutral-900",
        focusRing,
        props.class,
      )}
    >
      Show answer
    </button>
  );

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
            <option value="code">Morse code</option>
            <option value="symbol">Character</option>
          </select>
        </label>
      </div>

      <p class="text-sm text-black/60 tabular-nums">
        {total() - queue().length} of {total()} learned
      </p>

      <Show
        when={card()}
        fallback={
          <div class="flex h-80 flex-col items-center justify-center gap-4 border border-black/10 bg-white p-4 text-center">
            <p class="text-xl font-medium text-neutral-900">
              You got all {total()} cards.
            </p>
            <button
              ref={restartButton}
              type="button"
              class={clsx(primaryButton, "min-w-32")}
              onClick={() => {
                start(deck());
                focusCard();
              }}
            >
              Start again
            </button>
          </div>
        }
      >
        {(current) => {
          const code = () => (
            <div class="flex flex-col items-center gap-5 pt-4">
              <span
                role="img"
                aria-label={`Morse code: ${describeCode(current().code)}`}
              >
                <CodeMarks code={current().code} />
              </span>
              <button
                type="button"
                class={clsx(secondaryButton, "min-w-20")}
                onClick={play}
              >
                Play
              </button>
            </div>
          );

          return (
            <>
              <div
                ref={cardElement}
                tabIndex={-1}
                role="group"
                aria-label="Flash card"
                class="grid h-80 grid-rows-2 border border-black/10 bg-white px-4 text-neutral-900 outline-none"
              >
                <Show
                  when={front() === "code"}
                  fallback={
                    <>
                      <div class="flex items-center justify-center text-7xl leading-none font-medium sm:text-8xl">
                        {current().symbol}
                      </div>
                      <div class="flex items-center justify-center border-t border-black/10">
                        <Show
                          when={revealed()}
                          fallback={<ShowAnswer class="size-full" />}
                        >
                          {code()}
                        </Show>
                      </div>
                    </>
                  }
                >
                  <div class="flex items-center justify-center">{code()}</div>
                  <div class="flex flex-col items-center justify-center gap-1 border-t border-black/10">
                    <input
                      ref={answerInput}
                      type="text"
                      aria-label="Your answer"
                      placeholder="?"
                      autocomplete="off"
                      autocapitalize="characters"
                      spellcheck={false}
                      inputMode={deck() === "numbers" ? "numeric" : "text"}
                      value={revealed() ? typed() || current().symbol : ""}
                      onInput={(event) => {
                        const input = event.currentTarget;
                        answer(input.value);
                        input.value = revealed()
                          ? typed() || current().symbol
                          : "";
                      }}
                      class={clsx(
                        "size-20 border-2 bg-white text-center text-5xl font-medium outline-none placeholder:text-black/20",
                        !typed() && "border-black/20 focus:border-neutral-900",
                        typed() &&
                          (correct()
                            ? "border-green-800 text-green-800"
                            : "border-red-800 text-red-800"),
                      )}
                    />
                    <Show when={revealed()} fallback={<ShowAnswer />}>
                      <p class="flex min-h-11 items-center text-sm font-medium">
                        {correct()
                          ? "Correct"
                          : `The answer is ${current().symbol}`}
                      </p>
                    </Show>
                  </div>
                </Show>
              </div>
              <p class="sr-only" aria-live="polite">
                {!revealed()
                  ? ""
                  : front() === "symbol"
                    ? describeCode(current().code)
                    : correct()
                      ? "Correct"
                      : `The answer is ${current().symbol}`}
              </p>

              <div class="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  class={suggestsGotIt() ? secondaryButton : primaryButton}
                  disabled={!revealed()}
                  onClick={() => grade(false)}
                >
                  <span aria-hidden="true">← </span>Missed it
                </button>
                <button
                  type="button"
                  class={suggestsGotIt() ? primaryButton : secondaryButton}
                  disabled={!revealed()}
                  onClick={() => grade(true)}
                >
                  Got it<span aria-hidden="true"> →</span>
                </button>
              </div>

              <p class="hidden text-sm text-black/60 pointer-fine:block">
                {front() === "code"
                  ? "Type your answer. Space plays the sound. Enter shows the answer, then the next card."
                  : "Space shows the answer, then plays the sound. Enter shows the answer, then the next card."}
              </p>
            </>
          );
        }}
      </Show>
    </div>
  );
};

export default MorseFlashCards;
