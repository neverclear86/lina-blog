import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cssOfAstro, parseCss, rulesFor, valueIn } from "../../test/css-source";

/** Returns a file under `src/` as text. */
function read(path: string): string {
  return readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
}

const HEAD = read("components/article/ArticleHead.astro");
const PAGE = read("pages/blog/[slug].astro");
const HEAD_RULES = parseCss(cssOfAstro(HEAD));
const PAGE_RULES = parseCss(cssOfAstro(PAGE));
const PAGE_HEAD_RULES = parseCss(
  cssOfAstro(read("components/site/PageHead.astro")),
);

describe("ArticleHead のマークアップ", () => {
  it("PageHead の中に、タグ、h1、日付などの行をこの順に置く", () => {
    const order = [
      "<PageHead>",
      "<ul>",
      "<h1 ",
      '<p class="facts">',
      "<PostDate ",
      "</PageHead>",
    ].map((text) => HEAD.indexOf(text));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("英語で書いた読む時間と nostr のリンクは lang を en にし、リンクの注記は日本語にする", () => {
    expect(HEAD).toContain('<span lang="en">{minutes} min</span>');
    expect(HEAD).toMatch(/<a\s+class="link"\s+href=\{nostrUrl\}\s+lang="en"/);
    expect(HEAD).toContain('<ExternalNote lang="ja" arrow />');
  });
});

describe("ArticleHead の規則", () => {
  it("h1 は語の途中でも折り返す", () => {
    const [title] = rulesFor(HEAD_RULES, "h1");
    expect(valueIn(title, "overflow-wrap")).toBe("anywhere");
  });

  it("帯と等高線は PageHead だけが描き、ArticleHead は擬似要素と背景を持たない", () => {
    for (const rule of HEAD_RULES) {
      for (const selector of rule.selectors) {
        expect(selector).not.toMatch(/::(?:before|after)/);
      }
      expect(
        rule.declarations.filter((d) => d.property.startsWith("background")),
      ).toEqual([]);
    }
  });
});

describe("PageHead の帯", () => {
  it("中の要素の幅は、どの幅でも帯の分だけ狭くする", () => {
    const widths = rulesFor(PAGE_HEAD_RULES, ".inner > :global(*)").map(
      (rule) => [rule.conditions, valueIn(rule, "max-width")],
    );
    expect(widths).toEqual([
      [[], expect.stringMatching(/^calc\(100% - \d+px\)$/)],
      [
        ["@media (min-width: 768px)"],
        expect.stringMatching(/^calc\(100% - \d+px\)$/),
      ],
      [
        ["@media (min-width: 1024px)"],
        expect.stringMatching(/^calc\(100% - \d+px\)$/),
      ],
    ]);
  });

  it("帯と等高線は文字の後ろに置く", () => {
    const [head] = rulesFor(PAGE_HEAD_RULES, ".page-head");
    expect(valueIn(head, "isolation")).toBe("isolate");
    for (const selector of [".page-head::before", ".page-head::after"]) {
      const [drawn] = rulesFor(PAGE_HEAD_RULES, selector);
      expect(valueIn(drawn, "z-index"), selector).toBe("-1");
    }
  });
});

describe("記事のページ", () => {
  it("ArticleHead を置き、頭のマークアップと規則を持たない", () => {
    expect(PAGE).toContain("<ArticleHead");
    expect(PAGE).not.toMatch(/<h1\b|<PageHead\b|class="facts\b/);
    for (const rule of PAGE_RULES) {
      for (const selector of rule.selectors) {
        expect(selector).not.toMatch(/\.(?:facts|long|page-head)\b|^h1\b/);
      }
    }
  });
});
