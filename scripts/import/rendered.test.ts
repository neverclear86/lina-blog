import { describe, expect, it } from "vitest";
import { findForbiddenOutput } from "./rendered";

const URL_A = "https://ikili.pro/img/a.webp";
const find = (body: string) =>
  findForbiddenOutput(body, (url) => url === URL_A);

describe("findForbiddenOutput", () => {
  it("使える HTML と、取り込んだ画像だけの本文では、何も返さない", () => {
    const body = `<aside class="note">

![図](${URL_A}) と \`<br>\` と 1 < 2

</aside>

<details open>
<summary><strong>題</strong> と <code>x</code></summary>

\`\`\`html
<img src="x.png">
\`\`\`

</details>
`;

    expect(find(body)).toEqual([]);
  });

  it("参照形式と脚注の中の画像も調べる", () => {
    expect(
      find(`![図][a] と注[^1]\n\n[a]: b.webp\n\n[^1]: ![](c.webp)\n`),
    ).toEqual(["b.webp", "c.webp"]);
  });

  it.each([
    ["行の中のタグ", "あ<br>い", "<br>"],
    ["属性の付いた箱", '<aside class="note" onclick="x()">', undefined],
    ["使えるタグの後ろのタグ", "<details><script>x</script>", "<script>"],
    ["コメント", "<!-- 秘密 -->", undefined],
    ["閉じていない参照の定義の中のタグ", "[r]: a(<br>", "<br>"],
  ])("%s を見つける", (_name, body, tag) => {
    expect(find(`${body}\n`)).toEqual([tag ?? body]);
  });
});
