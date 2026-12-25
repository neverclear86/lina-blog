import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type CssRule,
  cssOfAstro,
  parseCss,
  rulesFor,
  valueIn,
} from "../test/css-source";
import { isStage } from "../test/stage";

const SRC = new URL("../", import.meta.url);

/** Returns a file under `src/` as text. */
const source = (path: string) => readFileSync(new URL(path, SRC), "utf8");

const GLOBAL = parseCss(source("styles/global.css"));

/** The CSS of a file under `src/`: its `<style>` elements for `.astro`, the whole file otherwise. */
const cssOf = (path: string) =>
  path.endsWith(".astro") ? cssOfAstro(source(path)) : source(path);

/** The containers that put `page-width` on themselves: `[file under src/, class]`. */
const CONTAINERS: [string, string][] = [
  ["components/site/SiteHeader.astro", "bar"],
  ["components/site/SiteFooter.astro", "row"],
  ["components/site/PageHead.astro", "inner"],
  ["components/blog/BlogIndex.astro", "list"],
  ["pages/blog/[slug].astro", "body"],
];

/** The properties that the rule of a container must leave to `.page-width`. */
const OWNED = [
  "box-sizing",
  "max-width",
  "margin",
  "margin-inline",
  "margin-left",
  "margin-right",
  "padding",
  "padding-inline",
  "padding-left",
  "padding-right",
];

/** Returns `[conditions, value]` of every rule of `rules` that declares `property`. */
const valuesOf = (rules: CssRule[], property: string) =>
  rules
    .map((rule) => [rule.conditions, valueIn(rule, property)] as const)
    .filter(([, value]) => value !== undefined);

/** Returns the declarations of a rule as `property: value`. */
const declarationsOf = (rules: CssRule[]) =>
  rules.flatMap((rule) =>
    rule.declarations.map((d) => `${d.property}: ${d.value}`),
  );

describe("ページの幅と左右の余白", () => {
  it("--page-gutter は幅によらず 1 つの clamp() で、16px から 64px まで広がる", () => {
    const found = valuesOf(rulesFor(GLOBAL, "html"), "--page-gutter");
    expect(found).toEqual([[[], "clamp(16px, 4.4vw, 64px)"]]);
  });

  it(".page-width は余白を含めて最大 1440px にして中央に寄せ、左右の余白に --page-gutter を使う", () => {
    const rules = rulesFor(GLOBAL, ".page-width");
    expect(rules).toHaveLength(1);
    expect(rules[0].conditions).toEqual([]);
    expect(declarationsOf(rules)).toEqual([
      "box-sizing: border-box",
      "max-width: 1440px",
      "margin-inline: auto",
      "padding-inline: var(--page-gutter)",
    ]);
  });

  it.each(CONTAINERS)(
    "%s の .%s は page-width を付け、その規則は幅と左右の余白を宣言しない",
    (path, cls) => {
      expect(source(path)).toContain(`class="${cls} page-width"`);
      const owned = declarationsOf(
        rulesFor(parseCss(cssOf(path)), `.${cls}`),
      ).filter((declaration) => OWNED.includes(declaration.split(":")[0]));
      expect(owned).toEqual([]);
    },
  );

  it("404 のページは PageHead に入れ、自分の幅と左右の余白を持たない", () => {
    const page = source("pages/404.astro");
    expect(page).toContain("<PageHead>");
    const owned = declarationsOf(parseCss(cssOfAstro(page))).filter(
      (declaration) =>
        OWNED.includes(declaration.split(":")[0]) &&
        declaration !== "margin: 0",
    );
    expect(owned).toEqual([]);
  });

  it("舞台のほかでは、global.css だけが max-width: 1440px を宣言する", () => {
    const paths = readdirSync(SRC, {
      recursive: true,
      encoding: "utf8",
    }).filter(
      (path) =>
        (path.endsWith(".css") || path.endsWith(".astro")) && !isStage(path),
    );
    const found = paths.filter((path) =>
      parseCss(cssOf(path)).some((rule) =>
        rule.declarations.some(
          (d) => d.property === "max-width" && d.value === "1440px",
        ),
      ),
    );
    expect(found).toEqual(["styles/global.css"]);
  });
});
