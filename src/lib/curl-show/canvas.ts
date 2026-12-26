/**
 * The picture that a scene draws on: 160 x 40 dots behind and in front of a sheet of text, with thin
 * lines of braille dots at the very back.
 *
 * Scenes use units in which the picture is 4 wide and 2 high, with (0, 0) in the middle and y up.
 */
import {
  blankGrid,
  type Cell,
  COLUMNS,
  type Grid,
  putCell,
  type Rgb,
  ROWS,
} from "./cells.ts";
import { averageRgb, mapRgb } from "./color.ts";
import {
  CAMERA,
  createTracer,
  type Hit,
  type Pose,
  type Solid,
} from "./solid.ts";

/** Dots across and down: a cell is 2 x 2 of them, drawn with a block character. */
export const DOT_COLUMNS = COLUMNS * 2;
export const DOT_ROWS = ROWS * 2;

/** Half the width of the picture in units. Half its height is 1. */
export const HALF_WIDTH = COLUMNS / 2 / ROWS;

/** One color or nothing for each dot, row by row. */
export type Layer = (Rgb | null)[];

export function createLayer(): Layer {
  return new Array<Rgb | null>(DOT_COLUMNS * DOT_ROWS).fill(null);
}

/** Returns the units at the middle of a column of dots. */
export function unitX(column: number): number {
  return ((column + 0.5) / DOT_COLUMNS) * 2 * HALF_WIDTH - HALF_WIDTH;
}

/** Returns the units at the middle of a row of dots. */
export function unitY(row: number): number {
  return 1 - ((row + 0.5) / DOT_ROWS) * 2;
}

/** Calls `visit` for every dot with its index in a layer and its middle in units. */
export function forEachDot(
  visit: (index: number, x: number, y: number) => void,
): void {
  for (let row = 0; row < DOT_ROWS; row++) {
    const y = unitY(row);
    for (let column = 0; column < DOT_COLUMNS; column++) {
      visit(row * DOT_COLUMNS + column, unitX(column), y);
    }
  }
}

/** Offsets in units from the middle of a dot to four points in it, to smooth the edges. */
export const DOT_SAMPLES = [0, 1, 2, 3].map((i) => ({
  dx: (((i & 1) - 0.5) * HALF_WIDTH) / DOT_COLUMNS,
  dy: ((i >> 1) - 0.5) / DOT_ROWS,
}));

/** The block characters by which quarters they fill: bits for upper and lower left and right. */
const QUADRANTS = " ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█";

/** The first braille character, which has no dots, and the bit of each of its 2 x 4 dots by row. */
const BRAILLE = 0x2800;
const BRAILLE_BITS = [0x01, 0x08, 0x02, 0x10, 0x04, 0x20, 0x40, 0x80];

/** Channels are rounded to multiples of this: fewer colors make longer runs and shorter sends. */
const COLOR_STEP = 8;

/** Below this difference in weight, the four dots of a cell become one color. */
const FLAT = 18;

function clampChannel(value: number): number {
  return Math.min(255, Math.max(0, value));
}

function coarseChannel(value: number): number {
  return clampChannel(Math.round(value / COLOR_STEP) * COLOR_STEP);
}

/** Returns the brightness of a color, with warm colors counted higher to part orange from gray. */
function weight(color: Rgb): number {
  return (
    color[0] * 0.3 +
    color[1] * 0.6 +
    color[2] * 0.1 +
    (color[0] - color[2]) * 0.5
  );
}

function coarseAverage(colors: readonly Rgb[]): Rgb {
  return mapRgb(averageRgb(colors), coarseChannel);
}

/**
 * Returns the cell that comes closest to four dots (upper left, upper right, lower left, lower
 * right), or `null` when all of them are empty. A cell has only two colors, so four different dots
 * are parted into a lighter and a darker group. A cell of one color is a space on that color, which
 * is the shortest thing to send.
 */
function blockCell(dots: readonly (Rgb | null)[]): Cell | null {
  const colors = dots.filter((dot) => dot !== null);
  if (colors.length === 0) return null;
  if (colors.length < dots.length) {
    const filled = dots.reduce((bits, dot, i) => bits | (dot ? 1 << i : 0), 0);
    return {
      ch: QUADRANTS[filled],
      width: 1,
      fg: coarseAverage(colors),
      bg: null,
    };
  }
  const weights = colors.map(weight);
  const low = Math.min(...weights);
  const high = Math.max(...weights);
  if (high - low < FLAT) {
    return { ch: " ", width: 1, fg: null, bg: coarseAverage(colors) };
  }
  const isLight = (i: number) => weights[i] > (low + high) / 2;
  return {
    ch: QUADRANTS[
      weights.reduce((n, _, i) => n | (isLight(i) ? 1 << i : 0), 0)
    ],
    width: 1,
    fg: coarseAverage(colors.filter((_, i) => isLight(i))),
    bg: coarseAverage(colors.filter((_, i) => !isLight(i))),
  };
}

/** Returns the four dots of a layer that a cell covers. */
function dotsOfCell(layer: Layer, row: number, column: number): Layer {
  const first = row * 2 * DOT_COLUMNS + column * 2;
  return [
    layer[first],
    layer[first + 1],
    layer[first + DOT_COLUMNS],
    layer[first + DOT_COLUMNS + 1],
  ];
}

export class Canvas {
  /** Dots behind the text. */
  readonly under: Layer = createLayer();
  /** Dots in front of the text. */
  readonly over: Layer = createLayer();
  readonly text: Grid = blankGrid();
  /** The braille dots of each cell, and their color. */
  readonly #lineBits = new Uint8Array(COLUMNS * ROWS);
  readonly #lineInk = new Array<Rgb | null>(COLUMNS * ROWS).fill(null);

  /** Draws a box of `width` x `height` dots around a point. */
  dot(
    layer: Layer,
    x: number,
    y: number,
    color: Rgb,
    width = 1,
    height = 1,
  ): void {
    const left = Math.round(
      ((x + HALF_WIDTH) / (2 * HALF_WIDTH)) * DOT_COLUMNS - width / 2,
    );
    const top = Math.round(((1 - y) / 2) * DOT_ROWS - height / 2);
    for (let row = top; row < top + height; row++) {
      if (row < 0 || row >= DOT_ROWS) continue;
      for (let column = left; column < left + width; column++) {
        if (column < 0 || column >= DOT_COLUMNS) continue;
        layer[row * DOT_COLUMNS + column] = color;
      }
    }
  }

  /** Asks `paint` for the color of every dot behind the text. `null` keeps what is there. */
  fill(paint: (x: number, y: number) => Rgb | null): void {
    forEachDot((index, x, y) => {
      const color = paint(x, y);
      if (color) this.under[index] = color;
    });
  }

  /** Draws a thin line behind everything. Where lines cross, the brighter color stays. */
  line(fromX: number, fromY: number, toX: number, toY: number, ink: Rgb): void {
    const across = COLUMNS * 2;
    const tall = ROWS * 4;
    const startX = ((fromX + HALF_WIDTH) / (2 * HALF_WIDTH)) * across;
    const startY = ((1 - fromY) / 2) * tall;
    const endX = ((toX + HALF_WIDTH) / (2 * HALF_WIDTH)) * across;
    const endY = ((1 - toY) / 2) * tall;
    const length = Math.max(Math.abs(startX - endX), Math.abs(startY - endY));
    // A line that passes close to the camera can be very long
    const steps = Math.min(400, Math.ceil(length));
    for (let step = 0; step <= steps; step++) {
      const x = Math.floor(startX + ((endX - startX) * step) / (steps || 1));
      const y = Math.floor(startY + ((endY - startY) * step) / (steps || 1));
      if (x < 0 || x >= across || y < 0 || y >= tall) continue;
      const cell = (y >> 2) * COLUMNS + (x >> 1);
      this.#lineBits[cell] |= BRAILLE_BITS[(y & 3) * 2 + (x & 1)];
      const old = this.#lineInk[cell];
      if (!old || weight(ink) > weight(old)) {
        this.#lineInk[cell] = mapRgb(ink, coarseChannel);
      }
    }
  }

  /** Draws the face mark behind the text. `paint` gives the color of a point on it. */
  solid(solid: Solid, pose: Pose, paint: (hit: Hit) => Rgb): void {
    const trace = createTracer(solid, pose);
    const [atX, atY, atZ] = pose.at;
    const zoom = CAMERA / Math.max(0.05, CAMERA - atZ);
    const reach = pose.size * 1.25 * zoom + 0.1;
    forEachDot((index, x, y) => {
      // Skips the dots far from the mark, unless it is so near that this circle is not exact
      if (atZ < 2.5 && Math.hypot(x - atX * zoom, y - atY * zoom) > reach) {
        return;
      }
      const colors: Rgb[] = [];
      for (const { dx, dy } of DOT_SAMPLES) {
        const hit = trace(x + dx, y - dy);
        if (hit) colors.push(paint(hit));
      }
      if (colors.length > 1) this.under[index] = averageRgb(colors);
    });
  }

  /** Returns the picture as cells, with everything but the front layer moved down by `shift` rows. */
  toGrid(shift = 0): Grid {
    const grid = blankGrid();
    for (let row = shift; row < ROWS; row++) {
      for (let column = 0; column < COLUMNS; column++) {
        const letter = this.text[row - shift][column];
        if (letter.width === 0) continue;
        putCell(
          grid,
          row,
          column,
          letter.ch === " "
            ? this.#cellWithoutText(row, column, shift)
            : { ...letter, fg: letter.fg && mapRgb(letter.fg, wholeChannel) },
        );
      }
    }
    // In front of a letter only the front dots count. They come last, or the letter would be
    // written over the ones on its left half.
    for (let row = shift; row < ROWS; row++) {
      for (let column = 0; column < COLUMNS; column++) {
        if (this.text[row - shift][column].ch === " ") continue;
        const front = blockCell(dotsOfCell(this.over, row, column));
        if (front) putCell(grid, row, column, front);
      }
    }
    return grid;
  }

  /** Returns a cell that has no letter: the dots, or the thin lines where there are none. */
  #cellWithoutText(row: number, column: number, shift: number): Cell {
    const back = dotsOfCell(this.under, row - shift, column);
    const front = dotsOfCell(this.over, row, column);
    const block = blockCell(front.map((dot, i) => dot ?? back[i]));
    if (block) return block;
    const index = (row - shift) * COLUMNS + column;
    const bits = this.#lineBits[index];
    return {
      ch: bits ? String.fromCodePoint(BRAILLE + bits) : " ",
      width: 1,
      fg: this.#lineInk[index],
      bg: null,
    };
  }
}

function wholeChannel(value: number): number {
  return clampChannel(Math.round(value));
}
