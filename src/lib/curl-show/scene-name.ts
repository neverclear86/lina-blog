/** The first scene: the name is typed as in a terminal, slams in, and shatters on Enter. */
import { type Box, drawPicture } from "./bitmap.ts";
import { type Canvas, createLayer } from "./canvas.ts";
import type { Rgb } from "./cells.ts";
import {
  dim,
  GHOST_LEFT,
  GHOST_RIGHT,
  IVORY,
  noise,
  ORANGE,
  WHITE,
} from "./color.ts";
import { drawFocusLines } from "./effects.ts";
import { centerOf, type NameLogo, spanOf } from "./name-logo.ts";
import { AT } from "./timeline.ts";

/** Zoom of /tsukusu while it is typed over the whole width. */
const TYPING_ZOOM = 1.95;

/** Zoom of a part in the first two frames of its slam. */
const SLAM_ZOOM = [2.3, 1.04];

/** Draws the letters of /tsukusu that have been typed. */
function drawFamily(canvas: Canvas, frame: number, logo: NameLogo): void {
  const { picture, family } = logo;
  const typed = Math.min(family.length, frame - AT.type + 1);
  const isTyping = frame - AT.type < family.length;
  // The line makes room when /lina comes in
  const { x, y, zoom } =
    frame < AT.given ? { x: 0, y: 0, zoom: TYPING_ZOOM } : logo.familyPlace;
  const all = spanOf(family);
  const middle = (all.left + all.right) / 2;
  family.slice(0, typed).forEach((letter, i) => {
    const pop = isTyping && i === typed - 1 ? 1.35 : 1;
    const center = (letter.left + letter.right) / 2 - middle;
    drawPicture(
      canvas.under,
      picture,
      letter,
      x + center * logo.scale * zoom,
      y,
      logo.scale * zoom * pop,
    );
  });
  if (!isTyping) return;
  // The cursor behind the last letter
  const right = family[typed - 1].right + 36 - middle;
  const cursorX = x + right * logo.scale * zoom;
  for (let i = 0; i < 6; i++) {
    canvas.dot(canvas.under, cursorX + i * 0.025, y - 0.27, ORANGE, 1, 2);
  }
}

/** Draws a part of the second line, which comes from the front and hits its place. */
function drawSlam(
  canvas: Canvas,
  age: number,
  logo: NameLogo,
  part: Box,
  lines: { count: number; seed: number },
): void {
  if (age < 0) return;
  const { x, y } = centerOf(logo, part);
  if (age < 4) {
    drawFocusLines(canvas, x, y, {
      ...lines,
      near: 0.8 + age * 0.12,
      ink: dim(IVORY, 0.55 - age * 0.12),
    });
  }
  const scale = logo.scale * (SLAM_ZOOM[age] ?? 1);
  const layer = createLayer();
  const draw = (atX: number, paint?: (color: Rgb) => Rgb) =>
    drawPicture(layer, logo.picture, part, atX, y, scale, paint);
  if (age > 0) {
    draw(x);
    layer.forEach((color, i) => {
      if (color) canvas.under[i] = color;
    });
    return;
  }
  // The first frame is large, so it is dark and has come apart into colors
  const strength = 0.36;
  draw(x - 0.16, () => dim(GHOST_LEFT, strength));
  draw(x + 0.16, () => dim(GHOST_RIGHT, strength));
  draw(x, (color) => dim(color, strength));
  // It stays behind what is there, or it would darken that for one frame
  layer.forEach((color, i) => {
    if (color) canvas.under[i] ??= color;
  });
}

/** Draws the name up to the moment Enter is pressed. */
export function drawName(canvas: Canvas, frame: number, logo: NameLogo): void {
  drawFamily(canvas, frame, logo);
  drawSlam(canvas, frame - AT.given, logo, spanOf(logo.given), {
    count: 46,
    seed: AT.given,
  });
  drawSlam(canvas, frame - AT.dollar, logo, logo.dollar, {
    count: 30,
    seed: AT.dollar,
  });
  // The cursor blinks once and lights up on Enter
  const age = frame - AT.cursor;
  if (age < 0 || (age >= 3 && age < 5)) return;
  const { x, y } = centerOf(logo, logo.cursor);
  drawPicture(
    canvas.under,
    logo.picture,
    logo.cursor,
    x,
    y,
    logo.scale,
    frame >= AT.enter ? () => WHITE : undefined,
  );
}

/** Draws the pieces of the name, which fly past the reader. */
export function drawBurst(canvas: Canvas, frame: number, logo: NameLogo): void {
  const age = frame - AT.burst;
  if (age > 13) return;
  logo.dots.forEach((dot, i) => {
    if (noise(i, 7) < age * 0.09) return;
    const zoom = 1 + age * (0.05 + noise(i) * 0.22) + age * age * 0.012;
    const x = (dot.x + (noise(i, 1) - 0.5) * age * 0.09) * zoom;
    const y = (dot.y + (noise(i, 2) - 0.5) * age * 0.09) * zoom;
    const size = Math.min(3, Math.floor(zoom));
    // The ivory letters are darker than the orange ones, because they are brighter to begin with
    const strength = dot.color[2] > 100 ? 0.36 : 0.5;
    canvas.dot(
      canvas.under,
      x,
      y,
      dim(dot.color, strength * (1 - age / 17)),
      size,
      Math.max(1, size - 1),
    );
  });
}
