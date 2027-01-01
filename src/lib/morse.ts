export interface MorseCard {
  symbol: string;
  /** Dots and dashes, e.g. `.-`. */
  code: string;
}

export type DeckId = "letters" | "numbers" | "all";

function toCards(codes: Record<string, string>): MorseCard[] {
  return Object.entries(codes).map(([symbol, code]) => ({ symbol, code }));
}

const LETTERS = toCards({
  A: ".-",
  B: "-...",
  C: "-.-.",
  D: "-..",
  E: ".",
  F: "..-.",
  G: "--.",
  H: "....",
  I: "..",
  J: ".---",
  K: "-.-",
  L: ".-..",
  M: "--",
  N: "-.",
  O: "---",
  P: ".--.",
  Q: "--.-",
  R: ".-.",
  S: "...",
  T: "-",
  U: "..-",
  V: "...-",
  W: ".--",
  X: "-..-",
  Y: "-.--",
  Z: "--..",
});

const NUMBERS = toCards({
  0: "-----",
  1: ".----",
  2: "..---",
  3: "...--",
  4: "....-",
  5: ".....",
  6: "-....",
  7: "--...",
  8: "---..",
  9: "----.",
});

export const DECKS: Record<DeckId, MorseCard[]> = {
  letters: LETTERS,
  numbers: NUMBERS,
  all: [...LETTERS, ...NUMBERS],
};

/** How many other cards come up before a missed card does again. */
const RETRY_GAP = 3;

export function shuffle<T>(items: readonly T[], random = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Takes the first card off the queue, and puts it back further down if missed. */
export function gradeFirst(queue: MorseCard[], knewIt: boolean): MorseCard[] {
  const [card, ...rest] = queue;
  if (!card || knewIt) return rest;
  return [...rest.slice(0, RETRY_GAP), card, ...rest.slice(RETRY_GAP)];
}

/** `.-` becomes "dot dash", for screen readers. */
export function describeCode(code: string): string {
  return Array.from(code, (mark) => (mark === "." ? "dot" : "dash")).join(" ");
}

/** When each tone starts and how long it lasts, in dot lengths. */
export function toneTimings(
  code: string,
): { start: number; duration: number }[] {
  let start = 0;
  return Array.from(code, (mark) => {
    const duration = mark === "." ? 1 : 3;
    const tone = { start, duration };
    start += duration + 1;
    return tone;
  });
}
