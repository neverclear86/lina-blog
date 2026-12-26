/** The combo of rows and the gauge of the draw, under the card while it fills. */
import { type Canvas, DOT_COLUMNS } from "./canvas.ts";
import { CARD_LEFT, cardRows } from "./card.ts";
import { putCell, putText, type Rgb, ROWS } from "./cells.ts";
import { BLUE, blend, GOLD, GRAY, hue, ORANGE, UNLIT, WHITE } from "./color.ts";
import { climbTo, type Scene, STAR_COUNT, TIER_STARS } from "./scene.ts";
import type { Tier } from "./tiers.ts";
import { AT, rowLanding } from "./timeline.ts";

/** The digits 0 to 9 as 4 x 7 dots, row by row. */
const DIGITS = [
  "0110 1001 1001 1001 1001 1001 0110",
  "0010 0110 0010 0010 0010 0010 0111",
  "0110 1001 0001 0010 0100 1000 1111",
  "1110 0001 0001 0110 0001 0001 1110",
  "0001 0011 0101 0101 1111 0001 0001",
  "1111 1000 1110 0001 0001 1001 0110",
  "0110 1000 1000 1110 1001 1001 0110",
  "1111 0001 0010 0010 0100 0100 0100",
  "0110 1001 1001 0110 1001 1001 0110",
  "0110 1001 1001 0111 0001 0001 0110",
].map((digit) => digit.replaceAll(" ", ""));

/** The upper edge of the digits in dots, and how many dots there are from one to the next. */
const DIGITS_TOP = 33;
const DIGIT_PITCH = 11;

/** The left end of the stars and of the gauge, and the length of the gauge in cells. */
const GAUGE_LEFT = CARD_LEFT + 20;
const GAUGE_LENGTH = 21;

/** How full the gauge is when all rows are in, and at each outcome. */
const FULL_COMBO = 0.55;
const LEVELS: Record<Tier, number> = { r: 0.6, sr: 0.8, ssr: 1 };

/**
 * When the gauge of a lower outcome reaches for the next star and falls back, in frames after the
 * start of the draw, and how far it reaches.
 */
const NEAR_MISS: Partial<
  Record<Tier, { from: number; to: number; reach: number }>
> = {
  r: { from: 5, to: 9, reach: 0.15 },
  sr: { from: 10, to: 14, reach: 0.06 },
};

/** Draws the number of rows that have landed. It jumps up by a dot when one lands. */
function drawCombo(canvas: Canvas, hits: number, jumps: boolean): void {
  const top = DIGITS_TOP - (jumps ? 1 : 0);
  const ink = jumps ? WHITE : blend(ORANGE, GOLD, hits / 15);
  [...String(hits)].forEach((digit, place) => {
    [...DIGITS[Number(digit)]].forEach((bit, i) => {
      if (bit !== "1") return;
      const row = top + Math.floor(i / 4);
      const column = CARD_LEFT * 2 + 2 + place * DIGIT_PITCH + (i % 4) * 2;
      // A dot is twice as high as wide, so two of them make a square
      canvas.under[row * DOT_COLUMNS + column] = ink;
      canvas.under[row * DOT_COLUMNS + column + 1] = ink;
    });
  });
  putText(
    canvas.text,
    ROWS - 1,
    CARD_LEFT + 13,
    "HIT!!",
    jumps ? WHITE : ORANGE,
  );
}

/** Returns the color of a lit star. */
function starColor(reached: Tier, frame: number, star: number): Rgb {
  if (reached === "ssr") return hue(star * 0.2 + frame * 0.05);
  return reached === "sr" ? GOLD : BLUE;
}

/** Returns the color of a filled cell of the gauge. */
function gaugeColor(reached: Tier, frame: number, cell: number): Rgb {
  if (reached === "ssr") return hue(cell * 0.045 - frame * 0.06);
  return reached === "sr"
    ? blend([230, 140, 20], GOLD, cell / GAUGE_LENGTH)
    : blend([50, 90, 220], BLUE, cell / GAUGE_LENGTH);
}

/** Returns how full the gauge is during the draw. */
function drawLevel(tier: Tier, reached: Tier, sinceDrum: number): number {
  const level = LEVELS[reached] + Math.sin(sinceDrum * 2.4) * 0.018;
  const miss = NEAR_MISS[tier];
  return miss && sinceDrum >= miss.from && sinceDrum < miss.to
    ? level + miss.reach
    : level;
}

/** Draws the combo, the stars and the gauge from the first row of the card to the result. */
export function drawGauge(canvas: Canvas, frame: number, scene: Scene): void {
  const landings = cardRows(scene.locale).map((_, row) => rowLanding(row));
  const landed = landings.filter((landing) => landing <= frame);
  drawCombo(canvas, landed.length, frame - Math.max(...landed) < 1.2);

  const sinceDrum = frame - AT.drum;
  const isDrawing = sinceDrum >= 0;
  const steps = sinceDrum < 4 ? 0 : sinceDrum < 9 ? 1 : 2;
  const reached = climbTo(scene.tier, steps);
  const fill = isDrawing
    ? drawLevel(scene.tier, reached, sinceDrum)
    : (landed.length / landings.length) * FULL_COMBO;
  // It shakes until just before the result
  const shakes = isDrawing && frame < AT.result - 2;
  const left =
    GAUGE_LEFT + (shakes ? Math.round(Math.sin(sinceDrum * 2.9)) : 0);

  const lit = isDrawing ? TIER_STARS[reached] : 0;
  for (let i = 0; i < STAR_COUNT; i++) {
    const ink = i < lit ? starColor(reached, frame, i) : UNLIT;
    putText(canvas.text, ROWS - 3, left + i * 2, "★", ink);
  }
  const isDecided = reached === scene.tier && frame > AT.result - 4;
  putText(
    canvas.text,
    ROWS - 3,
    left + 12,
    isDecided ? "!!!" : "???",
    isDrawing ? WHITE : GRAY,
  );
  for (let i = 0; i < GAUGE_LENGTH; i++) {
    const isFilled = (i + 0.5) / GAUGE_LENGTH < fill;
    putCell(canvas.text, ROWS - 2, left + i, {
      ch: "█",
      width: 1,
      fg: isFilled ? gaugeColor(reached, frame, i) : [40, 43, 51],
      bg: null,
    });
  }
}
