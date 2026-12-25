import { describe, expect, it } from "vitest";
import {
  loadHeadingTexts,
  loadPostTexts,
  NEWEST_POSTS_READ,
  postTexts,
  readPostTexts,
} from "./post-texts-source";
import { TOP_ARTICLES_SHOWN } from "./top-articles";

describe("postTexts", () => {
  it("frontmatter の題名と説明と日時を返し、見出しには題名を入れる", () => {
    const text =
      "---\ntitle: 題名\nslug: some-slug-0000\ndate: 2026-01-02T03:04:05+09:00\ndescription: 説明\n---\n\n本文\n";
    const post = {
      date: Date.UTC(2026, 0, 1, 18, 4, 5),
      texts: ["題名", "説明"],
      headings: ["題名"],
    };
    expect(postTexts(text)).toEqual(post);
    expect(postTexts(text.replaceAll("\n", "\r\n"))).toEqual(post);
  });

  it("frontmatter が無いときと、値が文字列でないときは、無いものとして扱う", () => {
    const none = { date: 0, texts: [], headings: [] };
    expect(postTexts("本文だけ\n")).toEqual(none);
    expect(postTexts("---\ntitle: 2026\n---\n")).toEqual(none);
    expect(postTexts("---\n- 1\n---\n")).toEqual(none);
  });

  it("見出しは、題名の後に、本文の # から ###### までの行を順に返す", () => {
    const text = [
      "---",
      "title: 題名",
      "---",
      "",
      "# 一",
      "本文 # ここは見出しでない",
      "   ## 二",
      "###### 六",
      "####### 七つは見出しでない",
      "#タグ",
      "    # 字下げのコード",
      "",
    ].join("\n");
    expect(postTexts(text).headings).toEqual([
      "題名",
      "# 一",
      "   ## 二",
      "###### 六",
    ]);
  });

  it("見出しに、題名に続けてシリーズの名前を入れる", () => {
    const text = "---\ntitle: 題名\nseries: 攻略\n---\n\n## 節\n";
    expect(postTexts(text).headings).toEqual(["題名", "攻略", "## 節"]);
  });

  it("frontmatter が無いか、題名が文字列でないときは、本文の見出しだけを返す", () => {
    expect(postTexts("## 節\n").headings).toEqual(["## 節"]);
    expect(postTexts("---\ntitle: 2026\n---\n## 節\n").headings).toEqual([
      "## 節",
    ]);
  });
});

describe("loadPostTexts", () => {
  it("見本の記事は、dev のときだけ読む", () => {
    const dev = loadPostTexts(true);
    expect(dev).toContain("表示確認用の記事");
    expect(loadPostTexts(false)).not.toContain("表示確認用の記事");
  });

  it("トップに並べる本数より多く読む", () => {
    expect(NEWEST_POSTS_READ).toBeGreaterThan(TOP_ARTICLES_SHOWN);
  });

  it("ディレクトリが無ければ、空を返す", () => {
    expect(
      readPostTexts(new URL("./no-such-directory/", import.meta.url)),
    ).toEqual([]);
  });
});

describe("loadHeadingTexts", () => {
  it("見本の記事の題名と見本の文書の見出しは、dev のときだけ読む", () => {
    const dev = loadHeadingTexts(true);
    expect(dev).toContain("表示確認用の記事");
    expect(dev).toContain("## 見出しと段落");
    const site = loadHeadingTexts(false);
    expect(site).not.toContain("表示確認用の記事");
    expect(site).not.toContain("## 見出しと段落");
  });

  it("説明と本文は含めず、記事の本数を絞らない", () => {
    const posts = readPostTexts(
      new URL("../../content/blog-dev/", import.meta.url),
    );
    const dev = loadHeadingTexts(true);
    expect(posts.length).toBeGreaterThan(0);
    for (const { headings, texts } of posts) {
      expect(dev).toEqual(expect.arrayContaining(headings));
      const [, description] = texts;
      expect(dev).not.toContain(description);
    }
  });
});
