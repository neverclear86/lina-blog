/**
 * The answer to `curl ikili.pro`: the name is typed and shatters, a flight ends in the mouth of the
 * face mark, a card lands row by row, and a draw decides how rare the end looks. The build draws it
 * for every outcome and locale, and the Worker only sends it (`play.ts`).
 */
import type { Locale } from "../../i18n/locales";
import type { ShowArt } from "./art.ts";
import { Canvas } from "./canvas.ts";
import {
  drawCard,
  drawCommand,
  drawMia,
  drawStillCard,
  miaLines,
} from "./card.ts";
import { blankGrid, type Grid } from "./cells.ts";
import { drawGauge } from "./gauge.ts";
import type { Send } from "./pack.ts";
import { plainMark, REST, type Scene } from "./scene.ts";
import { drawFinale } from "./scene-finale.ts";
import { drawApproach, drawStarsAndRings } from "./scene-flight.ts";
import { drawFall, drawLanding } from "./scene-landing.ts";
import { drawBurst, drawName } from "./scene-name.ts";
import { drawConfetti, drawResult, drawResultLeaving } from "./scene-result.ts";
import { SHOW_STRINGS } from "./strings.ts";
import { edgeColors, shakeAbove } from "./surroundings.ts";
import {
  CLEAR_RIGHT,
  encodeFrame,
  encodeLines,
  fillRight,
  MAKE_ROOM,
  RESTORE_CURSOR,
  REVERSE_OFF,
  REVERSE_ON,
} from "./terminal.ts";
import type { Tier } from "./tiers.ts";
import { AT, CUT, REVERSED_FRAMES } from "./timeline.ts";

/** What is on the terminal after a send, for the check of the flashes. */
export interface ShowFrame {
  grid: Grid;
  /** Whether the colors of the whole terminal are swapped. */
  reversed: boolean;
  /** How many ticks it stays, as in the send. */
  ticks: number;
}

/** A show: what is sent, and the picture after each send. */
export interface Show {
  sends: Send[];
  frames: ShowFrame[];
}

/**
 * The frames at which the whole terminal is reversed, or no longer. The last one changes nothing: it
 * is there so that the end is right even if a terminal missed the one before.
 */
const REVERSALS: ReadonlyMap<number, boolean> = new Map([
  [AT.hit, true],
  [AT.hit + REVERSED_FRAMES, false],
  [AT.result, true],
  [AT.result + REVERSED_FRAMES, false],
  [AT.end, false],
]);

/** Draws one frame of the timeline. */
function drawFrame(frame: number, scene: Scene): Grid {
  const canvas = new Canvas();
  if (frame < AT.burst) {
    drawName(canvas, frame, scene.art.name);
    // Enter pushes the name down by a row
    return canvas.toGrid(frame === AT.enter ? 1 : 0);
  }
  if (frame < AT.hush) {
    drawStarsAndRings(canvas, frame, scene);
    drawApproach(canvas, frame, scene);
    drawBurst(canvas, frame, scene.art.name);
  } else if (frame < AT.fall) {
    // Darkness
  } else if (frame < AT.hit) {
    drawFall(canvas, frame, scene);
  } else if (frame < AT.result) {
    drawLanding(canvas, frame, scene);
    drawCard(canvas, frame, scene);
    if (frame >= AT.rows) drawGauge(canvas, frame, scene);
  } else if (frame < AT.shrink) {
    drawResult(canvas, frame, scene);
    drawConfetti(canvas, frame, scene);
  } else {
    drawFinale(canvas, frame, scene);
    drawResultLeaving(canvas, frame, scene);
    if (frame < AT.end) drawConfetti(canvas, frame, scene);
  }
  return canvas.toGrid();
}

/** Whether the rays of the result fill the picture at a frame. */
function hasRays(frame: number): boolean {
  return frame >= AT.result && frame < AT.shrink;
}

/** Returns the sequences for what is right of the picture, or nothing when it stays as it is. */
function paintRight(tier: Tier, frame: number, previous: number): string {
  if (!hasRays(frame)) return "";
  const colors = fillRight(edgeColors(tier, frame));
  const isUnchanged =
    hasRays(previous) && colors === fillRight(edgeColors(tier, previous));
  return isUnchanged ? "" : colors;
}

/** Returns what comes before the picture of a frame: a reversal, and clearing after the rays. */
function beforePicture(frame: number, previous: number): string {
  const reversal = REVERSALS.get(frame);
  const switched =
    reversal === undefined ? "" : reversal ? REVERSE_ON : REVERSE_OFF;
  return hasRays(previous) && !hasRays(frame)
    ? switched + CLEAR_RIGHT
    : switched;
}

/** Draws the show for an outcome of the draw in a locale. */
export function renderShow(tier: Tier, locale: Locale, art: ShowArt): Show {
  const scene: Scene = { tier, locale, art };
  const show: Show = { sends: [], frames: [] };
  let grid = blankGrid();
  let reversed = false;
  let previous = -1;
  for (const [frame, ticks] of CUT) {
    const next = drawFrame(frame, scene);
    const shake = shakeAbove(scene, frame, previous);
    const right = paintRight(tier, frame, previous);
    const text = encodeFrame(grid, next, {
      before: beforePicture(frame, previous),
      // Both start on the last row of the picture
      after: shake && right ? shake + RESTORE_CURSOR + right : shake + right,
    });
    reversed = REVERSALS.get(frame) ?? reversed;
    show.sends.push({
      text: show.sends.length === 0 ? MAKE_ROOM + text : text,
      ticks,
    });
    show.frames.push({ grid: next, reversed, ticks });
    grid = next;
    previous = frame;
  }
  return show;
}

/**
 * Draws the card that does not move, as 20 lines with colors and no other sequences, so that it can
 * be kept in a file and read in a pager.
 */
export function renderCard(locale: Locale, art: ShowArt): string {
  const canvas = new Canvas();
  canvas.solid(art.mark, REST, plainMark);
  drawStillCard(canvas, locale);
  drawMia(canvas, locale, miaLines(locale), Number.POSITIVE_INFINITY);
  drawCommand(
    canvas,
    SHOW_STRINGS[locale].fullText,
    `curl ikili.pro/text/${locale}.txt`,
  );
  return encodeLines(canvas.toGrid());
}
