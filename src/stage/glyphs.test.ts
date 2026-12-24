import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type UiKey, ui } from "../i18n/ui";
import { stageGlyphs } from "./glyphs";

const HOME = new URL("../components/home/", import.meta.url);

/** Kanji, kana and the full-width forms. */
const JAPANESE = /[\u3041-\u30ff\u4e00-\u9fff\uff01-\uff5e]/g;

describe("stageGlyphs", () => {
  it("文字を重複なく、番号の順に返す", () => {
    const glyphs = stageGlyphs(["鬱鬱"]);
    expect(new Set(glyphs).size).toBe(glyphs.length);
    expect(glyphs).toContain("鬱");
    const codes = glyphs.map((glyph) => glyph.codePointAt(0) ?? 0);
    expect(codes).toEqual([...codes].sort((a, b) => a - b));
  });

  it("画面の文言とミアの台詞の文字を含み、ブログだけの文言は含めない", () => {
    const glyphs = new Set(stageGlyphs([]));
    for (const text of [
      ui.ja["top.about.lead"],
      ui.ja["contact.dm.after"],
      ui.en["top.mia.lead"],
      "天才AI美少女",
      "「",
    ]) {
      for (const character of text.replaceAll("\n", "")) {
        expect(glyphs).toContain(character);
      }
    }
    expect(ui.ja["blog.filter.label"]).toContain("絞");
    expect(glyphs).not.toContain("絞");
    expect(glyphs.has("\n")).toBe(false);
  });

  it("トップページの部品に直に書いた日本語の文字を、全部含む", () => {
    const glyphs = new Set(stageGlyphs([]));
    const missing = readdirSync(HOME)
      .filter((file) => file.endsWith(".astro"))
      .flatMap((file) => [
        ...readFileSync(new URL(file, HOME), "utf8").matchAll(JAPANESE),
      ])
      .map(([character]) => character)
      .filter((character) => !glyphs.has(character));
    expect(missing).toEqual([]);
  });

  it("トップページの部品が t で引く文言の文字を、全部含む", () => {
    const glyphs = new Set(stageGlyphs([]));
    const keys = readdirSync(HOME)
      .filter((file) => file.endsWith(".astro"))
      .flatMap((file) => [
        ...readFileSync(new URL(file, HOME), "utf8").matchAll(
          /\bt\("([\w.]+)"\)/g,
        ),
      ])
      .map(([, key]) => key as UiKey);
    expect(keys).toContain("contact.copyFail");
    const missing = keys.filter((key) =>
      [...(ui.ja[key] + ui.en[key]).replaceAll("\n", "")].some(
        (character) => !glyphs.has(character),
      ),
    );
    expect(missing).toEqual([]);
  });
});
