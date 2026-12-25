import { describe, expect, it } from "vitest";
import { glyphsOf } from "./glyphs";

describe("glyphsOf", () => {
  it("渡した文の文字を 1 つずつ、コードポイントの順に返す", () => {
    const glyphs = glyphsOf(["題名の題", "漢字"]);
    for (const character of "題名漢字") {
      expect(glyphs.filter((glyph) => glyph === character)).toHaveLength(1);
    }
    const points = glyphs.map((glyph) => glyph.codePointAt(0) ?? 0);
    expect(points).toEqual([...new Set(points)].sort((a, b) => a - b));
  });

  it("文が無くても、ひらがなとカタカナのすべて、約物、印字できる ASCII を含む", () => {
    const glyphs = glyphsOf([]);
    for (const character of "ぁあんゔゖァアンヴヺー、。「」！？ Az09~") {
      expect(glyphs, character).toContain(character);
    }
    const kana = glyphs.filter((glyph) => /[ぁ-ゖァ-ヺ]/.test(glyph));
    expect(kana).toHaveLength(86 + 90);
    expect(glyphs.filter((glyph) => /[ -~]/.test(glyph))).toHaveLength(95);
  });

  it("改行などの制御文字とゼロ幅スペースは含めない", () => {
    const glyphs = glyphsOf(["一\n二\t三\r\u200b四"]);
    expect(glyphs).toEqual(glyphsOf(["一二三四"]));
    expect(glyphs[0]).toBe(" ");
  });

  it("サロゲートペアの文字を 2 つに割らない", () => {
    expect(glyphsOf(["𠮷"]).at(-1)).toBe("𠮷");
  });

  it("文が無いときの数は、Google Fonts が文字の指定を無視し始める約 1000 を大きく下回る", () => {
    expect(glyphsOf([]).length).toBeLessThan(400);
  });
});
