import { ChangeSet, Text } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { textChanges } from "./text-changes";

/** Applies the changes as the editor does. */
function apply(from: string, to: string): string {
  const doc = Text.of(from.split("\n"));
  return ChangeSet.of(textChanges(from, to), doc.length).apply(doc).toString();
}

describe("textChanges", () => {
  it.each([
    ["同じ文章", "あ\nい\n", "あ\nい\n"],
    ["途中の行を直す", "あ\nいう\nえ\n", "あ\nいxう\nえ\n"],
    ["行を足す", "あ\nえ\n", "あ\nい\nう\nえ\n"],
    ["行を消す", "あ\nい\nう\nえ\n", "あ\nえ\n"],
    ["先頭に足す", "い\n", "あ\nい\n"],
    ["末尾に足す", "あ", "あ\nい"],
    ["末尾の行を消す", "あ\nい", "あ"],
    ["末尾の改行を足す", "あ", "あ\n"],
    ["末尾の改行を消す", "あ\n", "あ"],
    ["空にする", "あ\nい\n", ""],
    ["空から書く", "", "あ\nい\n"],
    ["絵文字を替える", "👩‍💻あ", "👨‍💻あ"],
  ])("%s", (_, from, to) => {
    expect(apply(from, to)).toBe(to);
  });

  it("離れた 2 か所を直すと、間の行には触らない", () => {
    expect(textChanges("あ\nい\nう\nえ\n", "あx\nい\nう\nえx\n")).toEqual([
      { from: 1, to: 1, insert: "x" },
      { from: 7, to: 7, insert: "x" },
    ]);
  });

  it("どんな 2 つの文章でも、替えた結果が同じになる", () => {
    let seed = 7;
    const random = (limit: number) => {
      seed = (Math.imul(seed, 48271) >>> 0) % 2147483647;
      return seed % limit;
    };
    const make = () =>
      Array.from({ length: random(7) }, () =>
        "あいう😀ab".slice(random(3), 3 + random(4)),
      ).join("\n");
    for (let round = 0; round < 3000; round++) {
      const from = make();
      const to = make();
      expect(apply(from, to), JSON.stringify([from, to])).toBe(to);
    }
  });
});
