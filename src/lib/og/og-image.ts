/**
 * Draws OGP images, in Node.
 *
 * Satori lays out an element tree and turns it into an SVG whose text is outlines, so no font
 * has to be installed to rasterize it, and sharp rasterizes the SVG into a PNG. This module
 * imports sharp, which cannot be loaded in workerd, so import it only from code that runs in
 * Node, such as the build, and never from anything in `src/pages/`, which is prerendered in
 * workerd.
 *
 * An image looks like the head of the page of a post (`src/components/site/PageHead.astro` and
 * `src/components/article/ArticleHead.astro`): contour lines that fade out toward the left, the
 * orange slanted band with its hatch strip, the category on a slanted chip and the title in Zen Kaku
 * Gothic New. The image of a sponsored post also has a "PR" chip and, under the title, a row with
 * the label and the name of the sponsor. The logo is `src/assets/name-logo/t3_full_for-dark.svg`,
 * the brand kit's file as it is.
 */

import { readFileSync } from "node:fs";
import { loadDefaultJapaneseParser } from "budoux";
import satori from "satori";
import sharp from "sharp";
import type { Locale } from "../../i18n/locales";
import { translate } from "../../i18n/ui";
import type { OgFont } from "./og-font";

/** The element tree that Satori draws: `{ type, props }` objects, as in `React.createElement`. */
export type OgElement = Parameters<typeof satori>[0];

const OG_IMAGE_WIDTH = 1200;
const OG_IMAGE_HEIGHT = 630;

/**
 * Colors of the images: `--bg`, `--text`, `--muted`, `--keyword` and `--ink` of
 * `src/styles/tokens.css`. Satori cannot read CSS variables, so `og-image.test.ts` checks the values
 * against that file.
 */
export const OG_COLORS = {
  bg: "#0f1012",
  text: "#eceae5",
  muted: "#b9b8b4",
  keyword: "#e8731a",
  ink: "#17181b",
} as const;

/** What an image says. */
export interface OgImageInput {
  /** The title of the page. A long one is smaller, and is cut after its last line with an ellipsis. */
  title: string;
  /**
   * The language of the page. It sets the locale of the title and the label of the sponsor.
   */
  lang: Locale;
  /** The category of a post, shown as a chip. Without it, the image has no chip. */
  category?: string;
  /**
   * The name of the sponsor of a post. A sponsored post gets a "PR" chip and, under the title,
   * a row with the label and this name, which is cut after one line with an ellipsis. Without
   * it, or when it is empty, the image has neither.
   */
  sponsor?: string;
}

/** An SVG of `src/assets/` as a data URI, which Satori draws as an image. */
const svgUri = (path: string): string => {
  const svg = readFileSync(new URL(`../../assets/${path}`, import.meta.url));
  return `data:image/svg+xml;base64,${svg.toString("base64")}`;
};

const LOGO_URI = svgUri("name-logo/t3_full_for-dark.svg");
const CONTOURS_URI = svgUri("topo.svg");

/** The width of the title box in pixels. The title ends left of the band and its hatch strip. */
const TITLE_WIDTH = 760;

/**
 * The size of a title that is at most `length` full-width characters long, and the most lines it
 * has. Satori cuts a longer title and ends its last line with "…".
 */
const TITLE_SIZES = [
  { length: 18, fontSize: 84, lines: 3 },
  { length: 30, fontSize: 64, lines: 4 },
  { length: Number.POSITIVE_INFINITY, fontSize: 52, lines: 4 },
];

/** The locale that Satori breaks and shapes the title in, for each language of the site. */
const LOCALE_TAGS: Record<Locale, string> = { ja: "ja-JP", en: "en-US" };

const japanese = loadDefaultJapaneseParser();
const graphemes = new Intl.Segmenter("ja", { granularity: "grapheme" });

/** Forbids a break inside a phrase, except at a space, with word joiners. */
function join(phrase: string): string {
  let text = "";
  let before = " ";
  for (const { segment } of graphemes.segment(phrase)) {
    const canBreak = before !== " " && segment !== " ";
    text += canBreak && !/^[ -~]{2}$/.test(before + segment) ? "\u2060" : "";
    text += segment;
    before = segment;
  }
  return text;
}

/**
 * Lets a Japanese title break only between phrases, as `word-break: auto-phrase` does on the page:
 * Chromium finds the phrases with the same model.
 *
 * A phrase that may be wider than a line stays as it is. Satori has to break it somewhere, and it
 * lets a word with word joiners run out of the box instead.
 */
const keepPhrases = (title: string, fontSize: number): string =>
  japanese
    .parse(title)
    .map((phrase) =>
      phrase.length * fontSize <= TITLE_WIDTH ? join(phrase) : phrase,
    )
    .join("");

/** The length of a title in full-width characters. Two characters of ASCII count as one. */
const lengthOf = (title: string): number =>
  [...title].reduce((sum, char) => sum + (/[ -~]/.test(char) ? 0.5 : 1), 0);

type Style = Record<string, string | number>;

const box = (
  style: Style,
  children?: OgElement | OgElement[] | string,
  props: Record<string, string> = {},
): OgElement => ({ type: "div", props: { style, children, ...props } });

/** A stripe of the band, slanted by 22 degrees and reaching beyond the top and bottom edges. */
const stripe = (right: number, width: number, paint: Style): OgElement =>
  box({
    position: "absolute",
    top: -200,
    right,
    width,
    height: 1000,
    transform: "rotate(22deg)",
    ...paint,
  });

/**
 * Draws an element tree into a 1200x630 PNG.
 *
 * @param element The root of the tree. Satori lays it out with flexbox, so every element that has
 *   more than one child needs `display: flex`.
 * @param fonts The fonts the tree names in `fontFamily`, such as the result of `loadOgFonts`.
 * @returns The bytes of a PNG that is 1200 pixels wide and 630 pixels high.
 * @throws Error from Satori, such as `No fonts are loaded.` when `fonts` is empty.
 */
export async function renderOgPng(
  element: OgElement,
  fonts: readonly OgFont[],
): Promise<Buffer> {
  const svg = await satori(element, {
    width: OG_IMAGE_WIDTH,
    height: OG_IMAGE_HEIGHT,
    fonts: [...fonts],
  });
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/**
 * Builds the element tree of an OGP image: a 1200x630 page that Satori can draw.
 *
 * @param input The title, language, category and sponsor of the page.
 * @returns The element tree, to pass to {@link renderOgPng} with the fonts of `loadOgFonts`.
 */
export function ogImageElement(input: OgImageInput): OgElement {
  const { lang, category, sponsor } = input;
  const { keyword } = OG_COLORS;
  // The font has no emoji, which would leave a gap.
  const title = input.title.replace(/\s*\p{RGI_Emoji}/gv, "").trimStart();
  const chip = (text: string) =>
    box(
      {
        display: "block",
        maxWidth: 400,
        padding: "7px 26px 7px 16px",
        marginRight: 12,
        overflow: "hidden",
        whiteSpace: "nowrap",
        backgroundColor: OG_COLORS.text,
        clipPath: "polygon(0 0, 100% 0, calc(100% - 11px) 100%, 0 100%)",
        color: OG_COLORS.ink,
        fontSize: 26,
        fontWeight: 900,
        lineHeight: 1.4,
      },
      text,
    );
  const chips = [
    ...(category ? [chip(category)] : []),
    ...(sponsor ? [chip("PR")] : []),
  ];
  const { fontSize, lines } =
    TITLE_SIZES.find(({ length }) => lengthOf(title) <= length) ??
    TITLE_SIZES[TITLE_SIZES.length - 1];
  const titleBox = box(
    {
      display: "block",
      width: TITLE_WIDTH,
      fontSize,
      fontWeight: 900,
      lineHeight: 1.3,
      letterSpacing: "-0.02em",
      lineClamp: lines,
      textWrap: "balance",
      wordBreak: "break-word",
    },
    lang === "ja" ? keepPhrases(title, fontSize) : title,
    { lang: LOCALE_TAGS[lang] },
  );
  const sponsorRow = box(
    { display: "flex", alignItems: "center", fontSize: 26 },
    [
      box(
        {
          display: "flex",
          flexShrink: 0,
          marginRight: 16,
          color: OG_COLORS.muted,
        },
        translate(lang, "og.sponsor.label"),
      ),
      box(
        {
          display: "block",
          minWidth: 0,
          fontWeight: 900,
          lineClamp: 1,
          wordBreak: "break-word",
        },
        sponsor,
      ),
    ],
  );
  return box(
    {
      display: "flex",
      position: "relative",
      width: OG_IMAGE_WIDTH,
      height: OG_IMAGE_HEIGHT,
      overflow: "hidden",
      backgroundColor: OG_COLORS.bg,
      fontFamily: "Zen Kaku Gothic New",
      color: OG_COLORS.text,
    },
    [
      box({
        position: "absolute",
        inset: 0,
        backgroundImage: `url(${CONTOURS_URI})`,
        // As high as the image, and at its right end.
        backgroundSize: "1680px 630px",
        backgroundPosition: "-480px 0",
        backgroundRepeat: "no-repeat",
        maskImage:
          "linear-gradient(90deg, rgba(0, 0, 0, 0.22) 0%, rgba(0, 0, 0, 0.4) 40%, black 68%)",
      }),
      stripe(190, 28, {
        backgroundImage: `repeating-linear-gradient(to bottom, ${keyword} 0px, ${keyword} 5px, transparent 5px, transparent 15px)`,
        opacity: 0.7,
      }),
      stripe(40, 120, { backgroundColor: keyword }),
      box(
        {
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          boxSizing: "border-box",
          width: TITLE_WIDTH + 128,
          height: "100%",
          padding: "56px 64px 60px",
        },
        [
          { type: "img", props: { src: LOGO_URI, width: 420, height: 52 } },
          box({ display: "flex", flexDirection: "column", gap: 24 }, [
            ...(chips.length > 0 ? [box({ display: "flex" }, chips)] : []),
            titleBox,
            ...(sponsor ? [sponsorRow] : []),
          ]),
        ],
      ),
    ],
  );
}

/**
 * Draws an OGP image: the 1200x630 PNG of {@link ogImageElement}.
 *
 * @param input The title, language, category and sponsor of the page.
 * @param fonts The fonts of `loadOgFonts`, which the tree names in `fontFamily`.
 * @returns The bytes of the PNG.
 * @throws Error from {@link renderOgPng}.
 */
export function renderOgImage(
  input: OgImageInput,
  fonts: readonly OgFont[],
): Promise<Buffer> {
  return renderOgPng(ogImageElement(input), fonts);
}
