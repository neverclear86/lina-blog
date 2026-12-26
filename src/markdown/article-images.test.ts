import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { markdownToHtml } from "satteri";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { articleImages } from "./article-images";

const NAME = `${"a".repeat(64)}.webp`;

let directory: string;

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "article-images-"));
  await sharp({
    create: { width: 40, height: 30, channels: 3, background: "#000" },
  })
    .webp()
    .toFile(join(directory, NAME));
});

afterAll(() => rm(directory, { recursive: true, force: true }));

async function render(markdown: string): Promise<string> {
  const plugin = articleImages(pathToFileURL(`${directory}/`));
  const { html } = await markdownToHtml(markdown, { hastPlugins: [plugin] });
  return html.trim();
}

describe("articleImages", () => {
  it.each([`https://ikili.pro/img/${NAME}`, `/img/${NAME}`])(
    "取り込んだ画像 %s に、大きさと遅延の読み込みを付ける",
    async (src) => {
      expect(await render(`![拠点](${src})`)).toBe(
        `<p><img src="${src}" alt="拠点" width="40" height="30" loading="lazy"></p>`,
      );
    },
  );

  it("2 枚目からの画像にも付ける", async () => {
    const image = `![](/img/${NAME})`;
    const html = await render(`${image}\n\n${image}\n`);
    expect(html.match(/ width="40" height="30" loading="lazy"/g)).toHaveLength(
      2,
    );
  });

  it.each(["https://example.com/a.webp", "../assets/a.webp"])(
    "ほかの画像 %s は変えない",
    async (src) => {
      expect(await render(`![絵](${src})`)).toBe(
        `<p><img src="${src}" alt="絵"></p>`,
      );
    },
  );

  it("取り込んだはずの画像が無ければ、例外を投げる", async () => {
    await expect(render(`![](/img/${"b".repeat(64)}.webp)`)).rejects.toThrow();
  });
});
