import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCss, rulesFor, valueIn } from "../test/css-source";

/**
 * The `.lx` (dark) and `.lx.light` rules of `Main.dc.html` with `--code` of `AArticle.dc.html` added
 * and without the variables that no part of the site uses. The design copies are kept outside the
 * repository, so the rules are written here.
 */
const designA = `
.lx {
  --bg:#17181B;--panel:#202227;--hdr:rgba(23,24,27,.86);--line:rgba(236,234,229,.12);
  --line2:rgba(236,234,229,.26);--grid:rgba(236,234,229,.045);--text:#ECEAE5;--muted:#A3A3A0;
  --acc-text:#E8731A;--shade:rgba(23,24,27,.82);--av-hard:rgba(0,0,0,.38);--av-soft:rgba(0,0,0,.5);
  --lg-n:#ECEAE5;--lg-c:#A3A3A0;--code:#121316;
}
.lx.light {
  --bg:#ECEAE5;--panel:#F6F5F1;--hdr:rgba(236,234,229,.88);--line:rgba(35,36,39,.14);
  --line2:rgba(35,36,39,.3);--grid:rgba(35,36,39,.06);--text:#232427;--muted:#5A5B5F;
  --acc-text:#232427;--shade:rgba(236,234,229,.86);--av-hard:rgba(35,36,39,.16);
  --av-soft:rgba(35,36,39,.22);--lg-n:#232427;--lg-c:#5A5B5F;--code:#17181B;
}
`;
const tokens = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
const highlightCss = readFileSync(
  new URL("../markdown/highlight.css", import.meta.url),
  "utf8",
);
const highlightRules = parseCss(highlightCss);

/**
 * Returns the declarations of the one rule of `css` that has `selector` among its selectors, as an
 * object of property names to values.
 *
 * Property names are kept as written and values are lowercased, with the spaces around commas and
 * the zero before a decimal point removed, so `#E8731A` in the design and `#e8731a` in
 * `tokens.css` compare equal, and so do `rgba(23,24,27,.86)` and `rgba(23, 24, 27, 0.86)`.
 * Fails when there is not exactly one such rule.
 */
function valuesOf(css: string, selector: string): Record<string, string> {
  const found = rulesFor(parseCss(css), selector);
  if (found.length !== 1) {
    throw new Error(`${found.length} rules for ${selector}, expected 1`);
  }
  return Object.fromEntries(
    found[0].declarations.map((d) => [
      d.property,
      d.value
        .toLowerCase()
        .replace(/\s*,\s*/g, ",")
        .replace(/\b0\./g, "."),
    ]),
  );
}

/** Returns only the custom properties (`--*`) of `valuesOf`. */
function tokensOf(css: string, selector: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(valuesOf(css, selector)).filter(([name]) =>
      name.startsWith("--"),
    ),
  );
}

const FOCUS_RING = { light: "#232427", dark: "#e8731a" };

const THEME_INDEPENDENT = {
  "--keyword": "#e8731a",
  "--keyword-hover": "#f08534",
  "--ink": "#17181b",
  "--ivory": "#eceae5",
  "--comment": "#a3a3a0",
};

describe("tokens.css", () => {
  const light = valuesOf(tokens, ":root");
  const dark = valuesOf(tokens, ':root[data-theme="dark"]');

  it("ライトのトークンはデザインの A案 の .lx.light の変数を --hdr のほかは同じ値で持ち、--hdr は .88 でなく .9 にする", () => {
    const expected = tokensOf(designA, ".lx.light");
    expect(Object.keys(expected)).toHaveLength(15);
    expect(expected["--hdr"]).toBe("rgba(236,234,229,.88)");
    expect(light).toMatchObject({
      ...expected,
      "--hdr": "rgba(236,234,229,.9)",
    });
  });

  it("ダークのトークンはデザインの A案 の .lx の変数をすべて同じ値で持つ", () => {
    const expected = tokensOf(designA, ".lx");
    expect(Object.keys(expected)).toHaveLength(15);
    expect(dark).toMatchObject(expected);
  });

  it("ダークのトークンはライトに無い名前の変数を持たない", () => {
    const missing = Object.keys(dark).filter(
      (name) => name.startsWith("--") && !(name in light),
    );
    expect(missing).toEqual([]);
  });

  it("フォーカスの輪の色はライトで文字色、ダークでオレンジになる", () => {
    expect(light["--focus-ring"]).toBe(FOCUS_RING.light);
    expect(light["--focus-ring"]).toBe(light["--text"]);
    expect(dark["--focus-ring"]).toBe(FOCUS_RING.dark);
    expect(dark["--focus-ring"]).toBe(THEME_INDEPENDENT["--keyword"]);
  });

  it("テーマに依らない色はテーマに依らないトークンとして :root にだけある", () => {
    expect(light).toMatchObject(THEME_INDEPENDENT);
    for (const name of Object.keys(THEME_INDEPENDENT)) {
      expect(dark).not.toHaveProperty(name);
    }
  });

  it("コードブロックの文字色は A案 の文字・コメント・オレンジと同じ値を軸にする", () => {
    expect(light).toMatchObject({
      "--code-fg": light["--ivory"],
      "--code-comment": light["--comment"],
      "--code-keyword": light["--keyword"],
    });
  });

  it("コードブロックの文字色と diff の色はダークの規則で変えず、地は --code-bg でなく --code を使う", () => {
    expect(
      Object.keys(dark).filter((name) => name.startsWith("--code-")),
    ).toEqual([]);
    expect(light).not.toHaveProperty("--code-bg");
  });

  it("color-scheme はライトで light、ダークで dark になる", () => {
    expect(light["color-scheme"]).toBe("light");
    expect(dark["color-scheme"]).toBe("dark");
  });
});

/**
 * Text colors of code blocks. `src/markdown/highlight.css` sets `color` only to these tokens, and
 * each must reach 4.5:1 on every one of `CODE_BACKGROUNDS` in both themes.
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

/**
 * Fills under code block text: the block itself, which changes with the theme, and an added and a
 * deleted line of a diff. `src/markdown/highlight.css` sets `background` or `background-color`
 * only to these tokens.
 */
const CODE_BACKGROUNDS = ["--code", "--code-add-bg", "--code-del-bg"] as const;

/** Each text color of a code block on each fill a code line can have. */
const CODE_TEXT_PAIRS: readonly (readonly [
  foreground: string,
  background: string,
])[] = CODE_FOREGROUNDS.flatMap((foreground) =>
  CODE_BACKGROUNDS.map((background) => [foreground, background] as const),
);

/**
 * The bar at the left edge of a diff line on the fill of that line. A diff line is told apart by
 * its bar and its `+` or `-`, not by its fill, so a bar is a graphical object that must reach 3:1
 * (WCAG 2.2 SC 1.4.11).
 */
const CODE_BAR_PAIRS: readonly (readonly [
  foreground: string,
  background: string,
])[] = [
  ["--code-add-bar", "--code-add-bg"],
  ["--code-del-bar", "--code-del-bg"],
];

/**
 * Foreground and background tokens of every text color of the plan A tokens (the code blocks have
 * `CODE_TEXT_PAIRS`), checked in both themes. A background is a token, or the translucent tokens
 * from the top one down (`--hdr`, `--shade`, `--line`) and the fill that can come under them.
 * Every pair must reach 4.5:1.
 *
 * `--text` on `--line` over `--hdr` is a hovered item of the navigation of the site header.
 *
 * Not checked: lines, shadows and the logo (a logotype is exempt from WCAG 1.4.3), and
 * `--keyword` as a text color on `--bg` (2.53:1 in the light theme), which is why `--acc-text`
 * and `--focus-ring` are the text color there.
 */
const A_FILLS = ["--bg", "--panel"] as const;
const A_TRANSLUCENT = ["--hdr", "--shade"] as const;
const A_UNDER = [...A_FILLS, "--keyword"] as const;
const A_TEXT_PAIRS: readonly (readonly [
  foreground: string,
  background: string | readonly string[],
])[] = [
  ...["--text", "--muted", "--acc-text"].flatMap((foreground) => [
    ...A_FILLS.map((fill) => [foreground, fill] as const),
    ...A_TRANSLUCENT.flatMap((translucent) =>
      A_UNDER.map((under) => [foreground, [translucent, under]] as const),
    ),
  ]),
  ...["--text", "--muted", "--acc-text"].map(
    (foreground) => [foreground, ["--hdr", "--code"]] as const,
  ),
  ...[...A_UNDER, "--code"].map(
    (under) => ["--text", ["--line", "--hdr", under]] as const,
  ),
  ["--ivory", "--code"],
  ["--comment", "--code"],
  ["--keyword", "--code"],
  ["--ink", "--keyword"],
  ["--ink", "--keyword-hover"],
  ["--ivory", "--ink"],
  ["--keyword", "--ink"],
];

/**
 * Foreground and background tokens of the text of the stage (`src/stage/stage.css`), which has the
 * same colors in both themes. Text on the moving picture lies on the dark wall (`--stage-bg`) or on
 * a translucent plate, under which the orange or the blue band can come. Every pair must reach
 * 4.5:1.
 */
const STAGE_TEXT_PAIRS: readonly (readonly [
  foreground: string,
  background: string | readonly string[],
])[] = [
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

/** The 3:1 pairs of `--focus-ring`: the backgrounds of the page. */
const FOCUS_PAIRS: readonly (readonly [
  foreground: string,
  background: string,
])[] = A_FILLS.map((fill) => ["--focus-ring", fill]);

/**
 * Borders of the fields of the contact form (`src/components/contact/ContactForm.astro`) on the
 * fills they sit between: a field's border is `--muted`, or `--acc-text` while `aria-invalid`, and
 * a field is `--bg` inside a `--panel` window. A border is a graphical object, so it must reach 3:1
 * (WCAG 2.2 SC 1.4.11) on both. Every pair is also in `A_TEXT_PAIRS`, whose 4.5:1 fails first.
 */
const FIELD_BORDER_PAIRS: readonly (readonly [
  foreground: string,
  background: string,
])[] = ["--muted", "--acc-text"].flatMap((border) =>
  ["--panel", "--bg"].map((fill) => [border, fill] as const),
);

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
 * Returns `top`, a `#rrggbb` or `rgba(r,g,b,a)` color as `valuesOf` writes it, laid over the
 * opaque `#rrggbb` color `under`, as the `#rrggbb` color that the viewer sees. Each channel is
 * rounded to an integer, as a browser does.
 */
function flatten(top: string, under: string): string {
  if (top.startsWith("#")) {
    return top;
  }
  const match = /^rgba\((\d+),(\d+),(\d+),(\.?\d+(?:\.\d+)?)\)$/.exec(top);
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

/**
 * Returns the tokens that `css` assigns with `var()` to any of `properties`, sorted and without
 * duplicates. Comments are ignored, and a property name only counts as a whole name, so `color`
 * does not match `outline-color` or `--code-color`.
 */
function tokensUsedFor(css: string, properties: readonly string[]): string[] {
  const tokens = parseCss(css)
    .flatMap((rule) => rule.declarations)
    .filter((d) => properties.includes(d.property))
    .flatMap((d) => /^var\((--[\w-]+)\)/.exec(d.value)?.slice(1) ?? []);
  return [...new Set(tokens)].sort();
}

/** Returns the labels of the pairs of `pairs` that are under 4.5:1 in `colors`. */
function failingTextPairs(
  colors: Record<string, string>,
  pairs: typeof A_TEXT_PAIRS = A_TEXT_PAIRS,
): string[] {
  return pairs.flatMap(([foreground, background]) => {
    const layers = [background].flat();
    const fill = layers
      .map((name) => colors[name])
      .reduceRight((under, top) => flatten(top, under));
    return contrastRatio(flatten(colors[foreground], fill), fill) < 4.5
      ? [`${foreground} on ${layers.join(" over ")}`]
      : [];
  });
}

describe("tokens.css のコントラスト", () => {
  const light = tokensOf(tokens, ":root");
  const themes = {
    light,
    dark: {
      ...light,
      ...tokensOf(tokens, ':root[data-theme="dark"]'),
    },
  };

  it("contrastRatio は白と黒で 21、同じ色で 1、ダークの --muted と --bg で 7.02 を返し、#rrggbb でない値で投げる", () => {
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 5);
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#232427", "#232427")).toBe(1);
    expect(contrastRatio("#a3a3a0", "#17181b")).toBeCloseTo(7.02, 2);
    expect(() => contrastRatio("var(--text)", "#000000")).toThrow(
      "not a #rrggbb color",
    );
  });

  it.each(Object.entries(themes))(
    "%s のコードブロックの文字の色の対はすべて 4.5:1 以上になる",
    (_theme, colors) => {
      const failures = CODE_TEXT_PAIRS.flatMap(([foreground, background]) => {
        const ratio = contrastRatio(colors[foreground], colors[background]);
        return ratio < 4.5 ? [`${foreground} / ${background}: ${ratio}`] : [];
      });
      expect(failures).toEqual([]);
    },
  );

  it("flatten は半透明の色を地に重ねた色を返し、不透明な色はそのまま返す", () => {
    expect(flatten("rgba(0,0,0,.5)", "#ffffff")).toBe("#808080");
    expect(flatten("rgba(23,24,27,.86)", "#eceae5")).toBe("#353537");
    expect(flatten("rgba(255,255,255,0)", "#123456")).toBe("#123456");
    expect(flatten("#17181b", "#ffffff")).toBe("#17181b");
    expect(() => flatten("var(--hdr)", "#ffffff")).toThrow("cannot lay");
  });

  it.each(Object.entries(themes))(
    "%s の A案 のテキストの色の対はすべて 4.5:1 以上になる",
    (_theme, colors) => {
      expect(failingTextPairs(colors)).toEqual([]);
    },
  );

  it("舞台のテキストの色の対はすべて 4.5:1 以上になる", () => {
    expect(failingTextPairs(light, STAGE_TEXT_PAIRS)).toEqual([]);
  });

  it("文字の色が地に近いと、その対を名前で挙げる", () => {
    const failures = failingTextPairs({
      ...themes.light,
      "--text": "#c0c0c0",
    });
    expect(failures).toContain("--text on --bg");
    expect(failures).toContain("--text on --line over --hdr over --bg");
    expect(failures).not.toContain("--muted on --bg");
  });

  it.each(Object.entries(themes))(
    "%s のフォーカスの輪の色はページの地の上で 3:1 以上になる",
    (_theme, colors) => {
      const failures = FOCUS_PAIRS.flatMap(([foreground, background]) => {
        const ratio = contrastRatio(colors[foreground], colors[background]);
        return ratio < 3 ? [`${foreground} / ${background}: ${ratio}`] : [];
      });
      expect(failures).toEqual([]);
    },
  );

  it.each(Object.entries(themes))(
    "%s のコードブロックの diff の帯は行の地の上で 3:1 以上になる",
    (_theme, colors) => {
      const failures = CODE_BAR_PAIRS.flatMap(([foreground, background]) => {
        const ratio = contrastRatio(colors[foreground], colors[background]);
        return ratio < 3 ? [`${foreground} / ${background}: ${ratio}`] : [];
      });
      expect(failures).toEqual([]);
    },
  );

  it("tokensUsedFor は color と background に var() で渡したトークンだけを整列して重複なく返す", () => {
    const css = `
      /* color: var(--in-comment); */
      .a { color: var(--b); outline-color: var(--outline); --code-color: var(--custom); }
      .b { color: var(--a); background: var(--c); background-color: var(--d); }
      .c { color: var(--b); box-shadow: inset 3px 0 0 var(--edge); color: red; }
    `;
    expect(tokensUsedFor(css, ["color"])).toEqual(["--a", "--b"]);
    expect(tokensUsedFor(css, ["background", "background-color"])).toEqual([
      "--c",
      "--d",
    ]);
  });

  it("コードブロックの CSS が文字色と地に使うトークンは、コントラストを確かめる一覧と一致する", () => {
    expect(tokensUsedFor(highlightCss, ["color"])).toEqual(
      [...CODE_FOREGROUNDS].sort(),
    );
    expect(
      tokensUsedFor(highlightCss, ["background", "background-color"]),
    ).toEqual([...CODE_BACKGROUNDS].sort());
  });

  it("コードブロックの題の帯の下線 --code-line と枠 --code-line2 は、ダークの --line と --line2 と同じ値で、両テーマで変えない", () => {
    const darkOnly = valuesOf(tokens, ':root[data-theme="dark"]');
    expect(light["--code-line"]).toBe("rgba(236,234,229,.12)");
    expect(light["--code-line"]).toBe(darkOnly["--line"]);
    expect(light["--code-line2"]).toBe(darkOnly["--line2"]);
    expect(darkOnly).not.toHaveProperty("--code-line");
    expect(darkOnly).not.toHaveProperty("--code-line2");
  });

  it("コードブロックの題の帯の下線はダークの規則が値を変えないトークンで描き、窓の枠もトークンで描く", () => {
    const valuesFor = (selector: string, property: string) =>
      rulesFor(highlightRules, selector).flatMap(
        (rule) => valueIn(rule, property) ?? [],
      );
    const darkOnly = valuesOf(tokens, ':root[data-theme="dark"]');
    const bars = valuesFor("figure.code-window > figcaption", "border-bottom");
    expect(bars).toHaveLength(1);
    const name = /var\((--[\w-]+)\)$/.exec(bars[0])?.[1] ?? "";
    expect(name).not.toBe("");
    expect(Object.keys(darkOnly)).not.toContain(name);
    expect(valuesFor("figure.code-window", "border")).toEqual([
      expect.stringMatching(/var\(--[\w-]+\)$/),
    ]);
  });

  it.each(Object.entries(themes))(
    "%s のコードブロックとコピーのボタンのフォーカスの輪は、--code の上で 3:1 以上の色のトークンで描く",
    (_theme, colors) => {
      for (const selector of [
        "pre.shiki:focus-visible",
        ".code-copy:focus-visible",
      ]) {
        const rings = rulesFor(highlightRules, selector).flatMap(
          (rule) => valueIn(rule, "outline") ?? [],
        );
        expect(rings, selector).toHaveLength(1);
        const name = /var\((--[\w-]+)\)/.exec(rings[0])?.[1] ?? "";
        expect(colors[name], selector).toMatch(/^#[0-9a-f]{6}$/);
        expect(
          contrastRatio(colors[name], colors["--code"]),
          selector,
        ).toBeGreaterThanOrEqual(3);
      }
    },
  );

  it.each(Object.entries(themes))(
    "%s のお問い合わせの入力欄の枠は --panel と --bg の上で 3:1 以上になる",
    (_theme, colors) => {
      const failures = FIELD_BORDER_PAIRS.flatMap(
        ([foreground, background]) => {
          const ratio = contrastRatio(colors[foreground], colors[background]);
          return ratio < 3 ? [`${foreground} / ${background}: ${ratio}`] : [];
        },
      );
      expect(failures).toEqual([]);
    },
  );
});
