import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cssOfAstro, parseCss, rulesFor, valueIn } from "../../test/css-source";

const TOC = readFileSync(
  new URL("./ArticleToc.astro", import.meta.url),
  "utf8",
);
const RULES = parseCss(cssOfAstro(TOC));

/** A color written as one token, such as `var(--text)`. */
const TOKEN = /^var\(--[\w-]+\)$/;

describe("ArticleToc のマークアップ", () => {
  it("どちらの形も、名前の付いた nav に #<slug> へのリンクを並べる", () => {
    expect(TOC.match(/<nav\b[^>]*aria-label=\{label\}/g)).toHaveLength(2);
    expect(TOC.match(/href=\{`#\$\{item\.slug\}`\}/g)).toHaveLength(2);
  });

  it("sheet は閉じた details で、script が無くても開ける", () => {
    expect(TOC).toMatch(
      /<details class="sheet">\s*<summary>\{label\}<\/summary>/,
    );
  });
});

describe("ArticleToc の今の項目", () => {
  it("文字と左の棒の色はトークンで指し、ホバーとフォーカスでも文字の色を保つ", () => {
    const [current] = rulesFor(RULES, ".side a[aria-current]");
    expect(valueIn(current, "color")).toMatch(TOKEN);
    expect(valueIn(current, "box-shadow")).toMatch(
      /^inset \d+px 0 0 var\(--[\w-]+\)$/,
    );

    // The hover and focus color has the same specificity, so the kept color comes last.
    const others = RULES.filter(
      (rule) =>
        valueIn(rule, "color") !== undefined &&
        rule.selectors.some((selector) =>
          selector.includes(":is(:hover, :focus-visible)"),
        ),
    );
    expect(others.map((rule) => rule.selectors)).toEqual([
      [".toc a:is(:hover, :focus-visible)"],
    ]);
    expect(RULES.indexOf(others[0])).toBeLessThan(RULES.indexOf(current));
  });

  it("フォーカスの輪は、スクロールする列に切られないよう項目の内側に描く", () => {
    const [focus] = rulesFor(RULES, ".toc a:focus-visible");
    expect(valueIn(focus, "outline-offset")).toMatch(/^-/);
  });
});
