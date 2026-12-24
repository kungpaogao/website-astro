import { createRandom } from "./random";

export const GRAIN_SIZE = 512;

/** Slope in red and green, tone in blue. Tiles in both directions. */
export function grainPixels(): Uint8Array<ArrayBuffer> {
  const size = GRAIN_SIZE;
  const height = tiledNoise(size, 7, [128, 64, 32, 16, 8], 0.72);
  const tone = tiledNoise(size, 19, [96, 48, 16, 8, 4], 1.1);
  const pixels = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) =>
    height[((y + size) % size) * size + ((x + size) % size)];
  const byte = (value: number) =>
    Math.max(0, Math.min(255, Math.round((value * 0.5 + 0.5) * 255)));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      pixels[i] = byte((at(x + 1, y) - at(x - 1, y)) * 2.2);
      pixels[i + 1] = byte((at(x, y + 1) - at(x, y - 1)) * 2.2);
      pixels[i + 2] = byte(tone[y * size + x] * 1.4);
      pixels[i + 3] = 255;
    }
  }
  return pixels;
}

/** Value noise summed over `cells` grids, roughly within -1 to 1. */
function tiledNoise(
  size: number,
  seed: number,
  cells: number[],
  falloff: number,
): Float32Array {
  const random = createRandom(seed);
  const result = new Float32Array(size * size);
  let weight = 1;
  let total = 0;
  for (const count of cells) {
    const grid = Float32Array.from(
      { length: count * count },
      () => random() * 2 - 1,
    );
    for (let y = 0; y < size; y++) {
      const v = (y / size) * count;
      const j = Math.floor(v);
      const fy = (v - j) * (v - j) * (3 - 2 * (v - j));
      for (let x = 0; x < size; x++) {
        const u = (x / size) * count;
        const i = Math.floor(u);
        const fx = (u - i) * (u - i) * (3 - 2 * (u - i));
        const i1 = (i + 1) % count;
        const j1 = (j + 1) % count;
        const top = grid[j * count + i] * (1 - fx) + grid[j * count + i1] * fx;
        const bottom =
          grid[j1 * count + i] * (1 - fx) + grid[j1 * count + i1] * fx;
        result[y * size + x] += weight * (top * (1 - fy) + bottom * fy);
      }
    }
    total += weight;
    weight *= falloff;
  }
  return result.map((value) => value / total);
}
