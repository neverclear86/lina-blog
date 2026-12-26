/** What the scenes of the show share: what they are drawn for, and the face mark at rest. */
import type { Locale } from "../../i18n/locales";
import type { ShowArt } from "./art.ts";
import type { Rgb } from "./cells.ts";
import { IVORY, mapRgb, ORANGE } from "./color.ts";
import type { Hit, Pose } from "./solid.ts";
import { TIERS, type Tier } from "./tiers.ts";

/** What a show is drawn for. */
export interface Scene {
  tier: Tier;
  locale: Locale;
  art: ShowArt;
}

/** The stars of each outcome, out of `STAR_COUNT`. */
export const TIER_STARS: Record<Tier, number> = { r: 3, sr: 4, ssr: 5 };
export const STAR_COUNT = 5;

/** Returns the outcome `steps` above the lowest, but not one above `tier`. */
export function climbTo(tier: Tier, steps: number): Tier {
  return TIERS[Math.min(TIERS.indexOf(tier), steps)];
}

/** Frames after the start of the draw at which the outcome can go up by one. */
const STEP_UPS = [4, 9];

/** Returns the frames after the start of the draw at which it goes up on the way to `tier`. */
export function stepUps(tier: Tier): number[] {
  return STEP_UPS.slice(0, TIERS.indexOf(tier));
}

/** The place of the face mark next to the card. */
export const REST: Pose = {
  at: [-1.04, 0.03, 0],
  yaw: -0.42,
  pitch: 0.06,
  roll: 0,
  size: 0.93,
};

/** The face mark in its own colors: an ivory front, orange walls and an orange back. */
export function plainMark(hit: Hit): Rgb {
  const light = hit.face ? 0.42 + 0.68 * hit.diffuse : 0.34 + 0.8 * hit.diffuse;
  return mapRgb(
    hit.face && !hit.back ? IVORY : ORANGE,
    (value) => value * light + 140 * hit.specular,
  );
}
