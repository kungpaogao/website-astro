import { describe, expect, it } from "vitest";
import {
  DECKS,
  describeCode,
  gradeFirst,
  shuffle,
  toneTimings,
  type MorseCard,
} from "../morse";

const queue: MorseCard[] = DECKS.letters.slice(0, 6);
const symbols = (cards: MorseCard[]) =>
  cards.map((card) => card.symbol).join("");

describe("Morse cards", () => {
  it("has 26 letters and 10 numbers, each with its own code", () => {
    expect(DECKS.letters).toHaveLength(26);
    expect(DECKS.numbers).toHaveLength(10);
    expect(new Set(DECKS.all.map((card) => card.code)).size).toBe(36);
  });

  it("keeps every card when it shuffles", () => {
    expect(symbols(shuffle(DECKS.all).sort(bySymbol))).toBe(
      symbols([...DECKS.all].sort(bySymbol)),
    );
  });

  it("removes a known card and brings a missed one back after three others", () => {
    expect(symbols(gradeFirst(queue, true))).toBe("BCDEF");
    expect(symbols(gradeFirst(queue, false))).toBe("BCDAEF");
  });

  it("keeps a missed card at the end of a short queue", () => {
    expect(symbols(gradeFirst(queue.slice(0, 2), false))).toBe("BA");
    expect(symbols(gradeFirst(queue.slice(0, 1), false))).toBe("A");
    expect(gradeFirst(queue.slice(0, 1), true)).toEqual([]);
  });

  it("describes and times a code", () => {
    expect(describeCode(".-")).toBe("dot dash");
    expect(toneTimings(".-.")).toEqual([
      { start: 0, duration: 1 },
      { start: 2, duration: 3 },
      { start: 6, duration: 1 },
    ]);
  });
});

function bySymbol(a: MorseCard, b: MorseCard): number {
  return a.symbol.localeCompare(b.symbol);
}
