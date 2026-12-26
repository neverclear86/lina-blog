/** Drawings that more than one scene uses. */
import type { Canvas } from "./canvas.ts";
import type { Rgb } from "./cells.ts";
import { dim, noise, TAU } from "./color.ts";

/** The lines of a manga that point at what is important. */
export interface FocusLines {
  /** How many there are, and which of the arrangements of `noise` they have. */
  count: number;
  seed: number;
  /** How near the lines come, and how long they are. The default reaches out of the picture. */
  near: number;
  length?: number;
  ink: Rgb;
}

/** Draws lines that point at (x, y) from all sides. */
export function drawFocusLines(
  canvas: Canvas,
  x: number,
  y: number,
  { count, seed, near, length = 9, ink }: FocusLines,
): void {
  for (let i = 0; i < count; i++) {
    const angle = ((i + noise(i, seed)) / count) * TAU;
    const from = near * (1 + noise(i, seed + 1) * 0.7);
    canvas.line(
      x + Math.cos(angle) * from,
      y + Math.sin(angle) * from,
      x + Math.cos(angle) * (from + length),
      y + Math.sin(angle) * (from + length),
      dim(ink, 0.45 + 0.55 * noise(i, seed + 2)),
    );
  }
}

/** Draws a ring around (x, y). `paint` gets 0 at its middle line to 1 at its edge, and the turn. */
export function drawRing(
  canvas: Canvas,
  { x, y, radius, width }: Record<"x" | "y" | "radius" | "width", number>,
  paint: (across: number, turn: number) => Rgb,
): void {
  canvas.fill((dotX, dotY) => {
    const off = Math.abs(Math.hypot(dotX - x, dotY - y) - radius);
    if (off >= width) return null;
    return paint(off / width, Math.atan2(dotY - y, dotX - x) / TAU);
  });
}
