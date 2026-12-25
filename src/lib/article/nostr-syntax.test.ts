import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { htmlTokens } from "./article-syntax";
import { convertToNostrMarkdown } from "./nostr-syntax";

const SAMPLE = readFileSync(
  new URL("../../markdown/sample.md", import.meta.url),
  "utf8",
);

describe("convertToNostrMarkdown", () => {
  it("HTML の無い本文は変えない", () => {
    const body = '\n\n`<aside class="note">`\n\n```html\n<details>\n```\n\n\n';
    expect(convertToNostrMarkdown(body)).toBe(body);
  });

  it("aside を引用にし、中のコードと空行も引用に入れる", () => {
    expect(
      convertToNostrMarkdown(
        '前\n\n<aside class="note">\n\n文\n\n```html\n<b>\n\n  x\n```\n\n- a\n  - b\n\n</aside>\n\n\n後\n',
      ),
    ).toBe(
      "前\n\n> 文\n>\n> ```html\n> <b>\n>\n>   x\n> ```\n>\n> - a\n>   - b\n\n後\n",
    );
  });

  it("details を太字の題と中身にする", () => {
    expect(
      convertToNostrMarkdown(
        "<details>\n<summary>a*b <strong>太字</strong> <code>&lt;p&gt;</code></summary>\n\n中身\n\n</details>\n\n<details open>\n<summary>次</summary>\n\nx\n\n</details>\n",
      ),
    ).toBe("**a\\*b 太字 `<p>`**\n\n中身\n\n**次**\n\nx\n");
  });

  it("空行の無い前後の文章とつながらない", () => {
    expect(
      convertToNostrMarkdown('前\n<aside class="note">\n中\n</aside>\n後\n'),
    ).toBe("前\n\n> 中\n\n後\n");
    expect(
      convertToNostrMarkdown("<details><summary>題</summary>中</details>後\n"),
    ).toBe("**題**\n\n中\n\n後\n");
  });

  it("入れ子にしたもの", () => {
    expect(
      convertToNostrMarkdown(
        '<aside class="warning">\n\n<details>\n<summary>題</summary>\n\n中\n\n</details>\n\n</aside>\n',
      ),
    ).toBe("> **題**\n>\n> 中\n");
  });

  it("箇条書きと引用の中にあるもの", () => {
    expect(
      convertToNostrMarkdown(
        '- <aside class="note">\n\n  a\n\n  b\n\n  </aside>\n\n  c\n- <details>\n  <summary>題</summary>\n\n  d\n\n  </details>\n',
      ),
    ).toBe("- > a\n  >\n  > b\n\n  c\n- **題**\n\n  d\n");
    expect(
      convertToNostrMarkdown(
        '> <aside class="note">\n>\n> a\n>\n> </aside>\n>\n> b\n',
      ),
    ).toBe("> > a\n>\n> b\n");
  });

  it("見本の記事を変えると HTML が残らず、もう一度変えても同じになる", () => {
    expect(htmlTokens(SAMPLE)).not.toEqual([]);
    const converted = convertToNostrMarkdown(SAMPLE);
    expect(htmlTokens(converted)).toEqual([]);
    expect(convertToNostrMarkdown(converted)).toBe(converted);
    expect(converted).toContain("> 注記は、本文から少し離れた一言に使う。");
  });
});
