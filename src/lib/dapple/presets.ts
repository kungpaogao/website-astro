import { DEGREES } from "./sun";
import type { Scene } from "./renderer";

/** The top of the screen is north, and azimuth runs clockwise from east. */
export const toBearing = (azimuth: number): number =>
  (Math.round(azimuth / DEGREES + 90) + 720) % 360;
export const fromBearing = (bearing: number): number =>
  (bearing - 90) * DEGREES;

export interface Preset {
  /** Also the page's hash, so that a link can open it. */
  id: string;
  label: string;
  scene: Scene;
}

export const PRESETS: Preset[] = [
  {
    id: "leaf-shade",
    label: "Leaf shade",
    scene: {
      elevation: 56 * DEGREES,
      azimuth: fromBearing(215),
      wind: 2.5,
      density: 3.6,
      lift: 0,
      foliage: 0.52,
      leafSize: 1,
      eclipse: 0,
      span: 4.5,
    },
  },
  {
    // A spot is round when the sun's image is larger than the gap, which takes
    // height. It is bright when the gap is not much smaller, which takes large
    // leaves. It stands alone when few gaps are left, which takes a closed
    // canopy. The values come from a search over all three.
    id: "light-balls",
    label: "Light balls",
    scene: {
      elevation: 62 * DEGREES,
      azimuth: fromBearing(185),
      wind: 1.5,
      density: 3.6,
      lift: 8,
      foliage: 0.3,
      leafSize: 2,
      eclipse: 0,
      span: 3,
    },
  },
];

export const findPreset = (hash: string): Preset | undefined =>
  PRESETS.find(({ id }) => `#${id}` === hash);
