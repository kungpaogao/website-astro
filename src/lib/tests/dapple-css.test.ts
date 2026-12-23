import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { blur, shrink } from "../dapple/bake";
import {
  cssScene,
  eclipseGain,
  HEIGHT_RANGE,
  RAYS,
  sunlightRatio,
} from "../dapple/css-scene";
import { findPreset } from "../dapple/presets";
import { DEGREES, MOON_RADIUS, moonOffset, SUN_RADIUS } from "../dapple/sun";

const mean = (values: ArrayLike<number>) =>
  Array.from(values).reduce((sum, v) => sum + v, 0) / values.length;

const css = readFileSync("src/styles/css-dapple.css", "utf8");
const scene = cssScene(findPreset("#light-balls")!);

describe("images of the canopy", () => {
  it("keep their light when they are blurred and scaled down", () => {
    const size = 60;
    const image = Float32Array.from({ length: size * size }, (_, i) =>
      i % 7 === 0 ? 1 : 0,
    );
    const blurred = blur(image, size, 2);
    expect(mean(blurred)).toBeCloseTo(mean(image), 4);
    expect(mean(shrink(blurred, size, 24))).toBeCloseTo(mean(image), 4);
  });

  it("blur across their edges, so that they tile", () => {
    const size = 20;
    const image = new Float32Array(size * size);
    image[0] = 1;
    const blurred = blur(image, size, 1.5);
    expect(blurred[size - 1]).toBeCloseTo(blurred[1], 6);
    expect(blurred[size * (size - 1)]).toBeCloseTo(blurred[size], 6);
  });

  it("hold light from 0 to 1, and most of their leaves in the middle", () => {
    const through = scene.slabs.map((slab) => mean(slab.through));
    for (const { through: values } of scene.slabs) {
      expect(values.every((v) => v >= 0 && v <= 1.0001)).toBe(true);
    }
    expect(Math.min(...through)).toBeLessThan(through[0]);
    expect(Math.min(...through)).toBeLessThan(through.at(-1)!);
  });

  it("each have a layer in the style sheet", () => {
    const layers = new Set(css.match(/var\(--slab-\d\)/g));
    expect(layers.size).toBe(scene.slabs.length);
  });
});

describe("rays", () => {
  it("share out the light of the whole sun", () => {
    expect(scene.rays).toHaveLength(RAYS);
    for (const channel of [0, 1, 2]) {
      expect(mean(scene.rays.map(({ weight }) => weight[channel]))).toBeCloseTo(
        1,
        5,
      );
    }
  });

  it("stay on the disc", () => {
    for (const { across, chord, along } of scene.rays) {
      const at = chord * (2 * along - 1);
      expect(Math.hypot(across, at)).toBeLessThan(1);
    }
  });

  it("get brighter in an eclipse, but not enough to hide it", () => {
    expect(eclipseGain(scene.rays, 0)).toBeCloseTo(1, 6);
    expect(eclipseGain(scene.rays, 0.5)).toBeGreaterThan(1.1);
    expect(eclipseGain(scene.rays, 0.5)).toBeLessThan(2);
  });
});

describe("the style sheet", () => {
  it("has the same sun and moon as the simulator", () => {
    expect(css).toContain(`--radius: ${SUN_RADIUS.toFixed(7)};`);
    expect(css).toContain(`${+(MOON_RADIUS * MOON_RADIUS).toFixed(4)} -`);
    expect(css).toContain(`--moon: calc(${+moonOffset(0).toFixed(2)} *`);
  });
});

describe("sunlight", () => {
  it("is as drawn at the preset and warmer when the sun is low", () => {
    const { elevation } = scene.preset.scene;
    for (const ratio of sunlightRatio(elevation, elevation)) {
      expect(ratio).toBeCloseTo(1, 6);
    }
    const [red, , blue] = sunlightRatio(HEIGHT_RANGE.min * DEGREES, elevation);
    expect(red / blue).toBeGreaterThan(1);
  });

  it("fits a strength close to what the shader uses", () => {
    const [red, green, blue] = scene.strength;
    expect(red).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(blue);
    expect(blue).toBeGreaterThan(1);
  });
});

describe("trunks", () => {
  it("come in parts that overlap and end in a point", () => {
    const [low, middle, crown] = scene.trunks;
    expect([low, middle, crown].map((part) => part.isInSlabs)).toEqual([
      false,
      false,
      true,
    ]);
    for (const { points } of [...low.trunks, ...middle.trunks]) {
      expect(points.at(-1)!.radius).toBe(0);
    }
    const lowEnd = Math.max(...low.trunks[0].points.map((p) => p.height));
    const middleStart = Math.min(
      ...middle.trunks[0].points.map((p) => p.height),
    );
    expect(middleStart).toBeLessThan(lowEnd);
  });
});
