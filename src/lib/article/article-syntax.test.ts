import { describe, expect, it } from "vitest";
import {
  htmlTokens,
  listDeadMarks,
  listImageNames,
  listLinkedSlugs,
  replaceImages,
} from "./article-syntax";

describe("listDeadMarks", () => {
  it.each([
    ["行き先が無い", "[語]()", ["link"]],
    ["行き先が https:// だけ", "[語](https://)", ["link"]],
    ["文字が無い", "[](https://example.com/)", ["link"]],
    ["括弧の外の文字に付いた印", "**「猫」**が好き", ["bold", "bold"]],
    ["閉じていない印", "**猫が好き", ["bold"]],
  ])("効いていない印: %s", (_name, body, kinds) => {
    expect(listDeadMarks(body).map(({ kind }) => kind)).toEqual(kinds);
  });

  it.each([
    ["ふつうのリンクと太字", "[語](https://example.com/) と「**猫**」が好き"],
    ["定義のあるリンク", "[語][a]\n\n[a]: https://example.com/"],
    ["脚注とチェック", "x[^1]\n\n- [ ] y\n\n[^1]: z"],
    ["コードの中", "`a ** b`\n\n```\n2 ** 3 []()\n```"],
    ["打ち消した印", "2 \\*\\* 3"],
    ["区切り線", "a\n\n***\n\n* * *"],
  ])("ほかは見つけない: %s", (_name, body) => {
    expect(listDeadMarks(body)).toEqual([]);
  });
});

describe("listImageNames", () => {
  it.each([
    ["角括弧のある説明", "![図[1]](a.webp)", ["a.webp"]],
    [
      "参照形式",
      "![a][B  c] ![b][] ![b]\n\n[b C]: a.webp\n[B]: b.webp",
      ["a.webp", "b.webp"],
    ],
    ["山括弧", "![](<a.webp>)", ["a.webp"]],
    ["題名", "![x](a.webp \"題\") ![x](b.webp\n'題')", ["a.webp", "b.webp"]],
    [
      "符号化とエスケープ",
      "![](a%2Ewebp) ![](b\\_c.webp)",
      ["a.webp", "b_c.webp"],
    ],
    ["リンクの中", "[![x](a.webp)](https://example.com/)", ["a.webp"]],
    ["説明の中の URL", "![https://example.com/x](a.webp)", ["a.webp"]],
    [
      "表と見出しと箇条書き",
      "# ![](a.webp)\n\n- ![](b.webp)\n\n| a |\n| - |\n| ![](c.webp) |",
      ["a.webp", "b.webp", "c.webp"],
    ],
    [
      "脚注",
      "x[^1]\n\n[^1]: ![](a.webp)\n\n    ![](b.webp)",
      ["a.webp", "b.webp"],
    ],
    [
      "引用の中のメッセージボックス",
      '> <aside class="note">\n>\n> ![](a.webp)\n>\n> </aside>',
      ["a.webp"],
    ],
    [
      "参照の定義の次の字下げした行",
      "[r]: https://a.b/\n    ![](a.webp)",
      ["a.webp"],
    ],
    ["同じ画像は 1 回", "![](a.webp) ![](a.webp)", ["a.webp"]],
    [
      "コードの中は数えない",
      "`![](a.webp)`\n\n```\n![](b.webp)\n```\n\n    ![](c.webp)",
      [],
    ],
    [
      "定義の無い参照と、ファイル名でないもの",
      "![x][y] ![](https://a.b/c.webp) ![](d/e.webp) ![](%zz)",
      [],
    ],
  ])("%s", (_, body, expected) => {
    expect(listImageNames(body)).toEqual(expected);
    expect(listImageNames(`---\ntitle: "![](x.webp)"\n---\n${body}`)).toEqual(
      expected,
    );
  });
});

describe("replaceImages", () => {
  it("画像の名前だけを URL に替える", () => {
    expect(
      replaceImages(
        '![a.webp](a.webp "a.webp") `![](a.webp)` ![x][r] ![](https://a.b/)\n\n[r]: <b.webp>\n',
        (name) => `https://ikili.pro/img/${name}`,
      ),
    ).toBe(
      '![a.webp](https://ikili.pro/img/a.webp "a.webp") `![](a.webp)` ![x][r] ![](https://a.b/)\n\n[r]: https://ikili.pro/img/b.webp\n',
    );
  });
});

describe("listLinkedSlugs", () => {
  it("記事へのリンクの slug を、書き方によらず返す", () => {
    expect(
      listLinkedSlugs(
        [
          "[a](https://ikili.pro/blog/20260101-aaaaaa/)",
          "<https://ikili.pro/blog/20260101-bbbbbb>",
          "https://ikili.pro/blog/20260101-cccccc/#x と",
          "[d][d]",
          "[a](https://ikili.pro/blog/20260101-aaaaaa/?x=1)",
          "",
          "[d]: https://ikili.pro/blog/20260101-dddddd/",
          "",
          "`https://ikili.pro/blog/20260101-eeeeee/`",
          "[x](https://ikili.pro/blog/) [x](https://ikili.pro/blog/tags/技術/)",
          "[x](https://example.com/blog/20260101-ffffff/)",
        ].join("\n"),
      ),
    ).toEqual([
      "20260101-aaaaaa",
      "20260101-bbbbbb",
      "20260101-cccccc",
      "20260101-dddddd",
    ]);
  });
});

describe("htmlTokens", () => {
  it("1 つの塊の中のタグを分け、使えないものの tag を null にする", () => {
    const tokens = htmlTokens(
      "<details>\n<summary>a<code>b</code></summary>\n<img src=x\nonerror=y>\n",
    );
    expect(tokens.map(({ tag, raw }) => [tag, raw])).toEqual([
      ["details", "<details>"],
      ["summary", "<summary>"],
      ["code", "<code>"],
      ["/code", "</code>"],
      ["/summary", "</summary>"],
      [null, "<img src=x"],
    ]);
  });
});
