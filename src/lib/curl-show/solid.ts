/**
 * The face mark as a solid: its outline as a signed distance field, extruded with a rounded edge,
 * and a ray marcher that finds what each point of the screen meets.
 */

/** A point or a direction: x to the right, y up, z towards the reader. */
export type Vector = readonly [number, number, number];

/** Where the solid is and how it is turned. The angles are in radians. */
export interface Pose {
  at: Vector;
  yaw: number;
  pitch: number;
  roll: number;
  /** Half the width of the mark. */
  size: number;
}

/** What a ray meets on the solid. */
export interface Hit {
  /** Whether it is a flat side and not the wall between the two. */
  face: boolean;
  /** Whether it points away from the front of the mark. */
  back: boolean;
  /** Diffuse light, from 0 to 1. */
  diffuse: number;
  /** Reflected light, from 0 to 1. */
  specular: number;
  /** Where on the mark, each from -1 to 1. */
  x: number;
  y: number;
}

/** The outline of the mark: the distance to it at each point of a square, negative inside. */
export interface Solid {
  /** Points along each side of the square. */
  side: number;
  distances: Float32Array;
}

/** How far the camera is in front of the screen plane z = 0. */
export const CAMERA = 4.2;

/** Half the thickness of the solid, and the radius of its edge. */
const DEPTH = 0.17;
const BEVEL = 0.02;

/** Direction to the light. */
const LIGHT: Vector = [-0.42, 0.55, 0.72];

/** Radius of the ball around the solid outside which no ray is followed. */
const BOUND = 1.15;

/** A distance that stands for "no point found yet". */
const FAR = 1e9;

/**
 * Replaces the values of one row or column by the squared distance to the nearest zero, taking the
 * values that are there as squared distances across it (Felzenszwalb and Huttenlocher).
 */
function transformLine(
  field: Float64Array,
  side: number,
  start: number,
  stride: number,
): void {
  const values = new Float64Array(side);
  for (let i = 0; i < side; i++) values[i] = field[start + i * stride];
  // The parabolas of the lower envelope, and where each of them begins
  const centers = new Int32Array(side);
  const bounds = new Float64Array(side + 1);
  bounds[0] = -1e20;
  bounds[1] = 1e20;
  const crossing = (q: number, center: number) =>
    (values[q] + q * q - (values[center] + center * center)) /
    (2 * q - 2 * center);
  let last = 0;
  for (let q = 1; q < side; q++) {
    let from = crossing(q, centers[last]);
    while (from <= bounds[last]) {
      last--;
      from = crossing(q, centers[last]);
    }
    last++;
    centers[last] = q;
    bounds[last] = from;
    bounds[last + 1] = 1e20;
  }
  let current = 0;
  for (let q = 0; q < side; q++) {
    while (bounds[current + 1] < q) current++;
    const center = centers[current];
    field[start + q * stride] = (q - center) ** 2 + values[center];
  }
}

/** Returns the squared distance from each point of a square to the nearest one that is `target`. */
function squaredDistances(
  inside: readonly boolean[],
  side: number,
  target: boolean,
): Float64Array {
  const field = Float64Array.from(inside, (value) =>
    value === target ? 0 : FAR,
  );
  for (let x = 0; x < side; x++) transformLine(field, side, x, side);
  for (let y = 0; y < side; y++) transformLine(field, side, y * side, 1);
  return field;
}

/** Makes the solid of a square picture, given which of its pixels belong to the mark. */
export function createSolid(inside: readonly boolean[], side: number): Solid {
  const toMark = squaredDistances(inside, side, true);
  const toGround = squaredDistances(inside, side, false);
  const distances = Float32Array.from(
    toMark,
    (value, i) => ((Math.sqrt(value) - Math.sqrt(toGround[i])) * 2) / side,
  );
  return { side, distances };
}

/** Returns the distance to the outline at a point of the mark, between the points of the field. */
function outlineDistance(solid: Solid, x: number, y: number): number {
  const { side, distances } = solid;
  const u = (x + 1) * 0.5 * side - 0.5;
  const v = (1 - y) * 0.5 * side - 0.5;
  const insideU = Math.min(side - 1.001, Math.max(0, u));
  const insideV = Math.min(side - 1.001, Math.max(0, v));
  const column = Math.floor(insideU);
  const row = Math.floor(insideV);
  const s = insideU - column;
  const t = insideV - row;
  const o = row * side + column;
  const distance =
    (distances[o] * (1 - s) + distances[o + 1] * s) * (1 - t) +
    (distances[o + side] * (1 - s) + distances[o + side + 1] * s) * t;
  return distance + (Math.hypot(u - insideU, v - insideV) * 2) / side;
}

/** Returns the distance to the surface of the solid, negative inside. */
function solidDistance(solid: Solid, x: number, y: number, z: number): number {
  const across = outlineDistance(solid, x, y) + BEVEL;
  const along = Math.abs(z) - DEPTH + BEVEL;
  return (
    Math.min(Math.max(across, along), 0) +
    Math.hypot(Math.max(across, 0), Math.max(along, 0)) -
    BEVEL
  );
}

function dot(a: Vector, b: Vector): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** Returns the direction that the surface faces at a point on it. */
function surfaceNormal(solid: Solid, x: number, y: number, z: number): Vector {
  const near = 0.006;
  let normal: Vector = [
    solidDistance(solid, x + near, y, z) - solidDistance(solid, x - near, y, z),
    solidDistance(solid, x, y + near, z) - solidDistance(solid, x, y - near, z),
    solidDistance(solid, x, y, z + near) - solidDistance(solid, x, y, z - near),
  ];
  // The walls get their direction from a wider step, because the field comes from pixels
  if (Math.abs(normal[2]) < Math.hypot(normal[0], normal[1]) * 0.5) {
    const wide = 0.035;
    normal = [
      outlineDistance(solid, x + wide, y) - outlineDistance(solid, x - wide, y),
      outlineDistance(solid, x, y + wide) - outlineDistance(solid, x, y - wide),
      0,
    ];
  }
  const length = Math.hypot(...normal) || 1;
  return [normal[0] / length, normal[1] / length, normal[2] / length];
}

/** Returns a function that turns a direction of the world into the space of a solid in `pose`. */
function toLocal({ yaw, pitch, roll }: Pose): (vector: Vector) => Vector {
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const cosRoll = Math.cos(roll);
  const sinRoll = Math.sin(roll);
  return ([x, y, z]) => {
    const rolledX = cosRoll * x + sinRoll * y;
    const rolledY = -sinRoll * x + cosRoll * y;
    const pitchedY = cosPitch * rolledY + sinPitch * z;
    const pitchedZ = -sinPitch * rolledY + cosPitch * z;
    return [
      cosYaw * rolledX - sinYaw * pitchedZ,
      pitchedY,
      sinYaw * rolledX + cosYaw * pitchedZ,
    ];
  };
}

/**
 * Returns a function that follows the ray from the camera through a point of the screen plane z = 0
 * and tells what it meets, or `null` when it misses the solid.
 */
export function createTracer(
  solid: Solid,
  pose: Pose,
): (screenX: number, screenY: number) => Hit | null {
  const { at, size } = pose;
  const local = toLocal(pose);
  const origin = local([
    (0 - at[0]) / size,
    (0 - at[1]) / size,
    (CAMERA - at[2]) / size,
  ]);
  const light = local(LIGHT);
  const lightLength = Math.hypot(...light);
  return (screenX, screenY) => {
    const length = Math.hypot(screenX, screenY, CAMERA);
    const ray = local([screenX / length, screenY / length, -CAMERA / length]);
    const along = dot(origin, ray);
    const outside =
      origin[0] ** 2 + origin[1] ** 2 + origin[2] ** 2 - BOUND ** 2;
    const discriminant = along * along - outside;
    if (discriminant < 0) return null;
    const end = -along + Math.sqrt(discriminant);
    let t = Math.max(0.02, -along - Math.sqrt(discriminant));
    for (let i = 0; i < 70 && t < end; i++) {
      const x = origin[0] + ray[0] * t;
      const y = origin[1] + ray[1] * t;
      const z = origin[2] + ray[2] * t;
      const distance = solidDistance(solid, x, y, z);
      if (distance >= 0.004) {
        // The field is not exact between its points, so a full step could go through the surface
        t += distance * 0.9;
        continue;
      }
      const normal = surfaceNormal(solid, x, y, z);
      const twice = 2 * dot(ray, normal);
      const mirrored: Vector = [
        ray[0] - twice * normal[0],
        ray[1] - twice * normal[1],
        ray[2] - twice * normal[2],
      ];
      return {
        face: Math.abs(normal[2]) > 0.75,
        back: normal[2] < 0,
        diffuse: Math.max(0, dot(normal, light) / lightLength),
        specular: Math.max(0, dot(mirrored, light) / lightLength) ** 14,
        x,
        y,
      };
    }
    return null;
  };
}
