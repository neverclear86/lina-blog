import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type CssRule,
  cssOfAstro,
  parseCss,
  valueIn,
} from "../test/css-source";
import { isStage } from "../test/stage";

const SRC = new URL("../", import.meta.url);

/** Returns a file under `src/` as text. */
const read = (path: string) => readFileSync(new URL(path, SRC), "utf8");

/** Returns the rules of a file under `src/`: its `<style>` elements for `.astro`, else all of it. */
const rulesOf = (path: string) =>
  parseCss(path.endsWith(".astro") ? cssOfAstro(read(path)) : read(path));

const TOKEN_RULES = rulesOf("styles/tokens.css");

/** The custom properties of `tokens.css`, as written there. */
const TOKENS: Record<string, string> = Object.fromEntries(
  TOKEN_RULES.flatMap((rule) => rule.declarations)
    .filter((d) => d.property.startsWith("--"))
    .map((d) => [d.property, d.value]),
);

/**
 * A foreground and what is behind it. A background with several layers lists them from the top one
 * down. Each is a token.
 */
type Pair = readonly [
  foreground: string,
  background: string | readonly string[],
];

/**
 * Text colors of code blocks. Each must reach 4.5:1 on every one of `CODE_BACKGROUNDS`.
 */
const CODE_FOREGROUNDS = [
  "--code-fg",
  "--code-comment",
  "--code-keyword",
  "--code-string",
  "--code-constant",
  "--code-function",
  "--code-type",
  "--code-punctuation",
] as const;

/** Fills under code block text: the block itself, and an added and a deleted line of a diff. */
const CODE_BACKGROUNDS = ["--panel", "--code-add-bg", "--code-del-bg"] as const;

/**
 * Text of the pages outside the top page, on every ground that the components and the articles put
 * it on. Every pair must reach 4.5:1.
 *
 * Not checked: the contour lines, 1px wide, that cross the text in the head of a page. The ground of
 * that text is `--bg`; `bun run a11y` measures the pixels around it.
 */
const PAGE_TEXT_PAIRS: readonly Pair[] = [
  // The page and inline code in a message box, a message box, and inline code elsewhere, where a
  // quotation is `--muted` and a hovered link is `--keyword`.
  ...["--text", "--muted", "--keyword"].flatMap((foreground): Pair[] => [
    [foreground, "--bg"],
    [foreground, "--note"],
    [foreground, "--inline-code"],
  ]),
  // A hovered item of the site header and of the tag filter.
  ["--text", ["--rail", "--bg"]],
  // The name of the file of a code block.
  ["--muted", "--panel"],
  // A tag, `PR`, the current item of the tag filter, and a hovered or open support button.
  ["--ink", "--ivory"],
  // The current item of the site header, a hovered post and tag, the skip link and the label of a
  // warning.
  ["--ink", "--keyword"],
];

/**
 * Icons, marks and focus rings of the pages outside the top page. Every pair must reach 3:1 (WCAG 2.2 SC 1.4.11).
 *
 * Not checked: the lines that only separate (`--line` and `--line-strong`), which nothing depends on,
 * the contour lines, and the scrollbar.
 */
const UI_PAIRS: readonly Pair[] = [
  // The focus ring, a checked box, and the marks of a list, an accordion, the table of contents and
  // the reading line.
  ["--keyword", "--bg"],
  ["--keyword", "--note"],
  ["--keyword", "--panel"],
  // The focus ring of the site header: an item, and the current one. The latter is also the ring of
  // a post in a list and the check mark in a checked box.
  ["--text", ["--rail", "--bg"]],
  ["--ink", "--keyword"],
  // A share button: its ground, its icon at rest and with the focus, and its focus ring. The QR code
  // of the Lightning address has the colors of its rest.
  ["--ivory", "--bg"],
  ["--logo-black", "--ivory"],
  ["--logo-black", "--logo-white"],
  ["--keyword", "--logo-white"],
  // An icon of the site footer, at rest and hovered.
  ["--logo-white", "--bg"],
  ["--logo-white", ["--rail", "--bg"]],
  // The border of an empty box of a task list.
  ["--muted", "--bg"],
  ["--muted", "--note"],
  // The copy button of a code block: at rest, hovered, and with its result.
  ["--muted", "--panel"],
  ["--text", "--panel"],
  ["--code-string", "--panel"],
  ["--code-constant", "--panel"],
  // The bar at the left edge of a diff line, which with `+` or `-` tells the line apart.
  ["--code-add-bar", "--code-add-bg"],
  ["--code-del-bar", "--code-del-bg"],
];

/**
 * Foreground and background tokens of the text of the stage (`src/stage/stage.css`). Text on the moving picture lies on the dark wall (`--stage-bg`) or on
 * a translucent plate, under which the orange or the blue band can come. Every pair must reach
 * 4.5:1.
 */
const STAGE_TEXT_PAIRS: readonly Pair[] = [
  ...[
    "--ivory",
    "--keyword",
    "--comment",
    "--stage-soft",
    "--stage-note",
    "--stage-keyword-text",
    "--stage-mia-text",
  ].map((foreground) => [foreground, "--stage-bg"] as const),
  ...["--ivory", "--comment", "--stage-soft"].flatMap((foreground) =>
    ["--keyword", "--stage-mia"].map(
      (band) => [foreground, ["--stage-plate", band]] as const,
    ),
  ),
  ["--ivory", ["--stage-plate-strong", "--stage-white"]],
  ["--ink", "--ivory"],
  ["--ink", "--keyword"],
  ["--ink", "--stage-mia-bubble"],
  ["--stage-keyword-deep", "--ivory"],
  ["--stage-white", "--stage-mia-deep"],
  ...["--ivory", "--stage-mia-text"].flatMap((foreground) =>
    [
      "--stage-mia-bg",
      "--stage-mia-chat",
      "--stage-asks",
      ["--stage-mia-fill", "--stage-mia-bg"],
    ].map((fill) => [foreground, fill] as const),
  ),
  ["--stage-mia-note", "--stage-mia-cam"],
  ["--stage-mia-note-soft", "--stage-mia-bg"],
  ["--stage-print-text", "--stage-white"],
  ["--stage-print-soft", "--stage-white"],
  ["--stage-print-comment", "--stage-white"],
];

/**
 * Returns the WCAG 2.2 contrast ratio of two `#rrggbb` colors, from 1 to 21.
 *
 * The order of the arguments does not matter: the lighter color is always the numerator.
 */
function contrastRatio(a: string, b: string): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Returns the relative luminance of a `#rrggbb` color as WCAG 2.2 defines it. */
function luminance(color: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(color);
  if (!match) {
    throw new Error(`not a #rrggbb color: ${color}`);
  }
  const [r, g, b] = match.slice(1).map((hex) => {
    const c = Number.parseInt(hex, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Returns the color that `value` stands for, `#rrggbb` or `rgba(r, g, b, a)`: a token is looked up in
 * `colors` until it is not a `var()`.
 */
function resolve(value: string, colors: Record<string, string>): string {
  const name = /^(?:var\()?(--[\w-]+)\)?$/.exec(value)?.[1];
  if (name !== undefined) {
    if (colors[name] === undefined) throw new Error(`no token ${name}`);
    return resolve(colors[name], colors);
  }
  return value;
}

/**
 * Returns `top`, a `#rrggbb` or `rgba(r, g, b, a)` color, laid over the opaque `#rrggbb` color
 * `under`, as the `#rrggbb` color that the viewer sees. Each channel is rounded to an integer, as a
 * browser does.
 */
function flatten(top: string, under: string): string {
  if (/^#[0-9a-f]{6}$/.test(top)) {
    return top;
  }
  const match = /^rgba\((\d+), (\d+), (\d+), (\d+(?:\.\d+)?)\)$/.exec(top);
  const base = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(under);
  if (!match || !base) {
    throw new Error(`cannot lay ${top} over ${under}`);
  }
  const alpha = Number(match[4]);
  const channels = [1, 2, 3].map((i) => {
    const value = Math.round(
      Number(match[i]) * alpha + Number.parseInt(base[i], 16) * (1 - alpha),
    );
    return value.toString(16).padStart(2, "0");
  });
  return `#${channels.join("")}`;
}

/** Returns the pairs of `pairs` that are under `least`:1 in `colors`, with their ratios. */
function failingPairs(
  pairs: readonly Pair[],
  least: number,
  colors: Record<string, string> = TOKENS,
): string[] {
  return pairs.flatMap(([foreground, background]) => {
    const layers = [background].flat();
    const fill = layers
      .map((layer) => resolve(layer, colors))
      .reduceRight((under, top) => flatten(top, under));
    const ratio = contrastRatio(
      flatten(resolve(foreground, colors), fill),
      fill,
    );
    return ratio < least
      ? [`${foreground} on ${layers.join(" over ")}: ${ratio.toFixed(2)}`]
      : [];
  });
}

/**
 * Returns the tokens that `rules` read first in the value of any of `properties`, sorted and without
 * duplicates. A property name only counts as a whole name, so `color` does not match
 * `outline-color` or `--code-color`.
 */
function tokensUsedFor(
  rules: readonly CssRule[],
  properties: readonly string[],
): string[] {
  const tokens = rules
    .flatMap((rule) => rule.declarations)
    .filter((d) => properties.includes(d.property))
    .flatMap((d) => /var\((--[\w-]+)/.exec(d.value)?.slice(1) ?? []);
  return [...new Set(tokens)].sort();
}

/** The rules of the pages outside the top page, without `tokens.css` and the sample pages. */
const PAGE_RULES = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter(
    (path) =>
      /\.(astro|css)$/.test(path) &&
      !isStage(path) &&
      !path.startsWith("dev/") &&
      path !== "styles/tokens.css",
  )
  .flatMap(rulesOf);

describe("tokens.css", () => {
  it("トークンは :root の 1 組だけで、color-scheme は dark になる", () => {
    expect(TOKEN_RULES).toHaveLength(1);
    expect(TOKEN_RULES[0].selectors).toEqual([":root"]);
    expect(TOKEN_RULES[0].conditions).toEqual([]);
    expect(valueIn(TOKEN_RULES[0], "color-scheme")).toBe("dark");
  });

  it("ブランドの色を持つ", () => {
    expect(TOKENS).toMatchObject({
      "--keyword": "#e8731a",
      "--ink": "#17181b",
      "--ivory": "#eceae5",
      "--comment": "#a3a3a0",
    });
  });

  it("トップのほかのページの地と文字と線は、舞台のトークンの別名にする", () => {
    expect(TOKENS).toMatchObject({
      "--bg": "var(--stage-bg)",
      "--text": "var(--ivory)",
      "--muted": "var(--stage-note)",
      "--line": "var(--stage-line)",
      "--line-strong": "var(--stage-line-strong)",
      "--rail": "var(--stage-rail)",
    });
  });

  it("別名はすべて色の値に行き着く", () => {
    for (const name of Object.keys(TOKENS)) {
      expect(resolve(name, TOKENS), name).toMatch(
        /^(?:#[0-9a-f]{6}|rgba\(\d+, \d+, \d+, \d+(?:\.\d+)?\))$/,
      );
    }
  });

  it("コードブロックの文字色はブランドの文字・コメント・オレンジと同じ値を軸にする", () => {
    expect(TOKENS).toMatchObject({
      "--code-fg": TOKENS["--ivory"],
      "--code-comment": TOKENS["--comment"],
      "--code-keyword": TOKENS["--keyword"],
    });
  });

  it("Layout の theme-color と color-scheme はページの地と同じにする", () => {
    const layout = read("layouts/Layout.astro");
    expect(layout).toContain(
      `<meta name="theme-color" content="${resolve("--bg", TOKENS)}">`,
    );
    expect(layout).toContain('<meta name="color-scheme" content="dark">');
  });

  it("StageLayout の theme-color は舞台の地と同じにする", () => {
    expect(read("layouts/StageLayout.astro")).toContain(
      `<meta name="theme-color" content="${resolve("--stage-bg", TOKENS)}">`,
    );
  });
});

describe("tokens.css のコントラスト", () => {
  it("contrastRatio は白と黒で 21、同じ色で 1、--comment と --ink で 7.02 を返し、#rrggbb でない値で投げる", () => {
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 5);
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#232427", "#232427")).toBe(1);
    expect(contrastRatio("#a3a3a0", "#17181b")).toBeCloseTo(7.02, 2);
    expect(() => contrastRatio("var(--text)", "#000000")).toThrow(
      "not a #rrggbb color",
    );
  });

  it("resolve は別名をたどり、無いトークンで投げる", () => {
    const colors = { "--a": "var(--b)", "--b": "#ff8000" };
    expect(resolve("--a", colors)).toBe("#ff8000");
    expect(resolve("var(--a)", colors)).toBe("#ff8000");
    expect(() => resolve("--c", colors)).toThrow("no token --c");
  });

  it("flatten は半透明の色を地に重ねた色を返し、不透明な色はそのまま返す", () => {
    expect(flatten("rgba(0, 0, 0, 0.5)", "#ffffff")).toBe("#808080");
    expect(flatten("rgba(23, 24, 27, 0.86)", "#eceae5")).toBe("#353537");
    expect(flatten("rgba(255, 255, 255, 0)", "#123456")).toBe("#123456");
    expect(flatten("#17181b", "#ffffff")).toBe("#17181b");
    expect(() => flatten("var(--rail)", "#ffffff")).toThrow("cannot lay");
  });

  it.each(PAGE_TEXT_PAIRS)(
    "ページの文字の %s は %s の上で 4.5:1 以上になる",
    (...pair) => {
      expect(failingPairs([pair], 4.5)).toEqual([]);
    },
  );

  it.each(UI_PAIRS)(
    "ページの UI の %s は %s の上で 3:1 以上になる",
    (...pair) => {
      expect(failingPairs([pair], 3)).toEqual([]);
    },
  );

  it("コードブロックの文字の色の対はすべて 4.5:1 以上になる", () => {
    const pairs = CODE_FOREGROUNDS.flatMap((foreground) =>
      CODE_BACKGROUNDS.map((background): Pair => [foreground, background]),
    );
    expect(failingPairs(pairs, 4.5)).toEqual([]);
  });

  it("舞台のテキストの色の対はすべて 4.5:1 以上になる", () => {
    expect(failingPairs(STAGE_TEXT_PAIRS, 4.5)).toEqual([]);
  });

  it("文字の色が地に近いと、その対を名前と比で挙げる", () => {
    const colors = { ...TOKENS, "--ivory": "#303030" };
    expect(
      failingPairs(
        [
          ["--text", "--bg"],
          ["--text", ["--rail", "--bg"]],
          ["--muted", "--bg"],
        ],
        4.5,
        colors,
      ),
    ).toEqual([
      expect.stringMatching(/^--text on --bg: 1\.\d\d$/),
      expect.stringMatching(/^--text on --rail over --bg: 1\.\d\d$/),
    ]);
  });
});

describe("コントラストを確かめる一覧", () => {
  it("tokensUsedFor は、渡した名前のプロパティで読むトークンだけを整列して重複なく返す", () => {
    const rules = parseCss(`
      /* color: var(--in-comment); */
      .a { color: var(--b); outline-color: var(--outline); --code-color: var(--custom); }
      .b { color: var(--a, var(--fallback)); outline: 2px solid var(--c); }
      .c { color: var(--b); color: red; }
    `);
    expect(tokensUsedFor(rules, ["color"])).toEqual(["--a", "--b"]);
    expect(tokensUsedFor(rules, ["outline", "outline-color"])).toEqual([
      "--c",
      "--outline",
    ]);
  });

  /** The foregrounds of `pairs`. */
  const foregrounds = (pairs: readonly Pair[]) => pairs.map(([name]) => name);

  it("ページの CSS が color に使うトークンは、どれも一覧にある", () => {
    const listed = new Set<string>([
      ...foregrounds([...PAGE_TEXT_PAIRS, ...UI_PAIRS]),
      ...CODE_FOREGROUNDS,
      // The color of the large date, which is `--keyword`, or `--ink` on a hovered post.
      "--keyword-text",
    ]);
    const used = tokensUsedFor(PAGE_RULES, ["color"]);
    expect(used).toContain("--muted");
    expect(used.filter((name) => !listed.has(name))).toEqual([]);
  });

  it("ページの CSS がフォーカスの輪に使うトークンは、どれも UI の一覧にある", () => {
    const listed = new Set(foregrounds(UI_PAIRS));
    const used = tokensUsedFor(PAGE_RULES, ["outline", "outline-color"]);
    expect(used).toContain("--keyword");
    expect(used.filter((name) => !listed.has(name))).toEqual([]);
  });

  it("ページの CSS が地に使うトークンは、どれも一覧の地か、文字の無い印の色である", () => {
    const listed = new Set<string>([
      ...[...PAGE_TEXT_PAIRS, ...UI_PAIRS].flatMap(([, ground]) => ground),
      ...CODE_BACKGROUNDS,
      // A mark drawn with a background is a foreground of `UI_PAIRS`.
      ...foregrounds(UI_PAIRS),
    ]);
    const used = tokensUsedFor(PAGE_RULES, ["background", "background-color"]);
    expect(used).toContain("--bg");
    expect(used.filter((name) => !listed.has(name))).toEqual([]);
  });

  it("コードブロックの CSS が使う文字色と地は、コードの一覧と、コピーのボタンと題の色だけである", () => {
    const highlight = rulesOf("markdown/highlight.css");
    expect(tokensUsedFor(highlight, ["color"])).toEqual(
      [...CODE_FOREGROUNDS, "--muted", "--text"].sort(),
    );
    expect(
      tokensUsedFor(highlight, ["background", "background-color"]),
    ).toEqual([...CODE_BACKGROUNDS].sort());
  });
});
