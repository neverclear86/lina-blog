/**
 * Reads the pictures that the show is drawn from. It needs sharp, which cannot be loaded in workerd,
 * so `astro.config.mjs` calls it in Node.
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp, { type Sharp } from "sharp";
import { hasInk, type Picture, type Shape, toShape } from "./bitmap.ts";
import { type NameLogo, readNameLogo } from "./name-logo.ts";
import { createSolid, type Solid } from "./solid.ts";
import type { Tier } from "./tiers.ts";

/** The face mark of the brand kit. */
const FACE_MARK = new URL("../../assets/icon/icon-ivory.svg", import.meta.url);

/** The name logo of the brand kit in two lines: /tsukusu over /lina $_ */
const NAME_LOGO = new URL(
  "../../assets/name-logo/t3_stack_for-dark.svg",
  import.meta.url,
);

/** The outlines of the letters S, S and R, one `path` for each. */
const RESULT_LETTERS = new URL(
  "../../assets/curl-show/ssr.svg",
  import.meta.url,
);

/** Pixels per inch at which the logos are read, so that they are not enlarged from a small picture. */
const DENSITY = 200;

/** Side of the picture of the face mark in pixels, and width of the one of the name logo. */
const FACE_MARK_SIDE = 384;
const NAME_LOGO_WIDTH = 1000;

/** What the show is drawn from. */
export interface ShowArt {
  /** The face mark as a solid. */
  mark: Solid;
  name: NameLogo;
  /** The letters of each outcome. */
  results: Record<Tier, Shape>;
}

async function decode(image: Sharp): Promise<Picture> {
  const { data, info } = await image
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data };
}

async function loadMark(): Promise<Solid> {
  const picture = await decode(
    sharp(fileURLToPath(FACE_MARK), { density: DENSITY }).resize(
      FACE_MARK_SIDE,
      FACE_MARK_SIDE,
    ),
  );
  const inside = Array.from({ length: FACE_MARK_SIDE ** 2 }, (_, i) =>
    hasInk(picture, i % FACE_MARK_SIDE, Math.floor(i / FACE_MARK_SIDE)),
  );
  return createSolid(inside, FACE_MARK_SIDE);
}

async function loadName(): Promise<NameLogo> {
  return readNameLogo(
    await decode(
      sharp(fileURLToPath(NAME_LOGO), { density: DENSITY }).resize({
        width: NAME_LOGO_WIDTH,
      }),
    ),
  );
}

/** Returns the last `count` letters of S S R as one shape. */
async function loadResult(svg: string, count: number): Promise<Shape> {
  const paths = svg.match(/<path[^>]*>/g) ?? [];
  if (paths.length !== 3) {
    throw new Error(`ssr.svg has ${paths.length} letters, not 3`);
  }
  const some = svg.replace(
    /<path[\s\S]*(?=<\/svg>)/,
    paths.slice(-count).join(""),
  );
  return toShape(await decode(sharp(Buffer.from(some))));
}

/** Reads everything that `renderShow` and `renderCard` draw from. */
export async function loadShowArt(): Promise<ShowArt> {
  const svg = await readFile(RESULT_LETTERS, "utf8");
  const [mark, name, r, sr, ssr] = await Promise.all([
    loadMark(),
    loadName(),
    loadResult(svg, 1),
    loadResult(svg, 2),
    loadResult(svg, 3),
  ]);
  return { mark, name, results: { r, sr, ssr } };
}
