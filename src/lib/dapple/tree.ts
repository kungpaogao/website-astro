/**
 * Grows a broadleaf tree: a trunk, limbs that fill a rounded crown, and flat
 * sprays of leaves. The sprays matter more than the leaf shape does, because
 * the clumps and gaps between them decide where the light gets through.
 */

import { createRandom, type Random } from "./random";
import { add, cross, normalize, rotate, type Vec3 } from "./vec";

/** Both leaves and wood are stored as four RGBA texels per item. */
export const FLOATS_PER_ITEM = 16;

/** One for each of the tree shapes that a grove is planted with. */
export const TREE_SEEDS = [11, 23, 42];

/** Nothing in an unscaled tree grows above this. */
export const CANOPY_TOP = 13.7;
/** About where most leaves are. */
export const CANOPY_MIDDLE = 8;
/** Nothing in an unscaled tree reaches farther from its trunk than this. */
export const CROWN_REACH = 6.6;

const TREE_HEIGHT = 11.8;
const CROWN_BASE = 3.6;

export interface Chunk {
  center: Vec3;
  radius: number;
  leafStart: number;
  leafCount: number;
  woodStart: number;
  woodCount: number;
}

export interface TreeModel {
  /**
   * Per leaf: base and length; axis and width; normal and rank; limb phase,
   * limb flex, twig phase, twig flex.
   */
  leaves: Float32Array;
  /**
   * Per segment: start and radius; end and radius; start flex as for a leaf;
   * limb and twig flex at the end.
   */
  wood: Float32Array;
  leafCount: number;
  woodCount: number;
  /** In drawing order. Each owns one consecutive run of leaves and of wood. */
  chunks: Chunk[];
}

const UP: Vec3 = [0, 1, 0];

interface Growth {
  leaves: number[][];
  wood: number[][];
}

interface Flex {
  limbPhase: number;
  limb: number;
  twigPhase: number;
  twig: number;
}

/** Radius of the crown at a height, widest a little below its middle. */
function crownRadius(y: number): number {
  const t = (y - CROWN_BASE) / (TREE_HEIGHT - CROWN_BASE);
  if (t <= 0 || t >= 1) return 0.3;
  return 4.9 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.6);
}

function jitter(random: Random, amount: number): number {
  return (random() + random() - 1) * amount;
}

function bend(direction: Vec3, random: Random, amount: number): Vec3 {
  return normalize([
    direction[0] + jitter(random, amount),
    direction[1] + jitter(random, amount),
    direction[2] + jitter(random, amount),
  ]);
}

function pushWood(
  out: Growth,
  a: Vec3,
  ra: number,
  b: Vec3,
  rb: number,
  fa: Flex,
  fb: Flex,
) {
  out.wood.push([
    ...a,
    ra,
    ...b,
    rb,
    fa.limbPhase,
    fa.limb,
    fa.twigPhase,
    fa.twig,
    fb.limb,
    fb.twig,
    0,
    0,
  ]);
}

function growTwig(
  out: Growth,
  random: Random,
  start: Vec3,
  direction: Vec3,
  length: number,
  base: Flex,
) {
  const twigPhase = random() * Math.PI * 2;
  const steps = 2;
  const stepLength = length / steps;
  let position = start;
  let heading = direction;
  let flex: Flex = { ...base, twigPhase, twig: 0 };

  for (let i = 0; i < steps; i++) {
    const next = add(position, heading, stepLength);
    const nextFlex = { ...flex, twig: ((i + 1) / steps) * length };
    pushWood(
      out,
      position,
      0.0028 - 0.0008 * i,
      next,
      0.002 - 0.0008 * i,
      flex,
      nextFlex,
    );
    position = next;
    flex = nextFlex;
    heading = bend(heading, random, 0.25);
  }

  const lateral = normalize(cross(UP, direction));
  const spacing = 0.045;
  const count = Math.max(3, Math.round(length / spacing));
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const terminal = i === count;
    const sideways = terminal ? 0 : i % 2 === 0 ? 1 : -1;
    const at = add(start, direction, length * (0.12 + 0.88 * t));

    let axis = rotate(
      direction,
      UP,
      sideways * (0.85 + jitter(random, 0.5)) + jitter(random, 0.2),
    );
    axis = normalize([
      axis[0],
      axis[1] * 0.4 - 0.18 + jitter(random, 0.45),
      axis[2],
    ]);

    const tilted = normalize([
      jitter(random, 0.85) + lateral[0] * sideways * 0.15,
      1,
      jitter(random, 0.85) + lateral[2] * sideways * 0.15,
    ]);
    const across = normalize(cross(axis, tilted));
    const normal = cross(across, axis);

    const size = 0.066 + random() * 0.036;
    out.leaves.push([
      ...add(at, axis, 0.012),
      size,
      ...axis,
      size * (0.56 + random() * 0.14),
      ...normal,
      0,
      base.limbPhase,
      base.limb,
      twigPhase,
      length * (0.12 + 0.88 * t),
    ]);
  }
}

function growBranch(
  out: Growth,
  random: Random,
  start: Vec3,
  direction: Vec3,
  length: number,
  radius: number,
  base: Flex,
) {
  const steps = Math.max(2, Math.round(length / 0.3));
  const stepLength = length / steps;
  let position = start;
  let heading = direction;
  let flex = base;
  let turn = random() < 0.5 ? 1 : -1;
  let sinceTwig = random() * 0.1;

  for (let i = 0; i < steps; i++) {
    const next = add(position, heading, stepLength);
    const nextFlex = { ...flex, limb: flex.limb + stepLength };
    const r0 = radius * (1 - (0.8 * i) / steps);
    const r1 = radius * (1 - (0.8 * (i + 1)) / steps);
    pushWood(out, position, r0, next, r1, flex, nextFlex);

    while (sinceTwig < stepLength) {
      const twigDirection = rotate(
        heading,
        UP,
        turn * (0.8 + jitter(random, 0.4)),
      );
      growTwig(
        out,
        random,
        add(position, heading, sinceTwig),
        normalize([
          twigDirection[0],
          twigDirection[1] * 0.6 + jitter(random, 0.35),
          twigDirection[2],
        ]),
        0.2 + random() * 0.2,
        { ...flex, limb: flex.limb + sinceTwig },
      );
      turn = -turn;
      sinceTwig += 0.06 + random() * 0.04;
    }
    sinceTwig -= stepLength;

    position = next;
    flex = nextFlex;
    heading = bend(heading, random, 0.3);
    heading = normalize([heading[0], heading[1] - 0.04, heading[2]]);
  }
  growTwig(out, random, position, heading, 0.28, flex);
}

export function growTree(seed: number): TreeModel {
  const random = createRandom(seed);
  const groups: Growth[] = [];

  const still: Flex = { limbPhase: 0, limb: 0, twigPhase: 0, twig: 0 };
  const trunk: Growth = { leaves: [], wood: [] };
  const trunkPoints: Vec3[] = [];
  const trunkRadius = (y: number) =>
    0.012 +
    0.13 * Math.pow(Math.max(0, 1 - y / (TREE_HEIGHT - 0.6)), 0.85) +
    0.09 * Math.exp(-y * 5);

  const trunkStep = 0.4;
  let position: Vec3 = [0, 0, 0];
  let heading: Vec3 = bend(UP, random, 0.1);
  while (position[1] < TREE_HEIGHT - 0.8) {
    trunkPoints.push(position);
    const next = add(position, heading, trunkStep);
    pushWood(
      trunk,
      position,
      trunkRadius(position[1]),
      next,
      trunkRadius(next[1]),
      still,
      still,
    );
    position = next;
    heading = normalize(add(bend(heading, random, 0.22), UP, 0.25));
  }
  trunkPoints.push(position);
  groups.push(trunk);

  const trunkAt = (y: number): Vec3 => {
    const index = trunkPoints.findIndex((point) => point[1] > y);
    if (index <= 0) return trunkPoints[trunkPoints.length - 1];
    const a = trunkPoints[index - 1];
    const b = trunkPoints[index];
    return add(a, add(b, a, -1), (y - a[1]) / (b[1] - a[1]));
  };

  const limbs = 30;
  let around = random() * Math.PI * 2;
  for (let i = 0; i < limbs; i++) {
    const t = i / (limbs - 1);
    const y =
      CROWN_BASE + 0.3 + Math.pow(t, 0.95) * (TREE_HEIGHT - CROWN_BASE - 1.3);
    around += 2.39996 + jitter(random, 0.6);
    const pitch = 0.2 + 0.95 * t * t + jitter(random, 0.15);
    let direction: Vec3 = normalize([
      Math.cos(around) * Math.cos(pitch),
      Math.sin(pitch),
      Math.sin(around) * Math.cos(pitch),
    ]);

    const start = trunkAt(y);
    const limbPhase = random() * Math.PI * 2;
    const step = 0.27;
    const radius = 0.018 + 0.05 * (1 - t);
    const reach = Math.min(
      crownRadius(y + 0.5) * (0.82 + random() * 0.24) + 0.2,
      4.9,
    );
    const steps = Math.max(3, Math.round(reach / step));

    let at = start;
    let flex: Flex = { limbPhase, limb: 0, twigPhase: 0, twig: 0 };
    let turn = random() < 0.5 ? 1 : -1;
    let group: Growth = { leaves: [], wood: [] };

    for (let j = 0; j < steps; j++) {
      const along = j / steps;
      const next = add(at, direction, step);
      const nextFlex = { ...flex, limb: flex.limb + step };
      pushWood(
        group,
        at,
        radius * (1 - 0.85 * along),
        next,
        radius * (1 - (0.85 * (j + 1)) / steps),
        flex,
        nextFlex,
      );

      if (along > 0.12) {
        const branchDirection = rotate(
          direction,
          UP,
          turn * (0.95 + jitter(random, 0.4)),
        );
        growBranch(
          group,
          random,
          next,
          normalize([
            branchDirection[0],
            branchDirection[1] * 0.7 + 0.05 + jitter(random, 0.4),
            branchDirection[2],
          ]),
          0.3 + (1 - along) * reach * 0.34 * (0.7 + random() * 0.6),
          radius * 0.4 * (1 - 0.6 * along),
          nextFlex,
        );
        turn = -turn;
      }

      at = next;
      flex = nextFlex;
      direction = bend(direction, random, 0.2);
      if (group.leaves.length > 480) {
        groups.push(group);
        group = { leaves: [], wood: [] };
      }
    }
    growBranch(group, random, at, direction, 0.4, radius * 0.2, flex);
    groups.push(group);
  }

  return pack(groups, random);
}

/** Smallest sphere about the middle of the bounding box, sway excluded. */
function bound(group: Growth): { center: Vec3; radius: number } {
  const low: Vec3 = [Infinity, Infinity, Infinity];
  const high: Vec3 = [-Infinity, -Infinity, -Infinity];
  const include = (x: number, y: number, z: number, pad: number) => {
    [x, y, z].forEach((value, axis) => {
      low[axis] = Math.min(low[axis], value - pad);
      high[axis] = Math.max(high[axis], value + pad);
    });
  };
  for (const leaf of group.leaves) include(leaf[0], leaf[1], leaf[2], leaf[3]);
  for (const wood of group.wood) {
    include(wood[0], wood[1], wood[2], wood[3]);
    include(wood[4], wood[5], wood[6], wood[7]);
  }
  return {
    center: [
      (low[0] + high[0]) / 2,
      (low[1] + high[1]) / 2,
      (low[2] + high[2]) / 2,
    ],
    radius:
      Math.hypot(high[0] - low[0], high[1] - low[1], high[2] - low[2]) / 2,
  };
}

function pack(groups: Growth[], random: Random): TreeModel {
  const leaves: number[][] = [];
  const wood: number[][] = [];
  const chunks: Chunk[] = [];

  for (const group of groups) {
    for (let i = group.leaves.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [group.leaves[i], group.leaves[j]] = [group.leaves[j], group.leaves[i]];
    }
    // Leaves are shuffled and then ranked, so drawing only the first part of a
    // chunk thins the foliage evenly.
    group.leaves.forEach((leaf, i) => {
      leaf[11] = (i + 0.5) / group.leaves.length;
    });
    chunks.push({
      ...bound(group),
      leafStart: leaves.length,
      leafCount: group.leaves.length,
      woodStart: wood.length,
      woodCount: group.wood.length,
    });
    leaves.push(...group.leaves);
    wood.push(...group.wood);
  }

  return {
    leaves: new Float32Array(leaves.flat()),
    wood: new Float32Array(wood.flat()),
    leafCount: leaves.length,
    woodCount: wood.length,
    chunks,
  };
}
