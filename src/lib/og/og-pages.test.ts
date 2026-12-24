import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { LOCALES } from "../../i18n/locales";
import { ogImagePages, postOgImagePath, topOgImagePath } from "./og-pages";

/** A post as `ogImagePages` needs it, with `patch` over a post with one tag and no sponsor. */
function post(patch: Record<string, unknown> = {}) {
  return {
    data: {
      title: "記事の題",
      slug: "hello-world-0001",
      tags: ["技術" as const],
      ...patch,
    },
  };
}

describe("topOgImagePath", () => {
  it("トップの画像のパスは言語ごとに /stage/ogp-<言語>.jpg になる", () => {
    expect(topOgImagePath("ja")).toBe("/stage/ogp-ja.jpg");
    expect(topOgImagePath("en")).toBe("/stage/ogp-en.jpg");
  });

  it.each(LOCALES)(
    "%s の画像は public/ にある 1200 × 630 の JPEG である",
    async (lang) => {
      const file = new URL(
        `../../../public${topOgImagePath(lang)}`,
        import.meta.url,
      );
      const meta = await sharp(fileURLToPath(file)).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual([
        "jpeg",
        1200,
        630,
      ]);
    },
  );
});

describe("postOgImagePath", () => {
  it("記事の画像のパスは /og/blog/<slug>.png になる", () => {
    expect(postOgImagePath("hello-world-0001")).toBe(
      "/og/blog/hello-world-0001.png",
    );
  });
});

describe("ogImagePages", () => {
  it("記事が無ければ、描く画像も無い", () => {
    expect(ogImagePages([])).toEqual([]);
  });

  it("画像は、渡した記事の順に 1 枚ずつ並ぶ", () => {
    const pages = ogImagePages([post(), post({ slug: "second-post-0002" })]);
    expect(pages.map((page) => page.path)).toEqual([
      "/og/blog/hello-world-0001.png",
      "/og/blog/second-post-0002.png",
    ]);
  });

  it("記事の画像には、題と日本語と最初のタグをカテゴリとして渡す", () => {
    const [page] = ogImagePages([post({ tags: ["日記", "技術"] })]);
    expect(page?.input).toEqual({
      title: "記事の題",
      lang: "ja",
      category: "日記",
      sponsor: undefined,
    });
  });

  it("sponsor がある記事の画像には、スポンサー名だけを渡す", () => {
    const sponsor = { name: "ACME", url: "https://example.com/" };
    const [page] = ogImagePages([post({ sponsor })]);
    expect(page?.input.sponsor).toBe("ACME");
  });
});
