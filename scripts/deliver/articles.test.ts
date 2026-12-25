import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseArticle, readArticles } from "./articles";
import { articleText } from "./fake-deliver";

const SLUG = "20261225-aaaaaa";

describe("parseArticle", () => {
  it("frontmatter と本文を分け、zenn: true を読む", () => {
    expect(
      parseArticle(SLUG, articleText(SLUG, { zenn: true, body: "一行目" })),
    ).toMatchObject({
      slug: SLUG,
      zenn: true,
      body: "\n一行目\n",
      frontmatter: { title: `${SLUG} の題`, tags: ["技術"] },
    });
  });

  it("zenn が true でなければ false にする", () => {
    const text = articleText(SLUG, { zenn: true });
    expect(parseArticle(SLUG, articleText(SLUG))?.zenn).toBe(false);
    expect(
      parseArticle(SLUG, text.replace("zenn: true", 'zenn: "true"'))?.zenn,
    ).toBe(false);
  });

  it.each([
    ["frontmatter が無い", "本文だけ"],
    ["YAML が壊れている", "---\ntitle: [\n---\n"],
    ["schema に合わない", "---\ntitle: a\n---\n"],
    ["slug がファイル名と違う", articleText("20261225-bbbbbb")],
  ])("%s ときは null", (_, text) => {
    expect(parseArticle(SLUG, text)).toBeNull();
  });
});

describe("readArticles", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "deliver-articles-"));
  });

  afterEach(() => rm(directory, { recursive: true }));

  it("ディレクトリの .md を slug の順に読む", async () => {
    for (const slug of ["20261225-bbbbbb", SLUG]) {
      await writeFile(join(directory, `${slug}.md`), articleText(slug));
    }
    await writeFile(join(directory, ".gitkeep"), "");
    const read = await readArticles(directory);
    expect(read.ok && read.articles.map(({ slug }) => slug)).toEqual([
      SLUG,
      "20261225-bbbbbb",
    ]);
  });

  it("読めない記事があれば、その名前だけを返す", async () => {
    await writeFile(join(directory, `${SLUG}.md`), "秘密の本文");
    expect(await readArticles(directory)).toEqual({
      ok: false,
      broken: [SLUG],
    });
  });

  it("空のディレクトリは 0 本、無いディレクトリは失敗", async () => {
    expect(await readArticles(directory)).toEqual({ ok: true, articles: [] });
    expect(await readArticles(join(directory, "none"))).toEqual({
      ok: false,
      broken: [],
    });
  });
});
