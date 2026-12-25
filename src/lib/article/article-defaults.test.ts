import { describe, expect, it } from "vitest";
import { applyArticleDefaults } from "./article-defaults";

/** The description made from `body` for an article that has none. */
function description(body: string): unknown {
  return applyArticleDefaults({ title: "題名", tags: ["日記"] }, body)
    .description;
}

describe("applyArticleDefaults", () => {
  it.each([
    [["制作記", "技術"], "🎬"],
    [["技術"], "💻"],
    [["日記"], "📔"],
    [["ほか"], undefined],
    [undefined, undefined],
  ])("emoji は先頭の種類で決まる（%j）", (tags, emoji) => {
    expect(applyArticleDefaults({ tags, emoji: null }, "").emoji).toBe(emoji);
  });

  it("空の topics と sponsor を省き、ほかの項目は変えない", () => {
    expect(
      applyArticleDefaults(
        {
          title: "a",
          tags: ["技術"],
          emoji: "🐈",
          description: "説明",
          topics: null,
          sponsor: null,
          date: null,
          zenn: true,
        },
        "本文",
      ),
    ).toEqual({
      title: "a",
      tags: ["技術"],
      emoji: "🐈",
      description: "説明",
      date: null,
      zenn: true,
    });
    expect(
      applyArticleDefaults({ topics: ["a"], sponsor: { name: "b" } }, ""),
    ).toMatchObject({ topics: ["a"], sponsor: { name: "b" } });
  });

  it.each([
    ["見出しの後の最初の段落", "\n## 見出し\n\n最初\n\n次\n", "最初"],
    [
      "強調とリンクとコードと取り消し線",
      "**太字**と*斜体*と[リンク](https://a.b/ '題')と`co*de`と~~消し~~\n",
      "太字と斜体とリンクとco*deと消し",
    ],
    [
      "参照形式のリンク",
      "[文][a]と[a]と[注意]\n\n[a]: https://a.b/\n",
      "文とaと[注意]",
    ],
    ["脚注の印", "文[^1]。\n\n[^1]: 注\n", "文。"],
    [
      "URL と文字参照とエスケープ",
      "\\*a &amp; &#x3042; <https://a.b/>\n",
      "*a & あ https://a.b/",
    ],
    [
      "日本語の改行は詰め、英語の改行は空白にする",
      "日本\n語 and\nmore\n",
      "日本語 and more",
    ],
    [
      "画像だけ、動画だけの段落は飛ばす",
      "![図](a.webp)\n\nhttps://youtu.be/x\n\n文\n",
      "文",
    ],
    [
      "コードと引用と箇条書きは段落とみなさない",
      "```\ncode\n```\n\n> 引用\n\n- 項目\n\n文\n",
      "文",
    ],
    ["段落が無ければ題名", "## 見出しだけ\n", "題名"],
  ])("description: %s", (_, body, expected) => {
    expect(description(body)).toBe(expected);
  });

  it("description は書記素で 120 字に切る", () => {
    expect(description("👩‍👩‍👧".repeat(130))).toBe("👩‍👩‍👧".repeat(120));
    expect(description("あ".repeat(120))).toBe("あ".repeat(120));
  });
});
