import { expect, it, describe as suite } from "vitest";
import {
  describe,
  MAX_DESCRIPTION,
  oneLine,
  redactor,
  relayName,
} from "./report";

suite("describe", () => {
  it("文と一覧をつなぎ、空の一覧は出さない", () => {
    expect(
      describe([
        "送りました",
        { label: "断ったリレー", items: ["a", "b"] },
        { label: "消さないリレー", items: [] },
      ]),
    ).toBe("送りました。断ったリレー: a、b");
  });

  it("長すぎるときは、長い一覧から「ほかN件」にして 140 字に収める", () => {
    const slugs = Array.from({ length: 30 }, (_, i) => `article-number-${i}`);
    const text = describe([
      { label: "失敗", items: slugs },
      { label: "断ったリレー", items: ["relay.example"] },
    ]);
    expect(text.length).toBeLessThanOrEqual(MAX_DESCRIPTION);
    expect(text).toMatch(/^失敗: article-number-0、.* ほか\d+件。/);
    expect(text).toContain("断ったリレー: relay.example");
  });

  it("1 件ずつにしても長ければ、終わりを切る", () => {
    const text = describe(["あ".repeat(200)]);
    expect(text).toHaveLength(MAX_DESCRIPTION);
    expect(text.endsWith("…")).toBe(true);
  });
});

suite("記録に出す文", () => {
  it("oneLine は改行と制御文字を空白にする", () => {
    expect(oneLine("a\n::error::b\u001b[0m")).toBe("a ::error::b [0m");
  });

  it("relayName はホストだけを返し、クエリの鍵を出さない", () => {
    expect(relayName("wss://relay.example/path?key=secret")).toBe(
      "relay.example",
    );
    expect(relayName("wss://")).toBe("（URL でないもの）");
  });

  it("redactor は設定された鍵を全部隠す", () => {
    const redact = redactor(["abc", "abcdef", undefined, ""]);
    expect(redact("1 abcdef 2 abc 3")).toBe("1 *** 2 *** 3");
  });
});
