import { describe, expect, it } from "vitest";
import {
  type FieldValue,
  getField,
  hasLostPublished,
  isPublished,
  joinArticle,
  normalizeArticleText,
  readArticle,
  removeField,
  removePublished,
  setField,
  setPublished,
  splitArticle,
} from "./article-text";

/** An article with every shape of field that the design names. */
const ARTICLE = `---
# 仮の題
title: "記事: その 1"
tags: [技術]

# 話題
topics:
- astro
- yaml
sponsor:
  name: 会社

  url: https://example.com/
description: >-
  長い
  説明

published: false # まだ
---

本文

---
published: true
`;

/** An article with `yaml` as its frontmatter. */
function article(yaml: string, body = "\n本文\n"): string {
  return `---\n${yaml}---\n${body}`;
}

describe("splitArticle", () => {
  it("1 行目の --- から次の --- までと、本文に分ける", () => {
    expect(splitArticle(article("title: a\n", "x\n---\ny\n"))).toEqual({
      open: "---\n",
      yaml: "title: a\n",
      close: "---\n",
      body: "x\n---\ny\n",
    });
  });

  it("空の frontmatter、CRLF、BOM、本文の無い記事も分ける", () => {
    expect(splitArticle("---\n---\n")).toMatchObject({ yaml: "", body: "" });
    expect(splitArticle("\ufeff---\r\na: 1\r\n---\r\nx")).toMatchObject({
      yaml: "a: 1\r\n",
      body: "x",
    });
    expect(splitArticle("---\na: 1\n---")).toMatchObject({ body: "" });
  });

  it.each([
    "",
    "本文\n",
    "\n---\na: 1\n---\n",
    "---\na: 1\n",
    "----\na: 1\n---\n",
  ])("frontmatter が無ければ null を返す（%j）", (text) => {
    expect(splitArticle(text)).toBeNull();
  });
});

describe("readArticle", () => {
  it("項目に、続く字下げの行と並びと、すぐ上のコメントを含める", () => {
    const fields = readArticle(ARTICLE)?.fields ?? [];
    expect(fields.map(({ name }) => name)).toEqual([
      "title",
      "tags",
      "topics",
      "sponsor",
      "description",
      "published",
    ]);
    expect(fields[0]).toEqual({
      name: "title",
      gap: "",
      comments: "# 仮の題\n",
      lines: 'title: "記事: その 1"\n',
      value: "記事: その 1",
    });
    expect(fields[2]).toEqual({
      name: "topics",
      gap: "\n",
      comments: "# 話題\n",
      lines: "topics:\n- astro\n- yaml\n",
      value: ["astro", "yaml"],
    });
    expect(fields[3].lines).toBe(
      "sponsor:\n  name: 会社\n\n  url: https://example.com/\n",
    );
  });

  it("つなぎ直すと元の文章に戻る", () => {
    for (const text of [ARTICLE, ARTICLE.replaceAll("\n", "\r\n")]) {
      const read = readArticle(text);
      expect(read && joinArticle(read)).toBe(text);
    }
  });

  it("空の frontmatter と、字下げの無い ] で閉じる並びは壊れていない", () => {
    expect(readArticle(article(""))?.fields).toEqual([]);
    expect(readArticle(article("# メモ\n"))?.tail).toBe("# メモ\n");
    expect(getField(article("topics: [\n  a,\n]\n"), "topics")).toEqual(["a"]);
  });

  it.each([
    ["YAML の誤り", "title: [\n"],
    ["同じ名前が 2 つ", "title: a\ntitle: b\n"],
    ["写像でない", "- a\n"],
    ["ただの文字", "題名\n"],
    ["全体の字下げ", "  title: a\n"],
    ["1 行に全部を書く", "{title: a}\n"],
    ["項目の混ぜ込み", "a: &x\n  b: 1\n<<: *x\n"],
    ["引用符の付いた名前", '"title": a\n'],
  ])("%s は壊れているとする", (_, yaml) => {
    expect(readArticle(article(yaml))).toBeNull();
  });
});

describe("getField", () => {
  it("無い項目は undefined、値の無い項目は null になる", () => {
    const text = article("topics:\n");
    expect(getField(text, "topics")).toBeNull();
    expect(getField(text, "title")).toBeUndefined();
    expect(getField(text, "constructor")).toBeUndefined();
  });
});

describe("setField", () => {
  it("その項目の行だけを書き換える", () => {
    expect(setField(ARTICLE, "topics", ["css", "a, b"])).toBe(
      ARTICLE.replace("topics:\n- astro\n- yaml\n", 'topics: [css, "a, b"]\n'),
    );
    expect(setField(ARTICLE, "description", "短い")).toBe(
      ARTICLE.replace(">-\n  長い\n  説明\n", "短い\n"),
    );
  });

  it("無い項目は最後に足し、改行の形を揃える", () => {
    expect(setField(article("title: a\n"), "zenn", true)).toBe(
      article("title: a\nzenn: true\n"),
    );
    expect(setField(article(""), "title", "a")).toBe(article("title: a\n"));
    expect(setField("---\r\na: 1\r\n---\r\n", "b", "x")).toBe(
      "---\r\na: 1\r\nb: x\r\n---\r\n",
    );
  });

  it("値が同じか、壊れているときは、何も変えない", () => {
    expect(setField(ARTICLE, "title", "記事: その 1")).toBe(ARTICLE);
    const broken = article("title: [\n");
    expect(setField(broken, "title", "a")).toBe(broken);
  });

  it.each([
    "普通の題名",
    "",
    " 前後の空白 ",
    "true",
    "null",
    "~",
    "2026",
    "0x10",
    "1e3",
    "2026-01-01",
    "a: b",
    "a # b",
    "# a",
    "- a",
    "---",
    "[a]",
    "{a}",
    "*a",
    "&a",
    "!a",
    "%a",
    "@a",
    "`a`",
    "|",
    ">",
    '"',
    "'a'",
    "a\\nb",
    "a\nb\r\nc",
    "タブ\tと\u0000\u0085\u2028\ufeff",
    "👩‍👩‍👧",
    "a,b]",
  ])("文字の値は、YAML で同じ文字に戻る（%j）", (value) => {
    const base = article("a: 1\ntitle: x\nz: 1\n");
    const text = setField(base, "title", value);
    expect(getField(text, "title")).toBe(value);
    expect(getField(setField(base, "topics", [value]), "topics")).toEqual([
      value,
    ]);
    expect(
      getField(setField(base, "sponsor", { name: value }), "sponsor"),
    ).toEqual({ name: value });
    expect(text.split("\n")).toHaveLength(base.split("\n").length);
  });

  it.each<[FieldValue, string]>([
    [new Date("2026-12-25T03:04:05Z"), "date: 2026-12-25T03:04:05Z\n"],
    [null, "date:\n"],
    [[], "date: []\n"],
    [{ name: "a", url: undefined }, "date:\n  name: a\n"],
  ])("値の形ごとに書く（%j）", (value, lines) => {
    expect(setField(article(""), "date", value)).toBe(article(lines));
  });
});

describe("removeField", () => {
  it("項目を、すぐ上のコメントと一緒に消す", () => {
    expect(removeField(ARTICLE, "topics")).toBe(
      ARTICLE.replace("# 話題\ntopics:\n- astro\n- yaml\n", ""),
    );
  });

  it("空行をはさんだコメントは残す", () => {
    expect(
      removeField(article("a: 1\n# メモ\n\n# b のこと\nb: 1\n"), "b"),
    ).toBe(article("a: 1\n# メモ\n\n"));
  });

  it("無い項目を消しても変わらない", () => {
    expect(removeField(ARTICLE, "zenn")).toBe(ARTICLE);
  });
});

describe("isPublished", () => {
  it.each([
    ["true", article("published: true\n"), true],
    ["コメント付きの true", article("published: true # 出す\n"), true],
    ["false", article("published: false\n"), false],
    ["文字の true", article('published: "true"\n'), false],
    ["値なし", article("published:\n"), false],
    ["項目なし", article("title: a\n"), false],
    ["本文にだけある", article("title: a\n", "published: true\n"), false],
    ["壊れていて true", article("title: [\npublished: true\n"), true],
    ["壊れていて CRLF", "---\r\na: [\r\npublished: true\r\n---\r\n", true],
    ["壊れていて false", article("title: [\npublished: false\n"), false],
    [
      "壊れていて本文にだけある",
      article("title: [\n", "published: true\n"),
      false,
    ],
    ["終わりの --- が無い", "---\ntitle: a\npublished: true\n\n本文\n", true],
    [
      "終わりの --- が無く、本文にだけある",
      "---\ntitle: a\n\npublished: true\n",
      false,
    ],
    ["frontmatter が無い", "published: true\n", false],
  ])("%s", (_, text, expected) => {
    expect(isPublished(text)).toBe(expected);
  });
});

describe("hasLostPublished", () => {
  const fields = "title: a\npublished: true\ntags: [日記]\n";

  it.each([
    ["--- の前に空行がある", `\n---\n${fields}---\n本文\n`],
    ["--- の前に空白がある", ` ---\n${fields}---\n本文\n`],
    ["--- の前に文字がある", `あ---\n${fields}---\n本文\n`],
    ["--- と同じ行にある", "--- published: true\ntitle: a\n---\n"],
    ["---- と書いてある", `----\n${fields}----\n本文\n`],
    ["名前の後ろに空白がある", article("title: a\npublished : true\n")],
    ["名前を引用符で囲んである", article('title: a\n"published": true\n')],
    ["名前を ' で囲んである", article("title: a\n'published': true\n")],
    ["コロンが全角である", article("title: a\npublished： true\n")],
    ["全体が字下げしてある", article("  title: a\n  published: true\n")],
    ["全角の空白で字下げしてある", article("title: a\n　published: true\n")],
    ["{} で書いてある", article("{ title: a, published: true }\n")],
    [
      "複数行の {} で書いてある",
      article('{\n  "title": "a",\n  "published": true,\n}\n'),
    ],
    [
      "{} の行の途中にある",
      article("{title: a,\ntags: [b], published: true}\n"),
    ],
    [
      "終わりの --- が無く、published の前に空行がある",
      "---\ntitle: a\n\npublished: true\n\n本文\n",
    ],
    ["frontmatter の --- が無い", `${fields}\n本文\n`],
    ["値が引用符で囲んである", '----\npublished: "true"\n----\n'],
    ["値が True である", "----\npublished: True\n----\n"],
    ["値が TRUE で、コメントがある", "----\npublished: TRUE # 出す\n----\n"],
    ["CRLF である", "----\r\npublished: true\r\n----\r\n"],
    ["コードブロックの後ろにある", "```\nx\n```\npublished: true\n"],
  ])("%s", (_, text) => {
    expect(isPublished(text)).toBe(false);
    expect(hasLostPublished(text)).toBe(true);
  });

  it.each([
    ["読める下書き", article("title: a\n", "published: true\n")],
    ["公開中", article(fields)],
    ["壊れているが公開中と分かる", article(`x: [\n${fields}`)],
    ["壊れた下書き", article("title: [\npublished: false\n")],
    ["``` の中", "メモ\n\n```yaml\n---\npublished: true\n---\n```\n"],
    ["~~~ の中の ``` の後ろ", "~~~\n```\npublished: true\n~~~\n"],
    ["長い ```` の中の ``` の後ろ", "````\n```\npublished: true\n````\n"],
    ["文の途中", "`published: true` を書くと公開される\n"],
    ["41 行目", `${"メモ\n".repeat(40)}published: true\n`],
    ["別の名前", "unpublished: true\n"],
    ["別の値", "published: trueish\n"],
  ])("%s は対象にしない", (_, text) => {
    expect(hasLostPublished(text)).toBe(false);
  });
});

describe("setPublished と removePublished", () => {
  it("壊れていなければ、その項目だけを変える", () => {
    expect(setPublished(ARTICLE, true)).toBe(
      ARTICLE.replace("published: false # まだ", "published: true"),
    );
    expect(removePublished(ARTICLE)).toBe(
      ARTICLE.replace("published: false # まだ\n", ""),
    );
  });

  it("壊れていれば、frontmatter の published の行を全部変え、本文は変えない", () => {
    const text = article(
      "published: true\ntitle: [\npublished: true\n",
      "published: true\n",
    );
    expect(setPublished(text, false)).toBe(
      article(
        "published: false\ntitle: [\npublished: false\n",
        "published: true\n",
      ),
    );
    expect(removePublished(text)).toBe(
      article("title: [\n", "published: true\n"),
    );
  });

  it("取り下げた記事は、どの形でも公開中でなくなる", () => {
    for (const text of [
      article("published: true\n"),
      article("published: true\npublished: true\n"),
      "---\ntitle: a\npublished: true\n\n本文\n",
      "---\r\na: [\r\npublished: true\r\n---\r\n",
    ]) {
      expect(isPublished(text)).toBe(true);
      expect(isPublished(setPublished(text, false))).toBe(false);
      expect(isPublished(removePublished(text))).toBe(false);
    }
  });
});

describe("normalizeArticleText", () => {
  it.each([
    ["a\r\nb\rc", "a\nb\nc\n"],
    ["a\n\n\n", "a\n"],
    ["\ufeffa\n", "a\n"],
    ["", "\n"],
    ["a  \n\nb", "a  \n\nb\n"],
  ])("改行と BOM を揃える（%j）", (text, expected) => {
    expect(normalizeArticleText(text)).toBe(expected);
  });
});
