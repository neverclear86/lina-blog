/**
 * The map behind the 404 page: a height field with hills that move slowly and with a text as a high
 * plateau, and the contour lines of such a field. Nothing here knows of the page; `contour-heading.ts`
 * draws it. A field is a `Float32Array` of `width * height` heights, row by row.
 */

/**
 * The highest that the hills are without the text. A line above it is on the text, or on the hill
 * under the pointer.
 */
export const HILLS_TOP = 3.5;

/** How much higher than the hills around it the text is. */
export const TEXT_HEIGHT = 9;

/** The height of the hills at a point, between `-HILLS_TOP` and `HILLS_TOP`. */
export function hillsAt(x: number, y: number, time: number): number {
  const turn = time * 0.12;
  return (
    1.6 * Math.sin(x * 1.1 + turn + Math.sin(y * 1.3 - turn * 0.7)) +
    1.3 * Math.sin(y * 1.7 - turn * 0.8 + Math.cos(x * 0.8 + turn * 0.5)) +
    0.6 * Math.sin((x + y) * 2.1 + turn)
  );
}

/** Averages every value of a line of a field with those up to `radius` away. Beyond the ends is 0. */
function blurLine(
  from: Float32Array,
  to: Float32Array,
  start: number,
  step: number,
  length: number,
  radius: number,
): void {
  let sum = 0;
  for (let i = -radius; i < length; i++) {
    if (i + radius < length) sum += from[start + (i + radius) * step];
    if (i - radius - 1 >= 0) sum -= from[start + (i - radius - 1) * step];
    if (i >= 0) to[start + i * step] = sum / (2 * radius + 1);
  }
}

/** Blurs a field in place, so that the edge of a text becomes a slope with room for its lines. */
export function blurField(
  field: Float32Array,
  width: number,
  height: number,
  radius: number,
): void {
  const between = new Float32Array(field.length);
  // Twice, because the slope of a single average has corners.
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < height; y++) {
      blurLine(field, between, y * width, 1, width, radius);
    }
    for (let x = 0; x < width; x++) {
      blurLine(between, field, x, width, height, radius);
    }
  }
}

/** Takes a piece of the contour line of the height `level + offset`, in cells of the field. */
export type TakeLine = (
  level: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
) => void;

/**
 * Finds the contour lines of a field at every height `level + offset` with a whole `level`, as marching
 * squares do: each cell gives the straight pieces that cross it, whose ends lie on its edges where the
 * height between two corners is that of the line.
 */
export function traceContours(
  field: Float32Array,
  width: number,
  height: number,
  offset: number,
  take: TakeLine,
): void {
  const ends = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const at = y * width + x;
      const a = field[at] - offset;
      const b = field[at + 1] - offset;
      const c = field[at + width] - offset;
      const d = field[at + width + 1] - offset;
      const highest = Math.max(a, b, c, d);
      for (let k = Math.ceil(Math.min(a, b, c, d)); k < highest; k++) {
        let count = 0;
        if (a < k !== b < k) {
          ends[count++] = x + (k - a) / (b - a);
          ends[count++] = y;
        }
        if (b < k !== d < k) {
          ends[count++] = x + 1;
          ends[count++] = y + (k - b) / (d - b);
        }
        if (c < k !== d < k) {
          ends[count++] = x + (k - c) / (d - c);
          ends[count++] = y + 1;
        }
        if (a < k !== c < k) {
          ends[count++] = x;
          ends[count++] = y + (k - a) / (c - a);
        }
        for (let i = 0; i + 3 < count; i += 4) {
          take(k, ends[i], ends[i + 1], ends[i + 2], ends[i + 3]);
        }
      }
    }
  }
}
