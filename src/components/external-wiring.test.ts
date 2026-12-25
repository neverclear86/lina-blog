import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOCALES, type Locale } from "../i18n/locales";
import { translate, type UiKey } from "../i18n/ui";

/**
 * The components and pages that write an `<a>` to another site themselves, and how many such
 * tags each has in its source: every one takes `target` and `rel` from `externalLinkAttrs` and ends with an
 * `ExternalNote`, or with a hidden text of its own that also says that it opens in a new tab, whose
 * key in `src/i18n/ui.ts` is listed. `SiteFooter.astro` takes them from `footerLinks`
 * instead.
 */
const WIRED: readonly (readonly [
  file: string,
  links: number,
  ownNotes: readonly UiKey[],
])[] = [
  ["components/article/ArticleHead.astro", 1, []],
  ["components/article/ArticleShare.astro", 1, []],
  ["components/article/SponsorNotice.astro", 1, []],
  ["components/home/BlogSection.astro", 2, []],
  ["components/home/ContactSection.astro", 2, []],
  ["components/home/HeroSection.astro", 1, []],
  ["components/home/WatchSection.astro", 4, []],
];

/** What a hidden text of its own says about the new tab, in each language. */
const NEW_TAB: Record<Locale, string> = {
  ja: "新しいタブで開く",
  en: "opens in a new tab",
};

const source = (file: string) =>
  readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

describe("外部リンクの配線", () => {
  it.each(WIRED)(
    "%s は外部の <a> の target と rel を externalLinkAttrs から取る（%i 件）",
    (file, links) => {
      const text = source(file);
      expect(text.match(/\{\.\.\.externalLinkAttrs\(/g)).toHaveLength(links);
      expect(text).not.toMatch(/target="_blank"/);
    },
  );

  it.each(WIRED)(
    "%s は外部の <a> ごとに ExternalNote か、新しいタブで開くと伝える自分の文を置く（%i 件）",
    (file, links, ownNotes) => {
      const text = source(file);
      expect(text.match(/<ExternalNote\b/g)).toHaveLength(
        links - ownNotes.length,
      );
      for (const key of ownNotes) {
        expect(text).toMatch(
          new RegExp(`<span class="sr-only"\\s*>\\{t\\("${key}"\\)\\}</span`),
        );
        for (const locale of LOCALES) {
          expect(translate(locale, key)).toContain(NEW_TAB[locale]);
        }
      }
    },
  );

  it("SiteFooter は <a> に target と rel を渡し、external のときだけ ExternalNote を置く", () => {
    const text = source("components/site/SiteFooter.astro");
    expect(text.match(/<a\s/g)).toHaveLength(1);
    expect(text).toMatch(/<a href=\{href\} target=\{target\} rel=\{rel\}[\s>]/);
    expect(
      text.match(/\{external && <ExternalNote lang=\{lang\} \/>\}/g),
    ).toHaveLength(1);
  });
});
