/**
 * The illustration that the text art of the card for terminals (`/ansi/<lang>.txt`) is drawn from,
 * and how it is decoded. `astro.config.mjs` calls `decodeAnsiArtSource()` when it builds the
 * text art, in Node, because the endpoint is prerendered in workerd, which cannot load sharp.
 */
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { ANSI_ART_COLUMNS, type RgbaImage } from "./ansi-art.ts";

/** Illustration that the text art is drawn from: Lina standing, from the v2.1 avatars. */
export const ANSI_ART_SOURCE = new URL(
  "../../assets/main-visual.webp",
  import.meta.url,
);

/** The part of the illustration that is drawn: from the top of her hair to the end of the tie. */
const CROP = { left: 215, top: 0, width: 850, height: 1200 };

/**
 * Decodes the upper body of `ANSI_ART_SOURCE` to raw RGBA pixels, resized to `ANSI_ART_COLUMNS`
 * pixels wide with the aspect ratio kept. Two pixels make a line, so the art has 24 lines, as many as
 * a terminal of the default size shows.
 */
export async function decodeAnsiArtSource(): Promise<RgbaImage> {
  const { data, info } = await sharp(fileURLToPath(ANSI_ART_SOURCE))
    .extract(CROP)
    .resize({ width: ANSI_ART_COLUMNS })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data };
}
