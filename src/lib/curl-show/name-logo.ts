/** The name logo taken apart into its letters, and where they stand when it is complete. */
import { type Box, drawPicture, findLetters, type Picture } from "./bitmap.ts";
import {
  createLayer,
  DOT_COLUMNS,
  DOT_ROWS,
  forEachDot,
  HALF_WIDTH,
} from "./canvas.ts";
import type { Rgb } from "./cells.ts";

/** Width of the complete logo in units. The picture is 4 wide. */
const LOGO_WIDTH = 3.86;

/** The part of the height that the small line /tsukusu takes. */
const FIRST_LINE = 0.36;

/** How much larger the small line is drawn than in the logo. See `fitFamily`. */
const FAMILY_ZOOM = 1.1;

/** Dots in one unit across and down. */
const DOTS_X = DOT_COLUMNS / (2 * HALF_WIDTH);
const DOTS_Y = DOT_ROWS / 2;

/** A dot of the complete logo. */
export interface LogoDot {
  x: number;
  y: number;
  color: Rgb;
}

/** The logo with its letters. */
export interface NameLogo {
  picture: Picture;
  /** Units for each pixel of the picture. */
  scale: number;
  /** The eight letters of /tsukusu. */
  family: Box[];
  /** The five letters of /lina. */
  given: Box[];
  dollar: Box;
  cursor: Box;
  /** Where the line /tsukusu ends up, and its zoom there. */
  familyPlace: { x: number; y: number; zoom: number };
  /** The dots of the complete logo, for the moment it shatters. */
  dots: LogoDot[];
}

/** Returns the box around the letters of a line. */
export function spanOf(letters: readonly Box[]): Box {
  return { ...letters[0], right: letters[letters.length - 1].right };
}

/** Returns the middle of a box in units, with the whole logo in the middle of the picture. */
export function centerOf(
  { picture, scale }: Pick<NameLogo, "picture" | "scale">,
  box: Box,
): { x: number; y: number } {
  return {
    x: ((box.left + box.right) / 2 - picture.width / 2) * scale,
    y: (picture.height / 2 - (box.top + box.bottom) / 2) * scale,
  };
}

/**
 * Returns where the small line stands. Its strokes are about as thin as a dot, so it is moved to
 * where they fall on whole dots: a quarter of a dot right and three quarters down of a corner of
 * one. That place and the zoom had the fewest half-filled dots of all that were tried.
 */
function fitFamily(
  logo: Pick<NameLogo, "picture" | "scale">,
  family: readonly Box[],
): NameLogo["familyPlace"] {
  const box = spanOf(family);
  const { x, y } = centerOf(logo, box);
  const plainWidth = (box.right - box.left) * logo.scale;
  const width = plainWidth * FAMILY_ZOOM;
  const height = (box.bottom - box.top) * logo.scale * FAMILY_ZOOM;
  const left = Math.round((x - plainWidth / 2 + HALF_WIDTH) * DOTS_X) + 0.25;
  const top = Math.floor((1 - y) * DOTS_Y - (height * DOTS_Y) / 2) + 0.75;
  return {
    x: left / DOTS_X - HALF_WIDTH + width / 2,
    y: 1 - top / DOTS_Y - height / 2,
    zoom: FAMILY_ZOOM,
  };
}

function dotsOf(picture: Picture, scale: number): LogoDot[] {
  const layer = createLayer();
  const all = { left: 0, right: picture.width, top: 0, bottom: picture.height };
  drawPicture(layer, picture, all, 0, 0, scale);
  const dots: LogoDot[] = [];
  forEachDot((index, x, y) => {
    const color = layer[index];
    if (color) dots.push({ x, y, color });
  });
  return dots;
}

/**
 * Takes the picture of the logo apart.
 *
 * @throws When the letters are not the expected ones, because the timeline types them one by one.
 */
export function readNameLogo(picture: Picture): NameLogo {
  const split = Math.round(picture.height * FIRST_LINE);
  const family = findLetters(picture, 0, split);
  const second = findLetters(picture, split, picture.height);
  if (family.length !== 8 || second.length !== 7) {
    throw new Error(
      `the name logo has ${family.length} and ${second.length} letters, not 8 and 7`,
    );
  }
  const scale = LOGO_WIDTH / picture.width;
  return {
    picture,
    scale,
    family,
    given: second.slice(0, 5),
    dollar: second[5],
    cursor: second[6],
    familyPlace: fitFamily({ picture, scale }, family),
    dots: dotsOf(picture, scale),
  };
}
