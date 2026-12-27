import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type CssRule,
  cssOfAstro,
  parseCss,
  rulesFor,
} from "../test/css-source";

/** Reads a file under `src/`. */
function source(path: string): string {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

/** Returns the declarations of a rule as `{ property: value }`. */
function declared(rule: CssRule): Record<string, string> {
  return Object.fromEntries(
    rule.declarations.map((d) => [d.property, d.value]),
  );
}

/** The box that hides text from the eyes and leaves it to assistive technology. */
const HIDDEN = {
  position: "absolute",
  width: "1px",
  height: "1px",
  "min-height": "0",
  margin: "0",
  padding: "0",
  overflow: "hidden",
  border: "0",
  "clip-path": "inset(50%)",
  "white-space": "nowrap",
};

const SR_ONLY = parseCss(source("styles/sr-only.css"));

describe("視覚的に隠す CSS", () => {
  it(".sr-only と、フォーカスが無い間の .sr-only-focusable は、1px の切り抜いた箱の 1 つの規則を共有する", () => {
    const rules = rulesFor(SR_ONLY, ".sr-only");
    expect(rules).toHaveLength(1);
    expect(rules[0].selectors).toEqual([
      ".sr-only",
      ".sr-only-focusable:not(:focus, .is-focus)",
    ]);
    expect(rules[0].conditions).toEqual([]);
    expect(declared(rules[0])).toEqual(HIDDEN);
  });

  it("sr-only.css 以外の CSS と <style> は、切り抜いて隠す宣言（clip-path: inset(50%)）を持たない", () => {
    const files = readdirSync(new URL("../", import.meta.url), {
      recursive: true,
      encoding: "utf8",
    }).filter(
      (name) =>
        (name.endsWith(".css") || name.endsWith(".astro")) &&
        name !== "styles/sr-only.css",
    );
    const copies = files.filter((name) => {
      const css = name.endsWith(".css")
        ? source(name)
        : cssOfAstro(source(name));
      return parseCss(css).some((rule) =>
        rule.declarations.some(
          (d) => d.property === "clip-path" && d.value === "inset(50%)",
        ),
      );
    });
    expect(files.length).toBeGreaterThan(0);
    expect(copies).toEqual([]);
  });

  it("隠す文は共通のクラスを付ける: SkipLink は .sr-only-focusable、コピーボタンの状態は .sr-only", () => {
    expect(source("components/site/SkipLink.astro")).toMatch(
      /class:list=\{\[[^\]]*"sr-only-focusable"/,
    );
    expect(source("components/article/ArticleBody.astro")).toContain(
      'status.className = "sr-only";',
    );
  });

  it("アイコンだけのリンクとボタンは、読み上げ用の名前を持つ", () => {
    const header = source("components/site/SiteHeader.astro");
    expect(header).toContain(
      '<span class="sr-only">{translate(lang, "header.homeLabel")}</span>',
    );
    const footer = source("components/site/SiteFooter.astro");
    expect(footer).toContain('<span class="sr-only">{label}</span>');
    const share = source("components/article/ArticleShare.astro");
    expect(share).toContain('<span class="sr-only">{name}</span>');
    const support = source("components/article/ArticleSupport.astro");
    expect(support).toContain('<span class="sr-only">{sponsorName}</span>');
    expect(support).toContain("aria-label={zapName}");
    expect(support).toContain("aria-label={copyName}");
    for (const text of [
      share,
      source("components/article/ArticleBody.astro"),
    ]) {
      const buttons = text.match(/<button\b[^>]*>/g) ?? [];
      expect(buttons).toHaveLength(1);
      expect(buttons[0]).toContain("aria-label={copyName}");
    }
  });

  it("前後の記事の矢印は読み上げず、向きを隠した文で言う", () => {
    const nav = source("components/article/PostNav.astro");
    expect(nav).toContain('<span class="arrow" aria-hidden="true">');
    expect(nav).toContain('<span class="sr-only">{label}</span>');
  });
});
