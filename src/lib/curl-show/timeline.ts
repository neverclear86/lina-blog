/**
 * When everything of the show happens, and which of its frames are sent.
 *
 * The movements were made for a version with every frame, 8.5 seconds at 24 frames a second. The
 * times here are frames of that version. What is sent is a cut of it (`CUT`), so the show takes only
 * about five seconds, and the scenes do not draw what lies between the frames of the cut.
 */

/** Frames of the timeline in a second. */
export const FRAME_RATE = 24;

/** The frame at which each part starts. */
export const AT = {
  /** The first letter of /tsukusu is typed, and one more in each frame. */
  type: 1,
  /** /lina, $ and the cursor. */
  given: 11,
  dollar: 15,
  cursor: 18,
  /** Enter is pressed, and the name shatters. */
  enter: 25,
  burst: 26,
  /** The flight towards the face mark, and into its mouth. */
  flight: 28,
  gulp: 57,
  /** Darkness. */
  hush: 70,
  /** The mark falls and lands. */
  fall: 77,
  hit: 81,
  /** The rows of the card. */
  rows: 88,
  /** The draw, its result, and the way of the result to its place on the card. */
  drum: 126,
  result: 141,
  shrink: 167,
  /** Mia speaks. */
  say: 173,
  end: 204,
} as const;

/** Frames that the terminal stays reversed for at the landing and at the result. */
export const REVERSED_FRAMES = 2;

/** Frames from one row of the card to the next, and until a row stands in its place. */
const ROW_EVERY = 2.4;
const ROW_SLIDE = 2;

/** Returns how many frames ago a row of the card came in. It is negative before that. */
export function rowAge(frame: number, row: number): number {
  return frame - AT.rows - row * ROW_EVERY;
}

/** Returns the frame at which a row of the card stands in its place. */
export function rowLanding(row: number): number {
  return AT.rows + row * ROW_EVERY + ROW_SLIDE;
}

/**
 * The frames that are sent, and for how many ticks (`TICK_MS`) each stays. There can be about 50 of
 * them, because the CPU time of the Worker follows their number (`play.ts`).
 */
export const CUT: readonly (readonly [frame: number, ticks: number])[] = [
  // The name
  [2, 2],
  [4, 2],
  [6, 2],
  [9, 3],
  [11, 1],
  [12, 4],
  [18, 7],
  [21, 3],
  [25, 2],
  // The flight and the mouth
  [29, 2],
  [33, 2],
  [37, 2],
  [41, 2],
  [45, 2],
  [49, 2],
  [52, 2],
  [55, 2],
  [58, 2],
  [62, 2],
  [66, 2],
  // Darkness, then the landing
  [70, 6],
  [79, 1],
  [81, 2],
  [83, 2],
  [86, 2],
  // The rows of the card
  [92, 2],
  [98, 2],
  [104, 2],
  [110, 2],
  [117, 2],
  [124, 3],
  // The draw
  [128, 2],
  [130, 3],
  [133, 2],
  [135, 3],
  [139, 3],
  // The result
  [141, 2],
  [143, 2],
  [147, 3],
  [151, 3],
  [156, 4],
  [162, 4],
  // The complete card
  [168, 2],
  [171, 2],
  [177, 3],
  [183, 3],
  [189, 3],
  [195, 3],
  [204, 1],
];
