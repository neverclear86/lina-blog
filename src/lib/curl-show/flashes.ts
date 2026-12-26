/**
 * Counts the flashes of a show the way WCAG 2.3.1 does, for the unit tests: a flash is a pair of
 * opposing changes of the relative luminance by 0.1 or more, where the darker of the two is below 0.8,
 * or a pair of opposing changes to and from a saturated red. More than three of them in a second, over
 * a quarter of any 10 degrees of the field of view, can cause seizures.
 */
import type { Cell, Rgb } from "./cells.ts";
import type { ShowFrame } from "./show.ts";
import { FRAME_RATE } from "./timeline.ts";

/** What the check reads of each picture. */
export type FlashFrame = Pick<ShowFrame, "grid" | "reversed" | "ticks">;

/** The colors of a dark terminal, which a reversal swaps. */
const TERMINAL_BACKGROUND: Rgb = [22, 23, 29];
const TERMINAL_TEXT: Rgb = [213, 215, 222];

/** The columns and rows that 10 degrees of the field of view cover in front of a terminal. */
const FIELD_COLUMNS = 38;
const FIELD_ROWS = 14;

/** How many cells have to flash together. */
const QUARTER = (FIELD_COLUMNS * FIELD_ROWS) / 4;

/** Columns and rows from one field that is checked to the next. */
const STEP_COLUMNS = 6;
const STEP_ROWS = 3;

/** Changes within this many ticks (an eighth of a second) count as one. */
const TOGETHER = 3;

const QUADRANTS = " ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█";

/** A change of one cell: the tick, and whether the value went up. */
interface Swing {
  tick: number;
  rises: boolean;
}

/** What is measured of a color, and which changes of it count. */
interface Measure {
  of: (color: Rgb) => number;
  /** The smallest change that counts. */
  change: number;
  /** The darker of the two values has to be below this. */
  below: number;
}

function linear(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

const LUMINANCE: Measure = {
  of: ([r, g, b]) =>
    0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b),
  change: 0.1,
  below: 0.8,
};

const RED: Measure = {
  of: (color) => {
    const [r, g, b] = color.map(linear);
    return r / (r + g + b || 1) >= 0.8 ? (r - g - b) * 320 : 0;
  },
  change: 20,
  below: Number.POSITIVE_INFINITY,
};

function countBits(value: number): number {
  return [...value.toString(2)].filter((bit) => bit === "1").length;
}

/** Returns the part of a cell that a character covers. Letters are taken as a fifth. */
function coverage(ch: string): number {
  if (ch === "") return 0;
  const quadrants = QUADRANTS.indexOf(ch);
  if (quadrants >= 0) return countBits(quadrants) / 4;
  const braille = (ch.codePointAt(0) ?? 0) - 0x2800;
  // Braille dots fill about half of their place
  if (braille >= 0 && braille < 0x100) return (countBits(braille) / 8) * 0.5;
  return 0.2;
}

/** Returns what is measured of a cell, averaged over its area. */
function measureCell(cell: Cell, reversed: boolean, measure: Measure): number {
  const text = reversed ? TERMINAL_BACKGROUND : TERMINAL_TEXT;
  const background = reversed ? TERMINAL_TEXT : TERMINAL_BACKGROUND;
  const covered = coverage(cell.ch);
  return (
    covered * measure.of(cell.fg ?? text) +
    (1 - covered) * measure.of(cell.bg ?? background)
  );
}

/** Returns every change of a value that counts, each measured from the last extreme. */
function findSwings(
  values: readonly number[],
  { change, below }: Measure,
): Swing[] {
  const swings: Swing[] = [];
  let low = values[0];
  let high = values[0];
  let last: Swing | undefined;
  values.forEach((value, tick) => {
    if (last === undefined || last.rises) {
      high = Math.max(high, value);
      if (high - value >= change && value < below) {
        last = { tick, rises: false };
        swings.push(last);
        low = value;
        return;
      }
    }
    if (last === undefined || !last.rises) {
      low = Math.min(low, value);
      if (value - low >= change && low < below) {
        last = { tick, rises: true };
        swings.push(last);
        high = value;
      }
    }
  });
  return swings;
}

/** Returns the sum of the counts at a tick and just before it, but not before `from`. */
function recent(counts: readonly number[], tick: number, from: number): number {
  return counts
    .slice(Math.max(from, tick - TOGETHER + 1), tick + 1)
    .reduce((sum, count) => sum + count, 0);
}

/**
 * Returns the ticks at which a field of view flashes, for the flashes that end with a rise or with a
 * fall. A cell flashes when it changes back within a second, and the field does when that happens to
 * a quarter of it together.
 */
function flashesOfField(
  cells: readonly Swing[][],
  rises: boolean,
  tickCount: number,
): number[] {
  const back = new Array<number>(tickCount).fill(0);
  const opposite = new Array<number>(tickCount).fill(0);
  for (const swings of cells) {
    swings.forEach((swing, i) => {
      if (swing.rises !== rises) {
        opposite[swing.tick]++;
      } else if (i > 0 && swing.tick - swings[i - 1].tick <= FRAME_RATE) {
        back[swing.tick]++;
      }
    });
  }
  // Between two flashes a quarter has to change the other way. Without that, it is one slow change
  // that moves on over the field.
  const turnedSince = (from: number, to: number) => {
    for (let tick = from; tick <= to; tick++) {
      if (recent(opposite, tick, from) >= QUARTER) return true;
    }
    return false;
  };
  const flashes: number[] = [];
  let from = 0;
  for (let tick = 0; tick < tickCount; tick++) {
    if (recent(back, tick, from) < QUARTER) continue;
    const last = flashes.at(-1);
    if (last === undefined || turnedSince(last - 1, tick)) flashes.push(tick);
    from = tick + 1;
  }
  return flashes;
}

/** Returns the most ticks of an ascending list that lie within one second. */
function mostInSecond(ticks: readonly number[]): number {
  const counts = ticks.map(
    (end) => ticks.filter((t) => t > end - FRAME_RATE && t <= end).length,
  );
  return Math.max(0, ...counts);
}

/** Returns the most flashes that any field of view has within one second, by one measure. */
function worstField(frames: readonly FlashFrame[], measure: Measure): number {
  const rows = frames[0].grid.length;
  const columns = frames[0].grid[0].length;
  const tickCount = frames.reduce((sum, { ticks }) => sum + ticks, 0);
  const swings = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, (_, column) =>
      findSwings(
        frames.flatMap(({ grid, reversed, ticks }) =>
          new Array<number>(ticks).fill(
            measureCell(grid[row][column], reversed, measure),
          ),
        ),
        measure,
      ),
    ),
  );
  let worst = 0;
  for (let top = 0; top + FIELD_ROWS <= rows; top += STEP_ROWS) {
    for (let left = 0; left + FIELD_COLUMNS <= columns; left += STEP_COLUMNS) {
      const cells = swings
        .slice(top, top + FIELD_ROWS)
        .flatMap((row) => row.slice(left, left + FIELD_COLUMNS));
      for (const rises of [true, false]) {
        const flashes = flashesOfField(cells, rises, tickCount);
        worst = Math.max(worst, mostInSecond(flashes));
      }
    }
  }
  return worst;
}

/** Returns the most flashes within one second, of the luminance and of saturated red. */
export function countFlashes(frames: readonly FlashFrame[]): {
  luminance: number;
  red: number;
} {
  return {
    luminance: worstField(frames, LUMINANCE),
    red: worstField(frames, RED),
  };
}
