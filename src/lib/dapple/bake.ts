/**
 * Draws the canopy to images on the CPU, for the version of the page that has
 * no JavaScript. The slices are the ones that the WebGL version draws in still
 * air, but seen on the ground along the preset's sun instead of in the plane
 * square to it, so that CSS can place them with a plain translation.
 */

import {
  MAX_DENSITY,
  MAX_SCALE,
  plantTrees,
  type Bounds,
  type PlantedTree,
} from "./grove";
import type { Scene } from "./renderer";
import {
  crownSlices,
  sliceCoordinate,
  sliceHeight,
  SLICES,
  TRUNK_CHANNELS,
  type Crown,
} from "./slices";
import { SUN_RADIUS } from "./sun";
import {
  CANOPY_TOP,
  CROWN_REACH,
  FLOATS_PER_ITEM,
  growTree,
  TREE_SEEDS,
  type TreeModel,
} from "./tree";
import { cross, normalize, type Vec3 } from "./vec";

/** Pixels per meter while drawing the lowest leaves, about 20 along each. */
const FINE = 250;

export interface Slab {
  /** Meters above the ground at which the whole slice is taken to hang. */
  height: number;
  /** Pixels along a side. */
  size: number;
  /** How much light gets past, from 0 to 1. Repeats in both directions. */
  through: Float32Array;
}

/** The shadow of a trunk, as points along it from the ground up. */
export interface Trunk {
  x: number;
  z: number;
  points: Array<{
    height: number;
    along: number;
    aside: number;
    radius: number;
  }>;
}

export interface Bake {
  /** Meters along a side of the tile that every slab covers. */
  tile: number;
  slabs: Slab[];
  /** The same slabs before the blur, to measure the light with. */
  sharp: Slab[];
  trunks: Trunk[];
}

export interface BakeOptions {
  tile: number;
  rays: number;
  /** Width over height of the window whose grove is copied. */
  aspect: number;
  maxSpan: number;
  /** Trunks are left out of the slabs below this height. */
  trunkTop: number;
  /** The lowest sun for which every trunk that can come into view is listed. */
  lowestSun: number;
}

interface Canvas {
  height: number;
  /** Standard deviation of the blur that follows, in meters. */
  softness: number;
  size: number;
  /** Per meter. */
  pixels: number;
  /** Half of the tile, in meters. */
  half: number;
  data: Float32Array;
}

let models: TreeModel[] | undefined;

export function bakeCanopy(scene: Scene, options: BakeOptions): Bake {
  const { tile, rays, aspect, maxSpan, trunkTop } = options;
  models ??= TREE_SEEDS.map((seed) => growTree(seed));

  const crown = crownSlices(scene.lift);
  const canvases = Array.from(
    { length: SLICES - TRUNK_CHANNELS },
    (_, index): Canvas => {
      const height = sliceHeight(index + TRUNK_CHANNELS + 0.5, crown);
      // Each ray stands for its share of the disc, so a slab is blurred by
      // about the distance between neighboring rays at its height.
      const radius = (height * SUN_RADIUS) / Math.sin(scene.elevation);
      const softness =
        (1.2 * radius) / Math.sqrt(rays * Math.sin(scene.elevation));
      const pixels = Math.min(FINE, 3 / softness);
      const size = Math.round(tile * pixels);
      return {
        height,
        softness,
        size,
        pixels: size / tile,
        half: tile / 2,
        data: new Float32Array(size * size).fill(1),
      };
    },
  );

  const cot = 1 / Math.tan(scene.elevation);
  const shift: [number, number] = [
    cot * Math.cos(scene.azimuth),
    cot * Math.sin(scene.azimuth),
  ];
  const clearing = clearingFor(maxSpan, aspect);
  const planted = (reach: number) =>
    plantTrees(
      Math.min(scene.density, MAX_DENSITY),
      grow(clearing, reach),
      clearing,
      models!.length,
    );

  const highest = CANOPY_TOP * MAX_SCALE + scene.lift;
  const near = CROWN_REACH * MAX_SCALE + tile / 2 + highest * cot;
  for (const tree of planted(near)) {
    drawTree(canvases, tree, scene, crown, shift, trunkTop);
  }

  const slabs = canvases.map((canvas): Slab => {
    const size = Math.min(
      canvas.size,
      Math.ceil((tile / canvas.softness) * 1.3),
    );
    const blurred = blur(
      canvas.data,
      canvas.size,
      canvas.softness * canvas.pixels,
    );
    return {
      height: canvas.height,
      size,
      through: shrink(blurred, canvas.size, size),
    };
  });

  const far = highest / Math.tan(options.lowestSun);
  const trunks = planted(far).map((tree) => trunkOf(tree, scene, crown, shift));
  const sharp = canvases.map(({ height, size, data }) => ({
    height,
    size,
    through: data,
  }));
  return { tile, slabs, sharp, trunks };
}

/** No trunk stands here in the WebGL version, at any zoom. */
function clearingFor(maxSpan: number, aspect: number): Bounds {
  const x = (maxSpan / 2) * Math.min(1, aspect) + 0.35;
  const z = (maxSpan / 2) * Math.min(1, 1 / aspect) + 0.35;
  return { minX: -x, maxX: x, minZ: -z, maxZ: z };
}

const grow = (bounds: Bounds, by: number): Bounds => ({
  minX: bounds.minX - by,
  maxX: bounds.maxX + by,
  minZ: bounds.minZ - by,
  maxZ: bounds.maxZ + by,
});

const smoothstep = (low: number, high: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - low) / (high - low)));
  return t * t * (3 - 2 * t);
};

const lift = (height: number, scene: Scene, crown: Crown) =>
  height + scene.lift * Math.min(1, height / (crown.floor - scene.lift));

const treeScale = (tree: PlantedTree) => tree.scale * (0.5 + 0.5 * tree.growth);

function turner(tree: PlantedTree) {
  const c = Math.cos(tree.turn);
  const s = Math.sin(tree.turn);
  return (x: number, y: number, z: number): Vec3 => [
    c * x + s * z,
    y,
    c * z - s * x,
  ];
}

function drawTree(
  canvases: Canvas[],
  tree: PlantedTree,
  scene: Scene,
  crown: Crown,
  [shiftX, shiftZ]: [number, number],
  trunkTop: number,
) {
  const model = models![tree.variant];
  const scale = treeScale(tree);
  const turned = turner(tree);
  const foliage = scene.foliage * Math.min(1, tree.growth * 3);
  const canvasAt = (height: number) =>
    canvases[
      Math.min(
        canvases.length - 1,
        Math.max(
          0,
          Math.floor(sliceCoordinate(height, crown)) - TRUNK_CHANNELS,
        ),
      )
    ];
  const land = (p: Vec3): [number, number] => [
    p[0] * scale + tree.x - lift(p[1] * scale, scene, crown) * shiftX,
    p[2] * scale + tree.z - lift(p[1] * scale, scene, crown) * shiftZ,
  ];
  const slant = (v: Vec3): [number, number] => [
    v[0] - v[1] * shiftX,
    v[2] - v[1] * shiftZ,
  ];

  const { leaves, wood, chunks } = model;
  const edge = canvases[0].half + 0.3;
  for (let i = 0; i < leaves.length; i += FLOATS_PER_ITEM) {
    const open = smoothstep(0, 0.08, foliage * 1.08 - leaves[i + 11]);
    if (open <= 0) continue;
    const at = land(turned(leaves[i], leaves[i + 1], leaves[i + 2]));
    if (Math.abs(at[0]) > edge || Math.abs(at[1]) > edge) continue;
    const size = open * scale * scene.leafSize;
    const axis = turned(leaves[i + 4], leaves[i + 5], leaves[i + 6]);
    const normal = turned(leaves[i + 8], leaves[i + 9], leaves[i + 10]);
    const across = cross(normalize(axis), normal);
    const length = size * leaves[i + 3];
    const half = (size * leaves[i + 7]) / 2;
    const height = lift(leaves[i + 1] * scale, scene, crown);
    drawLeaf(
      canvasAt(height),
      at,
      slant(axis).map((d) => d * length) as [number, number],
      slant(across).map((d) => d * half) as [number, number],
    );
  }

  const trunkEnd = chunks[0].woodCount * FLOATS_PER_ITEM;
  for (let i = 0; i < wood.length; i += FLOATS_PER_ITEM) {
    const middle = lift(
      ((wood[i + 1] + wood[i + 5]) / 2) * scale,
      scene,
      crown,
    );
    if (i < trunkEnd && middle < trunkTop) continue;
    drawWood(
      canvasAt(middle),
      land(turned(wood[i], wood[i + 1], wood[i + 2])),
      wood[i + 3] * scale,
      land(turned(wood[i + 4], wood[i + 5], wood[i + 6])),
      wood[i + 7] * scale,
    );
  }
}

/**
 * Visits the pixels of a box around the middle of the tile. A box that crosses
 * an edge comes back in on the other side. One that is outside is skipped.
 */
function eachPixel(
  { data, size, pixels, half }: Canvas,
  [x0, z0, x1, z1]: [number, number, number, number],
  cover: (x: number, z: number) => number,
) {
  if (Math.abs((x0 + x1) / 2) > half || Math.abs((z0 + z1) / 2) > half) return;
  const from = (v: number) => Math.floor((v + half) * pixels);
  const [i0, i1, j0, j1] = [from(x0), from(x1), from(z0), from(z1)];
  for (let j = j0; j <= j1; j++) {
    const row = ((j + size) % size) * size;
    const z = (j + 0.5) / pixels - half;
    for (let i = i0; i <= i1; i++) {
      const alpha = cover((i + 0.5) / pixels - half, z);
      if (alpha > 0) data[row + ((i + size) % size)] *= Math.max(0, 1 - alpha);
    }
  }
}

/** The outline is the one in the leaf shader. */
function drawLeaf(
  canvas: Canvas,
  [bx, bz]: [number, number],
  [ax, az]: [number, number],
  [cx, cz]: [number, number],
) {
  const area = ax * cz - az * cx;
  if (Math.abs(area) < 1e-7) return;
  const softness = Math.max(
    (Math.abs(ax / area) + Math.abs(az / area)) / canvas.pixels,
    1e-4,
  );
  const left = Math.min(0, ax) - Math.abs(cx);
  const right = Math.max(0, ax) + Math.abs(cx);
  const top = Math.min(0, az) - Math.abs(cz);
  const bottom = Math.max(0, az) + Math.abs(cz);
  eachPixel(canvas, [bx + left, bz + top, bx + right, bz + bottom], (x, z) => {
    const dx = x - bx;
    const dz = z - bz;
    const t = (dx * cz - dz * cx) / area;
    if (t <= 0 || t >= 1) return 0;
    const aside = Math.abs((ax * dz - az * dx) / area);
    const outline = 2.79 * Math.pow(t, 0.65) * Math.pow(1 - t, 0.85);
    return Math.min(1, Math.max(0, (outline - aside) / softness + 0.5));
  });
}

function drawWood(
  canvas: Canvas,
  [ax, az]: [number, number],
  ra: number,
  [bx, bz]: [number, number],
  rb: number,
) {
  const { pixels } = canvas;
  const span = Math.max(Math.hypot(bx - ax, bz - az), 1e-5);
  const ux = (bx - ax) / span;
  const uz = (bz - az) / span;
  const pad = Math.max(ra, rb) + 1 / pixels;
  eachPixel(
    canvas,
    [
      Math.min(ax, bx) - pad,
      Math.min(az, bz) - pad,
      Math.max(ax, bx) + pad,
      Math.max(az, bz) + pad,
    ],
    (x, z) => {
      const along = (x - ax) * ux + (z - az) * uz;
      const t = Math.min(1, Math.max(0, along / span));
      const radius = ra + (rb - ra) * t;
      if (along < -radius / 2 || along > span + radius / 2) return 0;
      const aside = ((z - az) * ux - (x - ax) * uz) * pixels;
      const edge = radius * pixels;
      return Math.max(
        0,
        Math.min(aside + 0.5, edge) - Math.max(aside - 0.5, -edge),
      );
    },
  );
}

/** In a frame whose first axis points from the foot of the trunk to its shadow. */
function trunkOf(
  tree: PlantedTree,
  scene: Scene,
  crown: Crown,
  [shiftX, shiftZ]: [number, number],
): Trunk {
  const { wood, chunks } = models![tree.variant];
  const scale = treeScale(tree);
  const turned = turner(tree);
  const cot = Math.hypot(shiftX, shiftZ);
  const [ux, uz] = [-shiftX / cot, -shiftZ / cot];

  const points: Trunk["points"] = [];
  for (let i = 0; i < chunks[0].woodCount; i++) {
    const at = i * FLOATS_PER_ITEM;
    const height = lift(wood[at + 1] * scale, scene, crown);
    const [px, , pz] = turned(wood[at], wood[at + 1], wood[at + 2]);
    const x = px * scale - height * shiftX;
    const z = pz * scale - height * shiftZ;
    points.push({
      height,
      along: x * ux + z * uz,
      aside: z * ux - x * uz,
      radius: wood[at + 3] * scale,
    });
  }
  return { x: tree.x, z: tree.z, points };
}

/** Gaussian. The image repeats, so its edges blur into each other. */
export function blur(source: Float32Array, size: number, sigma: number) {
  const reach = Math.ceil(sigma * 3);
  const kernel = Array.from({ length: reach * 2 + 1 }, (_, i) =>
    Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)),
  );
  const total = kernel.reduce((sum, k) => sum + k, 0);
  const padded = new Float32Array(size + reach * 2);
  const pass = (from: Float32Array, step: number, stride: number) => {
    const to = new Float32Array(from.length);
    for (let line = 0; line < size; line++) {
      for (let i = 0; i < padded.length; i++) {
        padded[i] = from[line * stride + ((i - reach + size) % size) * step];
      }
      for (let i = 0; i < size; i++) {
        let sum = 0;
        for (let k = 0; k < kernel.length; k++)
          sum += kernel[k] * padded[i + k];
        to[line * stride + i * step] = sum / total;
      }
    }
    return to;
  };
  return pass(pass(source, 1, size), size, 1);
}

/** Averages the pixels of a square image that land in each new one. */
export function shrink(source: Float32Array, from: number, to: number) {
  if (from === to) return source;
  const ratio = from / to;
  // One axis at a time. Each pass also swaps the axes, so two restore them.
  const pass = (image: Float32Array, lines: number) => {
    const result = new Float32Array(to * lines);
    for (let i = 0; i < to; i++) {
      const start = i * ratio;
      const end = Math.min(from, start + ratio);
      for (let j = Math.floor(start); j < end; j++) {
        const share = (Math.min(j + 1, end) - Math.max(j, start)) / ratio;
        for (let line = 0; line < lines; line++) {
          result[i * lines + line] += image[line * from + j] * share;
        }
      }
    }
    return result;
  };
  return pass(pass(source, from), to);
}
