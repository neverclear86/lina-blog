import { describe, expect, it } from "vitest";
import {
  loadPostTexts,
  NEWEST_POSTS_READ,
  postTexts,
  readPostTexts,
} from "./post-texts-source";
import { TOP_ARTICLES_SHOWN } from "./top-articles";

describe("postTexts", () => {
  it("frontmatter の題名と説明と日時を返す", () => {
    const text =
      "---\ntitle: 題名\nslug: some-slug-0000\ndate: 2026-01-02T03:04:05+09:00\ndescription: 説明\n---\n\n本文\n";
    const post = {
      date: Date.UTC(2026, 0, 1, 18, 4, 5),
      texts: ["題名", "説明"],
    };
    expect(postTexts(text)).toEqual(post);
    expect(postTexts(text.replaceAll("\n", "\r\n"))).toEqual(post);
  });

  it("frontmatter が無いときと、値が文字列でないときは、無いものとして扱う", () => {
    const none = { date: 0, texts: [] };
    expect(postTexts("本文だけ\n")).toEqual(none);
    expect(postTexts("---\ntitle: 2026\n---\n")).toEqual(none);
    expect(postTexts("---\n- 1\n---\n")).toEqual(none);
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
