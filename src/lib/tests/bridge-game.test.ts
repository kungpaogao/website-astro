import { describe, expect, it } from "vitest";
import {
  auctionResult,
  createAuction,
  makeCall,
  contractToString,
  type Contract,
} from "../bridge/auction";
import { cardSuit, cardFromPbn, Seat, Strain } from "../bridge/cards";
import { createBoard, handsFromStrings, Vulnerability } from "../bridge/deal";
import { buildPlayRequest, chooseCard } from "../bridge/bot-play";
import { getSolver } from "../bridge/dds-solver";
import {
  controlledSeats,
  createPlayState,
  isPlayComplete,
  legalPlays,
  playCard,
  playedCards,
  replayTrace,
  seatToPlay,
  trickWinnerIndex,
} from "../bridge/play";
import { scoreContract } from "../bridge/scoring";
import { adviceFor, analyseBoard, parContractText } from "../bridge/analysis";
import { playOut, runAuction, seededRandom } from "./bridge-helpers";

const hands = handsFromStrings(
  "K9874.KT75.98.AK",
  "QT5.Q94.6432.643",
  "3.AJ632.AKJ.T952",
  "AJ62.8.QT75.QJ87",
);

describe("trick play", () => {
  it("awards the trick to the highest trump", () => {
    // ♠2 beats ♥A when spades are trumps.
    const cards = [1 * 16 + 14, 0 * 16 + 2, 1 * 16 + 13, 1 * 16 + 3];
    expect(trickWinnerIndex(cards, 0)).toBe(1);
  });

  it("awards the trick to the highest card of the suit led when nobody trumps", () => {
    const cards = [1 * 16 + 5, 1 * 16 + 14, 2 * 16 + 13, 1 * 16 + 9];
    expect(trickWinnerIndex(cards, 0)).toBe(1);
  });

  it("requires following suit when possible", () => {
    const board = createBoard(1, seededRandom(3));
    const state = createPlayState(
      { level: 3, strain: 4, declarer: Seat.South, doubled: "none" },
      board.hands,
    );
    const leader = seatToPlay(state);
    const led = state.hands[leader][0];
    const next = playCard(state, led);
    const follower = seatToPlay(next);
    const held = next.hands[follower].filter(
      (card) => cardSuit(card) === cardSuit(led),
    );
    expect(legalPlays(next)).toEqual(held);
  });
});

describe("replaying a trace", () => {
  /** Plays a board out with random legal cards, which is enough for a replay. */
  function playedBoard(seed: number) {
    const random = seededRandom(seed);
    const board = createBoard(1, random);
    const contract = {
      level: 3,
      strain: Strain.NoTrump,
      declarer: Seat.South,
      doubled: "none",
    } as const;

    const state = playOut(contract, board.hands, random);
    return { hands: board.hands, contract, trace: playedCards(state), state };
  }

  it("gives one position per card, ending in the finished hand", () => {
    const { hands, contract, trace, state } = playedBoard(11);
    const states = replayTrace(contract, hands, trace);

    expect(trace).toHaveLength(52);
    expect(states).toHaveLength(53);
    expect(states.at(-1)!.declarerTricks).toBe(state.declarerTricks);
    expect(states.at(-1)!.defenderTricks).toBe(state.defenderTricks);
  });

  it("holds the position as it stood before each card was played", () => {
    const { hands, contract, trace } = playedBoard(12);
    const states = replayTrace(contract, hands, trace);

    states.forEach((state, ply) => {
      expect(playedCards(state)).toEqual(trace.slice(0, ply));
      const remaining = state.hands.reduce(
        (count, hand) => count + hand.length,
        0,
      );
      expect(remaining).toBe(52 - ply);
      if (ply < trace.length) {
        expect(state.hands[seatToPlay(state)]).toContain(trace[ply]);
      }
    });
  });
});

describe("full board played by robots", () => {
  it("bids, plays thirteen tricks and produces a coherent review", async () => {
    const dds = await getSolver();
    const random = seededRandom(2026);

    for (let boardNumber = 1; boardNumber <= 2; boardNumber += 1) {
      const board = createBoard(boardNumber, random);
      const auction = runAuction(board.hands, board.dealer);
      const contract = auctionResult(auction);

      let state = createPlayState(contract, board.hands);
      while (!isPlayComplete(state)) {
        const seat = seatToPlay(state);
        const request = buildPlayRequest(state, auction, seat);

        // The robot must never be handed a hidden hand.
        request.visible.forEach((cards, index) => {
          const allowed =
            index === seat ||
            index === (contract.declarer + 2) % 4 ||
            (seat === (contract.declarer + 2) % 4 &&
              index === contract.declarer);
          if (!allowed) expect(cards).toEqual([]);
        });

        const choice = chooseCard(dds, request, random);
        expect(legalPlays(state, seat)).toContain(choice);
        state = playCard(state, choice);
      }

      expect(state.declarerTricks + state.defenderTricks).toBe(13);

      const analysis = analyseBoard(dds, {
        hands: board.hands,
        auction,
        trace: playedCards(state),
        dealer: board.dealer,
        vulnerability: board.vulnerability,
        seat: Seat.South,
        declarerTricks: state.declarerTricks,
      });

      expect(analysis.headline).toBeTruthy();
      expect(analysis.bidding.summary).toBeTruthy();
      // The solver stops evaluating once the last trick is forced, so a
      // completed board yields 49 values rather than 53.
      expect(analysis.play.values.length).toBe(49);

      // With one trick left nobody has a choice, so the final double dummy
      // value has to match the tricks actually won. This is the end to end
      // check that the solver's point of view is being read correctly.
      expect(analysis.play.values[analysis.play.values.length - 1]).toBe(
        state.declarerTricks,
      );

      expect(analysis.makeable).toBe(analysis.play.values[0]);

      for (const note of analysis.play.notes) {
        expect(note.tricksLost).toBeGreaterThan(0);
      }
    }
  }, 180_000);
});

describe("playing from partner's seat when you are dummy", () => {
  const contractBy = (declarer: Seat): Contract => ({
    level: 4,
    strain: Strain.Hearts,
    declarer,
    doubled: "none",
  });

  it("hands you both seats whenever your side is declaring", () => {
    expect(controlledSeats(contractBy(Seat.South), Seat.South)).toEqual([
      Seat.South,
      Seat.North,
    ]);
    expect(controlledSeats(contractBy(Seat.North), Seat.South)).toEqual([
      Seat.North,
      Seat.South,
    ]);
    expect(controlledSeats(contractBy(Seat.East), Seat.South)).toEqual([
      Seat.South,
    ]);
    expect(controlledSeats(contractBy(Seat.West), Seat.South)).toEqual([
      Seat.South,
    ]);
  });

  it("reviews the cards you played from declarer's seat", async () => {
    const dds = await getSolver();

    // North declares, which makes South — you — the dummy.
    let auction = createAuction(Seat.North);
    auction = makeCall(auction, {
      kind: "bid",
      level: 4,
      strain: Strain.Hearts,
    });
    for (let i = 0; i < 3; i += 1)
      auction = makeCall(auction, { kind: "pass" });
    const contract = auctionResult(auction)!;
    expect(contract.declarer).toBe(Seat.North);

    // Deliberately artless play — always the first legal card — so the trace is
    // deterministic and there is plenty for the review to find fault with.
    let state = createPlayState(contract, hands);
    while (!isPlayComplete(state)) {
      state = playCard(state, legalPlays(state)[0]);
    }

    const { play } = analyseBoard(dds, {
      hands,
      auction,
      trace: playedCards(state),
      dealer: Seat.North,
      vulnerability: Vulnerability.None,
      seat: Seat.South,
      declarerTricks: state.declarerTricks,
    });

    expect(play.notes.length).toBeGreaterThan(0);
    expect(
      play.notes.every(
        (note) => note.seat === Seat.North || note.seat === Seat.South,
      ),
    ).toBe(true);
    expect(play.notes.some((note) => note.seat === Seat.North)).toBe(true);

    // Only the hand on the table is described as dummy's, whichever seat it is.
    for (const note of play.notes) {
      if (note.seat === Seat.South)
        expect(note.mistake).toContain("from dummy");
      else expect(note.mistake).not.toContain("from dummy");
    }
  }, 60000);
});

describe("bidding review", () => {
  /**
   * A board where the reference bidder agrees with every call the human made
   * and the auction still stopped two levels short of what the cards were
   * worth: North's 15 support points send it straight to 4♥, and South cannot
   * count 33 opposite that, so 6♥ is never in the picture.
   */
  it("does not blame you for a slam your standard auction could not reach", async () => {
    const dds = await getSolver();
    const auction = runAuction(hands, Seat.East);
    expect(contractToString(auctionResult(auction)!)).toBe("4♥");

    const analysis = analyseBoard(dds, {
      hands,
      auction,
      trace: [],
      dealer: Seat.East,
      vulnerability: Vulnerability.NorthSouth,
      seat: Seat.South,
      declarerTricks: 11,
    });
    const { bidding } = analysis;

    expect(analysis.score).toBe(650);
    expect(contractToString(bidding.best!.contract)).toBe("6♥");
    expect(bidding.notes.every((note) => note.agreed)).toBe(true);
    expect(bidding.combinedHcp).toBe(26);
    expect(bidding.closing).toEqual({
      seat: Seat.North,
      call: { kind: "bid", level: 4, strain: Strain.Hearts },
    });

    expect(bidding.summary).toContain("all your calls were standard");
    expect(bidding.summary).toContain("Partner's 4♥ ended the auction");
    expect(bidding.summary).toContain("26 HCP");
    // The wording that implies an error belongs to the other branch.
    expect(bidding.summary).not.toContain("a better contract");
  }, 30000);

  it("still calls out a better spot when one of your calls was not standard", async () => {
    const dds = await getSolver();
    // South opens 1♣ instead of the 1♥ the reference bidder wants, so the
    // review has a genuine disagreement to report.
    let auction = createAuction(Seat.East);
    auction = makeCall(auction, { kind: "pass" });
    auction = makeCall(auction, {
      kind: "bid",
      level: 1,
      strain: Strain.Clubs,
    });
    auction = runAuction(hands, Seat.East, auction);

    const { bidding } = analyseBoard(dds, {
      hands,
      auction,
      trace: [],
      dealer: Seat.East,
      vulnerability: Vulnerability.NorthSouth,
      seat: Seat.South,
      declarerTricks: 11,
    });

    expect(bidding.notes.some((note) => !note.agreed)).toBe(true);
    expect(bidding.summary).toContain("a better contract");
    expect(bidding.summary).not.toContain("all your calls were standard");
  }, 30000);
});

describe("scoring", () => {
  it("scores a vulnerable game", () => {
    const result = scoreContract(
      { level: 4, strain: 0, declarer: Seat.South, doubled: "none" },
      10,
      true,
    );
    expect(result.score).toBe(620);
  });

  it("scores a non vulnerable partscore", () => {
    const result = scoreContract(
      { level: 2, strain: 1, declarer: Seat.South, doubled: "none" },
      8,
      false,
    );
    expect(result.score).toBe(110);
  });

  it("scores a doubled undertrick sequence", () => {
    const result = scoreContract(
      { level: 4, strain: 0, declarer: Seat.South, doubled: "doubled" },
      7,
      false,
    );
    expect(result.score).toBe(-500);
  });

  it("scores a vulnerable small slam", () => {
    const result = scoreContract(
      { level: 6, strain: 4, declarer: Seat.South, doubled: "none" },
      12,
      true,
    );
    expect(result.score).toBe(1440);
  });
});

it("writes par contracts in words", () => {
  expect(parContractText("5D*-EW-2")).toBe("5♦X by East-West, down 2");
  expect(parContractText("3C-W+1")).toBe("3♣ by West with 1 overtrick");
  expect(parContractText("7N-NS")).toBe("7NT by North-South");
});

it("does not call a ruff a discard", () => {
  const contract: Contract = {
    level: 1,
    strain: Strain.Spades,
    declarer: Seat.North,
    doubled: "none",
  };
  const hands = handsFromStrings(
    "AT942.KJ..AKT532",
    "83.872.J97432.Q7",
    "QJ75.AQT5.AQ8.64",
    "K6.9643.KT65.J98",
  );
  let state = createPlayState(contract, hands);
  for (const card of ["D2", "D8", "DT"])
    state = playCard(state, cardFromPbn(card));

  const advise = (card: string, better: string) =>
    adviceFor(state, cardFromPbn(card), [cardFromPbn(better)], contract);
  expect(advise("SA", "ST")).toBe("Play the ♠T and keep the ♠A.");
  expect(advise("CA", "C2")).toBe("Play the ♣2 and keep the ♣A.");
  expect(advise("CA", "H2")).toBe("This was the wrong discard. Keep the ♣A.");
  expect(advise("CA", "ST")).toBe("Ruff with the ♠T.");
});
