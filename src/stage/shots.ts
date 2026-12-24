// How the stage looks and how it is placed on the screen, for each shot.

import { type Comp, hex, type V3 } from "./gl/core";
import {
  BLUE,
  COMMENT,
  INK,
  IVORY,
  KEY,
  type Look,
  type Sign,
} from "./gl/stage";

export const ORDER = [
  "hero",
  "about",
  "blog",
  "watch",
  "mia",
  "contact",
] as const;
export type ShotId = (typeof ORDER)[number];

/**
 * Horizontal and vertical offsets from the center of the face, and a radius (each as a multiple of
 * the face radius).
 */
export type Spots = readonly (readonly [number, number, number])[];

/**
 * wide is the placement on landscape screens, tall on portrait ones. ox is the value at 16:9 (right
 * is +).
 */
export interface ShotLook {
  look: Look;
  /** tall is what to replace on portrait screens. */
  signs: (Omit<Sign, "show"> & { tall?: Partial<Omit<Sign, "show">> })[];
  wide: Comp;
  /** clear marks a shot in which the head comes right below the top bar. */ tall: Comp & {
    clear?: boolean;
  };
  /**
   * The strength of the movement (weakened only in shots, such as profiles, that fall apart when
   * swung widely).
   */
  soft?: Record<string, number>;
  /**
   * In a shot sitting while floating in the air, the range of the slow rise and fall (m).
   */
  float?: number;
  /**
   * In a shot with a hand held out towards the text, the left end of the hair and the tip of that
   * hand (measured on the picture, like the placements). The person is placed so that the hand stays
   * clear of the text, and on a portrait screen so that both ends fit into the width.
   */
  reach?: readonly [number, number];
  /**
   * The size of the head that the bubble avoids (as a multiple of the face radius). Defaults to
   * 1.2.
   */
  head?: number;
  /**
   * Where the bubble appears: horizontal and vertical offsets from the center of the face (as
   * multiples of the face radius). Without it, diagonally above the face. "l" means always to the
   * left of the face.
   */
  bubble?: readonly [number, number, "l"?];
  /** Places not to cover with a bubble (hands and the like). */ avoid?: Spots;
  /**
   * In the shot where the two are side by side, the bubble and avoid used when Mia talks.
   */
  mia?: {
    bubble: readonly [number, number, "l"?];
    avoid: Spots;
  };
  /**
   * Expressions shown just once after arriving: [who, which expression, how many seconds after
   * arriving, for how many seconds].
   */
  greet?: readonly (readonly ["lina" | "mia", string, number, number])[];
  /**
   * When coming from a distant section, where in the arriving film to start showing it (0 to 1).
   */
  enter: number;
  /**
   * The big name floated behind the person. dist is the distance from the camera (m): farther than
   * the person and nearer than the wall.
   */
  title?: {
    dist: number;
    parts: { key: Sign["key"]; color: V3; dot?: V3 }[];
  };
}

type Stops = readonly (readonly [number, number, number, number])[];
/**
 * Placements passed through in the middle of a film on portrait screens. from and to are where it
 * starts to leave and finishes arriving (0 to 1 of the film), and keys are [position in the film,
 * s, ox, oy].
 * swipe is the keys for arriving by swiping with a finger: the text is already showing below, so it
 * is fitted into the narrow space above. text is where the text is shown when coming from the menu.
 * Moves not listed here simply blend the placements of the departing and arriving sections.
 */
export const TALL: Partial<
  Record<
    string,
    { from: number; to: number; keys: Stops; swipe?: Stops; text?: number }
  >
> = {
  // So that the feet can be seen as they walk up, pull back to show the whole body, follow to the
  // side, and move in once they are side by side. Their heads stay below the buttons (96px)
  mia_contact: {
    from: 0.05,
    to: 0.88,
    keys: [
      [0.23, 0.41, 0.3, 0.44],
      [0.46, 0.41, 0.16, 0.44],
      [0.62, 0.46, 0.03, 0.4],
    ],
    swipe: [
      [0.23, 0.32, 0.22, 0.52],
      [0.55, 0.32, 0.08, 0.52],
    ],
    text: 0.6,
  },
  contact_mia: { from: 0.02, to: 0.5, keys: [[0.17, 0.44, 0.1, 0.5]] },
};

/** Slope of the slash in the logo (width / height). */
const SL = 0.206;
const BG = hex("#0F1012"),
  LIT = hex("#34363C"),
  GRAY = hex("#50525B");
/**
 * Where the bands are (center x on the wall, slope on the wall, slope on the floor, half width).
 * Used both for the bands themselves and for the lettering on them.
 */
const BAND = {
  hero: [-0.75, SL, -0.4, 0.6],
  // about, watch and mia add the tilt of the camera, so that the bands look at the same angle on
  // the screen
  about: [0.3, 0.42, -0.72, 0.5],
  // Where the whole shadow of the floating Rina falls on the orange floor
  blog: [-1.05, SL, 0.3, 0.6],
  // Made a little narrower and moved toward the person, so that it does not go behind the heading
  watch: [-0.95, 0.33, 0.5, 0.8],
  mia: [1.3, 0.4, 0.2, 0.52],
  duoLina: [0.42, SL, -0.15, 0.42],
  duoMia: [1.26, SL, -0.15, 0.42],
} as const satisfies Record<string, Look["band"]>;

const base: Look = {
  bg: BG,
  lit: LIT,
  line: IVORY,
  pool: [0, 0, 2],
  poolGain: 1,
  grid: 1,
  ring: 1,
  dial: [0, 0],
  fog: 1,
  bolts: 1,
  tubes: 1,
  lamp: [0.55, 0],
  band: BAND.hero,
  bandShow: 1,
  bandColor: KEY,
  band2: [1.5, SL, 0.2, 0.5],
  band2Show: 0,
  band2Color: BLUE,
};
const X: Sign["r"] = [1, 0, 0],
  Y: Sign["u"] = [0, 1, 0],
  WALL = -2.39;
/**
 * Filled lettering read from bottom to top along a band. at is the height of the center, side is
 * the left-right position within the band (-1 to 1).
 */
const painted = (
  key: Sign["key"],
  [x, sl, , w]: Look["band"],
  at: number,
  side: number,
  size: number,
  color = INK,
): Omit<Sign, "show"> => {
  const n = Math.hypot(sl, 1);
  return {
    key,
    o: [x + sl * at + side * w, at, WALL],
    r: [sl / n, 1 / n, 0],
    u: [-1 / n, sl / n, 0],
    size,
    color,
    alpha: 0.9,
    onBand: true,
  };
};

/**
 * Lettering on the front wall (in the shot seen over the shoulder) that is likewise read along the
 * band. The band runs across the floor and up the front wall.
 */
const paintedFront = (
  key: Sign["key"],
  [x, sl, z, w]: Look["band"],
  at: number,
  side: number,
  size: number,
  color = INK,
): Omit<Sign, "show"> => {
  const n = Math.hypot(sl, 1);
  return {
    key,
    o: [x + z * 7.6 - sl * at - side * w, at, 5.18],
    r: [-sl / n, 1 / n, 0],
    u: [1 / n, sl / n, 0],
    size,
    color,
    alpha: 0.9,
    onBand: true,
  };
};

/**
 * Lettering on the side walls, shown only while turning. Shown while stopped, it would show through
 * behind the text.
 */
const AROUND: Omit<Sign, "show">[] = [
  {
    key: "path",
    o: [-5.98, 1.1, 1.4],
    r: [0, 0, -1],
    u: Y,
    size: 0.72,
    color: GRAY,
    dot: KEY,
    alpha: 0.75,
    spin: true,
  },
  {
    key: "miapath",
    o: [5.98, 1.1, 1.4],
    r: [0, 0, 1],
    u: Y,
    size: 0.72,
    color: GRAY,
    dot: BLUE,
    alpha: 0.75,
    spin: true,
  },
];
/** Direction numbers that go with the ring of tick marks on the floor. */
const degrees = ([x, z]: Look["dial"]): Omit<Sign, "show">[] =>
  Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6,
      s = Math.sin(a),
      c = Math.cos(a);
    return {
      key: `d${i}` as Sign["key"],
      o: [x + s * 1.2, 0.002, z + c * 1.2],
      r: [c, 0, -s],
      u: [-s, 0, -c],
      size: 0.075,
      color: IVORY,
      alpha: 0.5,
    };
  });
const FRONT: Omit<Sign, "show"> = {
  key: "site",
  o: [0, 0.55, 5.19],
  r: [-1, 0, 0],
  u: Y,
  size: 1.7,
  color: GRAY,
  alpha: 0.7,
  hatch: 24,
  spin: true,
};

export const SHOTS: Record<ShotId, ShotLook> = {
  hero: {
    enter: 0.05,
    look: { ...base, lamp: [0.55, 0.6] },
    wide: { s: 1, ox: 0.745, oy: -0.06 },
    tall: { s: 0.86, ox: 0.02, oy: 0.24 },
    title: {
      dist: 2.05,
      parts: [
        { key: "sou", color: COMMENT },
        { key: "rina", color: IVORY, dot: KEY },
      ],
    },
    signs: [
      ...degrees([0, 0]),
      ...AROUND,
      FRONT,
      {
        ...painted("hello", BAND.hero, 1.36, 0.52, 0.24),
        tall: painted("hello", BAND.hero, 1.69, 0.36, 0.135),
      },
    ],
  },
  about: {
    head: 0.92,
    reach: [-1, 0.65],
    bubble: [0.98, -0.3],
    avoid: [[1.32, 1.04, 0.5]],
    enter: 0.02,
    look: { ...base, band: BAND.about, pool: [0.6, -0.8, 2.3] },
    wide: { s: 1, ox: -0.6, oy: -0.12 },
    tall: { s: 0.7, ox: 0.34, oy: 0.26 },
    signs: [
      ...degrees([0, 0]),
      ...AROUND,
      FRONT,
      {
        ...painted("path", BAND.about, 1.4, 0.6, 0.13),
        // Smaller, to fit between the buttons at the top right and her hair
        tall: painted("path", BAND.about, 1.27, 0.56, 0.085),
      },
    ],
  },
  blog: {
    float: 0.017,
    enter: 0.05,
    look: { ...base, band: BAND.blog, pool: [-0.6, -0.6, 2.4] },
    wide: { s: 1, ox: 0.62, oy: 0.035 },
    // Unless even the shadow under the feet is visible, it looks like sitting on the orange step
    // rather than floating
    tall: { s: 0.6, ox: 0.03, oy: 0.33, clear: true },
    signs: [
      ...degrees([0, 0]),
      {
        key: "blog",
        // Clear of the English heading, which is long
        o: [-2.6, 0.64, WALL],
        r: X,
        u: Y,
        size: 0.6,
        color: GRAY,
        alpha: 0.9,
        hatch: 26,
      },
      ...AROUND,
      FRONT,
      painted("dev", BAND.blog, 0.69, 0.74, 0.115),
    ],
  },
  watch: {
    // On the band, on the side the face is turned to. Put on the side of the back of the head, it
    // is far from the mouth and hard to tell whose words they are
    bubble: [1, -1.75],
    avoid: [[1.85, 0.7, 0.65]],
    enter: 0.1,
    look: {
      ...base,
      pool: [1.2, 2.4, 3.4],
      band: BAND.watch,
      fog: 0.35,
      tubes: 0,
    },
    wide: { s: 1, ox: -0.72, oy: 0 },
    tall: { s: 0.86, ox: 0, oy: 0.25 },
    soft: { yaw: 0.4, pitch: 0.6, roll: 0.7, camX: 0.7 },
    signs: [
      ...degrees([0, 0]),
      ...AROUND,
      paintedFront("youtube", BAND.watch, 2.84, 0.52, 0.5),
    ],
  },
  mia: {
    bubble: [1.2, -1.3, "l"],
    avoid: [
      [2.5, -0.9, 1],
      [2.3, 0.3, 0.7],
    ],
    enter: 0.05,
    look: {
      ...base,
      bg: hex("#0C1016"),
      lit: hex("#2A3A54"),
      pool: [0.9, -1.2, 1.9],
      dial: [1.15, -1.2],
      bolts: 0,
      band: [3.4, SL, 0.2, 0.5],
      bandShow: 0,
      band2: BAND.mia,
      band2Show: 1,
    },
    wide: { s: 1, ox: 0.74, oy: 0 },
    // Leave enough height above the head for a three-line bubble
    tall: { s: 0.8, ox: 0, oy: 0.09 },
    title: {
      dist: 2.3,
      parts: [
        { key: "sou", color: hex("#8FA3C4") },
        { key: "mia_", color: IVORY, dot: BLUE },
      ],
    },
    signs: [
      ...degrees([1.15, -1.2]),
      ...AROUND,
      FRONT,
      painted("miapath", BAND.mia, 1.45, 0.6, 0.17, IVORY),
    ],
  },
  contact: {
    bubble: [1.3, -0.4],
    avoid: [[2.1, -0.65, 0.65]],
    mia: { bubble: [1.4, -0.9], avoid: [[-2.55, -0.5, 0.8]] },
    greet: [["lina", "joy", 0.7, 1.5]],
    enter: 0.1,
    look: {
      ...base,
      pool: [0.8, -1.1, 2.1],
      dial: [0.9, -1.1],
      band: BAND.duoLina,
      band2: BAND.duoMia,
      band2Show: 1,
    },
    wide: { s: 0.95, ox: 0.5, oy: 0.03 },
    tall: { s: 0.76, ox: -0.06, oy: 0.17 },
    signs: [
      ...degrees([0.9, -1.1]),
      ...AROUND,
      FRONT,
      // So that even the "/" at the head is visible between Rina's hair and thumb
      painted("path", BAND.duoLina, 1.79, -0.45, 0.09),
      painted("miapath", BAND.duoMia, 1.24, 0.76, 0.15, IVORY),
    ],
  },
};
