/**
 * Three passes.
 *
 * 1. The canopy, flattened along the sun's rays into height slices. A slice
 *    stores how much light gets past the leaves at that height.
 * 2. The light on the ground. Each point looks back at many points on the solar
 *    disc, and a ray to one of them crosses each slice at a slightly different
 *    place. The slices are multiplied along one ray and only then are the rays
 *    added up. Blurring each slice first and multiplying afterward is cheaper
 *    and wrong: it loses the round images of the sun.
 * 3. The ground itself, at full resolution.
 */

import { SLICE_GLSL, SLICES, TRUNK_CHANNELS } from "./slices";

const HEADER = `#version 300 es
precision highp float;
precision highp int;
`;

const CANOPY_COMMON = `${HEADER}
uniform highp sampler2D uItems;
uniform vec3 uSide;
uniform vec3 uUp;
uniform vec4 uFrame;
uniform vec4 uTree;
uniform vec4 uTreeState;
uniform vec4 uWind;
uniform float uTime;
uniform float uLift;

${SLICE_GLSL}
vec4 item(int index, int part) {
  int width = textureSize(uItems, 0).x;
  int texel = index * 4 + part;
  return texelFetch(uItems, ivec2(texel % width, texel / width), 0);
}

float hash(float n) {
  return fract(sin(n * 12.9898) * 43758.5453);
}

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
    mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

// A lift stretches the bare trunk and carries the crown up unchanged.
float lifted(float height) {
  return height + uLift * min(1.0, height / (uCrown.x - uLift));
}

vec3 turned(vec3 v) {
  float c = cos(uTree.z);
  float s = sin(uTree.z);
  return vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x);
}

// Gusts drift downwind over the grove, so neighboring trees move in turn.
float gust(vec2 ground) {
  vec2 downwind = uWind.xy;
  vec2 p = ground - downwind * uWind.w;
  float along = dot(p, downwind);
  float across = dot(p, vec2(-downwind.y, downwind.x));
  return 0.72 * noise(vec2(along / 7.0, across / 4.5))
       + 0.28 * noise(vec2(along / 2.3, across / 1.8) + 19.0);
}

// Trunk, limb and twig each swing at their own rate about where they attach.
// The swing depends on distance along the wood, so leaves stay on their twigs.
vec3 sway(vec3 world, float height, vec4 flex, float push) {
  float seed = uTreeState.x * 40.0;
  float force = uWind.z;
  vec3 downwind = vec3(uWind.x, 0.0, uWind.y);
  vec3 across = vec3(-uWind.y, 0.0, uWind.x);

  float t = uTime;
  float lever = pow(height / 12.0, 1.7);
  vec3 trunk = downwind * (0.38 * push + 0.10 * sin(t * 1.35 + seed))
             + across * 0.06 * sin(t * 1.1 + seed * 1.7);

  float limb = pow(flex.y / 3.0, 1.4);
  vec3 limbs = downwind * (0.12 * push + 0.07 * sin(t * 2.3 + flex.x))
             + across * 0.07 * sin(t * 1.9 + flex.x * 2.1)
             + vec3(0.0, 0.16, 0.0) * sin(t * 2.6 + flex.x * 1.3) * (0.4 + push);

  float twig = flex.w / 0.3;
  vec3 twigs = downwind * (0.03 * push + 0.018 * sin(t * 5.1 + flex.z))
             + across * 0.018 * sin(t * 4.3 + flex.z * 1.9)
             + vec3(0.0, 0.03, 0.0) * sin(t * 6.1 + flex.z * 2.7);

  return world + force * (lever * trunk + limb * limbs + twig * twigs * (0.35 + push));
}

vec2 flatten(vec3 p) {
  return vec2(dot(uSide, p), dot(uUp, p));
}

vec4 place(vec2 p) {
  return vec4((p - uFrame.xy) * uFrame.zw, 0.0, 1.0);
}
`;

const CANOPY_OUTPUT = `
layout(location = 0) out vec4 lowSlices;
layout(location = 1) out vec4 highSlices;

void cover(float alpha, float slice) {
  vec4 at = vec4(0.0, 1.0, 2.0, 3.0);
  lowSlices = alpha * step(abs(at - slice), vec4(0.5));
  highSlices = alpha * step(abs(at + 4.0 - slice), vec4(0.5));
}
`;

export const LEAF_VERTEX = `${CANOPY_COMMON}
uniform float uFoliage;
uniform float uLeafSize;
out vec2 vLeaf;
flat out float vSlice;

const vec2 CORNERS[6] = vec2[6](
  vec2(0.0, -1.0), vec2(1.0, -1.0), vec2(1.0, 1.0),
  vec2(0.0, -1.0), vec2(1.0, 1.0), vec2(0.0, 1.0)
);

void main() {
  int index = gl_VertexID / 6;
  vec2 corner = CORNERS[gl_VertexID % 6];
  vec4 base = item(index, 0);
  vec4 axisWidth = item(index, 1);
  vec4 normalRank = item(index, 2);
  vec4 flex = item(index, 3);

  float scale = uTree.w;
  float open = smoothstep(0.0, 0.08, uFoliage * 1.08 - normalRank.w);
  float random = hash(float(index % 4096) + uTreeState.x * 91.0);

  vec3 world = turned(base.xyz) * scale + vec3(uTree.x, 0.0, uTree.y);
  float push = gust(world.xz);
  float height = base.y * scale;
  world.y = lifted(height);
  vec3 position = sway(world, height, flex, push);

  vec3 axis = turned(axisWidth.xyz);
  vec3 normal = turned(normalRank.xyz);
  vec3 across = cross(axis, normal);

  // Flutter is a roll about the leaf stalk plus a nod. It starts in a light
  // breeze, long before the branches move.
  float flutter = uTreeState.y * (0.25 + 0.95 * push);
  float rate = 6.0 + 9.0 * random;
  float roll = flutter * (0.75 * sin(uTime * rate + random * 60.0)
                        + 0.35 * sin(uTime * rate * 0.43 + random * 17.0));
  float nod = flutter * 0.4 * sin(uTime * rate * 0.7 + random * 31.0);
  across = across * cos(roll) + normal * sin(roll);
  axis = normalize(axis + normal * nod + vec3(uWind.x, 0.0, uWind.y) * uWind.z * push * 0.7);

  position += open * scale * uLeafSize * (
    axis * corner.x * base.w + across * corner.y * axisWidth.w * 0.5
  );

  vLeaf = corner;
  vSlice = floor(sliceCoordinate(lifted(height)));
  gl_Position = place(flatten(position));
}
`;

export const LEAF_FRAGMENT = `${HEADER}
in vec2 vLeaf;
flat in float vSlice;
${CANOPY_OUTPUT}
void main() {
  float t = clamp(vLeaf.x, 0.0, 1.0);
  float outline = 2.79 * pow(t, 0.65) * pow(1.0 - t, 0.85);
  float inside = outline - abs(vLeaf.y);
  float alpha = clamp(inside / max(fwidth(vLeaf.y), 1e-4) + 0.5, 0.0, 1.0);
  if (alpha <= 0.0) discard;
  cover(alpha, vSlice);
}
`;

export const WOOD_VERTEX = `${CANOPY_COMMON}
uniform float uTexel;
out float vAcross;
out float vRadius;
out float vHeight;

const vec2 CORNERS[6] = vec2[6](
  vec2(0.0, -1.0), vec2(1.0, -1.0), vec2(1.0, 1.0),
  vec2(0.0, -1.0), vec2(1.0, 1.0), vec2(0.0, 1.0)
);

vec2 joint(vec3 local, vec4 flex) {
  vec3 world = turned(local) * uTree.w + vec3(uTree.x, 0.0, uTree.y);
  world.y = lifted(world.y);
  return flatten(sway(world, local.y * uTree.w, flex, gust(world.xz)));
}

void main() {
  int index = gl_VertexID / 6;
  vec2 corner = CORNERS[gl_VertexID % 6];
  vec4 start = item(index, 0);
  vec4 end = item(index, 1);
  vec4 flex = item(index, 2);
  vec4 endFlex = item(index, 3);

  vec2 a = joint(start.xyz, flex);
  vec2 b = joint(end.xyz, vec4(flex.x, endFlex.x, flex.z, endFlex.y));
  vec2 along = b - a;
  float span = max(length(along), 1e-5);
  along /= span;

  // Drawn one texel wider than the wood, so that a twig thinner than a texel
  // still casts its share of shadow.
  float radius = mix(start.w, end.w, corner.x) * uTree.w;
  float padded = radius + uTexel;
  vec2 position = mix(a, b, corner.x)
    + along * (corner.x * 2.0 - 1.0) * radius * 0.5
    + vec2(-along.y, along.x) * corner.y * padded;

  vAcross = corner.y * padded;
  vRadius = radius;
  vHeight = lifted(mix(start.y, end.y, corner.x) * uTree.w);
  gl_Position = place(position);
}
`;

export const WOOD_FRAGMENT = `${HEADER}
${SLICE_GLSL}
uniform float uTexel;
in float vAcross;
in float vRadius;
in float vHeight;
${CANOPY_OUTPUT}
void main() {
  float low = max(vAcross - 0.5 * uTexel, -vRadius);
  float high = min(vAcross + 0.5 * uTexel, vRadius);
  float alpha = clamp((high - low) / uTexel, 0.0, 1.0);
  if (alpha <= 0.0) discard;
  // Wood on the seam is drawn on both sides of it. Otherwise slanted rays would
  // slip through the joint.
  cover(vHeight > uCrown.x * 0.96 ? alpha : 0.0, floor(sliceCoordinate(vHeight)));
  if (vHeight < uCrown.x * 1.04) {
    lowSlices.rg = alpha * vec2(1.0, clamp(vHeight / (uCrown.x * TRUNK_MARGIN), 0.0, 1.0));
  }
}
`;

const FULL_SCREEN = `
const vec2 CORNERS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
`;

export const LIGHT_VERTEX = `${HEADER}
uniform vec2 uView;
uniform vec3 uSide;
uniform vec3 uUp;
uniform vec4 uFrame;
out vec2 vSlices;
${FULL_SCREEN}
void main() {
  vec2 corner = CORNERS[gl_VertexID];
  vec3 ground = vec3(corner.x * uView.x, 0.0, -corner.y * uView.y);
  vec2 flat_ = vec2(dot(uSide, ground), dot(uUp, ground));
  vSlices = (flat_ - uFrame.xy) * uFrame.zw * 0.5 + 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
}
`;

const channel = (slice: number) => "rgba"[slice % 4];
const target = (slice: number) => (slice < 4 ? "uLow" : "uHigh");

const readSlice = (slice: number) =>
  `through *= textureLod(${target(slice)}, vSlices + toward * uSpread[${slice}], uLod[${slice}]).${channel(slice)};`;

export function lightFragment(samples: number): string {
  const crown = Array.from({ length: SLICES - TRUNK_CHANNELS }, (_, index) =>
    readSlice(index + TRUNK_CHANNELS),
  ).join("\n    ");
  return `${HEADER}
${SLICE_GLSL}
uniform highp sampler2D uLow;
uniform highp sampler2D uHigh;
uniform int uCount;
uniform vec2 uDisc[${samples}];
uniform vec3 uWeight[${samples}];
uniform float uSpread[${SLICES}];
uniform float uLod[${SLICES}];
// Spread per meter of height, and the texels one ray stands for per unit of it.
uniform vec2 uTrunk;
in vec2 vSlices;
out vec4 light;

float openness(vec2 at) {
  vec4 low = textureLod(uLow, at, 6.5);
  vec4 high = textureLod(uHigh, at, 6.5);
  return low.r * low.b * low.a * high.r * high.g * high.b * high.a;
}

void main() {
  vec3 sum = vec3(0.0);
  // Trunks cover little of the ground, so most points can skip them.
  vec2 trunk = 1.0 - textureLod(uLow, vSlices, 5.0).rg;
  bool trunkNear = trunk.r > 0.0;
  float trunkHeight = trunkNear ? min(trunk.g / trunk.r, 1.0) * uCrown.x * TRUNK_MARGIN : 0.0;
  float trunkSpread = uTrunk.x * trunkHeight;
  float trunkLod = max(0.0, log2(max(trunkSpread * uTrunk.y, 1e-6)));
  for (int i = 0; i < uCount; i++) {
    vec2 toward = uDisc[i];
    float through = 1.0;
    ${crown}
    if (trunkNear) {
      through *= textureLod(uLow, vSlices + toward * trunkSpread, trunkLod).r;
    }
    sum += uWeight[i] * through;
  }

  const float FAR = 0.03;
  float open = 0.25 * (
    openness(vSlices + vec2(FAR, FAR)) + openness(vSlices + vec2(-FAR, FAR)) +
    openness(vSlices + vec2(FAR, -FAR)) + openness(vSlices + vec2(-FAR, -FAR))
  );
  light = vec4(sqrt(clamp(sum, 0.0, 1.0)), open);
}
`;
}

export const GROUND_VERTEX = `${HEADER}
uniform vec2 uView;
out vec2 vUv;
out vec2 vGround;
${FULL_SCREEN}
void main() {
  vec2 corner = CORNERS[gl_VertexID];
  vUv = corner * 0.5 + 0.5;
  vGround = vec2(corner.x * uView.x, -corner.y * uView.y);
  gl_Position = vec4(corner, 0.0, 1.0);
}
`;

export const GROUND_FRAGMENT = `${HEADER}
uniform sampler2D uLight;
uniform sampler2D uGrain;
uniform vec3 uToSun;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform float uExposure;
in vec2 vUv;
in vec2 vGround;
out vec4 color;

vec3 tonemap(vec3 x) {
  return 1.0 - exp(-x);
}

void main() {
  vec4 light = texture(uLight, vUv);
  vec3 direct = light.rgb * light.rgb;

  vec3 fine = texture(uGrain, vGround * 1.9).rgb;
  vec3 broad = texture(uGrain, vGround.yx * 0.31 + 0.37).rgb;
  vec2 slope = (fine.xy - 0.5) * 0.55 + (broad.xy - 0.5) * 0.22;
  vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
  // Relief shows where sunlight lands and flattens out in the shade.
  float relief = max(dot(normal, uToSun), 0.0) / uToSun.y;

  float mottle = 1.0 + (broad.z - 0.5) * 0.10 + (fine.z - 0.5) * 0.10;
  vec3 albedo = vec3(0.80, 0.765, 0.715) * mottle;

  // The eye adapts to the scene as a whole. A spot of light under a tall canopy
  // is a small part of the sun, and would look dim next to open ground.
  vec4 average = textureLod(uLight, vec2(0.5), 16.0);
  float level = dot(average.rgb * average.rgb, vec3(0.3, 0.6, 0.1));
  float adapted = clamp(pow(0.085 / max(level, 1e-3), 0.55), 0.85, 5.0);

  // Leaves also let some light through. It leaves them in every direction, so
  // it tints the shade and never sharpens it. A closed canopy hides the sky and
  // passes little of either.
  float open = light.a;
  float cover = mix(0.25, 1.0, smoothstep(0.0, 0.3, average.a));
  vec3 sky = uSkyColor * mix(0.62, 1.0, open) * cover;
  vec3 leafGlow = vec3(0.014, 0.018, 0.008) * (1.0 - open) * cover * uSunColor;

  vec3 lit = albedo * (uSunColor * direct * relief + sky + leafGlow);
  vec3 mapped = tonemap(lit * uExposure * adapted);
  vec3 srgb = mix(
    mapped * 12.92,
    1.055 * pow(mapped, vec3(1.0 / 2.4)) - 0.055,
    step(0.0031308, mapped)
  );
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  color = vec4(srgb + (dither - 0.5) / 255.0, 1.0);
}
`;
