/**
 * Everything the version of the page without JavaScript needs to know about a
 * preset: the images it stacks up and the numbers in its style sheet.
 *
 * Each ray to the sun is one element. It multiplies the slabs of the canopy
 * with `background-blend-mode`, each moved to where that ray crosses it. The
 * rays are then added up with `mix-blend-mode: screen`. Screening a color w onto
 * a color y gives 1 - (1 - y)(1 - w), so many rays give 1 - exp(-k · light),
 * which is the tone curve of the WebGL version.
 */

import { bakeCanopy, blur, shrink, type Slab, type Trunk } from "./bake";
import { GRAIN_SIZE, grainPixels } from "./grain";
import { toBearing, type Preset } from "./presets";
import { MAX_SPAN } from "./renderer";
import {
  DEGREES,
  MOON_RADIUS,
  moonOffset,
  sampleSun,
  SUN_RADIUS,
  sunColor,
  type Rgb,
} from "./sun";

export const RAYS = 24;
/** For measuring the light that the page should show. */
const EXACT_RAYS = 64;
/** Width over height of the window that both versions match exactly. */
const ASPECT = 1.6;
/** From the middle to a corner, over half of the longer side. */
const CORNER = Math.hypot(1, 1 / ASPECT);
/**
 * Up to this height, before any lift, trunks are polygons. Above it they are in
 * the slabs, because a trunk and the gaps next to it block the same rays.
 */
const TRUNK_TOP = 6;
/** Meters along a side of each tile of the ground texture, as in the shader. */
export const GRAIN_TILES = { fine: 1 / 1.9, broad: 1 / 0.31 };

export const HEIGHT_RANGE = { min: 35, max: 80 };
/** Degrees the sun may turn either way from where the slabs were drawn. */
export const SUN_TURN = 60;
export const ECLIPSE_RANGE = { min: 0, max: 90 };

const ALBEDO: Rgb = [0.8, 0.765, 0.715];
const LEAF_GLOW: Rgb = [0.014, 0.018, 0.008];

export interface Picture {
  size: number;
  channels: 1 | 3;
  /** From 0 to 1. */
  values: Float32Array;
  lossless: boolean;
}

export interface Ray {
  /**
   * A point on the disc, along and across the way the moon comes from. `across`
   * and `chord`, half the width of the disc there, stay fixed in an eclipse.
   * `along` is a fraction of what the moon leaves of the chord.
   */
  across: number;
  chord: number;
  along: number;
  /** Relative brightness for red, green and blue, 1 on average. */
  weight: Rgb;
}

/** The same stretch of every trunk, with one blur. */
export interface TrunkPart {
  /** Of its middle, in meters. */
  height: number;
  /** Also in the slabs, so only of use once the sun has moved. */
  isInSlabs: boolean;
  trunks: Trunk[];
}

export interface CssScene {
  preset: Preset;
  bearing: number;
  tile: number;
  slabs: Slab[];
  trunks: TrunkPart[];
  rays: Ray[];
  /** How strongly full sunlight exposes the picture, for each channel. */
  strength: Rgb;
  pictures: Record<string, Picture>;
}

const mapRgb = (map: (channel: number) => number): Rgb => [
  map(0),
  map(1),
  map(2),
];

const smoothstep = (low: number, high: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - low) / (high - low)));
  return t * t * (3 - 2 * t);
};

const toSrgb = (x: number) =>
  x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;

/** What `mix-blend-mode: soft-light` makes of a color under white. */
const underWhite = (x: number) =>
  x <= 0.25 ? ((16 * x - 12) * x + 4) * x : Math.sqrt(x);

function inverseUnderWhite(y: number): number {
  let low = 0;
  let high = 1;
  for (let i = 0; i < 30; i++) {
    const middle = (low + high) / 2;
    if (underWhite(middle) < y) low = middle;
    else high = middle;
  }
  return low;
}

/** Light on the ground before the eye adapts, as in `drawGround`. */
function illumination(elevation: number) {
  const height = Math.sin(elevation);
  const sun = sunColor(elevation).map((c) => c * height) as Rgb;
  const skyLevel = 0.07 * Math.pow(height, 0.45);
  const sky: Rgb = [0.84 * skyLevel, 0.94 * skyLevel, 1.2 * skyLevel];
  const brightest = 0.3 * sun[0] + 0.6 * sun[1] + 0.1 * sun[2] + skyLevel;
  return { sun, sky, exposure: 3.5 / brightest };
}

/** Full sunlight at a height of the sun, relative to that at another. */
export function sunlightRatio(elevation: number, reference: number): Rgb {
  const a = illumination(elevation);
  const b = illumination(reference);
  return mapRgb((c) => (a.sun[c] * a.exposure) / (b.sun[c] * b.exposure));
}

function spreadRays(count: number): Ray[] {
  const { points, weights } = sampleSun(count);
  return Array.from({ length: count }, (_, i) => {
    // The moon comes from the upper right of the disc.
    const x = points[i * 2];
    const y = points[i * 2 + 1];
    const across = (y - x) * Math.SQRT1_2;
    const chord = Math.sqrt(1 - across * across);
    return {
      across,
      chord,
      along: ((x + y) * Math.SQRT1_2 + chord) / (2 * chord),
      weight: mapRgb((c) => weights[i * 3 + c] * count),
    };
  });
}

/** The part of a ray's chord that the moon leaves uncovered. */
function uncovered({ across, chord }: Ray, eclipse: number): number {
  const edge =
    moonOffset(eclipse) -
    Math.sqrt(Math.max(0, MOON_RADIUS * MOON_RADIUS - across * across));
  return Math.max(0, Math.min(chord, edge) + chord) / (2 * chord);
}

/** Makes up for the rays that an eclipse dims, less what the eye notices. */
export function eclipseGain(rays: Ray[], eclipse: number): number {
  const left =
    rays.reduce((sum, ray) => sum + uncovered(ray, eclipse), 0) / rays.length;
  return (1 - 0.35 * eclipse) / left;
}

function readSlab({ size, through }: Slab, tile: number) {
  const index = (v: number) =>
    ((Math.floor((v / tile + 0.5) * size) % size) + size) % size;
  return (x: number, z: number) => through[index(z) * size + index(x)];
}

/** Whether a trunk keeps the sun from a point on the ground. */
function behindTrunk(trunks: Trunk[], azimuth: number) {
  const [ux, uz] = [-Math.cos(azimuth), -Math.sin(azimuth)];
  return (x: number, z: number) =>
    trunks.some(({ x: footX, z: footZ, points }) => {
      const along = (x - footX) * ux + (z - footZ) * uz;
      const aside = (z - footZ) * ux - (x - footX) * uz;
      const next = points.findIndex((point) => point.along > along);
      if (next < 1) return false;
      const [p, q] = [points[next - 1], points[next]];
      const t = (along - p.along) / (q.along - p.along);
      const middle = p.aside + (q.aside - p.aside) * t;
      return Math.abs(aside - middle) < p.radius;
    });
}

/** What every ray lets through, for a grid of points over the picture. */
function sampleRays(
  { slabs, trunks, tile }: { slabs: Slab[]; trunks: Trunk[]; tile: number },
  { scene }: Preset,
  rays: Ray[],
): Float32Array[] {
  const readers = slabs.map((slab) => readSlab(slab, tile));
  const isBehindTrunk = behindTrunk(trunks, scene.azimuth);
  const slant = Math.sin(scene.elevation);
  const [ca, sa] = [Math.cos(scene.azimuth), Math.sin(scene.azimuth)];
  const shifts = rays.map(({ across, chord, along }) => {
    const q = chord * (2 * along - 1);
    const u = ((q - across) * Math.SQRT1_2 * SUN_RADIUS) / slant;
    const v = ((q + across) * Math.SQRT1_2 * SUN_RADIUS) / (slant * slant);
    return [u * sa + v * ca, v * sa - u * ca];
  });

  const [columns, rows] = [64, 40];
  return Array.from({ length: columns * rows }, (_, i) => {
    const x = (((i % columns) + 0.5) / columns - 0.5) * scene.span;
    const z =
      ((Math.floor(i / columns) + 0.5) / rows - 0.5) * (scene.span / ASPECT);
    const row = new Float32Array(rays.length);
    if (isBehindTrunk(x, z)) return row;
    return row.map((_, ray) =>
      slabs.reduce(
        (product, { height }, k) =>
          product *
          readers[k](x - shifts[ray][0] * height, z - shifts[ray][1] * height),
        1,
      ),
    );
  });
}

/** How much of the sky the leaves leave open, much blurred. */
function openness(slabs: Slab[], tile: number, size: number): Float32Array {
  const open = new Float32Array(size * size).fill(1);
  for (const { size: from, through } of slabs) {
    const soft = blur(shrink(through, from, size), size, (0.12 * size) / tile);
    for (let i = 0; i < open.length; i++) open[i] *= soft[i];
  }
  return blur(open, size, (0.15 * size) / tile);
}

/** Tiles around the middle of the picture. Gray leaves the ground unchanged. */
function groundTexture({ scene }: Preset): Record<string, Picture> {
  const pixels = grainPixels();
  const cot = 1 / Math.tan(scene.elevation);
  const [sunX, sunZ] = [
    cot * Math.cos(scene.azimuth),
    cot * Math.sin(scene.azimuth),
  ];
  const texture = (
    slope: number,
    offset: number,
    swap: boolean,
    size: number,
  ): Picture => {
    const full = new Float32Array(GRAIN_SIZE * GRAIN_SIZE);
    const wrap = (n: number) =>
      (n + Math.round(offset * GRAIN_SIZE)) % GRAIN_SIZE;
    for (let z = 0; z < GRAIN_SIZE; z++) {
      for (let x = 0; x < GRAIN_SIZE; x++) {
        const [u, v] = swap ? [wrap(z), wrap(x)] : [x, z];
        const at = (v * GRAIN_SIZE + u) * 4;
        const [slopeX, slopeZ, tone] = [0, 1, 2].map(
          (channel) => pixels[at + channel] / 255 - 0.5,
        );
        const change = 0.1 * tone - slope * (slopeX * sunX + slopeZ * sunZ);
        full[z * GRAIN_SIZE + x] = 0.5 + change / 2;
      }
    }
    return {
      size,
      channels: 1,
      values: shrink(full, GRAIN_SIZE, size),
      lossless: false,
    };
  };
  return {
    fine: texture(0.55, 0, false, 256),
    broad: texture(0.22, 0.37, true, 256),
  };
}

/** Whether the shadow of a trunk can fall in the picture for any sun allowed. */
function canReach({ x, z, points }: Trunk, { scene }: Preset): boolean {
  const reachAt = (degrees: number) =>
    Math.tan(scene.elevation) / Math.tan(degrees * DEGREES);
  const nearest = points[0].along * reachAt(HEIGHT_RANGE.max);
  const farthest = points.at(-1)!.along * reachAt(HEIGHT_RANGE.min);
  const thickness = Math.max(
    ...points.map(({ aside, radius }) => Math.abs(aside) + radius),
  );
  const near = (scene.span / 2) * CORNER + thickness;
  for (let turn = -SUN_TURN; turn <= SUN_TURN; turn += 5) {
    const azimuth = scene.azimuth + turn * DEGREES;
    const [ux, uz] = [-Math.cos(azimuth), -Math.sin(azimuth)];
    const along = Math.min(farthest, Math.max(nearest, -x * ux - z * uz));
    if (Math.hypot(x + along * ux, z + along * uz) < near) return true;
  }
  return false;
}

const scenes = new Map<string, CssScene>();

export function cssScene(preset: Preset): CssScene {
  const known = scenes.get(preset.id);
  if (known) return known;

  const { scene, id } = preset;
  const tile = Math.max(scene.span * 1.35, 4.5);
  const canopy = bakeCanopy(scene, {
    tile,
    rays: RAYS,
    aspect: ASPECT,
    maxSpan: MAX_SPAN,
    trunkTop: TRUNK_TOP + scene.lift,
    lowestSun: HEIGHT_RANGE.min * DEGREES,
  });
  const { slabs, trunks } = canopy;
  const rays = spreadRays(RAYS);

  const { sun, sky, exposure } = illumination(scene.elevation);
  const shadeSize = 64;
  const open = openness(slabs, tile, shadeSize);
  const averageOpen = open.reduce((sum, o) => sum + o, 0) / open.length;
  const { sharp } = canopy;
  const exact = spreadRays(EXACT_RAYS);
  const light = sampleRays({ slabs: sharp, trunks, tile }, preset, exact).map(
    (row) => row.reduce((sum, t) => sum + t, 0) / EXACT_RAYS,
  );
  // The shader averages the square root of the light, and adapts to that.
  const level = Math.pow(
    light.reduce((sum, l) => sum + Math.sqrt(l), 0) / light.length,
    2,
  );
  const adapted = Math.min(
    5,
    Math.max(0.85, Math.pow(0.085 / Math.max(level, 1e-3), 0.55)),
  );
  const cover = 0.25 + 0.75 * smoothstep(0, 0.3, averageOpen);
  const exposed = exposure * adapted;
  const shadeAt = (o: number, c: number) =>
    ALBEDO[c] *
    exposed *
    cover *
    (sky[c] * (0.62 + 0.38 * o) + LEAF_GLOW[c] * (1 - o) * sun[c]);
  const shade = new Float32Array(open.length * 3);
  for (let i = 0; i < shade.length; i++) {
    const bare = shadeAt(open[Math.floor(i / 3)], i % 3);
    shade[i] = inverseUnderWhite(toSrgb(1 - Math.exp(-bare)));
  }

  const through = sampleRays({ slabs, trunks, tile }, preset, rays);
  const result: CssScene = {
    preset,
    bearing: toBearing(scene.azimuth),
    tile,
    slabs,
    trunks: splitTrunks(trunks, preset),
    rays,
    strength: mapRgb((c) =>
      fitStrength(
        through,
        light,
        rays,
        c,
        shadeAt(averageOpen, c),
        ALBEDO[c] * exposed * sun[c],
      ),
    ),
    pictures: {
      shade: { size: shadeSize, channels: 3, values: shade, lossless: true },
      ...groundTexture(preset),
      ...Object.fromEntries(
        slabs.map(({ size, through }, i) => [
          `slab-${i + 1}`,
          { size, channels: 1, values: through, lossless: false } as Picture,
        ]),
      ),
    },
  };
  scenes.set(id, result);
  return result;
}

/**
 * The strength at which screened rays under white `soft-light` come closest to
 * the picture that the shader makes of the exact light.
 */
function fitStrength(
  through: Float32Array[],
  light: number[],
  rays: Ray[],
  channel: number,
  shade: number,
  sunlight: number,
): number {
  const base = inverseUnderWhite(toSrgb(1 - Math.exp(-shade)));
  const wanted = light.map((l) => toSrgb(1 - Math.exp(-shade - sunlight * l)));
  const errorAt = (strength: number) => {
    const tints = rays.map(
      ({ weight }) => 1 - Math.exp((-strength * weight[channel]) / RAYS),
    );
    return through.reduce((error, row, i) => {
      const dark = row.reduce((d, t, ray) => d * (1 - tints[ray] * t), 1);
      return error + (wanted[i] - underWhite(1 - (1 - base) * dark)) ** 2;
    }, 0);
  };
  const strengths = Array.from(
    { length: 24 },
    (_, i) => sunlight * (0.95 + i * 0.025),
  );
  const errors = strengths.map(errorAt);
  return strengths[errors.indexOf(Math.min(...errors))];
}

function splitTrunks(trunks: Trunk[], preset: Preset): TrunkPart[] {
  const top = TRUNK_TOP + preset.scene.lift;
  const highest = Math.max(...trunks.map((t) => t.points.at(-1)!.height));
  return [
    [0, top / 2],
    [top / 2, top],
    [top, highest],
  ].map(([from, to]) => ({
    height: (from + to) / 2,
    isInSlabs: from === top,
    trunks: trunks
      .map(({ points, ...trunk }) => {
        // Each part ends in a point inside the next, which hides the joint.
        const start = points.findLastIndex(({ height }) => height <= from);
        const end = points.findIndex(({ height }) => height >= to) + 1;
        const part = points.slice(
          Math.max(0, start - 1),
          to < highest ? end + 1 : undefined,
        );
        const tip = { ...part.at(-1)!, radius: to < highest ? 0 : 0.01 };
        return { ...trunk, points: [...part.slice(0, -1), tip] };
      })
      .filter((trunk) => canReach(trunk, preset)),
  }));
}
