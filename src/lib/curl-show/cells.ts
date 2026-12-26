/**
 * A grid of terminal cells: the form in which a picture of the show is compared with the one before
 * it (`terminal.ts`) and counted for flashes (`flashes.ts`).
 */

/** A color of 8 bits a channel. While a picture is drawn, the channels may be fractions. */
export type Rgb = readonly [number, number, number];

/** One cell. `null` is the default color of the terminal. */
export interface Cell {
  /** The character, or an empty string in the right half of a wide one. */
  readonly ch: string;
  /** Columns the character takes. The right half of a wide character is a cell of its own, with 0. */
  readonly width: 0 | 1 | 2;
  readonly fg: Rgb | null;
  readonly bg: Rgb | null;
}

/** Cells by row, then by column. */
export type Grid = Cell[][];

/** Columns of the picture, the width that every terminal is expected to have. */
export const COLUMNS = 80;

/** Rows of the picture. The cursor waits on the row below it, so a terminal needs one more. */
export const ROWS = 20;

const BLANK: Cell = { ch: " ", width: 1, fg: null, bg: null };

/** Returns an empty picture. */
export function blankGrid(): Grid {
  return Array.from({ length: ROWS }, () =>
    Array.from({ length: COLUMNS }, () => BLANK),
  );
}

/** Whether nothing of a cell can be seen. */
export function isBlank(cell: Cell): boolean {
  return cell.ch === " " && cell.bg === null;
}

/** The scripts that terminals draw two columns wide, as far as the show uses them. */
const WIDE =
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/;

/** Returns how many columns a character takes. */
export function charWidth(ch: string): 1 | 2 {
  return WIDE.test(ch) ? 2 : 1;
}

/** Returns how many columns a text takes. */
export function textWidth(text: string): number {
  return [...text].reduce((sum, ch) => sum + charWidth(ch), 0);
}

/**
 * Writes a cell. What is outside the picture is dropped, and a wide character that loses one half
 * loses the other too, as in a terminal.
 */
export function putCell(
  grid: Grid,
  row: number,
  column: number,
  cell: Cell,
): void {
  if (row < 0 || row >= ROWS || column < 0 || column >= COLUMNS) return;
  const cells = grid[row];
  const old = cells[column];
  if (old.width === 0 && column > 0) {
    cells[column - 1] = { ...BLANK, bg: cells[column - 1].bg };
  }
  if (old.width === 2 && cell.width !== 2 && column + 1 < COLUMNS) {
    cells[column + 1] = { ...BLANK, bg: cells[column + 1].bg };
  }
  if (cell.width !== 2) {
    cells[column] = cell;
  } else if (column + 1 >= COLUMNS) {
    cells[column] = BLANK;
  } else {
    cells[column] = cell;
    cells[column + 1] = { ...cell, ch: "", width: 0 };
  }
}

/** Writes a text from `column` on, in one color. */
export function putText(
  grid: Grid,
  row: number,
  column: number,
  text: string,
  fg: Rgb | null,
): void {
  let at = column;
  for (const ch of text) {
    const width = charWidth(ch);
    putCell(grid, row, at, { ch, width, fg, bg: null });
    at += width;
  }
}

/** Whether two colors are the same. */
export function sameColor(a: Rgb | null, b: Rgb | null): boolean {
  if (a === null || b === null) return a === b;
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

/** Whether two cells look the same. The text color of a space cannot be seen. */
export function sameCell(a: Cell, b: Cell): boolean {
  return (
    a.ch === b.ch &&
    a.width === b.width &&
    sameColor(a.bg, b.bg) &&
    (a.ch === " " || sameColor(a.fg, b.fg))
  );
}
