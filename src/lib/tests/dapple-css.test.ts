import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { blur, shrink } from "../dapple/bake";
import { adaptedSun, cssScene, HEIGHT_RANGE, RAYS } from "../dapple/css-scene";
import { findPreset, fromBearing } from "../dapple/presets";
import {
  DEGREES,
  MOON_RADIUS,
  moonOffset,
  SUN_RADIUS,
  sunBasis,
} from "../dapple/sun";

const mean = (values: ArrayLike<number>) =>
  Array.from(values).reduce((sum, v) => sum + v, 0) / values.length;

const css = readFileSync("src/styles/css-dapple.css", "utf8");
const rules = Object.fromEntries(
  Array.from(
    css
      .match(/\.dapple-stage \{([^}]*)\}/)![1]
      .replace(/\/\*.*?\*\//gs, "")
      .matchAll(/--([\w-]+):([^;]*);/g),
    ([, name, value]) => [name, value],
  ),
);

/** What the browser makes of a variable of the stage. */
function computed(name: string, given: Record<string, number>): number {
  const expand = (value: string): string =>
    value.replace(/var\(--([\w-]+)\)/g, (_, inner) =>
      inner in given ? `(${given[inner]})` : `(${expand(rules[inner])})`,
    );
  const script = expand(rules[name])
    .replace(/\bcalc\(/g, "(")
    .replace(/\b(\d+)deg\b/g, `$1 * ${DEGREES}`)
    .replace(/\b(sin|cos|tan|exp|pow)\(/g, "Math.$1(")
    .replace(/\s+/g, " ");
  return new Function(`return ${script}`)();
}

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
});

describe("the style sheet", () => {
  it("has the same sun and moon as the simulator", () => {
    expect(computed("radius", {})).toBeCloseTo(SUN_RADIUS, 6);
    expect(css).toContain(`${+(MOON_RADIUS * MOON_RADIUS).toFixed(4)} -`);
    for (const eclipse of [0, 45, 90]) {
      expect(computed("moon", { eclipse })).toBeCloseTo(
        moonOffset(eclipse / 100),
        4,
      );
    }
  });

  it("gets the color of sunlight right at every height", () => {
    for (let height = HEIGHT_RANGE.min; height <= HEIGHT_RANGE.max; height++) {
      const [red, green, blue] = adaptedSun(height * DEGREES);
      expect(computed("sun-r", { height })).toBeCloseTo(red, 4);
      expect(computed("sun-g", { height })).toBeCloseTo(green, 4);
      expect(computed("sun-b", { height })).toBeCloseTo(blue, 4);
    }
  });

  it("sends the rays where the simulator does", () => {
    for (const [height, bearing] of [
      [35, 155],
      [56, 215],
      [80, 245],
    ]) {
      const { toSun, side, up } = sunBasis(
        height * DEGREES,
        fromBearing(bearing),
      );
      // Where a point one meter up is seen from, for a point on the disc.
      const seen = (u: number, v: number) =>
        [0, 2].map(
          (axis) =>
            (toSun[axis] + SUN_RADIUS * (u * side[axis] + v * up[axis])) /
            (toSun[1] + SUN_RADIUS * v * up[1]),
        );
      const middle = seen(0, 0);
      ["x", "y"].forEach((axis, i) => {
        const at = (name: string) =>
          computed(`${name}-${axis}`, { height, bearing });
        expect(at("shift")).toBeCloseTo(middle[i], 6);
        expect(at("side")).toBeCloseTo(middle[i] - seen(1, 0)[i], 4);
        expect(at("up")).toBeCloseTo(middle[i] - seen(0, 1)[i], 3);
      });
    }
  });

  it("brightens an eclipse, but not enough to hide it", () => {
    const gain = (eclipse: number, uncovered: number) =>
      computed("gain", { eclipse, uncovered }) * uncovered;
    expect(gain(0, 1)).toBe(1);
    expect(gain(50, 0.5)).toBeGreaterThan(0.5);
    expect(gain(50, 0.5)).toBeLessThan(1);
  });
});

describe("sunlight", () => {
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
