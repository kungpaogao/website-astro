import { DEGREES } from "./sun";

export const MIN_ELEVATION = 12 * DEGREES;

/** The height that follows the pointer, about the middle of the canopy. */
const HELD_HEIGHT = 7.5;

/**
 * Moves the sun so that the shadow of the canopy moves by `dx`, `dz` meters.
 *
 * Something at height h casts its shadow h / tan(elevation) away from the sun.
 * The drag is applied to that offset, and the sun is read back from the result.
 */
export function dragShadow(
  elevation: number,
  azimuth: number,
  dx: number,
  dz: number,
): { elevation: number; azimuth: number } {
  const throwLength = 1 / Math.tan(elevation);
  const x = -Math.cos(azimuth) * throwLength + dx / HELD_HEIGHT;
  const z = -Math.sin(azimuth) * throwLength + dz / HELD_HEIGHT;
  const length = Math.hypot(x, z);
  if (length < 1e-6) return { elevation: Math.PI / 2, azimuth };
  return {
    elevation: Math.max(MIN_ELEVATION, Math.atan(1 / length)),
    azimuth: Math.atan2(-z, -x),
  };
}
