/** Small calculations and the colors that the scenes of the show share. */
import type { Rgb } from "./cells.ts";
import type { Tier } from "./tiers.ts";

export const TAU = Math.PI * 2;

export function clamp(value: number, low = 0, high = 1): number {
  return Math.min(high, Math.max(low, value));
}

export function mix(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

/** Goes from 0 to 1 with a slow start and a slow end. */
export function ease(amount: number): number {
  const t = clamp(amount);
  return t * t * (3 - 2 * t);
}

/**
 * Returns a number from 0 up to 1 that looks random and is always the same for `n` and `series`, so
 * that every build draws the same show.
 */
export function noise(n: number, series = 0): number {
  const value = Math.sin(n * 127.1 + series * 311.7 + 17.3) * 43758.5453;
  return value - Math.floor(value);
}

/** Changes each channel of a color. */
export function mapRgb(
  color: Rgb,
  change: (value: number, channel: 0 | 1 | 2) => number,
): Rgb {
  return [change(color[0], 0), change(color[1], 1), change(color[2], 2)];
}

/** Returns the average of a list of colors that is not empty. */
export function averageRgb(colors: readonly Rgb[]): Rgb {
  return mapRgb(
    [0, 0, 0],
    (_, channel) =>
      colors.reduce((sum, color) => sum + color[channel], 0) / colors.length,
  );
}

export function blend(from: Rgb, to: Rgb, amount: number): Rgb {
  return mapRgb(from, (value, channel) =>
    mix(value, to[channel], clamp(amount)),
  );
}

export function dim(color: Rgb, amount: number): Rgb {
  return mapRgb(color, (value) => value * amount);
}

export const IVORY: Rgb = [236, 234, 229];
export const ORANGE: Rgb = [240, 128, 42];
export const BLUE: Rgb = [96, 165, 250];
export const GOLD: Rgb = [255, 200, 70];
export const PALE_GOLD: Rgb = [255, 240, 190];
export const WHITE: Rgb = [255, 255, 255];
/** Text that stands back. */
export const GRAY: Rgb = [128, 132, 140];
/** The frame of the card. */
export const FRAME_GRAY: Rgb = [92, 96, 104];
/** A star that is not lit. */
export const UNLIT: Rgb = [58, 61, 70];
/** The edge around the letters and the stars of the result. */
export const OUTLINE: Rgb = [14, 14, 20];
/** The two halves of a picture that has come apart, as on a badly set screen. */
export const GHOST_LEFT: Rgb = [255, 74, 136];
export const GHOST_RIGHT: Rgb = [30, 210, 255];

/**
 * Returns the color at `turn` (1 is once around) of the color wheel. All of them have the same
 * lightness (OKLCH), so that a rainbow that turns does not flicker.
 */
export function hue(turn: number, lightness = 0.8, chroma = 0.15): Rgb {
  const a = chroma * Math.cos(turn * TAU);
  const b = chroma * Math.sin(turn * TAU);
  const l = (lightness + 0.3963 * a + 0.2158 * b) ** 3;
  const m = (lightness - 0.1056 * a - 0.0639 * b) ** 3;
  const s = (lightness - 0.0895 * a - 1.2915 * b) ** 3;
  const linear: Rgb = [
    4.0767 * l - 3.3077 * m + 0.231 * s,
    -1.2685 * l + 2.6098 * m - 0.3413 * s,
    -0.0042 * l - 0.7034 * m + 1.7076 * s,
  ];
  return mapRgb(
    linear,
    (value) =>
      255 *
      (value <= 0.0031
        ? Math.max(0, value) * 12.92
        : 1.055 * Math.min(1, value) ** (1 / 2.4) - 0.055),
  );
}

/** Returns the color of light in the style of an outcome: blue, gold or a rainbow over `turn`. */
export function shine(tier: Tier, turn: number): Rgb {
  if (tier === "ssr") return hue(turn);
  const wave = Math.sin(turn * TAU) * 0.5 + 0.5;
  return tier === "sr"
    ? blend(GOLD, PALE_GOLD, wave)
    : blend(BLUE, [190, 220, 255], wave);
}

/**
 * Returns the color across a ring of light, where `across` goes from 0 at its middle to 1 at its
 * edge. Only the core is bright, which keeps the area that flashes small.
 */
export function ringGlow(ink: Rgb, across: number, strength: number): Rgb {
  return dim(
    ink,
    across < 0.22 ? strength : 0.4 * strength * (1.2 - across * 0.5),
  );
}
