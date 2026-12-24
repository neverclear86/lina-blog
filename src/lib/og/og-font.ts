/**
 * Reads the fonts for the text on OGP images, in Node.
 *
 * The files that the Fonts API (`fonts` in `astro.config.mjs`) downloads are WOFF2 and split
 * into numbered unicode-range chunks, which image renderers such as Satori cannot read, so this
 * module downloads one TrueType file per weight (`loadTrueType`).
 */
import { loadTrueType } from "../google-font.ts";

/** A weight that Satori accepts for a font. */
export type OgFontWeight = 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;

/** A family and weight of the fonts that OGP images are drawn with. */
export interface OgFontFace {
  family: string;
  weight: OgFontWeight;
}

/**
 * Fonts of OGP images: the headings of the site (Zen Kaku Gothic New 900, which also has the
 * Latin glyphs) and the labels (JetBrains Mono 400 and 700). Each is a family and weight that
 * `fonts` in `astro.config.mjs` loads for the site.
 */
export const OG_FONT_FACES: readonly OgFontFace[] = [
  { family: "Zen Kaku Gothic New", weight: 900 },
  { family: "JetBrains Mono", weight: 400 },
  { family: "JetBrains Mono", weight: 700 },
];

/** A font file with the family and weight that a renderer registers it under. */
export interface OgFont {
  name: string;
  weight: OgFontWeight;
  style: "normal";
  data: ArrayBuffer;
}

async function loadFace(
  face: OgFontFace,
  fetchImpl: typeof fetch,
): Promise<OgFont> {
  return {
    name: face.family,
    weight: face.weight,
    style: "normal",
    data: await loadTrueType(face, fetchImpl),
  };
}

/**
 * Downloads every font of {@link OG_FONT_FACES} from Google Fonts as one TrueType file each.
 * Every call downloads them again.
 *
 * @param fetchImpl The `fetch` to use; tests pass a stub.
 * @returns The fonts in the order of {@link OG_FONT_FACES}, named and weighted as in the site.
 * @throws Error when a stylesheet or a font answers with a non-2xx status, or when a stylesheet
 *   lists no TrueType file.
 */
export function loadOgFonts(
  fetchImpl: typeof fetch = fetch,
): Promise<OgFont[]> {
  return Promise.all(OG_FONT_FACES.map((face) => loadFace(face, fetchImpl)));
}
