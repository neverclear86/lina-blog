import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  homeSectionPath,
  languageLinks,
  navLinks,
  topPagePath,
} from "./site-nav";

/** The components of the top page. */
const HOME = new URL("../home/", import.meta.url);

describe("topPagePath", () => {
  it("言語のトップのページを指す、末尾がスラッシュのパスを返す", () => {
    expect(topPagePath("ja")).toBe("/ja/");
    expect(topPagePath("en")).toBe("/en/");
  });
});

describe("homeSectionPath", () => {
  it("言語のトップのページの節を指すパスを返す", () => {
    expect(homeSectionPath("ja", "about")).toBe("/ja/#about");
    expect(homeSectionPath("en", "watch")).toBe("/en/#watch");
    expect(homeSectionPath("ja", "mia")).toBe("/ja/#mia");
    expect(homeSectionPath("en", "contact")).toBe("/en/#contact");
  });
});

/** The items that are current at `pathname`, as `label=aria-current`. */
function currents(lang: "ja" | "en", pathname: string): string[] {
  return navLinks(lang, pathname)
    .filter((l) => l.current !== undefined)
    .map((l) => `${l.label}=${l.current}`);
}

/** The labels of the items, in order. */
const LABELS = ["about", "blog", "watch", "mia", "contact"];

describe("navLinks", () => {
  it.each(["ja", "en"] as const)(
    "%s では about、blog、watch、mia、contact の順に並べ、blog は /blog/、他は言語のトップの節を指す",
    (lang) => {
      for (const pathname of ["/blog/hello/", `/${lang}/`]) {
        expect(
          navLinks(lang, pathname).map(({ label, href }) => [label, href]),
        ).toEqual([
          ["about", `/${lang}/#about`],
          ["blog", "/blog/"],
          ["watch", `/${lang}/#watch`],
          ["mia", `/${lang}/#mia`],
          ["contact", `/${lang}/#contact`],
        ]);
      }
    },
  );

  it("項目は、トップのページのバーと同じ文字を同じ順に並べる", () => {
    const bar = readFileSync(new URL("TopBar.astro", HOME), "utf8");
    const labels = [
      ...bar.matchAll(/<a\s+href="#[\w-]+"[^>]*>\s*([^<\s]+)\s*<\/a>/g),
    ].map((match) => match[1]);
    expect(labels).toEqual(LABELS);
    expect(navLinks("ja", "/blog/").map((l) => l.label)).toEqual(LABELS);
    expect(navLinks("en", "/en/").map((l) => l.label)).toEqual(LABELS);
  });

  it("節へのリンクの先は、どれもトップのページの節の id である", () => {
    const ids = readdirSync(HOME)
      .filter((file) => file.endsWith(".astro"))
      .flatMap((file) => [
        ...readFileSync(new URL(file, HOME), "utf8").matchAll(
          /<StageSection\s+id="([\w-]+)"/g,
        ),
      ])
      .map((match) => match[1]);
    const fragments = navLinks("ja", "/blog/").flatMap(
      ({ href }) => href.split("#")[1] ?? [],
    );
    expect(fragments).toEqual(["about", "watch", "mia", "contact"]);
    expect(ids).toEqual(expect.arrayContaining(fragments));
  });

  it("/blog/ 自身では blog を page、/blog でも page にする", () => {
    expect(currents("ja", "/blog/")).toEqual(["blog=page"]);
    expect(currents("ja", "/blog")).toEqual(["blog=page"]);
  });

  it("/blog/ 以下のページでは blog を true にする", () => {
    expect(currents("ja", "/blog/hello/")).toEqual(["blog=true"]);
    expect(currents("ja", "/blog/tags/tech/")).toEqual(["blog=true"]);
  });

  it("/blogroll は /blog/ 以下とみなさない", () => {
    expect(currents("ja", "/blogroll/")).toEqual([]);
  });

  it("節の項目は、言語のトップのページでも他のページでも現在地にしない", () => {
    for (const pathname of ["/ja/", "/ja", "/en/", "/ja/contact/", "/404"]) {
      expect(currents("ja", pathname), pathname).toEqual([]);
    }
  });
});

describe("languageLinks", () => {
  it("ほかの言語の同じページを指す", () => {
    expect(languageLinks("ja", "/ja/")).toEqual([
      { locale: "en", href: "/en/" },
    ]);
    expect(languageLinks("en", "/en/")).toEqual([
      { locale: "ja", href: "/ja/" },
    ]);
  });
});
