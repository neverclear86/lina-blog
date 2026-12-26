/** The last scene: the face mark in the style of the outcome next to the complete card. */
import type { Canvas } from "./canvas.ts";
import {
  drawBadge,
  drawCard,
  drawCommand,
  drawMia,
  drawOdds,
  miaLines,
} from "./card.ts";
import type { Rgb } from "./cells.ts";
import {
  blend,
  clamp,
  dim,
  ease,
  hue,
  mapRgb,
  mix,
  noise,
  TAU,
  WHITE,
} from "./color.ts";
import { plainMark, REST, type Scene } from "./scene.ts";
import type { Hit, Pose } from "./solid.ts";
import { SHOW_STRINGS } from "./strings.ts";
import type { Tier } from "./tiers.ts";
import { AT } from "./timeline.ts";

const [REST_X, REST_Y] = REST.at;

/** The mark in gold. */
function goldMark(hit: Hit): Rgb {
  const light = hit.face ? 0.5 + 0.58 * hit.diffuse : 0.34 + 0.7 * hit.diffuse;
  const wave = Math.sin(hit.y * 5 + hit.x * 2.2 + 0.6) * 0.5 + 0.5;
  const base: Rgb =
    hit.face && !hit.back
      ? blend([255, 176, 40], [255, 244, 190], wave ** 1.6)
      : [176, 98, 14];
  return mapRgb(base, (value) => value * light + 170 * hit.specular);
}

/** The mark in the colors of the rainbow, moved on by `turn`. */
function rainbowMark(hit: Hit, turn: number): Rgb {
  const light = hit.face ? 0.5 + 0.58 * hit.diffuse : 0.34 + 0.7 * hit.diffuse;
  const place = hit.x * 0.32 - hit.y * 0.42 + turn;
  const base =
    hit.face && !hit.back
      ? hue(place, 0.86, 0.12)
      : hue(place + 0.45, 0.6, 0.19);
  return mapRgb(base, (value) => value * light + 170 * hit.specular);
}

/** Returns how the mark looks for an outcome at a frame. */
function markStyle(tier: Tier, frame: number): (hit: Hit) => Rgb {
  if (tier === "r") return plainMark;
  if (tier === "sr") return goldMark;
  const turn = Math.floor(frame / 2) * 0.03;
  return (hit) => rainbowMark(hit, turn);
}

function drawPrizeMark(canvas: Canvas, frame: number, scene: Scene): void {
  const spin = clamp((frame - AT.shrink) / 14);
  const pose: Pose = {
    ...REST,
    at: [REST_X, REST_Y + Math.sin(spin * Math.PI) * 0.1, 0],
    yaw: REST.yaw - (1 - spin) ** 3 * TAU * 0.3,
  };
  const style = markStyle(scene.tier, frame);
  const strength = mix(0.4, 1, ease(spin * 1.6));
  // Near the end a light runs over the mark
  const light = (frame - AT.end + 18) / 9;
  const isLit = ({ x, y }: Hit) =>
    light > 0 &&
    light < 1 &&
    Math.abs(x * 0.5 - y * 0.3 - mix(-1, 1, light)) < 0.1;
  canvas.solid(scene.art.mark, pose, (hit) => {
    const color = style(hit);
    return dim(isLit(hit) ? blend(color, WHITE, 0.38) : color, strength);
  });
}

/** Height and half the width of a sparkle, by its age in frames. */
const SPARKLE = [1, 2, 3, 2, 1];

/** Draws the sparkles around the mark. */
function drawSparkles(canvas: Canvas, frame: number): void {
  if (frame > AT.end - 6) return;
  for (let i = 0; i < 9; i++) {
    const age = (frame - AT.shrink - i * 3.1) % 14;
    if (age < 0 || age >= SPARKLE.length) continue;
    const angle = noise(i, 31) * TAU;
    const x = REST_X + Math.cos(angle) * 0.86;
    const y = REST_Y + Math.sin(angle) * 0.86;
    const size = SPARKLE[Math.floor(age)];
    canvas.dot(canvas.over, x, y, WHITE, size * 2 + 1, 1);
    canvas.dot(canvas.over, x, y, WHITE, 1, size);
  }
}

/** Draws the card with everything that stands on it at the end. */
export function drawFinale(canvas: Canvas, frame: number, scene: Scene): void {
  drawPrizeMark(canvas, frame, scene);
  drawCard(canvas, frame, scene);
  if (frame >= AT.shrink + 5) drawBadge(canvas, scene);
  if (scene.tier !== "r") drawSparkles(canvas, frame);
  // Two characters in each frame
  const lines = miaLines(scene.locale, scene.tier);
  drawMia(canvas, scene.locale, lines, (frame - AT.say) * 2);
  if (frame > AT.say + 20) {
    drawCommand(canvas, SHOW_STRINGS[scene.locale].again, "curl ikili.pro");
    drawOdds(canvas, scene);
  }
}
