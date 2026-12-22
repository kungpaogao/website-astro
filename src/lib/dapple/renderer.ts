import { createRandom } from "./random";
import {
  MAX_DENSITY,
  MAX_SCALE,
  plantTrees,
  type Bounds,
  type PlantedTree,
} from "./grove";
import {
  GROUND_FRAGMENT,
  GROUND_VERTEX,
  LEAF_FRAGMENT,
  LEAF_VERTEX,
  LIGHT_VERTEX,
  lightFragment,
  WOOD_FRAGMENT,
  WOOD_VERTEX,
} from "./shaders";
import {
  crownSlices,
  sliceHeight,
  SLICES,
  TRUNK_CHANNELS,
  type Crown,
} from "./slices";
import {
  sampleSun,
  SUN_RADIUS,
  sunBasis,
  sunColor,
  type SunBasis,
} from "./sun";
import {
  CANOPY_TOP,
  CROWN_REACH,
  FLOATS_PER_ITEM,
  growTree,
  type TreeModel,
} from "./tree";
import { dot, type Vec3 } from "./vec";

export interface Scene {
  /** Radians above the horizon. */
  elevation: number;
  /** Radians, from the right of the screen toward the bottom. */
  azimuth: number;
  /** Meters per second. */
  wind: number;
  /** Trees per 100 m². */
  density: number;
  /** Meters added to the height of every leaf. */
  lift: number;
  /** 0 for bare branches, 1 for full leaf. */
  foliage: number;
  /** 1 for leaves about 8 cm long. */
  leafSize: number;
  /** 0 for a clear sun, 1 for a total eclipse. */
  eclipse: number;
  /** Meters of ground across the longer side of the screen. */
  span: number;
}

export interface Quality {
  /** Texels along a side of the canopy slices. */
  slices: number;
  /** Points on the solar disc. */
  samples: number;
  /** Size of the light buffer relative to CSS pixels. */
  scale: number;
}

export const QUALITIES: Quality[] = [
  { slices: 2048, samples: 64, scale: 1 },
  { slices: 2048, samples: 40, scale: 0.8 },
  { slices: 1024, samples: 32, scale: 0.6 },
  { slices: 1024, samples: 20, scale: 0.45 },
];

export const MAX_SPAN = 7;
export const MIN_SPAN = 2;

const HIGHEST_LEAF = CANOPY_TOP * MAX_SCALE;
const WIND_DIRECTION: [number, number] = [Math.cos(0.5), Math.sin(0.5)];
const TREE_SEEDS = [11, 23, 42];
/** How far wind can carry a leaf from where it grew, in meters. */
const SWAY_MARGIN = 0.9;
const GRAIN_SIZE = 512;

/** A texture unit for each sampler, fixed for the life of the renderer. */
const ITEMS_UNIT = 0;
const LOW_UNIT = 1;
const HIGH_UNIT = 2;
const LIGHT_UNIT = 3;
const GRAIN_UNIT = 4;

interface Program {
  handle: WebGLProgram;
  uniform: (name: string) => WebGLUniformLocation | null;
}

interface Tree {
  model: TreeModel;
  leaves: WebGLTexture;
  wood: WebGLTexture;
}

interface Frame {
  center: [number, number];
  /** Half of the width and height covered, in meters. */
  half: number;
}

export class DappleRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly trees: Tree[];
  private readonly leaf: Program;
  private readonly wood: Program;
  private readonly ground: Program;
  private readonly grain: WebGLTexture;
  private light!: Program;
  private quality!: Quality;
  private slices!: { framebuffer: WebGLFramebuffer; textures: WebGLTexture[] };
  private lightBuffer!: {
    framebuffer: WebGLFramebuffer;
    texture: WebGLTexture;
  };
  private lightSize: [number, number] = [0, 0];
  private size: [number, number] = [1, 1];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    quality: Quality,
  ) {
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      powerPreference: "high-performance",
    });
    if (!gl) throw new Error("WebGL 2 is not available");
    this.gl = gl;
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(gl.createVertexArray());

    this.leaf = this.link(LEAF_VERTEX, LEAF_FRAGMENT);
    this.wood = this.link(WOOD_VERTEX, WOOD_FRAGMENT);
    this.ground = this.link(GROUND_VERTEX, GROUND_FRAGMENT);
    this.trees = TREE_SEEDS.map((seed) => {
      const model = growTree(seed);
      return {
        model,
        leaves: this.itemTexture(model.leaves),
        wood: this.itemTexture(model.wood),
      };
    });
    this.grain = this.grainTexture();
    this.setQuality(quality);
  }

  setQuality(quality: Quality) {
    const { gl } = this;
    if (this.quality?.samples !== quality.samples) {
      if (this.light) gl.deleteProgram(this.light.handle);
      this.light = this.link(LIGHT_VERTEX, lightFragment(quality.samples));
    }
    if (this.quality?.slices !== quality.slices) {
      if (this.slices) {
        this.slices.textures.forEach((texture) => gl.deleteTexture(texture));
        gl.deleteFramebuffer(this.slices.framebuffer);
      }
      const levels = Math.log2(quality.slices) + 1;
      const textures = [LOW_UNIT, HIGH_UNIT].map((unit) =>
        this.texture(unit, quality.slices, quality.slices, levels),
      );
      this.slices = { textures, framebuffer: this.framebuffer(textures) };
    }
    this.quality = quality;
    this.lightSize = [0, 0];
  }

  /** `width` and `height` are in CSS pixels. */
  resize(width: number, height: number, pixelRatio: number) {
    this.size = [Math.max(1, width), Math.max(1, height)];
    this.canvas.width = Math.round(this.size[0] * pixelRatio);
    this.canvas.height = Math.round(this.size[1] * pixelRatio);
  }

  /** Half of the visible ground, in meters. */
  view(span: number): [number, number] {
    const [width, height] = this.size;
    const metersPerPixel = span / Math.max(width, height);
    return [(width * metersPerPixel) / 2, (height * metersPerPixel) / 2];
  }

  render(scene: Scene, time: number, travel: number) {
    const basis = sunBasis(scene.elevation, scene.azimuth);
    const view = this.view(scene.span);
    const frame = this.frameCanopy(basis, view, scene.lift);

    this.drawCanopy(scene, basis, frame, view, time, travel);
    this.drawLight(scene, basis, frame, view);
    this.drawGround(scene, basis, view);
  }

  dispose() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  /** The square that holds every ray which can reach the visible ground. */
  private frameCanopy(
    basis: SunBasis,
    [halfX, halfZ]: [number, number],
    lift: number,
  ): Frame {
    const { side, up } = basis;
    const halfWidth = Math.abs(side[0]) * halfX + Math.abs(side[2]) * halfZ;
    const halfHeight = Math.abs(up[0]) * halfX + Math.abs(up[2]) * halfZ;
    const penumbra = ((HIGHEST_LEAF + lift) / basis.toSun[1]) * SUN_RADIUS;
    return {
      center: [0, 0],
      half: Math.max(halfWidth, halfHeight) + penumbra + 0.05,
    };
  }

  private drawCanopy(
    scene: Scene,
    basis: SunBasis,
    frame: Frame,
    view: [number, number],
    time: number,
    travel: number,
  ) {
    const { gl, quality } = this;
    const { side, up, toSun } = basis;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.slices.framebuffer);
    gl.viewport(0, 0, quality.slices, quality.slices);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_COLOR);

    const crown = crownSlices(scene.lift);
    const force = Math.pow(scene.wind / 12, 1.4);
    const flutter = 1 - Math.exp(-scene.wind / 3.5);
    for (const program of [this.leaf, this.wood]) {
      gl.useProgram(program.handle);
      gl.uniform1i(program.uniform("uItems"), ITEMS_UNIT);
      gl.uniform3fv(program.uniform("uSide"), side);
      gl.uniform3fv(program.uniform("uUp"), up);
      gl.uniform4f(
        program.uniform("uFrame"),
        frame.center[0],
        frame.center[1],
        1 / frame.half,
        1 / frame.half,
      );
      gl.uniform4f(program.uniform("uWind"), ...WIND_DIRECTION, force, travel);
      gl.uniform1f(program.uniform("uTime"), time);
      gl.uniform1f(program.uniform("uLift"), scene.lift);
      this.setCrown(program, crown);
      gl.uniform1f(
        program.uniform("uTexel"),
        (2 * frame.half) / quality.slices,
      );
    }

    const planted = this.plant(scene, toSun, view);
    for (const program of [this.wood, this.leaf]) {
      gl.useProgram(program.handle);
      for (const tree of planted) {
        this.drawTree(program, tree, scene, basis, frame, flutter);
      }
    }

    gl.disable(gl.BLEND);
    this.slices.textures.forEach((texture, index) => {
      gl.activeTexture(gl.TEXTURE0 + LOW_UNIT + index);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.generateMipmap(gl.TEXTURE_2D);
    });
  }

  /** Trees whose shadow could cross the visible ground. */
  private plant(
    scene: Scene,
    toSun: Vec3,
    [halfX, halfZ]: [number, number],
  ): PlantedTree[] {
    const reach = (HIGHEST_LEAF + scene.lift) / toSun[1];
    const shiftX = toSun[0] * reach;
    const shiftZ = toSun[2] * reach;
    const pad = CROWN_REACH * MAX_SCALE + SWAY_MARGIN;
    const area: Bounds = {
      minX: Math.min(-halfX, -halfX + shiftX) - pad,
      maxX: Math.max(halfX, halfX + shiftX) + pad,
      minZ: Math.min(-halfZ, -halfZ + shiftZ) - pad,
      maxZ: Math.max(halfZ, halfZ + shiftZ) + pad,
    };

    // No trunk may stand in the picture at any zoom, because the canopy that
    // belongs above it is not drawn.
    const [clearX, clearZ] = this.view(MAX_SPAN).map((half) => half + 0.35);
    const clearing: Bounds = {
      minX: -clearX,
      maxX: clearX,
      minZ: -clearZ,
      maxZ: clearZ,
    };
    const density = Math.min(scene.density, MAX_DENSITY);
    return plantTrees(density, area, clearing, this.trees.length);
  }

  private drawTree(
    program: Program,
    planted: PlantedTree,
    scene: Scene,
    basis: SunBasis,
    frame: Frame,
    flutter: number,
  ) {
    const { gl } = this;
    const isLeaf = program === this.leaf;
    const { model, leaves, wood } = this.trees[planted.variant];
    const scale = planted.scale * (0.5 + 0.5 * planted.growth);
    const foliage = scene.foliage * Math.min(1, planted.growth * 3);
    if (isLeaf && foliage <= 0) return;

    const cos = Math.cos(planted.turn);
    const sin = Math.sin(planted.turn);
    const flat = (p: Vec3, lift: number): [number, number] => {
      const world: Vec3 = [
        (cos * p[0] + sin * p[2]) * scale + planted.x,
        p[1] * scale + lift,
        (cos * p[2] - sin * p[0]) * scale + planted.z,
      ];
      return [dot(basis.side, world), dot(basis.up, world)];
    };

    const runs: Array<[number, number]> = [];
    for (const chunk of model.chunks) {
      // Leaves move up by the lift. The trunk stretches by it from the ground.
      const stretch = chunk.leafCount === 0 ? scene.lift / 2 : 0;
      const [x, y] = flat(chunk.center, scene.lift - stretch);
      const reach = frame.half + chunk.radius * scale + stretch + SWAY_MARGIN;
      if (
        Math.abs(x - frame.center[0]) > reach ||
        Math.abs(y - frame.center[1]) > reach
      ) {
        continue;
      }
      const start = isLeaf ? chunk.leafStart : chunk.woodStart;
      const count = isLeaf
        ? Math.ceil(chunk.leafCount * Math.min(1, foliage * 1.08))
        : chunk.woodCount;
      if (count === 0) continue;
      const last = runs[runs.length - 1];
      if (last && last[0] + last[1] === start) last[1] += count;
      else runs.push([start, count]);
    }
    if (runs.length === 0) return;

    gl.activeTexture(gl.TEXTURE0 + ITEMS_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, isLeaf ? leaves : wood);
    gl.uniform4f(
      program.uniform("uTree"),
      planted.x,
      planted.z,
      planted.turn,
      scale,
    );
    gl.uniform4f(program.uniform("uTreeState"), planted.seed, flutter, 0, 0);
    if (isLeaf) {
      gl.uniform1f(program.uniform("uFoliage"), foliage);
      gl.uniform1f(program.uniform("uLeafSize"), scene.leafSize);
    }
    for (const [start, count] of runs) {
      gl.drawArrays(gl.TRIANGLES, start * 6, count * 6);
    }
  }

  private drawLight(
    scene: Scene,
    { side, up, toSun }: SunBasis,
    frame: Frame,
    view: [number, number],
  ) {
    const { gl, quality, light } = this;
    const width = Math.max(1, Math.round(this.size[0] * quality.scale));
    const height = Math.max(1, Math.round(this.size[1] * quality.scale));
    if (width !== this.lightSize[0] || height !== this.lightSize[1]) {
      if (this.lightBuffer) {
        gl.deleteTexture(this.lightBuffer.texture);
        gl.deleteFramebuffer(this.lightBuffer.framebuffer);
      }
      const levels = Math.floor(Math.log2(Math.max(width, height))) + 1;
      const texture = this.texture(LIGHT_UNIT, width, height, levels);
      this.lightBuffer = { texture, framebuffer: this.framebuffer([texture]) };
      this.lightSize = [width, height];
    }

    const sun = sampleSun(quality.samples, scene.eclipse);
    const crown = crownSlices(scene.lift);
    const spreadPerMeter = SUN_RADIUS / toSun[1] / (2 * frame.half);
    // Each ray stands for its share of the disc, so it reads the slice at the
    // mip level whose texels are about as wide as that share.
    const footprint = sun.spacing * 2.4 * quality.slices;
    const spread = new Float32Array(SLICES);
    const lod = new Float32Array(SLICES);
    for (let slice = TRUNK_CHANNELS; slice < SLICES; slice++) {
      spread[slice] = sliceHeight(slice + 0.5, crown) * spreadPerMeter;
      lod[slice] = Math.max(0, Math.log2(spread[slice] * footprint));
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.lightBuffer.framebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(light.handle);
    gl.uniform1i(light.uniform("uLow"), LOW_UNIT);
    gl.uniform1i(light.uniform("uHigh"), HIGH_UNIT);
    gl.uniform2fv(light.uniform("uView"), view);
    gl.uniform3fv(light.uniform("uSide"), side);
    gl.uniform3fv(light.uniform("uUp"), up);
    gl.uniform4f(
      light.uniform("uFrame"),
      frame.center[0],
      frame.center[1],
      1 / frame.half,
      1 / frame.half,
    );
    this.setCrown(light, crown);
    gl.uniform1i(light.uniform("uCount"), sun.count);
    gl.uniform2fv(light.uniform("uDisc"), sun.points);
    gl.uniform3fv(light.uniform("uWeight"), sun.weights);
    gl.uniform1fv(light.uniform("uSpread"), spread);
    gl.uniform1fv(light.uniform("uLod"), lod);
    gl.uniform2f(light.uniform("uTrunk"), spreadPerMeter, footprint);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private drawGround(scene: Scene, basis: SunBasis, view: [number, number]) {
    const { gl, ground } = this;
    const height = basis.toSun[1];
    const sun = sunColor(scene.elevation).map((c) => c * height) as Vec3;
    const skyLevel = 0.07 * Math.pow(height, 0.45);
    const sky: Vec3 = [0.84 * skyLevel, 0.94 * skyLevel, 1.2 * skyLevel];
    // The eye settles on whatever full sunlight there is.
    const brightest = 0.3 * sun[0] + 0.6 * sun[1] + 0.1 * sun[2] + skyLevel;
    const exposure = (3.5 / brightest) * (1 - 0.35 * scene.eclipse);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(ground.handle);
    gl.activeTexture(gl.TEXTURE0 + LIGHT_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, this.lightBuffer.texture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0 + GRAIN_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, this.grain);
    gl.uniform1i(ground.uniform("uLight"), LIGHT_UNIT);
    gl.uniform1i(ground.uniform("uGrain"), GRAIN_UNIT);
    gl.uniform2fv(ground.uniform("uView"), view);
    gl.uniform3fv(ground.uniform("uToSun"), basis.toSun);
    gl.uniform3fv(ground.uniform("uSunColor"), sun);
    gl.uniform3fv(ground.uniform("uSkyColor"), sky);
    gl.uniform1f(ground.uniform("uExposure"), exposure);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private setCrown(program: Program, { floor, ratio }: Crown) {
    this.gl.uniform2f(program.uniform("uCrown"), floor, 1 / Math.log(ratio));
  }

  private link(vertex: string, fragment: string): Program {
    const { gl } = this;
    const handle = gl.createProgram()!;
    const shaders = (
      [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment],
      ] as const
    ).map(([type, source]) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(handle, shader);
      return shader;
    });
    gl.linkProgram(handle);
    if (
      !gl.getProgramParameter(handle, gl.LINK_STATUS) &&
      !gl.isContextLost()
    ) {
      const log = [
        ...shaders.map((shader) => gl.getShaderInfoLog(shader)),
        gl.getProgramInfoLog(handle),
      ];
      throw new Error(`Shader failed: ${log.filter(Boolean).join("\n")}`);
    }
    shaders.forEach((shader) => gl.deleteShader(shader));

    const locations = new Map<string, WebGLUniformLocation | null>();
    return {
      handle,
      uniform: (name) => {
        if (!locations.has(name)) {
          locations.set(name, gl.getUniformLocation(handle, name));
        }
        return locations.get(name)!;
      },
    };
  }

  private texture(unit: number, width: number, height: number, levels: number) {
    const { gl } = this;
    const texture = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, width, height);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  private framebuffer(textures: WebGLTexture[]) {
    const { gl } = this;
    const framebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    const attachments = textures.map((texture, index) => {
      const attachment = gl.COLOR_ATTACHMENT0 + index;
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        attachment,
        gl.TEXTURE_2D,
        texture,
        0,
      );
      return attachment;
    });
    gl.drawBuffers(attachments);
    return framebuffer;
  }

  private itemTexture(items: Float32Array): WebGLTexture {
    const { gl } = this;
    const width = 1024;
    const height = Math.ceil(items.length / 4 / width);
    const texels = new Float32Array(width * height * 4);
    texels.set(items);
    const texture = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + ITEMS_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, width, height);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      width,
      height,
      gl.RGBA,
      gl.FLOAT,
      texels,
    );
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) {
      gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);
    }
    return texture;
  }

  /** Slope in red and green, tone in blue. Tiles in both directions. */
  private grainTexture(): WebGLTexture {
    const { gl } = this;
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

    const texture = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + GRAIN_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      size,
      size,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixels,
    );
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    return texture;
  }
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
