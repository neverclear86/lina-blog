/**
 * The characters that the top page can show, for the font that `astro.config.mjs` downloads with
 * only them (`--font-stage`). A character that is missing here is drawn with another font of the
 * reader's system, so everything with Japanese text that the page shows is listed. `glyphs.test.ts`
 * checks the texts written in the components.
 *
 * This module is read in Node by `astro.config.mjs`, so it and what it imports must not touch
 * `document`.
 */
import { type UiKey, ui } from "../i18n/ui.ts";
import { ZENN_ARTICLES } from "../lib/blog/zenn-articles.ts";
import { PROFILE_LINKS } from "../lib/profile-links.ts";
import { FIRST_VIDEO, MORE_VIDEOS } from "../lib/youtube/featured-videos.ts";
import { en } from "./lines-en.ts";
import { ja } from "./lines-ja.ts";
import type { Script } from "./lines-types.ts";

/** The keys of `src/i18n/ui.ts` whose texts the top page shows. */
const SHOWN =
  /^(?:stage|top|hero|nav|latest|footer)\.|^blog\.(?:author|tag\.)|^contact\.(?:title|lead|open|dm\.)/;

/** Texts written in the components of the top page, and the characters of any date or number. */
const WRITTEN = "つくす りな みあ 日本語 © · × – ° … ↗ → ★ ￥";

/** Japanese punctuation, hiragana and katakana, all of them, because the wording changes more often than the kanji. */
const KANA = [
  "、。・ー「」『』【】（）！？：；％＆／〜―",
  ...Array.from({ length: 0x3097 - 0x3041 }, (_, i) =>
    String.fromCodePoint(0x3041 + i),
  ),
  ...Array.from({ length: 0x30fb - 0x30a1 }, (_, i) =>
    String.fromCodePoint(0x30a1 + i),
  ),
].join("");

/** The printable characters of ASCII. */
const ASCII = Array.from({ length: 95 }, (_, i) =>
  String.fromCodePoint(32 + i),
).join("");

/** Returns every text of a script: `JSON.stringify` writes all but the functions, which are called here. */
function scriptText(script: Script): string {
  const { lina, mia } = script.names;
  return (
    JSON.stringify(script) +
    script.quote(lina, "") +
    script.poke(mia)
  ).replaceAll("\\n", "");
}

/**
 * Returns the characters of the texts of the page and of `texts`, each once and in the order of
 * their code points.
 *
 * @param texts Texts that are not in the source of the page: the titles and descriptions of the
 * posts and of videos.
 */
export function stageGlyphs(texts: readonly string[]): string[] {
  const shown = Object.values(ui).flatMap((dictionary) =>
    (Object.keys(dictionary) as UiKey[])
      .filter((key) => SHOWN.test(key))
      .map((key) => dictionary[key]),
  );
  const all = [
    ...shown,
    ...[ja, en].map(scriptText),
    ...ZENN_ARTICLES.map((article) => article.title),
    ...[FIRST_VIDEO, ...MORE_VIDEOS].map((video) => video.title),
    ...PROFILE_LINKS.flatMap(({ label, note }) => [
      ...Object.values(label),
      ...Object.values(note),
    ]),
    WRITTEN,
    KANA,
    ASCII,
    ...texts,
  ].join("");
  return [...new Set(all)]
    .filter((character) => character > "\u001f" && character !== "\u200b")
    .sort((a, b) => (a.codePointAt(0) ?? 0) - (b.codePointAt(0) ?? 0));
}
