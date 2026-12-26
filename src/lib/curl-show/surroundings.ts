/**
 * What the show does to the terminal outside the picture: the lines above it jump with every hit, and
 * the background of the result runs on to the right edge of a wider terminal.
 */
import { DOT_COLUMNS, unitX, unitY } from "./canvas.ts";
import { cardRows } from "./card.ts";
import { type Rgb, ROWS } from "./cells.ts";
import { clamp, mapRgb, noise } from "./color.ts";
import { type Scene, stepUps } from "./scene.ts";
import { rayColor } from "./scene-result.ts";
import { up } from "./terminal.ts";
import type { Tier } from "./tiers.ts";
import { AT, FRAME_RATE, REVERSED_FRAMES, rowLanding } from "./timeline.ts";

/** How many lines above the picture move. */
const LINES_ABOVE = 12;

/** The largest push in columns. */
const MAX_PUSH = 8;

/** Letters of /tsukusu, each of which is a hit. */
const TYPED_LETTERS = 8;

/** A moment that shakes the terminal, and how far in columns. */
type Shock = readonly [frame: number, strength: number];

function shocks({ tier, locale }: Scene): Shock[] {
  return [
    ...Array.from({ length: TYPED_LETTERS }, (_, i): Shock => [AT.type + i, 1]),
    [AT.given + 1, 4],
    [AT.dollar + 1, 2],
    [AT.enter, 3],
    [AT.hit + REVERSED_FRAMES, 8],
    ...cardRows(locale).map((_, row): Shock => [Math.ceil(rowLanding(row)), 1]),
    ...stepUps(tier).map((frame): Shock => [AT.drum + frame, 4]),
    [AT.result + 1, 6],
  ];
}

/**
 * Returns how many columns a line is pushed to the right at a frame. Line 0 is right above the
 * picture. A shock reaches the lines further up later and weaker.
 */
function pushOf(shocksOfShow: Shock[], frame: number, line: number): number {
  if (frame < AT.type || frame >= AT.end - 4) return 0;
  let push = 0;
  for (const [at, strength] of shocksOfShow) {
    const seconds = (frame - at) / FRAME_RATE - line * 0.022;
    const length = strength * 0.08;
    if (seconds <= 0 || seconds >= length) continue;
    const phase = strength < 3 ? 1 : 0;
    push +=
      Math.abs(Math.sin(seconds * 24 + phase)) *
      strength *
      (1 - seconds / length);
  }
  // The dive into the mouth rattles everything
  const dive = frame - AT.gulp + 14;
  if (dive > 0 && frame < AT.hush) {
    push += noise(frame, line) * 2.4 * clamp(dive / 18);
  }
  return Math.min(MAX_PUSH, Math.round(push * Math.exp(-line / 9)));
}

/**
 * Returns the sequences that move the lines above the picture from where they were at the frame
 * `previous`, or nothing when no line moves. The cursor has to be on the last row of the picture, and
 * ends above it. The lines move by blanks that are inserted and deleted at their start, so they are
 * back in place at the end, without what was pushed over the right edge.
 */
export function shakeAbove(
  scene: Scene,
  frame: number,
  previous: number,
): string {
  const all = shocks(scene);
  const moves = Array.from(
    { length: LINES_ABOVE },
    (_, line) => pushOf(all, frame, line) - pushOf(all, previous, line),
  );
  if (moves.every((move) => move === 0)) return "";
  const steps = moves.map((move) => {
    if (move === 0) return up(1);
    return `${up(1)}\x1b[${Math.abs(move)}${move > 0 ? "@" : "P"}`;
  });
  return `${up(ROWS - 1)}\r${steps.join("")}`;
}

/** Returns the color of the rays at the right edge of each row of the picture. */
export function edgeColors(tier: Tier, frame: number): Rgb[] {
  const x = unitX(DOT_COLUMNS - 1);
  return Array.from({ length: ROWS }, (_, row) =>
    mapRgb(rayColor(tier, x, unitY(row * 2 + 0.5), frame), (value) =>
      Math.round(value),
    ),
  );
}
