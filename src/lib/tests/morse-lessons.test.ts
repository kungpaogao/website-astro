import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LESSON_CARDS,
  loadProgress,
  newProgress,
  pickCard,
  recordAnswer,
  rightCount,
  saveProgress,
  type Progress,
} from "../morse-lessons";

function answerMany(progress: Progress, results: boolean[]): Progress {
  return results.reduce(
    (current, right) => recordAnswer(current, { symbol: "K", right }),
    progress,
  );
}

const ready: Progress = { unlocked: 2, introduced: 2, recent: [] };
const right = (count: number) => Array<boolean>(count).fill(true);

function stubStorage(value: string | null) {
  const store = { value };
  vi.stubGlobal("window", {
    localStorage: {
      getItem: () => store.value,
      setItem: (_: string, next: string) => void (store.value = next),
    },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("Morse lessons", () => {
  it("teaches each letter and number once, K and M first", () => {
    expect(new Set(LESSON_CARDS.map((card) => card.symbol)).size).toBe(36);
    expect(LESSON_CARDS.slice(0, 2).map((card) => card.symbol)).toEqual([
      "K",
      "M",
    ]);
  });

  it("unlocks one character at 18 of the last 20", () => {
    expect(answerMany(ready, right(19)).unlocked).toBe(2);

    const passed = answerMany(ready, [false, false, ...right(18)]);
    expect(passed).toEqual({ unlocked: 3, introduced: 2, recent: [] });

    const short = answerMany(ready, [false, false, false, ...right(17)]);
    expect(short.unlocked).toBe(2);
    expect(rightCount(short)).toBe(17);
    expect(answerMany(short, right(1)).unlocked).toBe(3);
  });

  it("stops at the last character", () => {
    const all: Progress = { unlocked: 36, introduced: 36, recent: [] };
    const after = answerMany(all, right(25));
    expect(after.unlocked).toBe(36);
    expect(after.recent).toHaveLength(20);
  });

  it("asks only for introduced characters, and most often for the newest", () => {
    const progress: Progress = { unlocked: 9, introduced: 9, recent: [] };
    const counts = new Map<string, number>();
    for (let i = 0; i < 1200; i += 1) {
      const { symbol } = pickCard(progress, () => i / 1200);
      counts.set(symbol, (counts.get(symbol) ?? 0) + 1);
    }
    expect([...counts.keys()].join("")).toBe("KMURESNAP");
    expect(counts.get("P")).toBe(400);
    expect(counts.get("K")).toBe(100);
  });

  it("asks more often for a character that was missed", () => {
    const progress = recordAnswer(ready, { symbol: "K", right: false });
    expect(pickCard(progress, () => 0.6).symbol).toBe("K");
    expect(pickCard(ready, () => 0.6).symbol).toBe("M");
  });

  it("saves progress, and ignores junk or blocked storage", () => {
    stubStorage(null);
    expect(loadProgress()).toEqual(newProgress());
    const progress = answerMany(ready, right(3));
    saveProgress(progress);
    expect(loadProgress()).toEqual(progress);

    for (const junk of ["{", "null", '{"unlocked":99}']) {
      stubStorage(junk);
      expect(loadProgress()).toEqual(newProgress());
    }

    vi.stubGlobal("window", {
      get localStorage(): Storage {
        throw new Error("Access denied");
      },
    });
    expect(() => saveProgress(progress)).not.toThrow();
    expect(loadProgress()).toEqual(newProgress());
  });
});
