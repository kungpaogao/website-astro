import clsx from "clsx";
import { createSignal, For, Show, type Component, type JSX } from "solid-js";
import {
  cardName,
  cardSuit,
  SEAT_NAMES,
  SEATS,
  STRAIN_SYMBOLS,
  type Seat,
} from "../../lib/bridge/cards";
import {
  BIDDING_ORDER,
  callToString,
  type Call,
} from "../../lib/bridge/auction";
import {
  parContractText,
  type BoardAnalysis,
  type PlayNote,
} from "../../lib/bridge/analysis";
import type { Hands } from "../../lib/bridge/deal";
import type { BoardRecord } from "../../lib/bridge/share";
import type { HistoryEntry } from "../../lib/bridge/history";
import { dummySeat } from "../../lib/bridge/play";
import { AuctionTable, HandText, suitColor } from "./parts";
import { Replay } from "./Replay";
import { HistoryTable } from "./History";

/**
 * The heading matches an h2 in `prose.css`, so the review reads like a blog
 * post. It is spelled out here rather than inherited from `.prose`, whose list
 * and table rules would take over the notes and the double dummy grid.
 */
const Section: Component<{ title?: string; children: JSX.Element }> = (
  props,
) => (
  <section>
    <Show when={props.title}>
      <h2 class="mb-2 font-serif text-2xl leading-tight font-medium text-stone-900">
        {props.title}
      </h2>
    </Show>
    {props.children}
  </section>
);

const DoubleDummyTable: Component<{ analysis: BoardAnalysis }> = (props) => (
  <div class="overflow-x-auto">
    {/* Five narrow columns of digits: left to itself the table would stretch
        across the page and leave the strains stranded from their declarer. */}
    <table class="w-full max-w-md min-w-[18rem] text-center text-sm">
      <thead>
        <tr class="text-xs text-stone-500">
          <th class="text-left font-medium">Declarer</th>
          <For each={BIDDING_ORDER}>
            {(strain) => (
              <th class={clsx("font-medium", suitColor(strain))}>
                {STRAIN_SYMBOLS[strain]}
              </th>
            )}
          </For>
        </tr>
      </thead>
      <tbody>
        <For each={SEATS}>
          {(seat) => (
            <tr class="border-t border-stone-100">
              <td class="py-1 text-left text-stone-600">{SEAT_NAMES[seat]}</td>
              <For each={BIDDING_ORDER}>
                {(strain) => {
                  const tricks = () => props.analysis.table[strain][seat];
                  return (
                    <td
                      class={clsx(
                        "py-1 tabular-nums",
                        tricks() >= 10
                          ? "font-semibold text-stone-900"
                          : tricks() >= 7
                            ? "text-stone-700"
                            : "text-stone-300",
                      )}
                    >
                      {tricks()}
                    </td>
                  );
                }}
              </For>
            </tr>
          )}
        </For>
      </tbody>
    </table>
  </div>
);

const AllHands: Component<{ hands: Hands }> = (props) => (
  <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
    <For each={SEATS}>
      {(seat) => (
        <div>
          <div class="mb-1 text-xs font-medium tracking-wider text-stone-500 uppercase">
            {SEAT_NAMES[seat]}
          </div>
          <HandText cards={props.hands[seat]} />
        </div>
      )}
    </For>
  </div>
);

function describeCall(call: Call): string {
  if (call.kind === "pass") return "You passed";
  if (call.kind === "double") return "You doubled";
  if (call.kind === "redouble") return "You redoubled";
  return `You bid ${callToString(call)}`;
}

export const Review: Component<{
  analysis: BoardAnalysis;
  hands: Hands;
  seat: Seat;
  record: BoardRecord;
  shareUrl?: string;
  origin: "dealt" | "link" | "history";
  history: HistoryEntry[];
  currentCode?: string;
  onOpenBoard: (code: string) => void;
  onClearHistory: () => void;
  onNextBoard: () => void;
}> = (props) => {
  const bidding = () => props.analysis.bidding;
  const play = () => props.analysis.play;
  const contract = () => props.analysis.contract;
  const isFromDummy = (note: PlayNote) => {
    const current = contract();
    return current !== undefined && note.seat === dummySeat(current);
  };
  const [copyState, setCopyState] = createSignal<"idle" | "copied" | "failed">(
    "idle",
  );

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopyState("copied");
    } catch {
      // Browsers can refuse clipboard access. The link is in the field next to
      // the button either way, so there is always something to copy by hand.
      setCopyState("failed");
    }
    setTimeout(() => setCopyState("idle"), 2500);
  }

  return (
    <div class="flex flex-col gap-10">
      <Show when={props.origin === "link"}>
        <p class="text-stone-600">This board came from a link.</p>
      </Show>

      <Section title="Result">
        <p class="text-stone-700">{props.analysis.headline}</p>
        <div class="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-stone-600">
          <span>
            Your score:{" "}
            <strong
              class={clsx(
                "tabular-nums",
                props.analysis.score >= 0 ? "text-emerald-700" : "text-red-700",
              )}
            >
              {props.analysis.score >= 0 ? "+" : ""}
              {props.analysis.score}
            </strong>
          </span>
          <span>
            Par:{" "}
            <strong class="text-stone-900 tabular-nums">
              {props.analysis.parScore >= 0 ? "+" : ""}
              {props.analysis.parScore}
            </strong>
          </span>
          <span>
            <Show
              when={props.analysis.impsVsPar !== 0}
              fallback={
                <strong class="text-emerald-700">You matched par</strong>
              }
            >
              <strong
                class={clsx(
                  "tabular-nums",
                  props.analysis.impsVsPar > 0
                    ? "text-emerald-700"
                    : "text-amber-700",
                )}
              >
                {Math.abs(props.analysis.impsVsPar)}{" "}
                {Math.abs(props.analysis.impsVsPar) === 1 ? "IMP" : "IMPs"}
              </strong>{" "}
              {props.analysis.impsVsPar > 0 ? "above" : "below"} par
            </Show>
          </span>
        </div>

        <Show when={props.analysis.par.contracts.length > 0}>
          <p class="mt-2 text-stone-600">
            Par is the result with perfect play by both sides:{" "}
            {props.analysis.par.contracts.map(parContractText).join(" or ")}.
          </p>
        </Show>
      </Section>

      <Section title="The auction">
        <div class="mb-3 max-w-xs">
          <AuctionTable auction={props.record.auction} />
        </div>

        <p class="text-stone-700">{bidding().summary}</p>

        <ul class="mt-3 flex flex-col gap-3">
          <For each={bidding().notes}>
            {(note) => (
              <li>
                <div class="flex flex-wrap items-baseline gap-x-2">
                  <span class="font-medium text-stone-900">
                    {describeCall(note.call)}
                  </span>
                  <Show
                    when={!note.agreed}
                    fallback={
                      <span class="text-sm text-emerald-700">standard</span>
                    }
                  >
                    <span class="text-sm text-amber-700">
                      standard: {callToString(note.suggested)}
                    </span>
                  </Show>
                </div>
                <p class="mt-0.5 text-stone-600">{note.reason}</p>
              </li>
            )}
          </For>
        </ul>
      </Section>

      <Section title="The play">
        <p class="text-stone-700">{play().summary}</p>
        <Show when={play().notes.length > 0}>
          <ul class="mt-3 flex flex-col gap-3">
            <For each={play().notes}>
              {(note) => (
                <li>
                  <div class="flex flex-wrap items-baseline gap-x-2">
                    <span class="text-sm tracking-wide text-stone-500 uppercase">
                      Trick {note.trick}
                    </span>
                    <span
                      class={clsx(
                        "font-medium",
                        suitColor(cardSuit(note.card)),
                      )}
                    >
                      {cardName(note.card)}
                    </span>
                    <Show when={isFromDummy(note)}>
                      <span class="text-sm text-stone-500">from dummy</span>
                    </Show>
                    <span class="text-sm text-amber-700">
                      −{note.tricksLost} trick{note.tricksLost === 1 ? "" : "s"}
                    </span>
                    <span class="text-sm text-stone-500">
                      better: {note.best.map(cardName).join(", ")}
                    </span>
                  </div>
                  <Show when={note.advice}>
                    <p class="mt-0.5 text-stone-600">{note.advice}</p>
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </Show>

        <Show when={contract()}>
          {(contract) => (
            <>
              <h3 class="mt-5 mb-2 font-serif text-xl leading-tight font-medium text-stone-900">
                Replay
              </h3>
              <Replay
                hands={props.record.hands}
                contract={contract()}
                trace={props.record.trace}
                seat={props.seat}
                notes={play().notes}
              />
            </>
          )}
        </Show>
      </Section>

      <Show when={!contract()}>
        <Section title="The deal">
          <AllHands hands={props.hands} />
        </Section>
      </Show>

      <Section title="Tricks with perfect play">
        <DoubleDummyTable analysis={props.analysis} />
      </Section>

      <Show when={props.shareUrl}>
        {(url) => (
          <Section title="Share this board">
            <div class="flex flex-wrap gap-2">
              <input
                type="text"
                readonly
                value={url()}
                aria-label="Link to this board"
                onFocus={(event) => event.currentTarget.select()}
                class="min-w-0 flex-1 border border-stone-300 bg-stone-50 px-3 py-2 font-mono text-xs text-stone-700"
              />
              <button
                type="button"
                onClick={() => void copyLink(url())}
                class="border border-stone-300 bg-white px-4 py-2 text-sm text-stone-700 transition hover:border-stone-800"
              >
                {copyState() === "copied"
                  ? "Copied"
                  : copyState() === "failed"
                    ? "Select and copy"
                    : "Copy link"}
              </button>
            </div>
          </Section>
        )}
      </Show>

      <Show when={props.history.length > 1}>
        <Section title="Your boards">
          <HistoryTable
            entries={props.history}
            currentCode={props.currentCode}
            onOpen={props.onOpenBoard}
            onClear={props.onClearHistory}
          />
        </Section>
      </Show>

      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={props.onNextBoard}
          class="bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-700"
        >
          {props.origin === "dealt" ? "Next board" : "Play a board"}
        </button>
      </div>
    </div>
  );
};
