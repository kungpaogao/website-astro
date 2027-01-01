/**
 * The Koch method: learn characters by sound at full speed, two at first, and
 * add one more each time the current set is about 90% right.
 */
import { DECKS, type MorseCard } from "./morse";

/** The usual Koch order. It keeps characters that sound alike apart. */
const ORDER = "KMURESNAPTLWIJZFOYVG5Q92H38B47C1D60X";

export const LESSON_CARDS: MorseCard[] = Array.from(
  ORDER,
  (symbol) => DECKS.all.find((card) => card.symbol === symbol)!,
);

const FIRST_LESSON = 2;
export const WINDOW = 20;
export const PASS = 18;

const STORAGE_KEY = "morse.progress.v1";

export interface Answer {
  symbol: string;
  right: boolean;
}

export interface Progress {
  /** How many characters of the order are in play. */
  unlocked: number;
  /** How many of those have had their introduction. */
  introduced: number;
  /** The last answers since the newest character was unlocked. */
  recent: Answer[];
}

export function newProgress(): Progress {
  return { unlocked: FIRST_LESSON, introduced: 0, recent: [] };
}

export function rightCount(progress: Progress): number {
  return progress.recent.filter((answer) => answer.right).length;
}

export function recordAnswer(progress: Progress, answer: Answer): Progress {
  const recent = [...progress.recent, answer].slice(-WINDOW);
  const next = { ...progress, recent };
  const passed = rightCount(next) >= PASS;
  if (!passed || recent.length < WINDOW) return next;
  if (progress.unlocked >= LESSON_CARDS.length) return next;
  return { ...progress, unlocked: progress.unlocked + 1, recent: [] };
}

/**
 * Favors the newest character and the ones recently missed. The same character
 * can come twice in a row, because otherwise two characters would alternate.
 */
export function pickCard(progress: Progress, random = Math.random): MorseCard {
  const cards = LESSON_CARDS.slice(0, progress.introduced);
  const weights = cards.map((card, index) => {
    const isNewest = index === cards.length - 1;
    const misses = progress.recent.filter(
      (answer) => !answer.right && answer.symbol === card.symbol,
    ).length;
    return (isNewest ? Math.max(1, index / 2) : 1) + misses;
  });

  let point = random() * weights.reduce((sum, weight) => sum + weight, 0);
  const index = weights.findIndex((weight) => (point -= weight) < 0);
  return cards[index] ?? cards[cards.length - 1];
}

function isAnswer(value: unknown): value is Answer {
  if (typeof value !== "object" || value === null) return false;
  const answer = value as Record<string, unknown>;
  return typeof answer.symbol === "string" && typeof answer.right === "boolean";
}

function isCount(value: unknown, min: number, max: number): value is number {
  return (
    Number.isInteger(value) && Number(value) >= min && Number(value) <= max
  );
}

/** Storage is optional. Without it, the lessons start again on each visit. */
export function loadProgress(): Progress {
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "");
    const { unlocked, introduced, recent } = stored;
    if (
      isCount(unlocked, FIRST_LESSON, LESSON_CARDS.length) &&
      isCount(introduced, 0, unlocked) &&
      Array.isArray(recent)
    ) {
      return {
        unlocked,
        introduced,
        recent: recent.filter(isAnswer).slice(-WINDOW),
      };
    }
  } catch {
    // Nothing stored, junk, or a browser that refuses storage.
  }
  return newProgress();
}

export function saveProgress(progress: Progress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // The lesson still works, but the next visit starts again.
  }
}
