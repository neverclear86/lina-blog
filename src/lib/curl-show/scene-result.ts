/** The fourth scene: the letters of the outcome over turning rays, with stars and confetti. */
import { drawShape, type ShapePlace } from "./bitmap.ts";
import { type Canvas, type Layer, unitX, unitY } from "./canvas.ts";
import { CARD_TOP } from "./card.ts";
import type { Rgb } from "./cells.ts";
import {
  BLUE,
  blend,
  clamp,
  dim,
  GHOST_LEFT,
  GHOST_RIGHT,
  GOLD,
  hue,
  IVORY,
  mix,
  noise,
  ORANGE,
  OUTLINE,
  PALE_GOLD,
  TAU,
  WHITE,
} from "./color.ts";
import { type Scene, TIER_STARS } from "./scene.ts";
import type { Tier } from "./tiers.ts";
import { AT } from "./timeline.ts";

/** Height of the letters in units. A single letter has room to be larger. */
const LETTER_HEIGHT: Record<Tier, number> = { r: 1.5, sr: 1.36, ssr: 1.36 };

/** Where the letters stand, and where they go: the badge on the card. */
const RESULT_Y = 0.14;
const BADGE_X = unitX(77 * 2);
const BADGE_Y = unitY(CARD_TOP * 2 + 1);

const RAYS = 18;

/** Returns the color of the ray behind a point. The rays turn a little every other frame. */
export function rayColor(tier: Tier, x: number, y: number, frame: number): Rgb {
  const turned = Math.floor((frame - AT.result) / 2) * 0.026;
  const ray = Math.floor(((Math.atan2(y, x) / TAU + turned + 1) * RAYS) % RAYS);
  const isLight = ray % 2 === 1;
  switch (tier) {
    case "ssr":
      return isLight
        ? hue(ray / RAYS, 0.49, 0.15)
        : hue(ray / RAYS, 0.34, 0.11);
    case "sr":
      return isLight ? [142, 84, 10] : [84, 46, 6];
    case "r":
      return isLight ? [40, 78, 156] : [18, 34, 76];
  }
}

/** Returns the color at a place in the letters: metal with a dark line below the middle. */
function letterColor(tier: Tier, u: number, v: number, frame: number): Rgb {
  const band =
    v < 0.48 ? mix(0.98, 0.78, v / 0.48) : mix(0.5, 0.95, (v - 0.48) / 0.52);
  switch (tier) {
    case "ssr":
      return blend(
        hue(u * 0.9 - frame * 0.05, 0.8, 0.17),
        WHITE,
        (band - 0.72) * 1.3,
      );
    case "sr":
      return blend([186, 98, 8], [255, 246, 190], (band - 0.45) * 1.7);
    case "r":
      return blend([40, 84, 200], [226, 240, 255], (band - 0.45) * 1.7);
  }
}

/** Returns the color of a star under the letters. */
function starColor(tier: Tier, star: number): Rgb {
  if (tier === "ssr") return hue(star * 0.2, 0.88, 0.13);
  return tier === "sr" ? [255, 224, 120] : [200, 225, 255];
}

function drawStar(
  canvas: Canvas,
  x: number,
  y: number,
  radius: number,
  ink: Rgb,
): void {
  canvas.fill((dotX, dotY) => {
    const dx = dotX - x;
    const dy = y - dotY;
    const fifths = (Math.atan2(dx, dy) / TAU) * 5 + 10.5;
    const edge = radius * mix(0.5, 1.06, Math.abs((fifths % 1) - 0.5) * 2);
    const distance = Math.hypot(dx, dy);
    if (distance < edge) return ink;
    return distance < edge + 0.05 ? OUTLINE : null;
  });
}

/** Draws the letters with a red and a blue copy `apart` units to the sides. */
function drawApart(
  layer: Layer,
  { tier, art }: Scene,
  place: ShapePlace,
  frame: number,
  { apart, strength }: { apart: number; strength: number },
): void {
  const shape = art.results[tier];
  if (apart > 0) {
    drawShape(layer, shape, { ...place, x: place.x - apart }, () =>
      dim(GHOST_LEFT, strength),
    );
    drawShape(layer, shape, { ...place, x: place.x + apart }, () =>
      dim(GHOST_RIGHT, strength),
    );
  }
  drawShape(layer, shape, place, (u, v) =>
    dim(letterColor(tier, u, v, frame), strength),
  );
}

/** Draws the result over the whole picture. */
export function drawResult(canvas: Canvas, frame: number, scene: Scene): void {
  const { tier, art } = scene;
  const age = frame - AT.result;
  const isFirst = age === 0;
  canvas.fill((x, y) => rayColor(tier, x, y, frame));
  const place: ShapePlace = {
    x: 0,
    y: RESULT_Y,
    height: LETTER_HEIGHT[tier] * (isFirst ? 2.4 : 1),
  };
  drawShape(
    canvas.under,
    art.results[tier],
    { ...place, x: 0.05, y: RESULT_Y - 0.09 },
    () => OUTLINE,
    0.09,
  );
  // The first frame is large, so it is dark and has come apart, as in the name
  drawApart(
    canvas.under,
    scene,
    place,
    frame,
    isFirst ? { apart: 0.2, strength: 0.42 } : { apart: 0, strength: 1 },
  );
  // A light runs over the letters. The rainbow moves enough without it.
  const light = (age - 9) / 8;
  if (tier !== "ssr" && light > 0 && light < 1) {
    drawShape(canvas.under, art.results[tier], place, (u, v) =>
      Math.abs(u + v * 0.2 - light * 1.3) < 0.045
        ? WHITE
        : letterColor(tier, u, v, frame),
    );
  }
  const stars = TIER_STARS[tier];
  for (let i = 0; i < stars; i++) {
    const starAge = age - 4 - i * 1.6;
    if (starAge < 0) continue;
    const isNew = starAge < 1;
    drawStar(
      canvas,
      (i - (stars - 1) / 2) * 0.42,
      -0.8,
      isNew ? 0.2 : 0.13,
      isNew ? WHITE : starColor(tier, i),
    );
  }
}

/** Draws the letters on their way to the badge, in front of the card. */
export function drawResultLeaving(
  canvas: Canvas,
  frame: number,
  scene: Scene,
): void {
  const way = clamp((frame - AT.shrink + 1) / 5);
  if (way >= 1) return;
  const place: ShapePlace = {
    x: mix(0, BADGE_X, way),
    y: mix(RESULT_Y, BADGE_Y, way),
    height: LETTER_HEIGHT[scene.tier] * mix(1, 0.1, way),
  };
  drawApart(canvas.over, scene, place, frame, { apart: 0, strength: 0.5 });
}

const CONFETTI_COUNT: Record<Tier, number> = { r: 50, sr: 90, ssr: 140 };

function confettiColor(tier: Tier, i: number): Rgb {
  if (tier === "ssr") return hue(noise(i, 25));
  return (tier === "sr" ? [GOLD, PALE_GOLD, ORANGE] : [BLUE, IVORY, ORANGE])[
    i % 3
  ];
}

/** Draws the confetti, thrown in from the two lower corners. */
export function drawConfetti(
  canvas: Canvas,
  frame: number,
  { tier }: Scene,
): void {
  for (let i = 0; i < CONFETTI_COUNT[tier]; i++) {
    const age = frame - AT.result - 2 - noise(i, 21) * 5;
    if (age < 0) continue;
    const side = i % 2 ? 1 : -1;
    const phase = noise(i, 24) * TAU;
    const speedX = -side * (0.03 + noise(i, 22) * 0.17);
    const speedY = 0.13 + noise(i, 23) * 0.13;
    // The air takes 7% of the speed in each frame
    const flown = (1 - 0.93 ** age) / 0.07;
    const x = side * 2.05 + speedX * flown + Math.sin(age * 0.3 + phase) * 0.05;
    const y =
      -1 -
      noise(i, 27) * 0.1 +
      speedY * flown * 1.15 -
      0.0018 * age * age -
      0.012 * age;
    if (y < -1.05 && age > 4) continue;
    const isFlat = Math.abs(Math.sin(age * 0.7 + phase)) > 0.45;
    const ink = dim(confettiColor(tier, i), 0.8);
    canvas.dot(canvas.over, x, y, ink, isFlat ? 2 : 1);
  }
}
