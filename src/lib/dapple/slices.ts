/**
 * How the canopy is divided by height, over the eight channels of two textures.
 *
 * Everything in a crown slice is blurred as if it hung at one height, so what
 * matters is the error relative to that height. Six slices in a constant ratio
 * keep it small. That fails near the ground, where a trunk goes from a sharp
 * shadow to a soft one within its own length. The first two channels therefore
 * hold wood below the crown as coverage and height, and the blur follows the
 * height that is read back.
 */

export const SLICES = 8;
export const TRUNK_CHANNELS = 2;

/** Leaves start above this in even the smallest tree. */
export const CROWN_FLOOR = 2.85;
const CROWN_RATIO = 1.32;

/** From `TRUNK_CHANNELS` at the floor of the crown to `SLICES` at its top. */
export function sliceCoordinate(height: number): number {
  return (
    TRUNK_CHANNELS + Math.log(height / CROWN_FLOOR) / Math.log(CROWN_RATIO)
  );
}

export function sliceHeight(coordinate: number): number {
  return CROWN_FLOOR * Math.pow(CROWN_RATIO, coordinate - TRUNK_CHANNELS);
}

export const SLICE_GLSL = `
const float CROWN_FLOOR = ${CROWN_FLOOR.toFixed(4)};
const float TRUNK_TOP = CROWN_FLOOR * 1.1;

float sliceCoordinate(float height) {
  float crown = log(height / CROWN_FLOOR) * ${(1 / Math.log(CROWN_RATIO)).toFixed(6)};
  return clamp(${TRUNK_CHANNELS.toFixed(1)} + crown, ${TRUNK_CHANNELS.toFixed(1)}, ${(SLICES - 0.001).toFixed(3)});
}
`;
