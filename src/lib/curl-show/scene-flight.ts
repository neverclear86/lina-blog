/** The second scene: a flight through stars and rings into the mouth of the face mark. */
import type { Canvas } from "./canvas.ts";
import {
  clamp,
  dim,
  ease,
  IVORY,
  mix,
  noise,
  ringGlow,
  shine,
  TAU,
} from "./color.ts";
import { drawRing } from "./effects.ts";
import { climbTo, plainMark, REST, type Scene } from "./scene.ts";
import { CAMERA } from "./solid.ts";
import type { Tier } from "./tiers.ts";
import { AT } from "./timeline.ts";

const STARS = 260;

/** Depth of the box of stars, which starts again behind itself. */
const STAR_DEPTH = 6;

/** The frames at which the rings reach the reader. */
const RINGS = [9, 18, 27].map((frame) => frame + AT.flight);

/** Where the mouth is on the mark. */
const MOUTH_X = -0.014;
const MOUTH_Y = -0.03;

/** Returns how rare the draw looks: it climbs with the rings, as a hint of the outcome. */
function hintedTier({ tier }: Scene, frame: number): Tier {
  const age = frame - AT.flight;
  return climbTo(tier, age < 13 ? 0 : age < 22 ? 1 : 2);
}

/** Draws the stars and the rings that fly by. */
export function drawStarsAndRings(
  canvas: Canvas,
  frame: number,
  scene: Scene,
): void {
  const age = frame - AT.flight;
  const braking = clamp((frame - AT.gulp) / 9);
  const way = age * 0.1 + age * age * 0.0052 - braking * 1.1;
  const speed = 0.12 + age * 0.012;
  const hinted = hintedTier(scene, frame);
  for (let i = 0; i < STARS; i++) {
    const angle = noise(i) * TAU;
    const radius = 0.35 + noise(i, 1) * 3.2;
    const place = (noise(i, 2) * STAR_DEPTH - way) % STAR_DEPTH;
    const near = ((place + STAR_DEPTH) % STAR_DEPTH) + 0.12;
    const far = near + speed * (1 + noise(i, 3) * 2.2);
    const ink =
      noise(i, 4) < 0.45 ? shine(hinted, noise(i, 5) + frame * 0.02) : IVORY;
    canvas.line(
      (Math.cos(angle) * radius) / near,
      (Math.sin(angle) * radius) / near,
      (Math.cos(angle) * radius) / far,
      (Math.sin(angle) * radius) / far,
      dim(ink, clamp(1.25 - near / 5, 0.12) * 0.6),
    );
  }
  for (const ring of RINGS) {
    const depth = (ring - frame) * 0.16 + 0.24;
    if (depth < 0.2 || depth > 2.6) continue;
    const radius = 0.6 / depth;
    const tier = hintedTier(scene, ring);
    // A ring is darker far away, and again when it is large. Gold is brighter than the others.
    const strength =
      clamp(1.3 - depth / 2.4, 0.2) *
      clamp(1.75 - radius * 0.7, 0.3) *
      (tier === "sr" ? 0.8 : 1);
    const width = Math.min(0.13, 0.04 + radius * 0.06);
    drawRing(canvas, { x: 0, y: 0, radius, width }, (across, turn) =>
      ringGlow(shine(tier, turn + ring * 0.13), across, strength),
    );
  }
}

/** Returns how far the camera is from the mark: it falls towards it, slows down, and dives in. */
function distanceToMark(frame: number, progress: number): number {
  const dive = clamp((frame - AT.gulp - 8) / 5);
  if (dive > 0) return mix(0.62, -0.32, dive ** 1.3);
  const approach = clamp((frame - AT.gulp) / 8);
  if (approach > 0) return mix(1.45, 0.62, approach ** 0.8);
  return 44 * (1.45 / 44) ** (progress ** 0.82);
}

/** Draws the mark, which turns while the camera comes nearer and then aims at its mouth. */
export function drawApproach(
  canvas: Canvas,
  frame: number,
  { art }: Scene,
): void {
  const start = AT.flight + 2;
  if (frame < start) return;
  const progress = clamp((frame - start) / (AT.gulp - start));
  const left = 1 - progress;
  const aim = ease((progress - 0.72) / 0.28);
  const wobble = 1 - ease((progress - 0.4) / 0.5);
  const distance = distanceToMark(frame, progress);
  // It stays in the dark while it turns, and lights up when it faces the reader
  const light = mix(0.42, 1, aim) * (1 - clamp((distance - 4) / 46) * 0.5);
  canvas.solid(
    art.mark,
    {
      at: [
        -MOUTH_X * REST.size * aim + 0.9 * wobble * left,
        -MOUTH_Y * REST.size * aim + 0.35 * wobble * left,
        CAMERA - distance,
      ],
      yaw: left ** 1.5 * TAU,
      pitch: 0.9 * wobble,
      roll: -1.2 * wobble + clamp((frame - AT.gulp) / 8) * 0.22,
      size: REST.size,
    },
    (hit) => dim(plainMark(hit), light),
  );
}
