import { describe, expect, it } from "vitest";
import type { BlogFrontmatter } from "./blog-schema";
import { TOP_ARTICLES_SHOWN, topArticles } from "./top-articles";
import { ZENN_ARTICLES } from "./zenn-articles";

/** Returns a post with `slug` and `date`, and what else is given. */
function post(slug: string, date: string, rest: Partial<BlogFrontmatter> = {}) {
  return {
    data: {
      title: `題名 ${slug}`,
      slug,
      date: new Date(date),
      tags: ["技術"] as BlogFrontmatter["tags"],
      description: `説明 ${slug}`,
      ...rest,
    },
  };
}

describe("topArticles", () => {
  it("記事が無い間は、Zenn の記事だけを新しい順に並べる", () => {
    const list = topArticles([]);
    expect(list.map((article) => article.href)).toEqual(
      ZENN_ARTICLES.map((article) => article.url),
    );
    expect(list.every((article) => article.zenn)).toBe(true);
    expect(list.every((article) => article.description === undefined)).toBe(
      true,
    );
  });

  it("記事が少ない間は、記事を新しい順に並べ、残りを Zenn の記事で埋める", () => {
    const list = topArticles(
      [
        post("older-post-000", "2026-01-01"),
        post("newer-post-000", "2026-02-01"),
      ],
      4,
    );
    expect(list.map((article) => article.href)).toEqual([
      "/blog/newer-post-000/",
      "/blog/older-post-000/",
      ZENN_ARTICLES[0].url,
      ZENN_ARTICLES[1].url,
    ]);
    expect(list.map((article) => article.zenn)).toEqual([
      false,
      false,
      true,
      true,
    ]);
    expect(list[0].description).toBe("説明 newer-post-000");
  });

  it("記事が足りていれば、Zenn の記事は出さない", () => {
    const posts = Array.from({ length: TOP_ARTICLES_SHOWN + 2 }, (_, i) =>
      post(`post-number-${i}`, `2026-01-${String(i + 1).padStart(2, "0")}`),
    );
    const list = topArticles(posts);
    expect(list).toHaveLength(TOP_ARTICLES_SHOWN);
    expect(list.some((article) => article.zenn)).toBe(false);
    expect(list[0].href).toBe(`/blog/post-number-${TOP_ARTICLES_SHOWN + 1}/`);
  });

  it("スポンサーのある記事に印を付ける", () => {
    const [sponsored, plain] = topArticles([
      post("sponsored-post", "2026-02-02", { sponsor: { name: "ある会社" } }),
      post("not-sponsored-0", "2026-02-01"),
    ]);
    expect(sponsored.sponsored).toBe(true);
    expect(plain.sponsored).toBe(false);
  });
});

describe("ZENN_ARTICLES", () => {
  it("新しい順に並び、Zenn の記事だけを持つ", () => {
    const times = ZENN_ARTICLES.map((article) => article.date.getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
    for (const { url } of ZENN_ARTICLES) {
      expect(url).toMatch(/^https:\/\/zenn\.dev\/linatsukusu\/articles\//);
    }
  });
});
