import { readFileSync } from "node:fs";
import opentype from "opentype.js";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { LOCALES } from "../../i18n/locales";
import { translate } from "../../i18n/ui";
import { OG_FONT_FACES, type OgFont } from "./og-font";
import {
  OG_COLORS,
  type OgElement,
  type OgImageInput,
  ogImageElement,
  renderOgImage,
  renderOgPng,
} from "./og-image";

/**
 * Builds a font in which every character of `chars` is a solid square, so that text leaves
 * visible ink in a test without downloading a font. The characters of `lowChars` are squares
 * that are only 200 units high, so that they can be told apart from the others.
 */
function squareFont(chars: string, lowChars = ""): OgFont {
  const squareOf = (height: number) => {
    const square = new opentype.Path();
    square.moveTo(100, 0);
    square.lineTo(100, height);
    square.lineTo(700, height);
    square.lineTo(700, 0);
    square.close();
    return square;
  };
  const square = squareOf(700);
  const low = squareOf(200);
  const glyphs = [
    new opentype.Glyph({
      name: ".notdef",
      unicode: 0,
      advanceWidth: 800,
      path: new opentype.Path(),
    }),
    ...[...new Set(chars)].map(
      (char) =>
        new opentype.Glyph({
          name: `u${char.codePointAt(0)}`,
          unicode: char.codePointAt(0),
          advanceWidth: 800,
          path: square,
        }),
    ),
    ...[...new Set(lowChars)].map(
      (char) =>
        new opentype.Glyph({
          name: `u${char.codePointAt(0)}`,
          unicode: char.codePointAt(0),
          advanceWidth: 800,
          path: low,
        }),
    ),
  ];
  const font = new opentype.Font({
    familyName: "Square",
    styleName: "Regular",
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs,
  });
  return {
    name: "Square",
    weight: 400,
    style: "normal",
    data: font.toArrayBuffer(),
  };
}

/** A white page that has black text in the font of {@link squareFont}. */
const page = (text: string): OgElement => ({
  type: "div",
  props: {
    style: {
      display: "flex",
      width: "100%",
      height: "100%",
      background: "#ffffff",
      color: "#000000",
      fontFamily: "Square",
      fontSize: 100,
    },
    children: text,
  },
});

describe("renderOgPng", () => {
  it("1200x630 の PNG を返す", async () => {
    const png = await renderOgPng(page("題"), [squareFont("題")]);
    const meta = await sharp(png).metadata();
    expect(meta.format).toBe("png");
    expect([meta.width, meta.height]).toEqual([1200, 630]);
    expect([meta.isPalette, meta.hasAlpha]).toEqual([false, true]);
  });

  it("要素木の背景と文字を、渡したフォントで描く", async () => {
    const png = await renderOgPng(page("題"), [squareFont("題")]);
    const { data, info } = await sharp(png)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const red = (x: number, y: number) =>
      data[(y * info.width + x) * info.channels];
    // The background is white at the bottom right corner; the square of the character is black
    // near the top left corner, where the text starts.
    expect(red(info.width - 1, info.height - 1)).toBe(255);
    expect(red(50, 50)).toBe(0);
  });
});

/** The value of each custom property in the first rule of `css` whose selector is `selector`. */
function tokens(css: string, selector: string): Record<string, string> {
  const rule = css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("}")
    .find((chunk) => chunk.split("{")[0].trim() === selector);
  if (rule === undefined)
    throw new Error(`tokens.css has no rule for ${selector}`);
  return Object.fromEntries(
    [...rule.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [
      m[1],
      m[2].trim(),
    ]),
  );
}

/** Fonts that draw the characters of `chars` as squares under the families of the site. */
const squareFonts = (chars: string): OgFont[] =>
  OG_FONT_FACES.map((face) => ({
    ...squareFont(chars, "…"),
    name: face.family,
    weight: face.weight,
  }));

/** The red channel of every pixel of a PNG, as `red(x, y)`. */
async function redOf(png: Buffer) {
  const { data, info } = await sharp(png)
    .raw()
    .toBuffer({ resolveWithObject: true });
  return (x: number, y: number) => data[(y * info.width + x) * info.channels];
}

/** The color of every pixel of a PNG, as `rgb(x, y)` in `[red, green, blue]`. */
async function rgbOf(png: Buffer) {
  const { data, info } = await sharp(png)
    .raw()
    .toBuffer({ resolveWithObject: true });
  return (x: number, y: number) => {
    const at = (y * info.width + x) * info.channels;
    return [...data.subarray(at, at + 3)];
  };
}

const IS_INK = 128;

describe("OG_COLORS", () => {
  it("色は tokens.css のブランドの色と一致する", () => {
    const css = readFileSync(
      new URL("../../styles/tokens.css", import.meta.url),
      "utf8",
    );
    const brand = tokens(css, ":root");
    const resolve = (name: string): string =>
      brand[name].replace(/^var\((.+)\)$/, (_, inner) => resolve(inner));
    expect(OG_COLORS).toEqual({
      bg: resolve("--bg"),
      text: resolve("--text"),
      muted: resolve("--muted"),
      keyword: brand["--keyword"],
      ink: brand["--ink"],
    });
  });
});

describe("ogImageElement", () => {
  const input: OgImageInput = { title: "題", lang: "ja", category: "制作記" };

  it("言語のロケールを持つ", () => {
    expect(JSON.stringify(ogImageElement(input))).toContain('"lang":"ja-JP"');
    const en = JSON.stringify(ogImageElement({ ...input, lang: "en" }));
    expect(en).toContain('"lang":"en-US"');
  });

  it("カテゴリが無いときはチップを置かない", () => {
    const chip = JSON.stringify(ogImageElement(input));
    const top = JSON.stringify(ogImageElement({ title: "題", lang: "ja" }));
    expect(chip).toContain("制作記");
    expect(top).not.toContain("制作記");
  });
});

describe("ogImageElement の sponsor", () => {
  const input: OgImageInput = { title: "題", lang: "ja", sponsor: "ACME" };

  it("sponsor があるときは PR のチップとラベルとスポンサー名を持つ", () => {
    const ja = JSON.stringify(ogImageElement(input));
    expect(ja).toContain('"children":"PR"');
    expect(ja).toContain(translate("ja", "og.sponsor.label"));
    expect(ja).toContain("ACME");
    const en = JSON.stringify(ogImageElement({ ...input, lang: "en" }));
    expect(en).toContain(translate("en", "og.sponsor.label"));
  });

  it.each([undefined, ""])(
    "sponsor が %j のときは PR の表記を持たない",
    (sponsor) => {
      const tree = JSON.stringify(ogImageElement({ ...input, sponsor }));
      expect(tree).not.toContain('"PR"');
      expect(tree).not.toContain(translate("ja", "og.sponsor.label"));
    },
  );
});

describe("renderOgImage", () => {
  const labels = LOCALES.map((l) => translate(l, "og.sponsor.label")).join("");
  const render = (input: OgImageInput, chars = input.title) =>
    renderOgImage(
      input,
      squareFonts(
        `${chars}${input.category ?? ""}${input.sponsor ?? ""}PR${labels}`,
      ),
    ).then(redOf);

  it("地に、左へ薄くなる等高線を引き、右に斜めのオレンジの帯とハッチを描く", async () => {
    const rgb = await renderOgImage(
      { title: "題", lang: "ja" },
      squareFonts("題"),
    ).then(rgbOf);
    expect(rgb(20, 20)).toEqual([0x0f, 0x10, 0x12]);
    /** The brightest of the lines between two columns, above the title. */
    const brightest = (from: number, to: number) => {
      let red = 0;
      for (let y = 130; y < 300; y++) {
        for (let x = from; x < to; x++) red = Math.max(red, rgb(x, y)[0]);
      }
      return red;
    };
    expect(brightest(0, 300)).toBeGreaterThan(0x0f);
    expect(brightest(650, 850)).toBeGreaterThan(brightest(0, 300) + 10);
    expect(rgb(1100, 300)).toEqual([0xe8, 0x73, 0x1a]);
    expect(rgb(950, 600)).toEqual([0xe8, 0x73, 0x1a]);
    // The hatch strip is the keyword color at 0.7 over the ground, left of the band.
    const hatched = [...Array(40 * 70).keys()].some(
      (i) =>
        rgb(940 + (i % 70), 300 + Math.floor(i / 70)).join() ===
        [0xa7, 0x56, 0x17].join(),
    );
    expect(hatched).toBe(true);
  });

  it("左上にロゴを描く", async () => {
    const red = await render({ title: "題", lang: "ja" });
    const inked = [...Array(420).keys()].some((dx) =>
      [...Array(40).keys()].some((dy) => red(64 + dx, 62 + dy) > IS_INK),
    );
    expect(inked).toBe(true);
  });

  /** The rows below the logo that have ink, as runs of `[top, bottom]`. */
  const lines = (red: (x: number, y: number) => number) => {
    const runs: [number, number][] = [];
    for (let y = 120; y < 630; y++) {
      const inked = [...Array(760).keys()].some(
        (dx) => red(64 + dx, y) > IS_INK,
      );
      if (inked && runs.at(-1)?.[1] === y - 1) runs[runs.length - 1][1] = y;
      else if (inked) runs.push([y, y]);
    }
    return runs;
  };
  /** Whether any pixel right of the title box, up to the hatch strip, has ink. */
  const overflows = (red: (x: number, y: number) => number) =>
    [...Array(35).keys()].some((dx) =>
      [...Array(570).keys()].some((y) => red(830 + dx, y) > IS_INK),
    );

  it("カテゴリのチップは、題の上の、両端が同じだけ斜めの ivory の箱になる", async () => {
    const input: OgImageInput = { title: "題", lang: "ja" };
    const red = await render({ ...input, category: "制作記" });
    const [chip, title] = lines(red);
    expect(lines(red)).toHaveLength(2);
    expect(lines(await render(input))).toHaveLength(1);
    expect(title[0] - chip[1]).toBeGreaterThan(20);
    /** Where the box starts and ends in a row. */
    const ends = (y: number) => {
      const isBox = (dx: number) => red(64 + dx, y) === 0xec;
      const row = [...Array(400).keys()];
      return [row.findIndex(isBox), row.findLastIndex(isBox)];
    };
    const top = ends(chip[0] + 2);
    const bottom = ends(chip[1] - 2);
    expect(top[0] - bottom[0]).toBeGreaterThan(6);
    expect(Math.abs(top[1] - bottom[1] - (top[0] - bottom[0]))).toBeLessThan(2);
  });

  it("長い題ほど小さくし、いちばん下の行の位置を保つ", async () => {
    const heights: number[] = [];
    for (const length of [8, 25, 40]) {
      const runs = lines(
        await render({ title: "あ".repeat(length), lang: "ja" }),
      );
      const [top, bottom] = runs.at(-1) ?? [0, 0];
      heights.push(bottom - top);
      expect(bottom).toBeGreaterThan(530);
      expect(bottom).toBeLessThan(570);
    }
    expect(heights).toEqual([...heights].sort((a, b) => b - a));
    expect(new Set(heights).size).toBe(3);
  });

  it("日本語の題は、文節の間だけで折れる", () => {
    const tree = JSON.stringify(
      ogImageElement({ title: "舞台に作り替えた 3D の話", lang: "ja" }),
    );
    // A word joiner forbids a break; there is none where a phrase ends, nor at a space.
    const joined = (phrase: string) => [...phrase].join("\u2060");
    expect(tree).toContain(
      `${joined("舞台に")}${joined("作り替えた")} 3D ${joined("の")}${joined("話")}`,
    );
  });

  it("書体に無い絵文字は、空きを残さずに抜く", () => {
    const tree = ogImageElement({ title: "🐈 Cats 👩‍💻 and 3", lang: "en" });
    expect(JSON.stringify(tree)).toContain('"children":"Cats and 3"');
  });

  it("濁点を組み合わせた文字の途中には、折り返しを止める文字を入れない", () => {
    const tree = ogImageElement({ title: "か\u3099く", lang: "ja" });
    expect(JSON.stringify(tree)).toContain("か\u3099\u2060く");
  });

  it.each([
    ["長い日本語の題", "あ".repeat(100), "ja"],
    [
      "一行より長い文節のある題",
      `${"ア".repeat(17)}が${"漢".repeat(20)}を`,
      "ja",
    ],
    ["区切りの無い長い英字の題", "A".repeat(120), "en"],
    ["空白で区切った長い英語の題", "Aaaa ".repeat(40), "en"],
  ] as const)(
    "%s は 4 行までに収まり、枠からはみ出さない",
    async (_, title, lang) => {
      const red = await render({ title, lang });
      expect(lines(red).length).toBeLessThanOrEqual(4);
      expect(overflows(red)).toBe(false);
    },
  );

  it("長いカテゴリは 400px の幅で切り、枠からはみ出さない", async () => {
    const red = await render({
      title: "題",
      lang: "ja",
      category: "あ".repeat(80),
    });
    expect(overflows(red)).toBe(false);
  });

  it("4 行を超える題は 4 行目の末尾を省略記号にし、収まる題は省略しない", async () => {
    const lastGlyphIsLow = async (title: string) => {
      const red = await renderOgImage(
        { title, lang: "ja" },
        squareFonts(`${title}`),
      ).then(redOf);
      const [top, bottom] = lines(red).at(-1) ?? [0, 0];
      const right = (y: number) =>
        [...Array(760).keys()]
          .filter((dx) => red(64 + dx, y) > IS_INK)
          .at(-1) ?? 0;
      // The outermost rows are blended with the ground.
      return right(bottom - 1) > right(top + 1);
    };
    expect(await lastGlyphIsLow("あ".repeat(100))).toBe(true);
    expect(await lastGlyphIsLow("あ".repeat(30))).toBe(false);
  });

  /** How many chips stand above the title, as the runs of ivory in the first row of them. */
  const chipCount = async (input: OgImageInput) => {
    const red = await render(input);
    const row = lines(red)[0][0] + 2;
    const ivory = [...Array(400).keys()].map(
      (dx) => red(64 + dx, row) === 0xec,
    );
    return ivory.filter((on, dx) => on && !ivory[dx - 1]).length;
  };

  it("sponsor があるときだけ、カテゴリのチップの隣に PR のチップを描く", async () => {
    const input: OgImageInput = { title: "題", lang: "ja", category: "制作記" };
    expect(await chipCount(input)).toBe(1);
    expect(await chipCount({ ...input, sponsor: "ACME" })).toBe(2);
  });

  it("sponsor があるときだけ、題の下にラベルとスポンサー名の 1 行を描く", async () => {
    const input: OgImageInput = { title: "題", lang: "ja" };
    const withSponsor = await render({ ...input, sponsor: "ACME" });
    const without = await render(input);
    // The row of the "PR" chip comes with it.
    expect([lines(withSponsor).length, lines(without).length]).toEqual([3, 1]);
  });

  it("4 行の題と長いスポンサー名でも、ロゴに重ならずに収まる", async () => {
    const red = await render({
      title: "あ".repeat(100),
      lang: "ja",
      sponsor: "あ".repeat(80),
    });
    expect(lines(red)).toHaveLength(6);
    expect(lines(red)[0][0]).toBeGreaterThan(130);
    expect(overflows(red)).toBe(false);
  });

  it("長いスポンサー名は 1 行目の末尾を省略記号にし、短い名前は省略しない", async () => {
    const endsLow = async (sponsor: string) => {
      const red = await render({ title: "題", lang: "ja", sponsor });
      const [top, bottom] = lines(red).at(-1) ?? [0, 0];
      const right = (y: number) =>
        [...Array(760).keys()]
          .filter((dx) => red(64 + dx, y) > IS_INK)
          .at(-1) ?? 0;
      // The outermost rows are blended with the ground.
      return right(bottom - 1) > right(top + 1);
    };
    expect(await endsLow("あ".repeat(80))).toBe(true);
    expect(await endsLow("A".repeat(120))).toBe(true);
    expect(await endsLow("あ".repeat(5))).toBe(false);
  });
});
