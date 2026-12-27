import { describe, expect, it } from "vitest";
import {
  bid,
  callToString,
  createAuction,
  DOUBLE,
  makeCall,
  PASS,
  type Call,
} from "../bridge/auction";
import { inferFromAuction, suggestCall } from "../bridge/bidding";
import { Seat, Strain, Suit } from "../bridge/cards";
import { handsFromStrings } from "../bridge/deal";

const { Clubs, Diamonds, Hearts, Spades, NoTrump } = Strain;

/** What North bids holding `cards` when it is North's turn after `calls`. */
function next(cards: string, ...calls: Call[]) {
  const auction = after(calls);
  const [north] = handsFromStrings(cards, "...", "...", "...");
  const { call, reason } = suggestCall(north, auction, Seat.North);
  return { call: callToString(call), reason };
}

function after(calls: Call[]) {
  const dealer = ((4 - (calls.length % 4)) % 4) as Seat;
  return calls.reduce(makeCall, createAuction(dealer));
}

describe("strong 2♣", () => {
  const opened = [bid(2, Clubs), PASS, bid(2, Diamonds), PASS];

  it("shows a suit instead of a slam opposite the waiting 2♦", () => {
    expect(next("AKQJ2.AK5.AK32.2", ...opened).call).toBe("2♠");
    expect(next("AKQ.AK52.AK3.432", ...opened).call).toBe("2NT");
  });

  it("does not let responder stop below game", () => {
    const { call } = next("876.9876.8762.65", ...opened, bid(2, Spades), PASS);
    expect(call).toBe("4♠");
  });

  it("reads 2♦ as no strength and no diamonds", () => {
    const picture = inferFromAuction(after(opened.slice(0, 3)), Seat.South);
    expect(picture.lengths[Suit.Diamonds]).toBe(0);
    expect(picture.range.min).toBe(0);
  });
});

describe("notrump auctions", () => {
  it("reads a transfer as five cards in the suit it asks for", () => {
    const auction = after([bid(1, NoTrump), PASS, bid(2, Diamonds)]);
    const picture = inferFromAuction(
      auction,
      ((auction.dealer + 2) % 4) as Seat,
    );
    expect(picture.lengths[Suit.Hearts]).toBe(5);
    expect(picture.lengths[Suit.Diamonds]).toBe(0);
    expect(picture.range.min).toBe(0);
  });

  it("does not bid game after a transfer that may be weak", () => {
    expect(
      next(
        "KQ5.AJ32.KJ5.Q42",
        bid(1, NoTrump),
        PASS,
        bid(2, Diamonds),
        bid(2, Spades),
      ).call,
    ).toBe("Pass");
  });

  it("accepts an invitation with a maximum only", () => {
    const invited = [bid(1, NoTrump), PASS, bid(2, NoTrump), PASS];
    expect(next("KQ5.AJ32.KJ5.K42", ...invited).call).toBe("3NT");
    expect(next("KQ5.AJ32.KJ5.J42", ...invited).call).toBe("Pass");
  });

  it("opens a suit with 5-4-2-2 shape", () => {
    expect(next("72.AKT86.AQ87.K2").call).toBe("1♥");
  });
});

describe("opener's rebid", () => {
  it("never passes a new suit", () => {
    const hand = "2.A432.KQ432.K32";
    const opened = [bid(1, Diamonds), PASS];
    expect(next(hand, ...opened, bid(1, Spades), PASS).call).toBe("1NT");
  });

  it("bids the slam in spades, not notrump", () => {
    expect(
      next("A9853..AK92.AKQ3", bid(1, Spades), PASS, bid(4, Spades), PASS).call,
    ).toBe("6♠");
  });

  it("answers a negative double", () => {
    expect(
      next("K2.AJ43.52.AQ432", bid(1, Clubs), bid(1, Spades), DOUBLE, PASS)
        .call,
    ).toBe("2♥");
  });

  it("goes on over four of a minor", () => {
    expect(
      next(
        "2.AKJT82.AK85.83",
        bid(1, Hearts),
        bid(3, Diamonds),
        bid(4, Clubs),
        PASS,
      ).call,
    ).toBe("4♥");
  });
});

describe("over their opening", () => {
  it("does not make a takeout double of 1NT", () => {
    const { call, reason } = next("AQ32.KQ32.K32.32", bid(1, NoTrump));
    expect(call).toBe("Pass");
    expect(reason).not.toContain("undefined");
  });

  it("doubles first with a hand too strong to overcall", () => {
    expect(next("AK4.KQ3.AQ52.KJ3", bid(1, Hearts)).call).toBe("X");
  });

  it("answers a takeout double with every strength", () => {
    const doubled = [bid(3, Spades), DOUBLE, PASS];
    expect(next("32.J8765.5432.32", ...doubled).call).toBe("4♥");
    expect(next("32.KJ876.A32.A32", ...doubled).call).toBe("4♥");
  });

  it("raises an overcall with strength, not without", () => {
    const overcalled = [bid(1, Hearts), bid(1, Spades), bid(3, Hearts)];
    expect(next("432.32.65432.432", ...overcalled).call).toBe("Pass");
    expect(next("KQ2.A2.KQ432.432", ...overcalled).call).toBe("4♠");
  });

  it("expects nothing from a forced answer", () => {
    expect(
      next(
        "2.KQ32.AK32.K432",
        bid(1, Spades),
        DOUBLE,
        PASS,
        bid(2, Hearts),
        PASS,
      ).call,
    ).toBe("Pass");
  });
});

it("raises partner's minor with a strong hand", () => {
  expect(next("A2.K2.AK2.KQJ432", bid(1, Clubs), PASS).call).not.toBe("1NT");
});
