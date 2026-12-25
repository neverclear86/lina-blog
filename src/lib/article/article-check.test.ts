import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type ArticleCheckInput,
  type ArticleFileKind,
  checkArticle,
} from "./article-check";

const SLUG = "20260101-abc123";

/** Reads a file by its path from the repository root. */
function read(path: string): string {
  return readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
}

const FIELDS = {
  title: "題名",
  tags: "[技術]",
  date: "2026-01-01T00:00:00Z",
};

function article(
  body: string,
  fields: Record<string, string | undefined> = {},
): string {
  const yaml = Object.entries({ ...FIELDS, ...fields })
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `${name}: ${value}\n`);
  return `---\n${yaml.join("")}---\n${body}`;
}

function check(text: string, options: Partial<ArticleCheckInput> = {}) {
  return checkArticle({
    slug: SLUG,
    text,
    files: new Map(),
    emptyDate: "reject",
    ...options,
  });
}

/** The codes of the problems of an article. */
function codes(text: string, options: Partial<ArticleCheckInput> = {}) {
  return check(text, options).problems.map(({ code }) => code);
}

describe("checkArticle の frontmatter", () => {
  it("題名と種類と日付だけで通る", () => {
    expect(check(article("本文\n"))).toEqual({ problems: [], notes: [] });
    expect(
      codes(
        article("", {
          series: "",
          topics: "",
          sponsor: "",
          emoji: "",
          description: "",
        }),
      ),
    ).toEqual([]);
  });

  it.each([
    [{ title: undefined }, ["title"]],
    [{ title: "2026" }, ["title"]],
    [{ tags: "" }, ["tags"]],
    [{ tags: "[ほか]" }, ["tags"]],
    [{ emoji: "ab" }, ["emoji"]],
    [{ date: "きのう" }, ["date"]],
    [{ series: "2026" }, ["series"]],
    [{ series: "[a, b]" }, ["series"]],
    [{ topics: "[a, b, c, d, e, f]" }, ["topics"]],
    [{ sponsor: "{ url: x }" }, ["sponsor"]],
    [{ description: "[a]" }, ["description"]],
    [{ title: "", tags: "", date: "" }, ["title", "date", "tags"]],
  ])("%j の理由を出す", (fields, expected) => {
    expect(codes(article("## 見出し\n", fields))).toEqual(expected);
  });

  it("空の date は、書く画面では仮の値で調べ、取り込みでは失敗にする", () => {
    const text = article("本文\n", { date: undefined });
    expect(codes(text, { emptyDate: "assume" })).toEqual([]);
    expect(check(text).problems).toEqual([
      {
        code: "date",
        message:
          "公開日（date）がありません。2026-01-31T12:00:00+09:00 のような形で書いてください。",
      },
    ]);
  });

  it("slug はディレクトリの名前で調べ、frontmatter の slug は使わない", () => {
    expect(codes(article("x\n", { slug: "短い" }))).toEqual([]);
    expect(codes(article("x\n", { slug: SLUG }), { slug: "Short" })).toEqual([
      "slug",
    ]);
  });

  it("frontmatter が無い、壊れているときも、本文の問題まで出す", () => {
    expect(codes("本文 <br>\n")).toEqual(["no_frontmatter", "html"]);
    expect(codes(article("本文 <br>\n", { title: "[" }))).toEqual([
      "broken_frontmatter",
      "html",
    ]);
  });
});

describe("checkArticle のファイルと画像", () => {
  const files = new Map<string, ArticleFileKind>([
    ["index.md", "other"],
    ["a.webp", "webp"],
    ["b.png", "png"],
    ["memo.txt", "other"],
  ]);

  it("同じディレクトリの画像は通る", () => {
    expect(
      codes(article("![図[1]](a.webp) ![x][y]\n\n[y]: <b.png>\n"), { files }),
    ).toEqual([]);
  });

  it.each([
    ["![](none.webp)", "image_missing"],
    ["![](A.webp)", "image_missing"],
    ["![](memo.txt)", "image_kind"],
    ["![](https://example.com/a.webp)", "image_target"],
    ["![](//example.com/a.webp)", "image_target"],
    ["![](../a.webp)", "image_target"],
    ["![]()", "image_target"],
    ["![図[1]](none.webp)", "image_missing"],
    ["![x][y]\n\n[y]: none.webp", "image_missing"],
  ])("%s は %s", (body, code) => {
    expect(codes(article(`${body}\n`), { files })).toEqual([code]);
  });

  it("ファイルの名前とシンボリックリンクを調べる", () => {
    expect(
      codes(article("![](c.webp)\n"), {
        files: new Map<string, ArticleFileKind>([
          ["写真.webp", "webp"],
          [".hidden", "other"],
          ["c.webp", "symlink"],
        ]),
      }),
    ).toEqual(["file_name", "file_name", "symlink"]);
  });
});

describe("checkArticle の HTML", () => {
  it("docs/markdown.md の例は全部通る", () => {
    const examples = [
      ...read("docs/markdown.md").matchAll(/^```html\n([\s\S]*?)^```$/gm),
    ].map((match) => match[1]);
    expect(examples).toHaveLength(2);
    for (const example of [...examples, examples.join("\n")]) {
      expect(codes(article(example))).toEqual([]);
      expect(codes(article(`前の行\n${example}\n後の行\n`))).toEqual([]);
    }
  });

  it("見本の記事は、画像のほかは通る", () => {
    const { problems } = check(article(read("src/markdown/sample.md")));
    expect(new Set(problems.map(({ code }) => code))).toEqual(
      new Set(["image_target"]),
    );
  });

  it.each([
    ["種類ごとの箱", '<aside class="warning">\n\n- a\n\n</aside>'],
    [
      "開いたアコーディオン",
      "<details open>\n<summary>a <strong>b</strong> <code>c</code></summary>\n\nx\n\n</details>",
    ],
    [
      "入れ子",
      '<details>\n<summary>a</summary>\n\n<aside class="note">\n\nx\n\n</aside>\n\n</details>',
    ],
    ["箇条書きの中", '- a\n\n  <aside class="note">\n\n  x\n\n  </aside>'],
    ["引用の中", '> <aside class="note">\n>\n> x `<br>`\n>\n> </aside>'],
    [
      "コードの中",
      "`<br>` ``<img src=x>``\n\n```\n<meta>\n```\n\n    <script>\n\n~~~html\n<br>\n~~~",
    ],
    ["タグでない <", "1 < 2 <3 a<b &lt;br&gt; \\<br> <https://example.com/>"],
  ])("%s は通る", (_, body) => {
    expect(codes(article(`${body}\n`))).toEqual([]);
  });

  it.each([
    ["改行のタグ", "a<br>b"],
    ["画像のタグ", "<img src=x onerror=alert(1)>"],
    ["複数行のタグ", "a <img\nsrc=x>"],
    ["ほかのクラス", '<aside class="note face">\n\nx\n\n</aside>'],
    ["style 属性", '<aside class="note" style="color:red">'],
    ["on で始まる属性", "<details onclick=x>"],
    ["閉じていないコードの後ろ", "`コード <meta>"],
    ["段落の終わったコードの後ろ", "`コード\n\n<meta>`"],
    ["引用で終わったコードブロックの後ろ", "> ```\n<meta>"],
    [
      "塊の中の文字に混ざったタグ",
      '<aside class="note">\nx <script>y</script>\n</aside>',
    ],
    ["空行の無い塊の中のコード", '<aside class="note">\n`<br>`\n</aside>'],
    ["コメント", "<!-- x -->"],
    ["宣言と処理命令", "<!DOCTYPE html>\n\n<?php ?>"],
    ["要約の外の強調", "a <strong>b</strong>"],
    ["脚注", "x[^1]\n\n[^1]: a\n\n    <br>"],
    ["参照の定義の次の字下げした行", "[r]: https://a.b/\n    <meta>"],
    ["表", "| a |\n| - |\n| <br> |"],
    ["見出し", "## a <br>"],
    ["大文字", "<DETAILS>"],
  ])("%s は落ちる", (_, body) => {
    expect(codes(article(`${body}\n`))).toContain("html");
  });

  it.each([
    ["閉じていない", '<aside class="note">\n\nx'],
    ["始まりが無い", "x\n\n</details>"],
    [
      "互い違い",
      '<details>\n<summary>a</summary>\n\n<aside class="note">\n\n</details>\n\n</aside>',
    ],
    ["要約が無い", "<details>\n\nx\n\n</details>"],
    [
      "要約より先に文がある",
      "<details>\nx\n<summary>a</summary>\n\n</details>",
    ],
    ["要約だけ", "<summary>a</summary>"],
    ["行の途中", 'x <aside class="note">\n\n</aside>'],
  ])("%s形は落ちる", (_, body) => {
    const found = codes(article(`${body}\n`));
    expect(new Set(found)).toEqual(new Set(["html_structure"]));
  });

  it("理由に、タグと本文の行を書く", () => {
    expect(check(article("a\n\nb <br>\n")).problems[0].message).toBe(
      "HTML の「<br>」は使えません（本文の 3 行目）。消すか、Markdown で書いてください。文字として見せるときは `` で囲みます。",
    );
  });
});

describe("checkArticle の本文の先頭の字下げ", () => {
  it.each([
    ["空白 4 つ", "    <script>\n"],
    ["空行の後の空白 4 つ", "\n\n    code\n\n本文\n"],
    ["空白だけの行の後の空白 5 つ", "  \n     code\n"],
    ["タブ", "\tcode\n"],
    ["空白とタブ", "\n  \tcode\n"],
    ["CRLF の空行の後のタブ", "\r\n\tcode\r\n"],
  ])("%sは落ちる", (_, body) => {
    expect(check(article(body)).problems).toEqual([
      {
        code: "leading_indent",
        message:
          "本文の先頭の字下げは、サイトでは消えます。コードは ``` で囲んでください。",
      },
    ]);
  });

  it.each([
    ["空白 3 つ", "\n   本文\n"],
    ["2 つ目の段落のコード", "本文\n\n    code\n"],
    ["``` の中の字下げ", "\n```\n    code\n```\n"],
    ["空白だけの本文", "    \n\t\n"],
  ])("%sは通る", (_, body) => {
    expect(codes(article(body))).toEqual([]);
  });
});

describe("checkArticle の Zenn", () => {
  const NESTED =
    '<details>\n<summary>a</summary>\n\n<aside class="note">\n\nx\n\n</aside>\n\n</details>\n';
  const long = "あ".repeat(71);

  it("zenn が true の「技術」の記事だけを調べる", () => {
    const fields = { title: long, topics: "[a-b]" };
    expect(codes(article(NESTED, fields))).toEqual([]);
    expect(codes(article(NESTED, { ...fields, zenn: "false" }))).toEqual([]);
    const { problems, notes } = check(
      article(NESTED, { ...fields, zenn: "true" }),
    );
    expect(problems.map(({ code }) => code)).toEqual([
      "zenn_syntax",
      "zenn_title",
      "zenn_topics",
    ]);
    expect(problems[0].message).toContain("（本文の 4、8 行目）");
    expect(notes).toEqual([]);
  });

  it("行き先の無いリンクと、効かない太字は、行を添えて知らせるだけにする", () => {
    const body = "[語]()\n\n**「猫」**が\n\n[](https://a.example/)";

    const { problems, notes } = check(article(body));

    expect(problems).toEqual([]);
    expect(notes.map(({ code }) => code)).toEqual(["dead_link", "dead_bold"]);
    expect(notes[0].message).toContain("本文の 1、5 行目");
  });

  it("「技術」でなければ、知らせるだけにする", () => {
    const { problems, notes } = check(
      article(NESTED, { title: long, zenn: "true", tags: "[日記]" }),
    );
    expect(problems).toEqual([]);
    expect(notes.map(({ code }) => code)).toEqual(["zenn_not_tech"]);
  });

  it.each([
    ["あ".repeat(18), true],
    ["あ".repeat(19), false],
    ["ユーザー", true],
    ["node.js", false],
    ["web dev", false],
  ])("タグ %s", (topic, ok) => {
    expect(
      codes(article("x\n", { zenn: "true", topics: `[${topic}]` })),
    ).toEqual(ok ? [] : ["zenn_topics"]);
  });
});

describe("checkArticle の Nostr", () => {
  it("およそ 2 万字までは通り、それより長いと落ちる", () => {
    expect(codes(article(`${"あ".repeat(20_000)}\n`))).toEqual([]);
    expect(codes(article(`${"あ".repeat(23_000)}\n`))).toEqual(["nostr_size"]);
  });

  it("画像は公開後の URL の長さで測る", () => {
    const files = new Map<string, ArticleFileKind>([["a.webp", "webp"]]);
    const image = "![](a.webp)\n\n";
    expect(codes(article(image.repeat(500)), { files })).toEqual([]);
    expect(codes(article(image.repeat(700)), { files })).toEqual([
      "nostr_size",
    ]);
  });

  it("ほかに問題があっても測る", () => {
    expect(codes(article(`${"あ".repeat(23_000)}\n`, { title: "" }))).toEqual([
      "title",
      "nostr_size",
    ]);
  });
});
