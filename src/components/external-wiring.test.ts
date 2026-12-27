import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The components and pages that write an `<a>` to another site themselves, and how many such
 * tags each has in its source: every one takes `target` and `rel` from `externalLinkAttrs` and ends
 * with an `ExternalNote`. `SiteFooter.astro` takes them from `footerLinks` instead.
 */
const WIRED: readonly (readonly [file: string, links: number])[] = [
  ["components/article/ArticleHead.astro", 1],
  ["components/article/ArticleShare.astro", 1],
  ["components/article/ArticleSupport.astro", 1],
  ["components/article/SponsorNotice.astro", 1],
  ["components/home/BlogSection.astro", 2],
  ["components/home/ContactSection.astro", 2],
  ["components/home/HeroSection.astro", 1],
  ["components/home/WatchSection.astro", 4],
];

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
    "%s は外部の <a> ごとに ExternalNote を置く（%i 件）",
    (file, links) => {
      expect(source(file).match(/<ExternalNote\b/g)).toHaveLength(links);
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
