import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  cssOfAstro,
  hasCondition,
  parseCss,
  rulesFor,
  valueIn,
} from "../../test/css-source";

/** Reads a file under `src/` without its CSS comments. */
function source(path: string): string {
  return readFileSync(
    new URL(`../../${path}`, import.meta.url),
    "utf8",
  ).replace(/\/\*[\s\S]*?\*\//g, "");
}

const header = source("components/site/SiteHeader.astro");
const RULES = parseCss(cssOfAstro(header));
const REDUCE = "@media (prefers-reduced-motion: reduce)";

/** A color written as one token, such as `var(--text)`. */
const TOKEN = /^var\(--[\w-]+\)$/;

/** The markup of the header, that is, the file without the frontmatter and `<style>`. */
const markup = header.slice(
  header.indexOf("<header"),
  header.indexOf("</header>"),
);

describe("SiteHeader のナビ", () => {
  it("navLinks の項目を aria-current つきで、名前の付いた nav に 1 度だけ並べる", () => {
    expect(markup).toContain(
      '<nav class="site-nav" aria-label={translate(lang, "nav.label")}>',
    );
    expect(
      markup.match(/\{navLinks\(lang, Astro\.url\.pathname\)/g),
    ).toHaveLength(1);
    expect(
      markup.match(/<a href=\{item\.href\} aria-current=\{item\.current\}>/g),
    ).toHaveLength(1);
  });

  it("ナビはどの幅でも隠さず、開くためのボタンと script を持たない", () => {
    for (const rule of RULES) {
      if (!rule.selectors.some((selector) => selector.includes(".site-nav")))
        continue;
      expect(valueIn(rule, "display"), rule.selectors.join()).not.toBe("none");
    }
    expect(markup).not.toMatch(/<button\b|\spopover\b/);
    expect(header).not.toContain("<script");
  });

  it("ロゴは言語のトップのページを指し、絵でなく隠した文を名前にする", () => {
    expect(markup).toMatch(
      /<a class="brand" href=\{topPagePath\(lang\)\}>\s*<span class="sr-only">/,
    );
    expect(markup).toMatch(/<img\b[^>]*\salt=""/);
  });

  it("印は文字の後ろの斜めの面で、傾きはトップのページのバーと同じにし、ホバーとフォーカスと現在地で同じ形になる", () => {
    const stage = parseCss(source("stage/css/base.css"));
    const slantOf = (rules: typeof RULES, selector: string) =>
      rulesFor(rules, selector).flatMap(
        (rule) => valueIn(rule, "--slant") ?? [],
      );
    // The stage writes the angle without its sign and turns it over where it is used.
    const [slant] = slantOf(stage, ":root");
    expect(slantOf(parseCss(source("styles/global.css")), "html")).toEqual([
      `-${slant}`,
    ]);
    const [block] = rulesFor(RULES, ".site-nav a::before");
    expect(valueIn(block, "z-index")).toBe("-1");
    expect(valueIn(block, "transform")).toBe("skewX(var(--slant)) scaleX(0)");
    const [shown] = rulesFor(
      RULES,
      ".site-nav a:is(:hover, :focus-visible, [aria-current])::before",
    );
    expect(valueIn(shown, "transform")).toBe("skewX(var(--slant)) scaleX(1)");
  });

  it("現在地の項目は面を --keyword、文字を --ink にし、ホバーとフォーカスでも色を変えない", () => {
    const [block] = rulesFor(RULES, ".site-nav a[aria-current]::before");
    expect(valueIn(block, "background")).toBe("var(--keyword)");
    const [item] = rulesFor(RULES, ".site-nav a[aria-current]");
    expect(valueIn(item, "color")).toBe("var(--ink)");
    const states = RULES.filter((rule) =>
      rule.selectors.some((selector) =>
        /^\.site-nav a.*:(hover|focus-visible)/.test(selector),
      ),
    );
    expect(states.length).toBeGreaterThan(0);
    for (const rule of states) {
      expect(valueIn(rule, "background"), rule.selectors.join()).toBe(
        undefined,
      );
      expect(valueIn(rule, "color"), rule.selectors.join()).toBe(undefined);
    }
  });

  it("他の項目の面の色と、文字の色はトークンで指す", () => {
    const [block] = rulesFor(RULES, ".site-nav a::before");
    expect(valueIn(block, "background")).toMatch(TOKEN);
    const [item] = rulesFor(RULES, ".site-nav a");
    expect(valueIn(item, "color")).toMatch(TOKEN);
  });

  it("フォーカスの輪は、リンクの箱でなく面に描き、--keyword の面では --ink にする", () => {
    const [link] = rulesFor(RULES, ".site-nav a:focus-visible");
    expect(valueIn(link, "outline")).toBe("none");
    const [ring] = rulesFor(RULES, ".site-nav a:focus-visible::before");
    expect(valueIn(ring, "outline")).toMatch(/^2px solid var\(--[\w-]+\)$/);
    const [current] = rulesFor(
      RULES,
      ".site-nav a[aria-current]:focus-visible::before",
    );
    expect(valueIn(current, "outline-color")).toBe("var(--ink)");
  });
});

describe("SiteHeader の読んだ量の線", () => {
  it("readingProgress のときだけ置き、script が動くまで hidden で、読み上げない", () => {
    expect(markup).toMatch(
      /\{readingProgress && \(\s*<div class="reading-line"/,
    );
    const [line] = markup.match(/<div class="reading-line"[^>]*>/) ?? [];
    expect(line).toMatch(/\sdata-reading-progress\s/);
    expect(line).toMatch(/\shidden\s/);
    expect(line).toContain('aria-hidden="true"');
    // A `display` of its own would win over the one that the browser gives to `hidden`.
    for (const rule of rulesFor(RULES, ".reading-line")) {
      expect(valueIn(rule, "display")).toBeUndefined();
    }
  });

  it("長さは --reading-progress から決め、値が無い間は 0 にし、押す邪魔をしない", () => {
    const [line] = rulesFor(RULES, ".reading-line");
    expect(valueIn(line, "transform")).toBe(
      "scaleX(var(--reading-progress, 0))",
    );
    expect(valueIn(line, "pointer-events")).toBe("none");
  });

  it("記事のページの script は、同じ属性の線を出し、同じ変数に書く", () => {
    const script = source("components/article/article-reading.ts");
    expect(script).toContain('"[data-reading-progress]"');
    expect(script).toContain('"--reading-progress"');
    expect(source("pages/blog/[slug].astro")).toMatch(/^ {2}readingProgress$/m);
  });
});

describe("global.css の scroll-padding", () => {
  it("ページは幅によらず scroll-padding を 1 か所に持ち、要素の scroll-margin は持たない", () => {
    const global = parseCss(source("styles/global.css"));
    const declared = global.filter((rule) =>
      rule.declarations.some((d) => d.property.startsWith("scroll-padding")),
    );
    expect(declared).toHaveLength(1);
    expect(declared[0].selectors).toEqual(["html"]);
    expect(declared[0].conditions).toEqual([]);
    expect(
      global.some((rule) =>
        rule.declarations.some((d) => d.property.startsWith("scroll-margin")),
      ),
    ).toBe(false);
    expect(source("components/article/ArticleBody.astro")).not.toContain(
      "scroll-margin",
    );
    expect(source("markdown/article.css")).not.toContain("scroll-margin");
  });
});

describe("SiteHeader の動き", () => {
  it("点滅するロゴは、reduce のときに動かない絵に替える", () => {
    expect(markup).toMatch(
      /<source media="\(prefers-reduced-motion: reduce\)" srcset=\{logo\.src\}>/,
    );
  });

  it("transition のある規則のセレクタは、それより後ろの reduce の中でそれぞれ transition: none になる", () => {
    const moving = RULES.filter(
      (rule) =>
        !hasCondition(rule, REDUCE) &&
        valueIn(rule, "transition") !== undefined,
    );
    expect(moving.length).toBeGreaterThan(0);
    for (const rule of moving) {
      for (const selector of rule.selectors) {
        const stops = rulesFor(RULES, selector).filter(
          (r) =>
            hasCondition(r, REDUCE) &&
            RULES.indexOf(r) > RULES.indexOf(rule) &&
            valueIn(r, "transition") === "none",
        );
        expect(stops, selector).toHaveLength(1);
      }
    }
  });
});
