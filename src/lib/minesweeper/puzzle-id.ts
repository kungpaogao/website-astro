import { PATTERN_IDS, type PatternId } from "./types";

/**
 * Opaque ids so a mixed puzzle does not spell out its pattern in the URL.
 * Bump VERSION when the generator or the order of PATTERN_IDS changes, because
 * old links would otherwise open a different board.
 */
const VERSION = "1";
const PATTERN_STRIDE = 32;
const MAX_SEED = 4294967295;

export function encodePuzzleId(pattern: PatternId, seed: number): string {
  const packed = seed * PATTERN_STRIDE + PATTERN_IDS.indexOf(pattern);
  return VERSION + packed.toString(36);
}

export function decodePuzzleId(
  id: string,
): { pattern: PatternId; seed: number } | undefined {
  if (id.length < 2 || id[0] !== VERSION) return undefined;
  const packedText = id.slice(1);
  if (!/^[0-9a-z]+$/.test(packedText)) return undefined;

  const packed = Number.parseInt(packedText, 36);
  if (!Number.isSafeInteger(packed) || packed < 0) return undefined;

  const patternIndex = packed % PATTERN_STRIDE;
  const seed = (packed - patternIndex) / PATTERN_STRIDE;
  if (seed > MAX_SEED) return undefined;

  const pattern = PATTERN_IDS[patternIndex];
  if (!pattern) return undefined;
  if (encodePuzzleId(pattern, seed) !== id) return undefined;
  return { pattern, seed };
}
