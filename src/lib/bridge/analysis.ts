/**
 * Post mortem: what the auction should have reached, and which cards cost tricks.
 *
 * Everything here is derived from the double dummy solver rather than guessed at,
 * so the numbers are exact. The prose around them is heuristic — it names the
 * pattern that fits the position and falls back to stating the plain facts.
 */

import type { Dds } from "bridge-dds";
import {
  auctionResult,
  callToString,
  contractToString,
  createAuction,
  makeCall,
  type Auction,
  type Call,
  type Contract,
} from "./auction";
import {
  cardName,
  cardRank,
  cardSuit,
  highCardPoints,
  isSameSide,
  nextSeat,
  partnerOf,
  SEAT_NAMES,
  Strain,
  STRAIN_SYMBOLS,
  STRAINS,
  Seat,
  SUIT_SYMBOLS,
  type Card,
} from "./cards";
import { isVulnerable, type Hands, type Vulnerability } from "./deal";
import {
  analysePlay,
  doubleDummyTable,
  parContracts,
  solvePosition,
  type DoubleDummyTable,
} from "./dds-solver";
import {
  controlledSeats,
  replayTrace,
  trumpSuit,
  type PlayState,
} from "./play";
import { imps, scoreContract } from "./scoring";
import { suggestCall } from "./bidding";

export interface BiddingNote {
  call: Call;
  /** What the reference bidder would have called with the same cards. */
  suggested: Call;
  reason: string;
  agreed: boolean;
}

export interface ContractOption {
  contract: Contract;
  tricks: number;
  score: number;
}

export interface BiddingReview {
  notes: BiddingNote[];
  /** Highest scoring contract available to your side, ignoring competition. */
  best?: ContractOption;
  /** High card points your side held between the two hands. */
  combinedHcp: number;
  /** The last bid your side made, often partner's rather than yours. */
  closing?: { seat: Seat; call: Call };
  summary: string;
}

export interface PlayNote {
  trick: number;
  ply: number;
  seat: Seat;
  card: Card;
  /** Cards that would have been at least as good, double dummy. */
  best: Card[];
  tricksLost: number;
  /** What was played, and what would have been better. */
  mistake: string;
  /** What to do instead. Empty when nothing useful can be said. */
  advice: string;
}

export interface PlayReview {
  notes: PlayNote[];
  totalTricksLost: number;
  /** Declaring side's double dummy trick count after each card played. */
  values: number[];
  summary: string;
}

export interface BoardAnalysis {
  table: DoubleDummyTable;
  /** Par as the solver reports it: score is from North-South's point of view. */
  par: { score: number; contracts: string[] };
  contract?: Contract;
  declarerTricks: number;
  /** What you actually scored, positive when it went your way. */
  score: number;
  /**
   * Par from your side: the result had both sides bid and played perfectly, not
   * the value of your best contract. It can be negative.
   */
  parScore: number;
  /** How far the result sat from par, in IMPs. Zero means you matched par. */
  impsVsPar: number;
  makeable: number;
  bidding: BiddingReview;
  play: PlayReview;
  headline: string;
}

function optionFor(
  table: DoubleDummyTable,
  strain: Strain,
  declarer: Seat,
  vulnerability: Vulnerability,
): ContractOption | undefined {
  const tricks = table[strain][declarer];
  if (tricks < 7) return undefined;
  const contract: Contract = {
    level: tricks - 6,
    strain,
    declarer,
    doubled: "none",
  };
  const { score } = scoreContract(
    contract,
    tricks,
    isVulnerable(declarer, vulnerability),
  );
  return { contract, tricks, score };
}

/** The best contract the given side can make, scored from their point of view. */
export function bestContractFor(
  table: DoubleDummyTable,
  side: Seat,
  vulnerability: Vulnerability,
): ContractOption | undefined {
  const seats = [side, partnerOf(side)];
  let best: ContractOption | undefined;

  for (const strain of STRAINS) {
    for (const declarer of seats) {
      const option = optionFor(table, strain, declarer, vulnerability);
      if (!option) continue;
      // Prefer the cheaper game or partscore when the score ties, and prefer
      // notrump and majors over minors at equal value.
      if (
        !best ||
        option.score > best.score ||
        (option.score === best.score &&
          option.contract.level < best.contract.level)
      ) {
        best = option;
      }
    }
  }

  return best;
}

function reviewBidding(
  auction: Auction,
  hands: Hands,
  seat: Seat,
  table: DoubleDummyTable,
  vulnerability: Vulnerability,
  contract: Contract | undefined,
  declarerTricks: number,
): BiddingReview {
  const notes: BiddingNote[] = [];
  let replay = createAuction(auction.dealer);

  auction.entries.forEach((entry, index) => {
    if (entry.seat === seat) {
      const suggestion = suggestCall(hands[seat], replay, seat);
      const agreed =
        suggestion.call.kind === entry.call.kind &&
        suggestion.call.level === entry.call.level &&
        suggestion.call.strain === entry.call.strain;
      notes.push({
        call: entry.call,
        suggested: suggestion.call,
        reason: suggestion.reason,
        agreed,
      });
    }
    replay = makeCall(replay, entry.call);
  });

  const best = bestContractFor(table, seat, vulnerability);
  let actual: ContractOption | undefined;
  if (contract) {
    const tricks = table[contract.strain][contract.declarer];
    const { score } = scoreContract(
      contract,
      declarerTricks,
      isVulnerable(contract.declarer, vulnerability),
    );
    actual = {
      contract,
      tricks,
      score: isSameSide(contract.declarer, seat) ? score : -score,
    };
  }

  const combinedHcp =
    highCardPoints(hands[seat]) + highCardPoints(hands[partnerOf(seat)]);

  let closing: { seat: Seat; call: Call } | undefined;
  for (const entry of auction.entries) {
    if (entry.call.kind === "bid" && isSameSide(entry.seat, seat)) {
      closing = { seat: entry.seat, call: entry.call };
    }
  }

  const summary = biddingSummary(
    best,
    actual,
    contract,
    seat,
    notes,
    combinedHcp,
    closing,
  );

  return { notes, best, combinedHcp, closing, summary };
}

function biddingSummary(
  best: ContractOption | undefined,
  actual: ContractOption | undefined,
  contract: Contract | undefined,
  seat: Seat,
  notes: BiddingNote[],
  combinedHcp: number,
  closing: { seat: Seat; call: Call } | undefined,
): string {
  if (!best) return "Your side could not make any contract on this deal.";

  const target = contractToString(best.contract);
  if (!contract) {
    return `Your side could make ${target}, worth ${best.score}.`;
  }

  const ours = isSameSide(contract.declarer, seat);
  const reached = contractToString(contract);

  if (ours && reached === target) {
    return `You reached ${reached}, the best contract for your side.`;
  }

  if (!ours) {
    return `The opponents won the auction with ${reached}. Your side could make ${target}, worth ${best.score}.`;
  }

  const gap = actual ? best.score - actual.score : 0;
  if (gap <= 0) {
    return `You played ${reached} and scored at least as well as ${target} would have.`;
  }

  const worth = `${gap} more points (${imps(gap)} IMPs)`;

  // Every one of your calls matching the reference bidder while the auction
  // still stopped short is not a contradiction, and saying that you missed "a
  // better contract" would imply a mistake that the notes below then deny.
  // Name what actually closed the auction instead — usually partner — and let
  // the combined point count explain the rest.
  if (notes.every((note) => note.agreed)) {
    const closedBy = `${closing.seat === seat ? "Your" : "Partner's"} ${callToString(closing.call)} ended the auction with ${combinedHcp} HCP between you.`;
    return `You played ${reached}, and all your calls were standard. ${closedBy} With all four hands visible, ${target} makes, for ${worth}.`;
  }

  return `You played ${reached}, but ${target} was a better contract, worth ${worth}.`;
}

/** Turns the solver's notation, such as `5D*-EW-2`, into `5♦X by East-West, down 2`. */
export function parContractText(contract: string): string {
  const match = /^(\d)([SHDCN])(\*?)-([NESW]+)([+-]\d+)?$/.exec(contract);
  if (!match) return contract;
  const [, level, strain, doubled, side, result = ""] = match;
  const symbol = STRAIN_SYMBOLS["SHDCN".indexOf(strain) as Strain];
  const seats = [...side]
    .map((seat) => SEAT_NAMES["NESW".indexOf(seat) as Seat])
    .join("-");
  const count = result.slice(1);
  const outcome = result.startsWith("-")
    ? `, down ${count}`
    : result && ` with ${count} overtrick${count === "1" ? "" : "s"}`;
  return `${level}${symbol}${doubled && "X"} by ${seats}${outcome}`;
}

/** Where in the trick a card was played, which drives most of the advice. */
function positionInTrick(
  state: PlayState,
): "lead" | "second" | "third" | "fourth" {
  return (["lead", "second", "third", "fourth"] as const)[
    state.current.cards.length
  ];
}

/** Short advice for the position, or nothing when only the facts are certain. */
export function adviceFor(
  state: PlayState,
  card: Card,
  best: Card[],
  contract: Contract,
): string {
  const trump = trumpSuit(contract);
  const where = positionInTrick(state);
  const played = cardName(card);
  const better = best.find((option) => cardSuit(option) === cardSuit(card));
  const isHigher = better !== undefined && cardRank(better) > cardRank(card);

  if (where === "lead") {
    if (better !== undefined) {
      return isHigher
        ? `Lead the ${cardName(better)}. A lower card gives the other side a cheap trick.`
        : `Lead the ${cardName(better)} and keep the ${played}.`;
    }
    const suit = cardSuit(best[0]);
    return suit === trump
      ? "Lead a trump to limit the other side's ruffs."
      : `${SUIT_SYMBOLS[suit]} was the suit to lead.`;
  }

  const isFollowing = cardSuit(card) === cardSuit(state.current.cards[0]);
  if (better !== undefined && isFollowing) {
    if (where === "second") {
      return isHigher
        ? `Second hand usually plays low, but here you need the ${cardName(better)}.`
        : `Second hand usually plays low. Keep the ${played} for later.`;
    }
    if (where === "third" && isHigher) {
      return `Third hand usually plays high. The ${cardName(better)} forces out a higher card or wins the trick.`;
    }
  }

  const ruff = best.find((option) => cardSuit(option) === trump);
  if (cardSuit(card) === trump && ruff === undefined) {
    return "Do not ruff here. Discard and keep the trump.";
  }
  if (cardSuit(card) !== trump && ruff !== undefined) {
    return `Ruff with the ${cardName(ruff)}.`;
  }
  if (better !== undefined) {
    return isHigher
      ? ""
      : `Play the ${cardName(better)} and keep the ${played}.`;
  }
  if (!isFollowing) return `This was the wrong discard. Keep the ${played}.`;
  return "";
}

function reviewPlay(
  dds: Dds,
  contract: Contract,
  hands: Hands,
  trace: readonly Card[],
  seat: Seat,
): PlayReview {
  const openingLeader = nextSeat(contract.declarer);
  const values = analysePlay(dds, hands, contract.strain, openingLeader, trace);
  const states = replayTrace(contract, hands, trace);
  const declaring = isSameSide(seat, contract.declarer);
  const dummy = partnerOf(contract.declarer);
  const yours = controlledSeats(contract, seat);

  const notes: PlayNote[] = [];
  let totalTricksLost = 0;

  for (let ply = 0; ply < trace.length; ply += 1) {
    const state = states[ply];
    const player = nextSeat(state.current.leader, state.current.cards.length);

    if (!yours.includes(player)) continue;

    const before = values[ply];
    const after = values[ply + 1];
    if (before === undefined || after === undefined) continue;

    // `values` counts tricks for the declaring side, so a defender's error
    // shows up as an increase.
    const lost = declaring ? before - after : after - before;
    if (lost <= 0) continue;

    let best: Card[] = [];
    try {
      const scores = solvePosition(dds, {
        hands: state.hands,
        strain: contract.strain,
        leader: state.current.leader,
        currentTrick: state.current.cards,
      });
      const top = Math.max(...scores.map((score) => score.tricks));
      best = scores
        .filter((score) => score.tricks === top)
        .map((score) => score.card)
        .sort((a, b) => cardSuit(a) - cardSuit(b) || cardRank(b) - cardRank(a))
        .slice(0, 3);
    } catch {
      best = [];
    }

    if (best.length === 0) continue;

    totalTricksLost += lost;
    notes.push({
      trick: state.tricks.length + 1,
      ply,
      seat: player,
      card: trace[ply],
      best,
      tricksLost: lost,
      // Naming the seat rather than comparing against your own keeps the
      // wording right when you were dummy and played declarer's hand.
      mistake: `You played the ${cardName(trace[ply])}${player === dummy ? " from dummy" : ""}. The ${best.map(cardName).join(" or ")} was worth ${lost} more trick${lost === 1 ? "" : "s"}.`,
      advice: adviceFor(state, trace[ply], best, contract),
    });
  }

  const summary =
    totalTricksLost === 0
      ? "No mistakes. None of your cards cost a trick."
      : `Compared with perfect play, ${notes.length} card${notes.length === 1 ? "" : "s"} cost you ${totalTricksLost} trick${totalTricksLost === 1 ? "" : "s"}.`;

  return { notes, totalTricksLost, values, summary };
}

export interface AnalysisRequest {
  hands: Hands;
  auction: Auction;
  /** Cards in the order played. Empty when the board was passed out. */
  trace: Card[];
  dealer: Seat;
  vulnerability: Vulnerability;
  /** The seat the human occupied. */
  seat: Seat;
  declarerTricks: number;
}

export function analyseBoard(
  dds: Dds,
  request: AnalysisRequest,
): BoardAnalysis {
  const { hands, auction, trace, dealer, vulnerability, seat, declarerTricks } =
    request;

  const table = doubleDummyTable(dds, hands);
  const par = parContracts(dds, table, dealer, vulnerability);
  const contract = auctionResult(auction);

  const bidding = reviewBidding(
    auction,
    hands,
    seat,
    table,
    vulnerability,
    contract,
    declarerTricks,
  );

  const play: PlayReview = contract
    ? reviewPlay(dds, contract, hands, trace, seat)
    : {
        notes: [],
        totalTricksLost: 0,
        values: [],
        summary: "Nobody bid, so there was no play.",
      };

  let score = 0;
  let makeable = 0;
  if (contract) {
    makeable = table[contract.strain][contract.declarer];
    const raw = scoreContract(
      contract,
      declarerTricks,
      isVulnerable(contract.declarer, vulnerability),
    );
    score = isSameSide(contract.declarer, seat) ? raw.score : -raw.score;
  }

  const parScore = isSameSide(seat, Seat.North) ? par.score : -par.score;

  return {
    table,
    par,
    contract,
    declarerTricks,
    score,
    parScore,
    impsVsPar: imps(score - parScore),
    makeable,
    bidding,
    play,
    headline: headlineFor(contract, declarerTricks, makeable),
  };
}

function headlineFor(
  contract: Contract | undefined,
  declarerTricks: number,
  makeable: number,
): string {
  if (!contract) return "All four players passed.";

  const needed = contract.level + 6;
  const result = declarerTricks - needed;
  const outcome =
    result === 0
      ? "made exactly"
      : result > 0
        ? `made with ${result} overtrick${result === 1 ? "" : "s"}`
        : `went down ${-result}`;

  const perfect =
    makeable === declarerTricks
      ? ", the best the cards allow."
      : makeable > declarerTricks
        ? `. Perfect play makes ${makeable} tricks.`
        : `, ${declarerTricks - makeable} more than perfect defense allows.`;

  return `${contractToString(contract)} by ${SEAT_NAMES[contract.declarer]} ${outcome}${perfect}`;
}
