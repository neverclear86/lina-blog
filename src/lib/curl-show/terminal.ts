/** Turns grids of cells into what a terminal reads: the escape sequences of a show and of a card. */
import {
  type Cell,
  COLUMNS,
  type Grid,
  isBlank,
  type Rgb,
  ROWS,
  sameCell,
  sameColor,
} from "./cells.ts";

const CSI = "\x1b[";
const RESET_COLORS = `${CSI}0m`;

/** Saves the position of the cursor, and goes back to it. */
export const SAVE_CURSOR = "\x1b7";
export const RESTORE_CURSOR = "\x1b8";

/** Swaps the text color and the background of the whole terminal, or ends that. */
export const REVERSE_ON = `${CSI}?5h`;
export const REVERSE_OFF = `${CSI}?5l`;

/** Makes room for the picture and leaves the cursor on the row below it. */
export const MAKE_ROOM = "\n".repeat(ROWS);

/**
 * How many unchanged cells in a row end a run of changed ones. A few unchanged cells are shorter to
 * send again than the sequence that moves the cursor past them.
 */
const RUN_GAP = 5;

/** Returns the sequence that moves the cursor up. */
export function up(rows: number): string {
  return `${CSI}${rows === 1 ? "" : rows}A`;
}

/** Returns the sequence that moves the cursor down, or nothing for no rows. */
function down(rows: number): string {
  return rows > 0 ? `${CSI}${rows}B` : "";
}

/** Returns a function that writes cells one after another and repeats no color that is still set. */
function createPen(): (cell: Cell) => string {
  let fg: Rgb | null = null;
  let bg: Rgb | null = null;
  return (cell) => {
    if (cell.width === 0) return "";
    let out = "";
    if (!sameColor(bg, cell.bg)) {
      out += cell.bg ? `${CSI}48;2;${cell.bg.join(";")}m` : `${CSI}49m`;
      bg = cell.bg;
    }
    if (cell.ch !== " " && !sameColor(fg, cell.fg)) {
      out += cell.fg ? `${CSI}38;2;${cell.fg.join(";")}m` : `${CSI}39m`;
      fg = cell.fg;
    }
    return out + cell.ch;
  };
}

/** Returns the first and the last column of every run of cells to send again in one row. */
function changedRuns(
  previous: readonly Cell[],
  next: readonly Cell[],
): [number, number][] {
  const runs: [number, number][] = [];
  let column = 0;
  while (column < COLUMNS) {
    if (sameCell(previous[column], next[column])) {
      column++;
      continue;
    }
    // A wide character is sent as a whole
    const from = next[column].width === 0 ? column - 1 : column;
    let to = from;
    let unchanged = 0;
    for (let i = from; i < COLUMNS && unchanged < RUN_GAP; i++) {
      if (sameCell(previous[i], next[i])) {
        unchanged++;
      } else {
        to = i;
        unchanged = 0;
      }
    }
    if (next[to].width === 2) to++;
    runs.push([from, to]);
    column = to + 1;
  }
  return runs;
}

/** What a send does apart from the picture. */
export interface FrameExtras {
  /** Sequences before the picture, with the cursor on the row below it. */
  before?: string;
  /** Sequences after the picture, with the cursor on its last row. They may leave it anywhere. */
  after?: string;
}

/**
 * Returns the send that turns the picture `previous` into `next`. The cursor is on the row below the
 * picture before and after it.
 *
 * Every send switches the wrapping of lines and the cursor off and on again, so that Ctrl+C between
 * any two of them leaves the terminal usable. The terminal draws all of it at once where it knows
 * synchronized output (mode 2026). The newline at the end makes curl write the send out.
 */
export function encodeFrame(
  previous: Grid,
  next: Grid,
  { before = "", after = "" }: FrameExtras = {},
): string {
  let picture = "";
  let cursorRow = 0;
  for (let row = 0; row < ROWS; row++) {
    const runs = changedRuns(previous[row], next[row]);
    if (runs.length === 0) continue;
    const pen = createPen();
    const line = runs
      .map(([from, to]) => {
        const cells = next[row].slice(from, to + 1);
        return `${CSI}${from + 1}G${cells.map(pen).join("")}`;
      })
      .join("");
    picture += down(row - cursorRow) + line + RESET_COLORS;
    cursorRow = row;
  }
  return [
    `${CSI}?2026h`,
    before,
    `${CSI}?25l${CSI}?7l`,
    up(ROWS),
    picture,
    down(ROWS - 1 - cursorRow),
    after && `${SAVE_CURSOR}${after}${RESTORE_CURSOR}`,
    `${CSI}?7h${CSI}?25h${CSI}?2026l\r\n`,
  ].join("");
}

/**
 * Returns a picture as plain lines, for a file or a pager: colors are the only sequences in it. A
 * line ends after its last visible cell, with the colors reset.
 */
export function encodeLines(grid: Grid): string {
  return grid
    .map((cells) => {
      const end = cells.findLastIndex((cell) => !isBlank(cell)) + 1;
      if (end === 0) return "\n";
      return `${cells.slice(0, end).map(createPen()).join("")}${RESET_COLORS}\n`;
    })
    .join("");
}

/** Sequences that fill or clear the columns to the right of the picture. */
const TO_RIGHT_EDGE = `${CSI}${COLUMNS + 1}G`;
const ERASE_TO_END = `${CSI}K`;

/**
 * Returns the sequences that run a color for each row on to the edge of a terminal that is wider
 * than the picture. The cursor has to be on the last row of the picture, and ends there.
 */
export function fillRight(colors: readonly Rgb[]): string {
  return (
    up(ROWS - 1) +
    colors
      .map(
        (color) =>
          `${TO_RIGHT_EDGE}${CSI}48;2;${color.join(";")}m${ERASE_TO_END}${RESET_COLORS}`,
      )
      .join(`${CSI}B`)
  );
}

/** Takes the colors of `fillRight` away again, with the cursor on the row below the picture. */
export const CLEAR_RIGHT =
  SAVE_CURSOR +
  up(ROWS) +
  `${TO_RIGHT_EDGE}${ERASE_TO_END}${CSI}B`.repeat(ROWS) +
  RESTORE_CURSOR;
