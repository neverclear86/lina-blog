/** The third scene: the face mark lands next to the card, and light gathers in it for the draw. */
import type { Canvas } from "./canvas.ts";
import type { Rgb } from "./cells.ts";
import {
  clamp,
  dim,
  GOLD,
  IVORY,
  mix,
  noise,
  ORANGE,
  ringGlow,
  shine,
  TAU,
} from "./color.ts";
import { drawFocusLines, drawRing } from "./effects.ts";
import { climbTo, plainMark, REST, type Scene, stepUps } from "./scene.ts";
import type { Pose } from "./solid.ts";
import { AT, FRAME_RATE, REVERSED_FRAMES } from "./timeline.ts";

const [REST_X, REST_Y] = REST.at;

/** Frames that the pieces of the ground fly for. */
const DEBRIS_FRAMES = 26;

/** The pieces of the ground that the landing throws up. */
const DEBRIS = Array.from({ length: 48 }, (_, i) => ({
  angle: noise(i, 11) * TAU,
  speed: 0.06 + noise(i, 12) * 0.17,
  rise: noise(i, 13) * 0.09,
  size: noise(i, 14) < 0.3 ? 2 : 1,
  color: [IVORY, ORANGE, GOLD][Math.floor(noise(i, 15) * 3)],
}));

/** Draws the mark on its way from the front to its place. */
export function drawFall(canvas: Canvas, frame: number, { art }: Scene): void {
  const way = clamp((frame - AT.fall) / (AT.hit - AT.fall)) ** 1.7;
  drawFocusLines(canvas, mix(0, REST_X, way), 0, {
    count: 60,
    seed: 50,
    near: 0.9,
    ink: dim(ORANGE, 0.6),
  });
  const pose: Pose = {
    ...REST,
    at: [mix(0.2, REST_X, way), mix(0.1, REST_Y, way), mix(3.55, 0, way)],
    yaw: REST.yaw + (1 - way) * Math.PI * 1.25,
    roll: (1 - way) * 0.8,
  };
  canvas.solid(art.mark, pose, (hit) => dim(plainMark(hit), 0.5));
}

/** Returns the pose of the mark after the hit: it swings and comes to rest. */
function swingPose(age: number): Pose {
  // It holds still for a moment first
  const seconds = Math.max(0, age - 3) / FRAME_RATE;
  const swing = Math.exp(-seconds * 6);
  if (swing < 0.02) return REST;
  return {
    ...REST,
    at: [
      REST_X + Math.sin(seconds * 34) * 0.03 * swing,
      REST_Y - Math.abs(Math.sin(seconds * 22)) * 0.03 * swing,
      -0.22 * swing,
    ],
    yaw: REST.yaw + Math.sin(seconds * 9) * 0.18 * swing,
    roll: age < 3 ? 0.12 : Math.sin(seconds * 19 + 1.4) * 0.12 * swing,
  };
}

/** Draws the light that runs into the mark, and a ring in the new color at every step up. */
function drawCharge(canvas: Canvas, sinceDrum: number, { tier }: Scene): void {
  const ups = stepUps(tier);
  const reached = climbTo(tier, ups.filter((up) => sinceDrum >= up).length);
  for (let i = 0; i < 64; i++) {
    const angle = noise(i, 41) * TAU;
    const way = (noise(i, 42) + sinceDrum * 0.11) % 1;
    const radius = mix(2.4, 0.8, way);
    canvas.line(
      REST_X + Math.cos(angle) * radius,
      REST_Y + Math.sin(angle) * radius,
      REST_X + Math.cos(angle) * (radius + 0.24),
      REST_Y + Math.sin(angle) * (radius + 0.24),
      dim(shine(reached, noise(i, 43) + sinceDrum * 0.04), 0.25 + way * 0.4),
    );
  }
  ups.forEach((up, i) => {
    const age = sinceDrum - up;
    if (age < 0 || age >= 6) return;
    // The first of two rings is darker, so that the pair is not two flashes
    const strength = (1 - age / 9) * (ups.length === 2 && i === 0 ? 0.62 : 1);
    drawRing(
      canvas,
      {
        x: REST_X,
        y: REST_Y,
        radius: 0.75 + age * 0.3,
        width: 0.16 * (1 - age / 8),
      },
      (across, turn) =>
        ringGlow(shine(climbTo(tier, i + 1), turn), across, strength),
    );
  });
}

function drawDebris(canvas: Canvas, age: number): void {
  for (const { angle, speed, rise, size, color } of DEBRIS) {
    const distance = 0.5 + age * speed;
    const x = REST_X + Math.cos(angle) * distance;
    const height = Math.sin(angle) * distance + rise * age - 0.0085 * age * age;
    const fade = 1 - age / DEBRIS_FRAMES;
    // What reaches the ground bounces on it
    const y =
      height < -0.95
        ? -0.95 + Math.abs(Math.sin(age * 0.8 + angle)) * 0.12 * fade
        : height;
    const ink = dim(color, 1 - (age / DEBRIS_FRAMES) ** 2);
    canvas.dot(canvas.under, x, y, ink, size * 2, size);
  }
}

/** The colors of the mark at the hit: flat, because the whole terminal is reversed. */
const HIT_FRONT: Rgb = [255, 110, 10];
const HIT_REST: Rgb = [60, 20, 0];

/** Draws the mark from the hit to the result. */
export function drawLanding(canvas: Canvas, frame: number, scene: Scene): void {
  const { mark } = scene.art;
  const age = frame - AT.hit;
  if (age < REVERSED_FRAMES) {
    drawFocusLines(canvas, REST_X, 0, {
      count: 90,
      seed: 40,
      near: 0.85,
      ink: [200, 70, 0],
    });
    canvas.solid(mark, swingPose(age), (hit) =>
      hit.face && !hit.back ? HIT_FRONT : HIT_REST,
    );
    return;
  }
  const ringAge = age - REVERSED_FRAMES;
  if (ringAge < 8) {
    drawRing(
      canvas,
      {
        x: REST_X,
        y: 0,
        radius: 0.6 + ringAge * 0.46,
        width: 0.18 * (1 - ringAge / 12),
      },
      (across) => ringGlow(ORANGE, across, 1 - ringAge / 14),
    );
  }
  if (age < 7) {
    drawFocusLines(canvas, REST_X, 0, {
      count: 60,
      seed: 60,
      near: 0.9 + age * 0.28,
      length: 1.4,
      ink: dim(IVORY, 0.55 - age / 18),
    });
  }
  const sinceDrum = frame - AT.drum;
  if (sinceDrum < 0) {
    canvas.solid(mark, swingPose(age), plainMark);
  } else {
    drawCharge(canvas, sinceDrum, scene);
    // Every step up pushes the mark
    const isPushed = stepUps(scene.tier).some(
      (up) => sinceDrum >= up && sinceDrum < up + 2,
    );
    const x = REST_X - (isPushed ? 0.05 : 0);
    canvas.solid(mark, { ...REST, at: [x, REST_Y, 0] }, plainMark);
  }
  if (age < DEBRIS_FRAMES) drawDebris(canvas, age);
}
