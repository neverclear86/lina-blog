/**
 * The characters for a font that `astro.config.mjs` downloads with only some of its glyphs. Google
 * Fonts gives such a font as one small file, where the whole Zen Kaku Gothic New comes in 120
 * chunks.
 *
 * Google Fonts ignores the characters and answers with all the chunks when it is asked for more
 * than about a thousand of them. Pages still look the same then, but their styles are larger.
 *
 * This module is read in Node by `astro.config.mjs`.
 */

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

/**
 * Returns the characters of `texts` together with all the kana and the printable characters of
 * ASCII, each once and in the order of their code points.
 */
export function glyphsOf(texts: readonly string[]): string[] {
  return [...new Set([...texts, KANA, ASCII].join(""))]
    .filter((character) => character > "\u001f" && character !== "\u200b")
    .sort((a, b) => (a.codePointAt(0) ?? 0) - (b.codePointAt(0) ?? 0));
}
