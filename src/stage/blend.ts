/**
 * What is between two views of the stage, without the clock and the drawing of `director.ts`: the
 * cameras, the looks and the lettering of two shots, and the picture that stays while the view goes on.
 */
import {
  add,
  type Cam,
  clamp,
  cross,
  dot,
  mix,
  mix3,
  mixCam,
  mulS,
  norm,
  sub,
  type V3,
  viewProj,
} from "./gl/core";
import type { Look, Sign } from "./gl/stage";

/** Blends the looks of two stages. A look is made only of numbers and lists of numbers */
export function mixLook(a: Look, b: Look, t: number): Look {
  const o: Record<string, unknown> = {};
  for (const k in a) {
    const x = a[k as keyof Look],
      y = b[k as keyof Look];
    o[k] =
      typeof x === "number"
        ? mix(x, y as number, t)
        : x.map((v, i) => mix(v, (y as readonly number[])[i], t));
  }
  // A painted band that only one side has grows or shrinks where it is (blended with the position
  // on the side where it is not seen, it would slide in from the side)
  for (const [pos, show] of [
    ["band", "bandShow"],
    ["band2", "band2Show"],
  ] as const) {
    if (!a[show]) o[pos] = b[pos];
    if (!b[show]) o[pos] = a[pos];
  }
  return o as unknown as Look;
}

/** Joins the points to pass through, [position, values…], smoothly and without overshooting */
export function glide(
  keys: readonly (readonly number[])[],
  p: number,
): number[] {
  const n = keys.length - 1;
  let i = 0;
  while (i < n - 1 && p >= keys[i + 1][0]) i++;
  const a = keys[i],
    b = keys[i + 1],
    h = b[0] - a[0],
    x = clamp((p - a[0]) / h),
    speed = (k: number, c: number) =>
      (keys[k + 1][c] - keys[k][c]) / (keys[k + 1][0] - keys[k][0]),
    slope = (k: number, c: number) => {
      const l = k > 0 ? speed(k - 1, c) : 0,
        r = k < n ? speed(k, c) : 0;
      return l * r > 0 ? ((2 * l * r) / (l + r)) * h : 0;
    };
  return a
    .slice(1)
    .map(
      (v, c) =>
        v * (2 * x ** 3 - 3 * x ** 2 + 1) +
        slope(i, c + 1) * (x ** 3 - 2 * x ** 2 + x) +
        b[c + 1] * (3 * x ** 2 - 2 * x ** 3) +
        slope(i + 1, c + 1) * (x ** 3 - x ** 2),
    );
}

/**
 * Between two cameras. Swings around the point of gaze (a straight blend would pass through the
 * inside of the person)
 */
export function swing(a: Cam, b: Cam, t: number): Cam {
  if (t >= 1) return b;
  const ball = (c: Cam) => {
      const d = sub(c.eye, c.target),
        r = Math.hypot(...d),
        z = norm(d),
        x = norm(cross([0, 1, 0], z));
      return {
        r,
        yaw: Math.atan2(d[0], d[2]),
        pitch: Math.asin(z[1]),
        roll: Math.atan2(dot(c.up, x), dot(c.up, cross(z, x))),
      };
    },
    p = ball(a),
    q = ball(b),
    { target, fov } = mixCam(a, b, t),
    turn = q.yaw - p.yaw,
    yaw = p.yaw + (turn - Math.round(turn / (2 * Math.PI)) * 2 * Math.PI) * t,
    pitch = mix(p.pitch, q.pitch, t),
    roll = mix(p.roll, q.roll, t),
    z: V3 = [
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    ],
    x = norm(cross([0, 1, 0], z));
  return {
    eye: add(target, mulS(z, mix(p.r, q.r, t))),
    target,
    up: add(mulS(x, Math.sin(roll)), mulS(cross(z, x), Math.cos(roll))),
    fov,
  };
}
/**
 * Partway through changing the stage's lettering from a to b. Lettering found in both is not faded
 * out: only its strength is blended
 */
export function mixSigns(
  a: readonly Sign[],
  b: readonly Sign[],
  t: number,
): Sign[] {
  const left = [...a],
    out = b.map((s) => {
      const i = left.findIndex(
          (q) =>
            q.key === s.key && (s.flat || Math.hypot(...sub(q.o, s.o)) < 0.05),
        ),
        q = i < 0 ? undefined : left.splice(i, 1)[0];
      return {
        ...s,
        show: q ? mix(q.show, s.show, t) : s.show,
        alpha: mix(q?.alpha ?? 0, s.alpha, t),
      };
    });
  return [...left.map((s) => ({ ...s, alpha: s.alpha * (1 - t) })), ...out];
}

/**
 * Turns the camera around the point of gaze (the same movement as camX / camY at the time of
 * shooting)
 */
export function orbit(c: Cam, dYaw: number, dPitch: number): Cam {
  const d = [
    c.eye[0] - c.target[0],
    c.eye[1] - c.target[1],
    c.eye[2] - c.target[2],
  ];
  const r = Math.hypot(...d),
    yaw = Math.atan2(d[0], d[2]),
    pitch = Math.asin(d[1] / r);
  const look = (y: number, p: number) => {
    const z: V3 = [
      Math.sin(y) * Math.cos(p),
      Math.sin(p),
      Math.cos(y) * Math.cos(p),
    ];
    const x = norm(cross([0, 1, 0], z));
    return { z, x, y: cross(z, x) };
  };
  const a = look(yaw, pitch),
    b = look(yaw + dYaw, pitch + dPitch),
    ux = dot(c.up, a.x),
    uy = dot(c.up, a.y);
  const at = (k: 0 | 1 | 2) => c.target[k] + b.z[k] * r,
    up = (k: 0 | 1 | 2) => b.x[k] * ux + b.y[k] * uy;
  return {
    eye: [at(0), at(1), at(2)],
    target: c.target,
    fov: c.fov,
    up: [up(0), up(1), up(2)],
  };
}

/**
 * The hips by which the old and the new picture are laid over each other, and the point between
 * them for the progress t. A picture can show two people, so the two hips that are nearest to
 * each other are taken: they belong to the same person
 */
export function nearestHips(
  a: readonly number[],
  b: readonly number[],
  t: number,
) {
  const all = (pts: readonly number[]) =>
    Array.from(
      { length: Math.floor(pts.length / 9) },
      (_, i): V3 => [pts[i * 9 + 6], pts[i * 9 + 7], pts[i * 9 + 8]],
    );
  let least = Infinity,
    best: { from: V3; to: V3; at: V3 } | undefined;
  for (const from of all(a))
    for (const to of all(b)) {
      const d = Math.hypot(...sub(from, to));
      if (d < least) {
        least = d;
        best = { from, to, at: mix3(from, to, t) };
      }
    }
  return best;
}
/**
 * Re-places rect, a picture that camera a took of a person whose hips are at hip, to where and as
 * large as camera b would see the person with the hips at the point at. Measured by how the hips
 * and one point above them appear (half the screen height is 1)
 */
export function recast(
  rect: readonly number[],
  hip: V3,
  a: Cam,
  at: V3,
  b: Cam,
): readonly number[] {
  const see = (c: Cam, [x, y, z]: V3) => {
      const m = viewProj(c, { s: 1, ox: 0, oy: 0 }, 1),
        spot = (up: number) => {
          const w = Math.max(
            0.12,
            m[3] * x + m[7] * (y + up) + m[11] * z + m[15],
          );
          return [0, 1].map(
            (k) =>
              (m[k] * x + m[4 + k] * (y + up) + m[8 + k] * z + m[12 + k]) / w,
          );
        },
        [lo, hi] = [spot(0), spot(0.35)];
      return { lo, size: Math.hypot(hi[0] - lo[0], hi[1] - lo[1]) };
    },
    p = see(a, hip),
    q = see(b, at),
    k = clamp(q.size / Math.max(1e-3, p.size), 0.3, 3.3);
  return rect.map((v, i) => q.lo[i % 2] + (v - p.lo[i % 2]) * k);
}
