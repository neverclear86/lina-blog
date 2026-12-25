import { describe, expect, it } from "vitest";
import {
  defaultsOf,
  joinScreen,
  parseTopics,
  readFields,
  splitForScreen,
  writeField,
  writeSponsor,
} from "./article-fields";

const TEXT = `---
title: "題名: #1"
tags: [技術, 日記]
zenn: true
topics:
  - nix
  - bun
---

最初の段落。

## 見出し
`;

describe("splitForScreen", () => {
  it.each([
    ["ふつうの記事", TEXT],
    ["空行の無い記事", "---\ntitle: a\n---\n本文\n"],
    ["本文の無い記事", "---\ntitle: a\n---\n\n"],
    ["frontmatter だけの記事", "---\ntitle: a\n---\n"],
    ["壊れた記事", "---\ntitle: [a\n---\n\n本文\n"],
    ["frontmatter の無い記事", "本文だけ\n"],
    ["末尾に改行の無い記事", "---\ntitle: a\n---\n\n本文"],
    ["末尾に改行の続く記事", "---\ntitle: a\n---\n\n本文\n\n\n"],
    ["空の文章", ""],
  ])("分けてつなぐと、1 文字も変わらない: %s", (_, text) => {
    expect(joinScreen(splitForScreen(text))).toBe(text);
  });

  it("本文だけを編集の欄に出す", () => {
    expect(splitForScreen(TEXT)).toMatchObject({
      body: "最初の段落。\n\n## 見出し",
      broken: false,
    });
  });

  it("YAML が壊れた記事は、丸ごと編集の欄に出す", () => {
    const text = "---\ntitle: [a\n---\n\n本文\n";
    expect(splitForScreen(text)).toEqual({
      head: "",
      body: text.trimEnd(),
      tail: "\n",
      broken: true,
    });
  });
});

describe("readFields と writeField", () => {
  const { head } = splitForScreen(TEXT);

  it("画面の欄を読む", () => {
    expect(readFields(head)).toMatchObject({
      title: "題名: #1",
      tags: ["技術", "日記"],
      topics: ["nix", "bun"],
      zenn: true,
      emoji: "",
      sponsorName: "",
    });
  });

  it("書いた欄の行だけが変わり、空にすると行が消える", () => {
    const changed = writeField(head, "title", "新しい題名");
    expect(changed).toBe(
      head.replace('title: "題名: #1"', "title: 新しい題名"),
    );
    expect(writeField(head, "zenn", false)).toBe(
      head.replace("zenn: true\n", ""),
    );
    expect(writeField(head, "topics", [])).toBe(
      head.replace("topics:\n  - nix\n  - bun\n", ""),
    );
  });

  it("提供の 2 つの欄を、1 つの項目に書く", () => {
    const written = writeSponsor(head, "会社", "https://example.com/");
    expect(readFields(written)).toMatchObject({
      sponsorName: "会社",
      sponsorUrl: "https://example.com/",
    });
    expect(writeSponsor(written, "", "")).toBe(head);
  });
});

it("空の欄には、サイトに出る値を見せる", () => {
  const { head, body } = splitForScreen(TEXT);
  expect(defaultsOf(head, body)).toEqual({
    emoji: "💻",
    description: "最初の段落。",
  });
});

it("タグは、空白と読点で区切り、頭の # と重なりを除く", () => {
  expect(parseTopics(" nix  bun、Astro,nix　日本語 ")).toEqual([
    "nix",
    "bun",
    "Astro",
    "日本語",
  ]);
  expect(parseTopics("#Minecraft ＃MOD C# #")).toEqual([
    "Minecraft",
    "MOD",
    "C#",
  ]);
});
