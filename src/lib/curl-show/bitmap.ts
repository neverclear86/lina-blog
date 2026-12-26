/** Pictures that were made from the SVG files (`art.ts`), and how they are drawn at any size. */
import {
  DOT_COLUMNS,
  DOT_ROWS,
  DOT_SAMPLES,
  forEachDot,
  HALF_WIDTH,
  type Layer,
} from "./canvas.ts";
import type { Rgb } from "./cells.ts";
import { averageRgb } from "./color.ts";

/** Raw pixels of a picture: `data` holds 4 bytes (R, G, B, A) per pixel, row by row. */
export interface Picture {
  width: number;
  height: number;
  data: Uint8Array;
}

/** A part of a picture in pixels. The right and the lower edge are outside it. */
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** A shape of one color: whether each pixel belongs to it, row by row. */
export interface Shape {
  width: number;
  height: number;
  inked: readonly boolean[];
}

/** Whether a pixel of a picture is more opaque than not. */
export function hasInk(picture: Picture, x: number, y: number): boolean {
  return picture.data[(y * picture.width + x) * 4 + 3] > 127;
}

/** Cuts a picture to its ink and keeps only where that is. */
export function toShape(picture: Picture): Shape {
  let left = picture.width;
  let right = 0;
  let top = picture.height;
  let bottom = 0;
  for (let y = 0; y < picture.height; y++) {
    for (let x = 0; x < picture.width; x++) {
      if (!hasInk(picture, x, y)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  if (right === 0) throw new Error("the picture has no ink");
  const inked: boolean[] = [];
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) inked.push(hasInk(picture, x, y));
  }
  return { width: right - left, height: bottom - top, inked };
}

/** Finds the letters of one line of a picture: the runs of columns with ink between two heights. */
export function findLetters(
  picture: Picture,
  top: number,
  bottom: number,
): Box[] {
  const columnHasInk = (x: number) => {
    for (let y = top; y < bottom; y++) if (hasInk(picture, x, y)) return true;
    return false;
  };
  const letters: Box[] = [];
  let left: number | null = null;
  for (let x = 0; x <= picture.width; x++) {
    const ink = x < picture.width && columnHasInk(x);
    if (ink) {
      left ??= x;
    } else if (left !== null) {
      letters.push({ left, right: x, top, bottom });
      left = null;
    }
  }
  return letters;
}

/** Offsets in units from the middle of a dot to sixteen points in it. */
const FINE_SAMPLES = Array.from({ length: 16 }, (_, i) => ({
  dx: (((i & 3) - 1.5) * HALF_WIDTH) / DOT_COLUMNS / 2,
  dy: ((i >> 2) - 1.5) / DOT_ROWS / 2,
}));

/** Draws a part of a picture around a point, with `scale` units for each of its pixels. */
export function drawPicture(
  layer: Layer,
  picture: Picture,
  box: Box,
  centerX: number,
  centerY: number,
  scale: number,
  paint: (color: Rgb) => Rgb = (color) => color,
): void {
  const { data } = picture;
  const width = (box.right - box.left) * scale;
  const height = (box.bottom - box.top) * scale;
  forEachDot((index, x, y) => {
    if (
      Math.abs(x - centerX) > width / 2 + 0.03 ||
      Math.abs(y - centerY) > height / 2 + 0.05
    ) {
      return;
    }
    const colors: Rgb[] = [];
    for (const { dx, dy } of FINE_SAMPLES) {
      const u = Math.floor((x + dx - centerX + width / 2) / scale) + box.left;
      const v = Math.floor((centerY + height / 2 - y + dy) / scale) + box.top;
      if (u < box.left || u >= box.right || v < box.top || v >= box.bottom) {
        continue;
      }
      if (!hasInk(picture, u, v)) continue;
      const pixel = (v * picture.width + u) * 4;
      colors.push([data[pixel], data[pixel + 1], data[pixel + 2]]);
    }
    if (colors.length >= FINE_SAMPLES.length / 2) {
      layer[index] = paint(averageRgb(colors));
    }
  });
}

/** Where a shape is drawn. */
export interface ShapePlace {
  x: number;
  y: number;
  /** Its height in units. */
  height: number;
}

/**
 * Draws a shape around a point. `paint` gets the place in it, from 0 to 1 to the right and down.
 * `outline` makes it wider on all sides by that many units.
 */
export function drawShape(
  layer: Layer,
  shape: Shape,
  { x: centerX, y: centerY, height }: ShapePlace,
  paint: (u: number, v: number) => Rgb,
  outline = 0,
): void {
  const scale = shape.height / height;
  const width = shape.width / scale;
  const isInked = (x: number, y: number) => {
    const u = Math.floor((x - centerX + width / 2) * scale);
    const v = Math.floor((centerY + height / 2 - y) * scale);
    return (
      u >= 0 &&
      u < shape.width &&
      v >= 0 &&
      v < shape.height &&
      shape.inked[v * shape.width + u]
    );
  };
  const around = outline
    ? Array.from({ length: 12 }, (_, i) => ({
        dx: Math.cos((i * Math.PI) / 6) * outline,
        dy: Math.sin((i * Math.PI) / 6) * outline,
      }))
    : [{ dx: 0, dy: 0 }];
  forEachDot((index, x, y) => {
    if (
      Math.abs(x - centerX) > width / 2 + outline + 0.05 ||
      Math.abs(y - centerY) > height / 2 + outline + 0.05
    ) {
      return;
    }
    const inked = DOT_SAMPLES.filter((sample) => {
      const sampleX = x + sample.dx;
      const sampleY = y - sample.dy;
      return around.some(({ dx, dy }) => isInked(sampleX + dx, sampleY + dy));
    });
    if (inked.length >= DOT_SAMPLES.length / 2) {
      layer[index] = paint(
        (x - centerX + width / 2) / width,
        (centerY + height / 2 - y) / height,
      );
    }
  });
}
