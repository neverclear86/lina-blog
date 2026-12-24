import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  contactPagePath,
  currentSectionIndex,
  homeSectionPath,
  languageLinks,
  navLinks,
  SECTION_LINE,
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
  });
});

describe("contactPagePath", () => {
  it("言語ごとのお問い合わせのページを指す、末尾がスラッシュのパスを返す", () => {
    expect(contactPagePath("ja")).toBe("/ja/contact/");
    expect(contactPagePath("en")).toBe("/en/contact/");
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
    "%s では about、blog、watch、mia、contact の順に並べ、blog は /blog/、contact は言語のお問い合わせのページ、他は言語のトップの節を指す",
    (lang) => {
      for (const pathname of ["/blog/hello/", `/${lang}/contact/`]) {
        expect(
          navLinks(lang, pathname).map(({ label, href }) => [label, href]),
        ).toEqual([
          ["about", `/${lang}/#about`],
          ["blog", "/blog/"],
          ["watch", `/${lang}/#watch`],
          ["mia", `/${lang}/#mia`],
          ["contact", `/${lang}/contact/`],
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
    expect(navLinks("en", "/en/contact/").map((l) => l.label)).toEqual(LABELS);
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
    expect(fragments).toEqual(["about", "watch", "mia"]);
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

  it("言語のお問い合わせのページでは contact を page にし、末尾のスラッシュが無くても同じにする", () => {
    expect(currents("ja", "/ja/contact/")).toEqual(["contact=page"]);
    expect(currents("ja", "/ja/contact")).toEqual(["contact=page"]);
    expect(currents("en", "/en/contact/")).toEqual(["contact=page"]);
  });

  it("別の言語のお問い合わせのページと、他のページでは現在地を付けない", () => {
    for (const pathname of [
      "/en/contact/",
      "/ja/",
      "/ja",
      "/ja/contact/thanks/",
      "/ja/contacts/",
      "/ja/about/contact/",
      "/404",
    ]) {
      expect(currents("ja", pathname), pathname).toEqual([]);
    }
  });
});

describe("languageLinks", () => {
  it("今の言語はそのページ自身を指して現在地にし、他の言語は同じページのその言語を指す", () => {
    expect(languageLinks("ja", "/ja/")).toEqual([
      { locale: "ja", href: "/ja/", current: true },
      { locale: "en", href: "/en/", current: false },
    ]);
  });

  it("ブログのページでは今の言語のリンクだけを返す", () => {
    expect(languageLinks("ja", "/blog/hello/")).toEqual([
      { locale: "ja", href: "/blog/hello/", current: true },
    ]);
    expect(languageLinks("ja", "/blog/")).toHaveLength(1);
    expect(languageLinks("ja", "/blog")).toHaveLength(1);
  });

  it("ブログ以外の接頭辞の無いページでは、他の言語はその言語のトップを指す", () => {
    expect(languageLinks("ja", "/404")).toEqual([
      { locale: "ja", href: "/404", current: true },
      { locale: "en", href: "/en/", current: false },
    ]);
  });
});

describe("currentSectionIndex", () => {
  it("どの節も線より上に無いときは 0 を返す", () => {
    expect(currentSectionIndex([300, 900, 1500, 2100, 2700])).toBe(0);
  });

  it("線より上に上端がある節のうち、いちばん下のものを返す", () => {
    expect(currentSectionIndex([-1200, -400, 100, 900, 1700])).toBe(2);
  });

  it("ページ内の並びが渡した並びと違っても、いちばん下の節を返す", () => {
    expect(currentSectionIndex([-3000, -2000, 120, -500, 900])).toBe(2);
  });

  it("上端が線と等しい節はまだ入っていない", () => {
    expect(currentSectionIndex([-500, SECTION_LINE])).toBe(0);
    expect(currentSectionIndex([-500, SECTION_LINE - 1])).toBe(1);
  });

  it("ページに無い節は飛ばす", () => {
    expect(currentSectionIndex([-1200, -400, null, 900, 1700])).toBe(1);
    expect(currentSectionIndex([null, null])).toBe(0);
  });

  it("上端が同じ節は並びの後ろのものを返す", () => {
    expect(currentSectionIndex([-500, 50, 50, 900])).toBe(2);
  });
});
