/**
 * Where the trees stand.
 *
 * Every site has a fixed place and a fixed rank, and the density decides how
 * far down the ranking trees are planted. Turning the density up therefore adds
 * trees between the ones already there and never moves one.
 */

import { hashCell } from "./random";

/** Meters between neighboring sites when every site is planted. */
const SITE_SPACING = 3.8;
const SITE_JITTER = 1;

export const MIN_SCALE = 0.86;
export const MAX_SCALE = 1.1;

/** Trees per 100 m² with every site planted. */
export const MAX_DENSITY = 100 / (SITE_SPACING * SITE_SPACING);

/** An ordering of a 4 × 4 block that stays evenly spread at every length. */
const RANKS = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export interface PlantedTree {
  x: number;
  z: number;
  turn: number;
  scale: number;
  /** 0 for a sapling that has just appeared, 1 once it is fully grown. */
  growth: number;
  variant: number;
  seed: number;
}

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const modulo = (n: number, m: number) => ((n % m) + m) % m;

/**
 * Moves a point inside the clearing to the closest edge of it. The trees around
 * it then lean over the middle, which a gap in the planting would leave bare.
 */
function stepAside(x: number, z: number, clearing: Bounds): [number, number] {
  const { minX, maxX, minZ, maxZ } = clearing;
  if (x <= minX || x >= maxX || z <= minZ || z >= maxZ) return [x, z];
  const nearest = Math.min(x - minX, maxX - x, z - minZ, maxZ - z);
  if (nearest === x - minX) return [minX, z];
  if (nearest === maxX - x) return [maxX, z];
  if (nearest === z - minZ) return [x, minZ];
  return [x, maxZ];
}

/** Every tree that stands inside `area`. None stands inside `clearing`. */
export function plantTrees(
  density: number,
  area: Bounds,
  clearing: Bounds,
  variants: number,
): PlantedTree[] {
  const share = density / MAX_DENSITY;
  const trees: PlantedTree[] = [];

  const reach = SITE_JITTER;
  const site = (meters: number) => Math.floor(meters / SITE_SPACING);
  const i0 = site(Math.min(area.minX, clearing.minX) - reach);
  const i1 = site(Math.max(area.maxX, clearing.maxX) + reach);
  const j0 = site(Math.min(area.minZ, clearing.minZ) - reach);
  const j1 = site(Math.max(area.maxZ, clearing.maxZ) + reach);

  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const order = RANKS[modulo(j, 4) * 4 + modulo(i, 4)];
      const rank = (order + hashCell(i, j, 1)) / 16;
      const growth = Math.min(1, (share - rank) / 0.05);
      if (growth <= 0) continue;

      const [x, z] = stepAside(
        (i + 0.5) * SITE_SPACING + (hashCell(i, j, 2) * 2 - 1) * SITE_JITTER,
        (j + 0.5) * SITE_SPACING + (hashCell(i, j, 3) * 2 - 1) * SITE_JITTER,
        clearing,
      );
      if (x < area.minX || x > area.maxX || z < area.minZ || z > area.maxZ) {
        continue;
      }

      trees.push({
        x,
        z,
        turn: hashCell(i, j, 4) * Math.PI * 2,
        scale: MIN_SCALE + hashCell(i, j, 5) * (MAX_SCALE - MIN_SCALE),
        growth,
        variant: Math.floor(hashCell(i, j, 6) * variants),
        seed: hashCell(i, j, 7),
      });
    }
  }
  return trees;
}
