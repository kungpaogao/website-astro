import { describe, expect, it } from "vitest";
import { dragShadow, MIN_ELEVATION } from "../dapple/drag";
import {
  MAX_DENSITY,
  MAX_SCALE,
  MIN_SCALE,
  plantTrees,
  type Bounds,
} from "../dapple/grove";
import {
  CROWN_FLOOR,
  crownSlices,
  sliceCoordinate,
  sliceHeight,
  SLICES,
  TRUNK_CHANNELS,
} from "../dapple/slices";
import { findPreset, fromBearing, PRESETS, toBearing } from "../dapple/presets";
import {
  DEGREES,
  moonOffset,
  sampleSun,
  spotSize,
  sunBasis,
  sunColor,
} from "../dapple/sun";
import {
  CANOPY_MIDDLE,
  CANOPY_TOP,
  CROWN_REACH,
  FLOATS_PER_ITEM,
  growTree,
} from "../dapple/tree";
import { cross, dot, type Vec3 } from "../dapple/vec";

describe("sun", () => {
  it("throws a round spot from overhead and a stretched one from low down", () => {
    const overhead = spotSize(10, 90 * DEGREES);
    expect(overhead.width).toBeCloseTo(0.093, 3);
    expect(overhead.length).toBeCloseTo(overhead.width, 6);

    const low = spotSize(10, 30 * DEGREES);
    expect(low.width).toBeCloseTo(overhead.width * 2, 6);
    expect(low.length).toBeCloseTo(overhead.width * 4, 6);
  });

  it("spans the canopy plane with unit vectors square to the sun", () => {
    for (const elevation of [15, 48, 90]) {
      for (const azimuth of [0, 77, 200, 340]) {
        const basis = sunBasis(elevation * DEGREES, azimuth * DEGREES);
        const { toSun, side, up } = basis;
        for (const v of [toSun, side, up]) expect(dot(v, v)).toBeCloseTo(1, 9);
        expect(dot(toSun, side)).toBeCloseTo(0, 9);
        expect(dot(toSun, up)).toBeCloseTo(0, 9);
        const normal = cross(side, up);
        expect(Math.abs(dot(normal, toSun))).toBeCloseTo(1, 9);
      }
    }
  });

  it("puts a point and its shadow at the same place in that plane", () => {
    const { toSun, side, up } = sunBasis(35 * DEGREES, 130 * DEGREES);
    const leaf: Vec3 = [1.2, 6, -0.7];
    const distance = leaf[1] / toSun[1];
    const shadow: Vec3 = [
      leaf[0] - toSun[0] * distance,
      0,
      leaf[2] - toSun[2] * distance,
    ];
    expect(dot(side, shadow)).toBeCloseTo(dot(side, leaf), 9);
    expect(dot(up, shadow)).toBeCloseTo(dot(up, leaf), 9);
  });

  it("warms as it sets", () => {
    const blueToRed = (degrees: number) => {
      const [red, , blue] = sunColor(degrees * DEGREES);
      return blue / red;
    };
    expect(blueToRed(12)).toBeLessThan(blueToRed(30));
    expect(blueToRed(30)).toBeLessThan(blueToRed(80));
  });

  it("samples a centered disc whose light adds up to one", () => {
    const { count, points, weights } = sampleSun(64);
    expect(count).toBe(64);
    const sum = [0, 0, 0];
    let x = 0;
    let y = 0;
    for (let i = 0; i < count; i++) {
      expect(Math.hypot(points[i * 2], points[i * 2 + 1])).toBeLessThan(1);
      x += points[i * 2] / count;
      y += points[i * 2 + 1] / count;
      for (let c = 0; c < 3; c++) sum[c] += weights[i * 3 + c];
    }
    for (const channel of sum) expect(channel).toBeCloseTo(1, 5);
    expect(Math.hypot(x, y)).toBeLessThan(0.05);
  });

  it("keeps an eclipsed sun out from behind the moon and still resolved", () => {
    for (const eclipse of [0.1, 0.5, 0.75, 0.92]) {
      const { count, points, weights } = sampleSun(40, eclipse);
      expect(count).toBeGreaterThan(30);
      expect(count).toBeLessThanOrEqual(40);
      const moon = moonOffset(eclipse) * Math.SQRT1_2;
      let red = 0;
      for (let i = 0; i < count; i++) {
        const toMoon = Math.hypot(
          points[i * 2] - moon,
          points[i * 2 + 1] - moon,
        );
        expect(toMoon).toBeGreaterThan(1);
        red += weights[i * 3];
      }
      expect(red).toBeCloseTo(1, 5);
    }
  });
});

describe("slices", () => {
  const lifts = [0, 8, 15];

  it("covers the crown of the smallest and the largest tree", () => {
    for (const lift of lifts) {
      const crown = crownSlices(lift);
      expect(sliceHeight(TRUNK_CHANNELS, crown)).toBeCloseTo(crown.floor, 9);
      expect(sliceHeight(SLICES, crown)).toBeGreaterThan(
        CANOPY_TOP * MAX_SCALE + lift,
      );
      for (const height of [3.2, 5, 9, 14]) {
        const coordinate = sliceCoordinate(height + lift, crown);
        expect(sliceHeight(coordinate, crown)).toBeCloseTo(height + lift, 9);
      }
    }
  });

  it("blurs every leaf within 15% of what its true height asks for", () => {
    for (const lift of lifts) {
      const crown = crownSlices(lift);
      const top = CANOPY_TOP * MAX_SCALE + lift;
      for (let h = crown.floor; h < top; h += 0.05) {
        const slice = Math.floor(sliceCoordinate(h, crown));
        const drawnAt = sliceHeight(slice + 0.5, crown);
        expect(Math.abs(drawnAt / h - 1)).toBeLessThan(0.15);
      }
    }
  });
});

describe("tree", () => {
  const seeds = [11, 23, 42];
  const trees = seeds.map(growTree);

  it("stays inside the bounds the renderer culls with", () => {
    for (const { leaves } of trees) {
      for (let i = 0; i < leaves.length; i += FLOATS_PER_ITEM) {
        const size = leaves[i + 3];
        expect(leaves[i + 1] + size).toBeLessThan(CANOPY_TOP);
        expect(leaves[i + 1] * MIN_SCALE).toBeGreaterThan(CROWN_FLOOR);
        expect(Math.hypot(leaves[i], leaves[i + 2]) + size).toBeLessThan(
          CROWN_REACH,
        );
      }
    }
  });

  it("splits its leaves and wood into consecutive runs", () => {
    for (const { chunks, leaves, wood: segments } of trees) {
      let leaf = 0;
      let wood = 0;
      for (const chunk of chunks) {
        expect(chunk.leafStart).toBe(leaf);
        expect(chunk.woodStart).toBe(wood);
        leaf += chunk.leafCount;
        wood += chunk.woodCount;
      }
      expect(leaf).toBe(leaves.length / FLOATS_PER_ITEM);
      expect(wood).toBe(segments.length / FLOATS_PER_ITEM);
    }
  });

  it("grows the same tree from the same seed", () => {
    expect(growTree(11).leaves).toEqual(trees[0].leaves);
  });
});

describe("grove", () => {
  const area: Bounds = { minX: -30, maxX: 30, minZ: -30, maxZ: 30 };
  const clearing: Bounds = { minX: -4, maxX: 4, minZ: -2.5, maxZ: 2.5 };
  const place = (tree: { x: number; z: number }) => `${tree.x},${tree.z}`;

  it("only ever adds trees as the density rises", () => {
    let before = new Set<string>();
    for (const density of [0.5, 1, 2, 3.5, MAX_DENSITY]) {
      const now = new Set(plantTrees(density, area, clearing, 3).map(place));
      expect(now.size).toBeGreaterThan(before.size);
      for (const tree of before) expect(now.has(tree)).toBe(true);
      before = now;
    }
  });

  it("plants about as many trees as it says", () => {
    const planted = plantTrees(3, area, clearing, 3).length;
    expect(planted / 36).toBeGreaterThan(2.6);
    expect(planted / 36).toBeLessThan(3.4);
  });

  it("leaves no trunk in the clearing", () => {
    for (const { x, z } of plantTrees(MAX_DENSITY, area, clearing, 3)) {
      const inside = x > -4 && x < 4 && z > -2.5 && z < 2.5;
      expect(inside).toBe(false);
    }
  });

  it("does not move a tree when a different area is asked for", () => {
    const small: Bounds = { minX: -9, maxX: 6, minZ: -8, maxZ: 12 };
    const everywhere = new Set(plantTrees(3, area, clearing, 3).map(place));
    const some = plantTrees(3, small, clearing, 3);
    expect(some.length).toBeGreaterThan(0);
    for (const tree of some) expect(everywhere.has(place(tree))).toBe(true);
  });
});

describe("drag", () => {
  const shadow = (
    sun: { elevation: number; azimuth: number },
    height: number,
  ) => [
    (-Math.cos(sun.azimuth) * height) / Math.tan(sun.elevation),
    (-Math.sin(sun.azimuth) * height) / Math.tan(sun.elevation),
  ];

  it("moves the shadow of the canopy with the pointer", () => {
    const from = { elevation: 55 * DEGREES, azimuth: 2 };
    const to = dragShadow(from.elevation, from.azimuth, 0.8, -0.5, 16);
    const a = shadow(from, 16);
    const b = shadow(to, 16);
    expect(b[0] - a[0]).toBeCloseTo(0.8, 6);
    expect(b[1] - a[1]).toBeCloseTo(-0.5, 6);
  });

  it("passes through overhead to the other side", () => {
    const over = dragShadow(88 * DEGREES, 0, 2, 0, 8);
    expect(Math.abs(over.azimuth)).toBeCloseTo(Math.PI, 6);
  });

  it("stops above the horizon", () => {
    const low = dragShadow(20 * DEGREES, 0, -400, 0, 8);
    expect(low.elevation).toBe(MIN_ELEVATION);
  });
});

describe("presets", () => {
  it("opens from its own link", () => {
    for (const preset of PRESETS) {
      expect(findPreset(`#${preset.id}`)).toBe(preset);
    }
    expect(findPreset("")).toBeUndefined();
  });

  it("reads a bearing back as it was set", () => {
    for (const bearing of [0, 45, 185, 359]) {
      expect(toBearing(fromBearing(bearing))).toBe(bearing);
    }
  });

  it("makes light balls wider than the leaves around the gaps", () => {
    const { scene } = findPreset("#light-balls")!;
    const spot = spotSize(CANOPY_MIDDLE + scene.lift, scene.elevation);
    const averageWidth = 0.053 * scene.leafSize;
    expect(spot.width).toBeGreaterThan(averageWidth * 1.4);
    expect(spot.width / scene.span).toBeGreaterThan(0.05);
  });
});
