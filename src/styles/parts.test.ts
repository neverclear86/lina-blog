import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cssOfAstro, parseCss, rulesFor, valueIn } from "../test/css-source";

/** Returns a file under `src/` as text. */
function read(path: string): string {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

const PARTS = parseCss(read("styles/parts.css"));

describe("札", () => {
  it("リンクの札は、輪が clip-path で切れるので、ホバーと同じ規則でフォーカスの地を変える", () => {
    const [chip] = rulesFor(PARTS, ".slant-chip");
    expect(valueIn(chip, "clip-path")).toBeDefined();
    const [state] = rulesFor(PARTS, "a.slant-chip:is(:hover, :focus-visible)");
    expect(valueIn(state, "background")).toBeDefined();
    expect(valueIn(state, "background")).not.toBe(valueIn(chip, "background"));
    // `:where(a:hover, a:focus-visible)` of global.css would give the text the color of the ground.
    expect(valueIn(state, "color")).toBe("var(--ink)");
  });
});

describe("アコーディオン", () => {
  it("記事の details と目次の details.sheet の規則は :where() の中にあり、部品と記事の規則が勝つ", () => {
    const selectors = PARTS.flatMap((rule) => rule.selectors).filter(
      (selector) => selector.includes("details"),
    );
    expect(selectors.length).toBeGreaterThan(0);
    for (const selector of selectors) {
      expect(selector).toMatch(
        /^:where\(\.article-body details(\[open\])?, details\.sheet\1\)(?: > summary\S*)?$/,
      );
    }
  });

  it("既定の三角は消し、開閉の印を summary の ::after に描く", () => {
    const summary = ":where(.article-body details, details.sheet) > summary";
    const [row] = rulesFor(PARTS, summary);
    expect(valueIn(row, "list-style")).toBe("none");
    const [marker] = rulesFor(PARTS, `${summary}::-webkit-details-marker`);
    expect(valueIn(marker, "display")).toBe("none");
    const [mark] = rulesFor(PARTS, `${summary}::after`);
    expect(valueIn(mark, "content")).toBe('""');
    const [open] = rulesFor(
      PARTS,
      ":where(.article-body details[open], details.sheet[open]) > summary::after",
    );
    expect(valueIn(open, "background-size")).toBeDefined();
  });
});

describe("角を切ったボタン", () => {
  it("記事の共有のボタンは、輪が clip-path で切れないよう内側に描く", () => {
    const share = parseCss(
      cssOfAstro(read("components/article/ArticleShare.astro")),
    );
    const [button] = rulesFor(share, ".button");
    expect(valueIn(button, "clip-path")).toBeDefined();
    const [focus] = rulesFor(share, ".button:focus-visible");
    expect(valueIn(focus, "outline-offset")).toMatch(/^-/);
  });
});
