import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cssOfAstro, parseCss, rulesFor, valueIn } from "../test/css-source";
import { isStage } from "../test/stage";

const SRC = new URL("../", import.meta.url);

/** Returns the paths under `src/` of the `.astro` and `.css` files, without the stage. */
function styleFiles(): string[] {
  return readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .filter((path) => /\.(astro|css)$/.test(path) && !isStage(path))
    .sort();
}

/** Reads a file under `src/` without its CSS comments. */
function source(path: string): string {
  return readFileSync(new URL(path, SRC), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
}

/** Returns the rules of a `.css` file, or of the `<style>` elements of an `.astro` file. */
function rulesOf(path: string) {
  const text = source(path);
  return parseCss(path.endsWith(".css") ? text : cssOfAstro(text));
}

/** Returns whether a rule of `path` for `selector` sets `property` to a value with `--header-h`. */
function readsHeight(path: string, selector: string, property: string) {
  return rulesFor(rulesOf(path), selector).some((rule) =>
    valueIn(rule, property)?.includes("var(--header-h)"),
  );
}

/** Returns the paths of the style files whose text, without comments, matches `pattern`. */
function filesWith(pattern: RegExp): string[] {
  return styleFiles().filter((path) => pattern.test(source(path)));
}

/** The height of the header below 768px and from 768px. */
const HEIGHTS = [
  { conditions: [], height: "61px" },
  { conditions: ["@media (min-width: 768px)"], height: "69px" },
];

describe("--header-h と --ease-out", () => {
  it("--header-h と --ease-out は global.css の html の規則にだけ定義がある", () => {
    for (const name of ["--header-h", "--ease-out"]) {
      const defining = styleFiles().flatMap((path) =>
        rulesOf(path)
          .filter((rule) => valueIn(rule, name) !== undefined)
          .map((rule) => `${path}: ${rule.selectors.join(", ")}`),
      );
      expect([...new Set(defining)]).toEqual(["styles/global.css: html"]);
    }
  });

  it("--header-h は、SiteHeader のリンクの高さと上下の余白と下の線の和である", () => {
    const header = rulesOf("components/site/SiteHeader.astro");
    const pixels = (value: string | undefined) =>
      Number(/^(\d+)px\b/.exec(value ?? "")?.[1]);
    /** Returns the value of `property` in the rule of `selector` in exactly `conditions`. */
    const value = (
      rules: typeof header,
      selector: string,
      property: string,
      conditions: string[],
    ) =>
      rulesFor(rules, selector)
        .filter((rule) => rule.conditions.join() === conditions.join())
        .map((rule) => valueIn(rule, property))
        .find((found) => found !== undefined);
    const link = pixels(value(header, ".site-nav a", "height", []));
    const line = pixels(value(header, ".site-header", "border-bottom", []));
    for (const { conditions, height } of HEIGHTS) {
      const padding = value(header, ".bar", "padding-block", conditions);
      expect(link + 2 * pixels(padding) + line).toBe(pixels(height));
      expect(
        value(rulesOf("styles/global.css"), "html", "--header-h", conditions),
      ).toBe(height);
    }
  });

  it("イージングの cubic-bezier(0.16, 1, 0.3, 1) とヘッダーの高さの 61px と 69px は global.css の定義の外に書かない", () => {
    const curve = /cubic-bezier\(\s*0?\.16,\s*1,\s*0?\.3,\s*1\s*\)/;
    expect(filesWith(curve)).toEqual(["styles/global.css"]);
    expect(filesWith(/(?<![\w.-])(?:61|69)px\b/)).toEqual([
      "styles/global.css",
    ]);
  });

  it("scroll-padding と、目次の top と max-height は --header-h から決める", () => {
    expect(readsHeight("styles/global.css", "html", "scroll-padding")).toBe(
      true,
    );
    expect(readsHeight("pages/blog/[slug].astro", ".toc-side", "top")).toBe(
      true,
    );
    expect(
      readsHeight("components/article/ArticleToc.astro", ".side", "max-height"),
    ).toBe(true);
  });
});
