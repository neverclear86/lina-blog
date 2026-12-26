/** The card to the right of the face mark, and what stands under it at the end. */
import type { Locale } from "../../i18n/locales";
import { CONTACT_EMAIL, profileLink } from "../profile-links.ts";
import { type Canvas, unitX, unitY } from "./canvas.ts";
import {
  COLUMNS,
  charWidth,
  putText,
  type Rgb,
  ROWS,
  textWidth,
} from "./cells.ts";
import {
  BLUE,
  blend,
  clamp,
  FRAME_GRAY,
  GOLD,
  GRAY,
  hue,
  mix,
  noise,
  ORANGE,
  UNLIT,
  WHITE,
} from "./color.ts";
import { type Scene, STAR_COUNT, TIER_STARS } from "./scene.ts";
import {
  BLOG_ADDRESS,
  GITHUB_ADDRESS,
  type MiaLines,
  SHOW_STRINGS,
  YOUTUBE_ADDRESS,
} from "./strings.ts";
import { TIER_ODDS, type Tier } from "./tiers.ts";
import { AT, rowAge } from "./timeline.ts";

/** The first column and the first row of the card. */
export const CARD_LEFT = 37;
export const CARD_TOP = 1;

/** Columns between the two sides of the frame. */
const INNER_WIDTH = COLUMNS - CARD_LEFT - 2;

/** Columns for the labels of the profile. */
const PROFILE_LABEL_WIDTH = 6;

/** What is taken for the default text color of the terminal where another color fades into it. */
const DEFAULT_TEXT: Rgb = [214, 216, 222];

/** How far to the right a row is in the first two frames after it came in. */
const SLIDE = [24, 8];

/** A part of a row in one color. `null` is the default color of the terminal. */
type Segment = readonly [text: string, color: Rgb | null];

function border(left: string, right: string): Segment[] {
  return [[`${left}${"─".repeat(INNER_WIDTH)}${right}`, FRAME_GRAY]];
}

/** Returns a label, a line up to the column of the values, and the value. */
function item(
  label: string,
  value: string,
  color: Rgb,
  labelWidth: number,
): Segment[] {
  const rest = labelWidth - textWidth(label);
  const line: Segment[] =
    rest < 0 ? [] : [[`${"─".repeat(rest)} `, FRAME_GRAY]];
  return [[`  ${label} `, color], ...line, [value, null]];
}

/** Returns the rows of the card. Every locale has the same number of them. */
export function cardRows(locale: Locale): Segment[][] {
  const strings = SHOW_STRINGS[locale];
  const link = (label: string, value: string) =>
    item(label, value, BLUE, strings.linkLabelWidth);
  return [
    [
      [`  ${strings.name}`, ORANGE],
      [` ${strings.otherName}`, GRAY],
    ],
    border("┌", "┐"),
    ...strings.profile.map(([label, value]) =>
      item(label, value, ORANGE, PROFILE_LABEL_WIDTH),
    ),
    border("└", "┘"),
    [[`  ${strings.linksHeading}`, ORANGE]],
    border("┌", "┐"),
    link("Blog", BLOG_ADDRESS),
    link("YouTube", YOUTUBE_ADDRESS),
    link(profileLink("twitter").label[locale], strings.twitter),
    link("GitHub", GITHUB_ADDRESS),
    link("Mail", CONTACT_EMAIL),
    border("└", "┘"),
  ];
}

/** Draws the card as it is when it does not move. */
export function drawStillCard(canvas: Canvas, locale: Locale): void {
  cardRows(locale).forEach((segments, row) => {
    let column = CARD_LEFT;
    for (const [text, color] of segments) {
      putText(canvas.text, CARD_TOP + row, column, text, color);
      column += textWidth(text);
    }
  });
}

/** Returns the color of the name on the card, which shows the outcome. */
function nameColor({ tier }: Scene, column: number): Rgb {
  if (tier === "ssr") return hue(column * 0.035);
  return tier === "sr" ? GOLD : ORANGE;
}

/** Returns how much white is in a character: a row that just landed, or the light at the end. */
function whiteness(frame: number, row: number, column: number): number {
  if (frame < AT.result) {
    return clamp(1 - (Math.floor(rowAge(frame, row)) - 1) / 3);
  }
  const light = frame - AT.end + 24 - column * 0.18 - row * 0.4;
  return clamp(1 - Math.abs(light) / 1.6);
}

/** Draws the rows of the card that have come in. */
export function drawCard(canvas: Canvas, frame: number, scene: Scene): void {
  cardRows(scene.locale).forEach((segments, row) => {
    const age = Math.floor(rowAge(frame, row));
    if (age < 0) return;
    let column = CARD_LEFT + (SLIDE[age] ?? 0);
    for (const [text, color] of segments) {
      const isName = row === 0 && color === ORANGE && frame >= AT.shrink;
      for (const ch of text) {
        const width = charWidth(ch);
        const base = isName ? nameColor(scene, column) : color;
        const white = whiteness(frame, row, column);
        const ink =
          white > 0.05
            ? blend(base ?? DEFAULT_TEXT, WHITE, Math.round(white * 4) / 4)
            : base;
        if (column + width <= COLUMNS) {
          putText(canvas.text, CARD_TOP + row, column, ch, ink);
        }
        column += width;
      }
    }
    if (age >= 2 && age < 7) drawSparks(canvas, row, age);
  });
}

/** Draws the sparks at the left end of a row that has just landed. */
function drawSparks(canvas: Canvas, row: number, age: number): void {
  const x = unitX(CARD_LEFT * 2);
  const y = unitY((CARD_TOP + row) * 2 + 1);
  for (let i = 0; i < 5; i++) {
    const angle = mix(1.9, 4.3, noise(row * 9 + i));
    const distance = (age - 1) * (0.05 + noise(row * 9 + i, 3) * 0.07);
    canvas.dot(
      canvas.over,
      x + Math.cos(angle) * distance,
      y + Math.sin(angle) * distance - (age - 2) ** 2 * 0.006,
      blend(WHITE, ORANGE, age / 5),
      age < 4 ? 2 : 1,
    );
  }
}

/** Returns what Mia says at an outcome, or on the card without one. */
export function miaLines(locale: Locale, tier?: Tier): MiaLines {
  const { mia } = SHOW_STRINGS[locale];
  return (tier && mia.linesAt?.[tier]) ?? mia.lines;
}

/** Draws the first `count` characters of `lines`, which Mia says under the card. */
export function drawMia(
  canvas: Canvas,
  locale: Locale,
  lines: MiaLines,
  count: number,
): void {
  if (count <= 0) return;
  const { mia } = SHOW_STRINGS[locale];
  const [open, close] = mia.quotes;
  const [first, second] = lines.map((line) => [...line]);
  const row = CARD_TOP + cardRows(locale).length;
  const column = CARD_LEFT + 4;
  putText(canvas.text, row, CARD_LEFT, mia.name, BLUE);
  putText(
    canvas.text,
    row,
    column,
    open + first.slice(0, count).join(""),
    null,
  );
  const rest = count - first.length;
  if (rest <= 0) return;
  putText(
    canvas.text,
    row + 1,
    column + textWidth(open),
    second.slice(0, rest).join("") + (rest > second.length ? close : ""),
    null,
  );
}

/** Draws a note and a command on the last row. */
export function drawCommand(
  canvas: Canvas,
  note: string,
  command: string,
): void {
  putText(canvas.text, ROWS - 1, CARD_LEFT, note, GRAY);
  putText(
    canvas.text,
    ROWS - 1,
    CARD_LEFT + textWidth(note) + 1,
    command,
    ORANGE,
  );
}

/** Draws how often the outcome is drawn, at the right end of the last row. */
export function drawOdds(canvas: Canvas, { tier, locale }: Scene): void {
  const odds = `${tier.toUpperCase()} ${SHOW_STRINGS[locale].odds} ${TIER_ODDS[tier]}%`;
  putText(canvas.text, ROWS - 1, COLUMNS - 1 - textWidth(odds), odds, GRAY);
}

/** Draws the stars and the letters of the outcome at the right end of the first row. */
export function drawBadge(canvas: Canvas, { tier }: Scene): void {
  const label = tier.toUpperCase();
  const labelLeft = COLUMNS - 1 - label.length;
  const ink = (i: number) => {
    if (tier === "ssr") return hue(i * 0.09);
    return tier === "sr" ? GOLD : BLUE;
  };
  for (let i = 0; i < STAR_COUNT; i++) {
    putText(
      canvas.text,
      CARD_TOP,
      labelLeft - 11 + i * 2,
      "★",
      i < TIER_STARS[tier] ? ink(i) : UNLIT,
    );
  }
  [...label].forEach((letter, i) => {
    putText(canvas.text, CARD_TOP, labelLeft + i, letter, ink(i + STAR_COUNT));
  });
}
