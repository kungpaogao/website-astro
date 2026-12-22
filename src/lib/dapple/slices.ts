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

/** Leaves start above this in even the smallest tree, before any lift. */
export const CROWN_FLOOR = 2.85;
/** The largest tree ends below this, before any lift. */
export const CROWN_CEILING = 15.1;

/**
 * Lifting the canopy raises every leaf by the same distance. The slices move
 * with it, and get thinner relative to their height.
 */
export interface Crown {
  floor: number;
  /** Height of the top of a slice over the height of its bottom. */
  ratio: number;
}

export function crownSlices(lift: number): Crown {
  const floor = CROWN_FLOOR + lift;
  const span = (CROWN_CEILING + lift) / floor;
  return { floor, ratio: Math.pow(span, 1 / (SLICES - TRUNK_CHANNELS)) };
}

/** From `TRUNK_CHANNELS` at the floor of the crown to `SLICES` at its top. */
export function sliceCoordinate(height: number, crown: Crown): number {
  return (
    TRUNK_CHANNELS + Math.log(height / crown.floor) / Math.log(crown.ratio)
  );
}

export function sliceHeight(coordinate: number, crown: Crown): number {
  return crown.floor * Math.pow(crown.ratio, coordinate - TRUNK_CHANNELS);
}

/** `uCrown` holds the floor and one over the logarithm of the ratio. */
export const SLICE_GLSL = `
uniform vec2 uCrown;
const float TRUNK_MARGIN = 1.1;

float sliceCoordinate(float height) {
  float crown = log(height / uCrown.x) * uCrown.y;
  return clamp(${TRUNK_CHANNELS.toFixed(1)} + crown, ${TRUNK_CHANNELS.toFixed(1)}, ${(SLICES - 0.001).toFixed(3)});
}
`;
