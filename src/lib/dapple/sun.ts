/**
 * The sun as an extended source: where it is, how big it looks, and what color
 * it is by the time it reaches the ground.
 *
 * World space is in meters with y up. The ground is y = 0.
 */

import type { Vec3 } from "./vec";

export const DEGREES = Math.PI / 180;

/** Half of the sun's mean apparent diameter of 0.533°, as a slope. */
export const SUN_RADIUS = Math.tan(0.2665 * DEGREES);

/** The moon at a total eclipse, relative to the sun. */
export const MOON_RADIUS = 1.03;

export type Rgb = [number, number, number];

export interface SunBasis {
  /** Unit vector from the ground to the center of the sun. */
  toSun: Vec3;
  /**
   * Horizontal, and square to the sun. With `up` it spans the plane that a ray
   * of sunlight crosses at a single point, which is where the canopy is drawn.
   */
  side: Vec3;
  up: Vec3;
}

export function sunBasis(elevation: number, azimuth: number): SunBasis {
  const ce = Math.cos(elevation);
  const se = Math.sin(elevation);
  const ca = Math.cos(azimuth);
  const sa = Math.sin(azimuth);
  return {
    toSun: [ce * ca, se, ce * sa],
    side: [-sa, 0, ca],
    up: [-se * ca, ce, -se * sa],
  };
}

/**
 * The ellipse a pinhole at `height` throws on the ground.
 *
 * Its width grows with the length of the ray. Its length is stretched once more
 * because the ground cuts the cone of light at a slant.
 */
export function spotSize(height: number, elevation: number) {
  const width = (2 * SUN_RADIUS * height) / Math.sin(elevation);
  return { width, length: width / Math.sin(elevation) };
}

/** Relative air mass, after Kasten (1965). 1 overhead, about 5.6 at 10°. */
export function airMass(elevation: number): number {
  const degrees = elevation / DEGREES;
  return (
    1 /
    (Math.sin(elevation) +
      0.15 * Math.pow(Math.max(degrees, 0) + 3.885, -1.253))
  );
}

/** Rayleigh plus a little aerosol, for red, green and blue. */
const OPTICAL_DEPTH: Rgb = [0.1, 0.16, 0.29];
const REFERENCE_AIR_MASS = airMass(60 * DEGREES);

const HIGH_SUN: Rgb = [1, 0.9, 0.74];

/** Sunlight on a surface facing the sun, scaled so a 60° sun has red at 1. */
export function sunColor(elevation: number): Rgb {
  const extra = airMass(elevation) - REFERENCE_AIR_MASS;
  return OPTICAL_DEPTH.map(
    (depth, channel) => HIGH_SUN[channel] * Math.exp(-depth * extra),
  ) as Rgb;
}

/**
 * How much dimmer the solar disc is toward its limb. The effect is stronger in
 * blue, which leaves a faint warm rim on every spot of light.
 */
const LIMB_DARKENING: Rgb = [0.5, 0.62, 0.76];

function limbDarkening(radius: number): Rgb {
  const mu = Math.sqrt(Math.max(0, 1 - radius * radius));
  return LIMB_DARKENING.map((u) => 1 - u * (1 - mu)) as Rgb;
}

export interface SunSamples {
  count: number;
  /** x, y on the unit disc. */
  points: Float32Array;
  /** r, g, b per point. Each channel sums to 1. */
  weights: Float32Array;
  /** Distance between neighboring points, as a fraction of the sun's radius. */
  spacing: number;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Distance from the sun's center to the moon's, in solar radii. */
export function moonOffset(eclipse: number): number {
  return (1 + MOON_RADIUS) * (1 - eclipse);
}

/**
 * Spreads up to `capacity` points evenly over the part of the solar disc that
 * the moon leaves uncovered. A thin crescent gets a finer spiral, so that it is
 * resolved as well as the full disc is.
 */
export function sampleSun(capacity: number, eclipse = 0): SunSamples {
  const offset = moonOffset(eclipse);
  const moonX = offset * Math.SQRT1_2;
  const moonY = offset * Math.SQRT1_2;

  const visible = (total: number) => {
    const found: Array<[number, number, number]> = [];
    for (let i = 0; i < total; i++) {
      const r = Math.sqrt((i + 0.5) / total);
      const x = r * Math.cos(i * GOLDEN_ANGLE);
      const y = r * Math.sin(i * GOLDEN_ANGLE);
      const covered =
        eclipse > 0 && Math.hypot(x - moonX, y - moonY) < MOON_RADIUS;
      if (!covered) found.push([x, y, r]);
    }
    return found;
  };

  let total = capacity;
  let chosen = visible(total);
  for (let pass = 0; pass < 6 && eclipse > 0; pass++) {
    const next = Math.min(
      capacity * 60,
      Math.floor((total * capacity) / Math.max(chosen.length, 1)),
    );
    const candidate = visible(next);
    if (candidate.length > capacity) {
      total = Math.floor(next * 0.98);
      chosen = visible(total);
      if (chosen.length <= capacity) break;
      continue;
    }
    const settled = next === total;
    total = next;
    chosen = candidate;
    if (settled) break;
  }
  chosen = chosen.slice(0, capacity);

  const points = new Float32Array(capacity * 2);
  const weights = new Float32Array(capacity * 3);
  const sum: Rgb = [0, 0, 0];
  chosen.forEach(([x, y, r], i) => {
    points[i * 2] = x;
    points[i * 2 + 1] = y;
    limbDarkening(r).forEach((w, channel) => {
      weights[i * 3 + channel] = w;
      sum[channel] += w;
    });
  });
  for (let i = 0; i < chosen.length * 3; i++) weights[i] /= sum[i % 3];

  return {
    count: chosen.length,
    points,
    weights,
    spacing: 1 / Math.sqrt(total),
  };
}
