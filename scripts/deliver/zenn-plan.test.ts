import { describe, expect, it } from "vitest";
import { article } from "./fake-deliver";
import {
  desiredZennFiles,
  isCopy,
  markUnpublished,
  planZenn,
  zennSlug,
} from "./zenn-plan";

const A = "20261225-aaaaaa";
const B = "20261225-bbbbbb";

const textOf = (slug: string, body?: string) =>
  desiredZennFiles([article(slug, { zenn: true, body })]).texts.get(slug) ?? "";

const plan = (
  articles: Parameters<typeof desiredZennFiles>[0],
  files: Record<string, string>,
) =>
  planZenn({
    ...desiredZennFiles(articles),
    files: Object.entries(files).map(([slug, text]) => ({ slug, text })),
  });

const NOTHING = {
  files: [],
  copied: [],
  withdrawn: [],
  collided: [],
  unreadable: [],
};

describe("desiredZennFiles", () => {
  it("zenn: true で「技術」の記事だけを出す", () => {
    const { texts } = desiredZennFiles([
      article(A, { zenn: true }),
      article(B, { zenn: false }),
      article("20261225-cccccc", { zenn: true, tags: ["日記"] }),
    ]);
    expect([...texts.keys()]).toEqual([A]);
    expect(texts.get(A)).toContain("published: true");
  });

  it("Zenn の書き方に変えられない記事は failed に入れる", () => {
    const result = desiredZennFiles([
      article(A, { zenn: true, body: "<div>x</div>" }),
    ]);
    expect(result).toEqual({ texts: new Map(), failed: [A] });
  });
});

describe("isCopy", () => {
  it("末尾の行が、ファイル名の slug の記事を指すものだけを転載とみなす", () => {
    const text = textOf(A);
    expect(isCopy({ slug: A, text })).toBe(true);
    expect(isCopy({ slug: A, text: `${text}\n\n` })).toBe(true);
    expect(isCopy({ slug: B, text })).toBe(false);
    expect(isCopy({ slug: A, text: `${text}\n追記\n` })).toBe(false);
    expect(isCopy({ slug: A, text: `https://ikili.pro/blog/${A}/\n` })).toBe(
      false,
    );
  });
});

describe("markUnpublished", () => {
  it("frontmatter の published だけを変え、ほかは残す", () => {
    const text = "---\r\npublished: true \r\n---\r\npublished: true\r\n";
    expect(markUnpublished(text)).toBe(
      "---\r\npublished: false \r\n---\r\npublished: true\r\n",
    );
  });

  it("published の行が無ければ null", () => {
    expect(markUnpublished("---\ntitle: a\n---\npublished: true\n")).toBeNull();
    expect(markUnpublished("published: true\n")).toBeNull();
  });
});

describe("zennSlug", () => {
  it("articles の直下の記事だけを読む", () => {
    expect(zennSlug(`articles/${A}.md`)).toBe(A);
    expect(zennSlug(`articles/x/${A}.md`)).toBeUndefined();
    expect(zennSlug(`books/${A}.md`)).toBeUndefined();
  });
});

describe("planZenn", () => {
  it("無い記事と違う記事を書き、同じ記事は書かない", () => {
    const articles = [A, B].map((slug) => article(slug, { zenn: true }));
    expect(plan(articles, { [B]: textOf(B, "古い本文") })).toEqual({
      ...NOTHING,
      copied: [A, B],
      files: [A, B].map((slug) => ({
        path: `articles/${slug}.md`,
        content: textOf(slug),
      })),
    });
    expect(plan(articles, { [A]: textOf(A), [B]: textOf(B) })).toEqual(NOTHING);
  });

  it.each([
    ["取り下げた記事", []],
    ["zenn を外した記事", [article(A)]],
    ["「技術」でなくなった記事", [article(A, { zenn: true, tags: ["日記"] })]],
  ])("%s は、published だけを false にする", (_, articles) => {
    const off = textOf(A).replace("published: true", "published: false");
    expect(plan(articles, { [A]: textOf(A) })).toEqual({
      ...NOTHING,
      withdrawn: [A],
      files: [{ path: `articles/${A}.md`, content: off }],
    });
    expect(plan(articles, { [A]: off })).toEqual(NOTHING);
  });

  it("手で書いた記事には触らず、slug が重なった記事だけを失敗にする", () => {
    const byHand = "---\npublished: true\n---\n手で書いた記事\n";
    expect(plan([], { [A]: byHand })).toEqual(NOTHING);
    const articles = [A, B].map((slug) => article(slug, { zenn: true }));
    expect(plan(articles, { [A]: byHand })).toMatchObject({
      collided: [A],
      copied: [B],
      withdrawn: [],
    });
  });

  it("変えられない記事の転載は、取り下げずに残す", () => {
    const articles = [article(A, { zenn: true, body: "<div>x</div>" })];
    expect(plan(articles, { [A]: textOf(A) })).toEqual(NOTHING);
  });

  it("published の行が無い転載は unreadable に入れる", () => {
    const broken = textOf(A).replace("published: true\n", "");
    expect(plan([], { [A]: broken })).toEqual({ ...NOTHING, unreadable: [A] });
  });
});
