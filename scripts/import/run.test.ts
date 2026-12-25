import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { splitArticle } from "../../src/lib/article/article-text";
import { parseFrontmatterYaml } from "../../src/lib/article/frontmatter-yaml";
import { blogSchema } from "../../src/lib/blog/blog-schema";
import { importCommand } from "./run";

const A = "20261225-aaaaaa";
const B = "20261225-bbbbbb";

let root: string;
let from: string;
let to: string;
let photo: Buffer;

beforeAll(async () => {
  photo = await sharp({
    create: { width: 40, height: 30, channels: 3, background: "#e8731a" },
  })
    .png()
    .toBuffer();
});

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "lina-import-"));
  from = join(root, "lina-articles");
  to = join(root, "lina-blog");
  mkdirSync(join(from, "articles"), { recursive: true });
  mkdirSync(to);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function put(path: string, content: string | Uint8Array) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

/** Writes `index.md` with the fields that a published article needs, unless `fields` has others. */
function putArticle(slug: string, fields: string, body: string) {
  put(
    `lina-articles/articles/${slug}/index.md`,
    `---\npublished: true\n${fields}---\n${body}`,
  );
}

const FIELDS =
  "title: 猫カメラ\ntags: [制作記]\ndate: 2026-12-25T21:00:00+09:00\n";

/** Writes a value as JSON, which YAML reads as the same value, with every character escaped. */
function yamlJson(value: unknown): string {
  return JSON.stringify(value).replace(
    /[^\x20-\x7e]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

async function run(...args: string[]) {
  const lines: string[] = [];
  const { output, exitCode } = await importCommand(
    ["--from", from, ...args],
    to,
    (line) => lines.push(line),
  );
  expect(output).toMatch(/^[^\n]+\n$/);
  const report: { ok: boolean; description: string } = JSON.parse(output);
  expect(exitCode).toBe(report.ok ? 0 : 1);
  return { ...report, log: lines.join("\n") };
}

/** The files under `directory`, by path from it. */
function list(directory: string): string[] {
  return existsSync(directory)
    ? readdirSync(directory, { recursive: true, encoding: "utf8" }).sort()
    : [];
}

function readPost(slug: string) {
  const text = readFileSync(join(to, `src/content/blog/${slug}.md`), "utf8");
  const parts = splitArticle(text);
  if (parts === null) throw new Error("No frontmatter.");
  const values = parseFrontmatterYaml(parts.yaml) as Record<string, unknown>;
  return { values, body: parts.body };
}

describe("importCommand", () => {
  it("公開中の記事に空の項目の値を入れ、画像の URL を元の画像のハッシュにする", async () => {
    putArticle(A, FIELDS, "\n猫を撮るカメラです。\n\n![猫](cat.png)\n");
    put(`lina-articles/articles/${A}/cat.png`, photo);
    put(`lina-articles/articles/${A}/unused.png`, photo.subarray(0, 60));

    const report = await run();

    expect(report).toMatchObject({
      ok: true,
      description: "記事 1 本を取り込みました。",
    });
    const hash = createHash("sha256").update(photo).digest("hex");
    const { values, body } = readPost(A);
    expect(body).toBe(
      `\n猫を撮るカメラです。\n\n![猫](https://ikili.pro/img/${hash}.webp)\n`,
    );
    expect(blogSchema.parse(values)).toEqual({
      title: "猫カメラ",
      slug: A,
      date: new Date("2026-12-25T12:00:00Z"),
      tags: ["制作記"],
      emoji: "🎬",
      description: "猫を撮るカメラです。",
    });
    expect(values).not.toHaveProperty("published");
    expect(list(join(to, "public/img"))).toEqual([`${hash}.webp`]);
    const image = readFileSync(join(to, `public/img/${hash}.webp`));
    expect((await sharp(image).metadata()).format).toBe("webp");
  });

  it("YAML で意味を持つ文字のある題名と、任意の項目を、そのまま渡す", async () => {
    const title = `猫: "#1" と '2026-12-25' \\ {x}`;
    putArticle(
      A,
      `title: ${JSON.stringify(title)}\ntags: [技術, 日記]\ndate: 2026-12-25\nemoji: 🐈\ntopics: [cat, "42"]\nsponsor:\n  name: ねこ\n  url: https://example.com/\ndescription: "true"\nzenn: true\n`,
      "本文\n",
    );

    expect((await run()).ok).toBe(true);

    const { values } = readPost(A);
    expect(values.zenn).toBe(true);
    expect(blogSchema.parse(values)).toMatchObject({
      title,
      topics: ["cat", "42"],
      sponsor: { name: "ねこ", url: "https://example.com/" },
      description: "true",
    });
  });

  it.each([
    ["日付だけの題名", { title: "2026-12-25" }],
    ["時刻まである題名", { title: "2026-12-25 21:00:00" }],
    ["数と真偽値と空の書き方の説明", { description: "null" }],
    ["改行のある長い説明", { description: `${"あ".repeat(50)}\n---\n: b` }],
    [
      "日付のトピックと提供",
      { topics: ["2026-12-25"], sponsor: { name: "1" } },
    ],
    ["制御文字と行の区切り", { title: "a\u0085b\u2028c\u007f\ufeffd" }],
    ["<< という題名", { title: "<<" }],
  ])("%s を、文字のまま渡す", async (_name, values) => {
    const fields = Object.entries({
      title: "a",
      tags: ["日記"],
      date: "2026-12-25",
      ...values,
    }).map(([name, value]) => `${name}: ${yamlJson(value)}\n`);
    putArticle(A, fields.join(""), "本文\n");

    expect(await run()).toMatchObject({ ok: true });

    expect(blogSchema.parse(readPost(A).values)).toMatchObject(values);
  });

  it("下書きは、壊れていても無視する", async () => {
    putArticle(A, FIELDS, "本文\n");
    put(`lina-articles/articles/${B}/index.md`, "---\ntitle: [\n---\n<br>\n");
    put("lina-articles/articles/20261225-cccccc/memo.txt", "x");

    const report = await run();

    expect(report.ok).toBe(true);
    expect(report.log).toContain(
      `${B}: 先頭の設定を読めないので、下書きとして扱いました。`,
    );
    expect(report.log).not.toContain("cccccc");
    expect(list(join(to, "src/content/blog"))).toEqual([`${A}.md`]);
  });

  it("記事を 1 本も書いていないリポジトリは、0 本として読む", async () => {
    rmSync(join(from, "articles"), { recursive: true });
    put("lina-articles/README.md", "# lina-articles\n");
    put(`lina-blog/src/content/blog/${B}.md`, "old");

    const report = await run();

    expect(report.ok).toBe(true);
    expect(list(join(to, "src/content/blog"))).toEqual([]);
  });

  it("前に取り込んだ記事と画像を消してから書き、記事のリポジトリは変えない", async () => {
    putArticle(A, FIELDS, "本文\n");
    put(`lina-blog/src/content/blog/${B}.md`, "old");
    put("lina-blog/public/img/old.webp", "old");
    const before = list(from);

    await run();

    expect(list(join(to, "src/content/blog"))).toEqual([`${A}.md`]);
    expect(list(join(to, "public/img"))).toEqual([]);
    expect(list(from)).toEqual(before);
  });

  it("公開中の記事が 1 本も無くても、成功する", async () => {
    expect(await run()).toMatchObject({
      ok: true,
      description: "記事 0 本を取り込みました。",
    });
  });

  it("--local では、画像の URL に ikili.pro を付けない", async () => {
    putArticle(A, FIELDS, "![猫](cat.png)\n");
    put(`lina-articles/articles/${A}/cat.png`, photo);

    await run("--local");

    expect(readPost(A).body).toMatch(
      /^!\[猫\]\(\/img\/[0-9a-f]{64}\.webp\)\n$/,
    );
  });

  it("公開中でない記事へのリンクは、知らせるだけにする", async () => {
    putArticle(A, FIELDS, `[前](https://ikili.pro/blog/${B}/)\n`);

    const report = await run();

    expect(report.ok).toBe(true);
    expect(report.log).toContain(
      `${A}: リンク先の記事 ${B} は公開中ではありません。`,
    );
  });

  describe("問題のある記事が 1 本でもあれば、何も書かずに失敗する", () => {
    beforeEach(() => {
      put(`lina-blog/src/content/blog/${B}.md`, "old");
      putArticle(B, FIELDS, "本文\n");
    });

    afterEach(() => {
      expect(readFileSync(join(to, `src/content/blog/${B}.md`), "utf8")).toBe(
        "old",
      );
    });

    it.each([
      ["date が無い", "title: a\ntags: [日記]\n", "本文\n", "公開日"],
      ["YAML が壊れている", "title: [\n", "本文\n", "先頭の設定"],
      ["画像が無い", FIELDS, "![](none.webp)\n", "none.webp"],
      ["使えない HTML がある", FIELDS, "あ<br>い\n", "<br>"],
      [
        "Sätteri だけが HTML と読む",
        FIELDS,
        "[r]: a(<br>\n",
        "本文の「<br>」は使えません",
      ],
      ["先頭のコードの中にタグがある", FIELDS, "\n    <br>\n", "字下げ"],
    ])("%s", async (_name, fields, body, reason) => {
      putArticle(A, fields, body);

      const report = await run();

      expect(report.ok).toBe(false);
      expect(report.description).toContain(`${A}: `);
      expect(report.description).toContain(reason);
    });

    it("ビルドが読めない形になる値がある", async () => {
      // In UTC it is in the year 10000, which has no ISO 8601 form of four digits.
      const date = "date: 9999-12-31T23:59:59-09:00\n";
      putArticle(A, `title: a\ntags: [日記]\n${date}`, "本文\n");

      const report = await run();

      expect(report.ok).toBe(false);
      expect(report.description).toContain(
        `${A}: 先頭の設定を、サイトが読める形に書けません。`,
      );
    });

    it.each([
      ["--- の前に空行がある", `\n---\npublished: true\n${FIELDS}---\n`],
      ["---- と書いてある", `----\npublished: true\n${FIELDS}----\n`],
      ["名前の後ろに空白がある", `---\npublished : true\n${FIELDS}---\n`],
    ])(
      "先頭が崩れていて、公開中かどうか分からない: %s",
      async (_name, text) => {
        put(`lina-articles/articles/${A}/index.md`, `${text}本文\n`);

        const report = await run();

        expect(report.ok).toBe(false);
        expect(report.description).toContain(
          `${A}: 先頭の --- の書き方が崩れています。`,
        );
      },
    );

    it.each(['"true"', "yes", "ture", "1"])(
      "published が true でも false でもない: %s",
      async (value) => {
        const text = `---\npublished: ${value}\n${FIELDS}---\n本文\n`;
        put(`lina-articles/articles/${A}/index.md`, text);

        const report = await run();

        expect(report.ok).toBe(false);
        expect(report.description).toContain(`${A}: published は`);
      },
    );

    it("画像が途中で切れている", async () => {
      putArticle(A, FIELDS, "![](cat.png)\n");
      put(`lina-articles/articles/${A}/cat.png`, photo.subarray(0, 60));

      expect((await run()).description).toContain(
        "画像「cat.png」を読めません",
      );
    });

    it("UTF-8 でない", async () => {
      const text = `---\npublished: true\n${FIELDS}---\n`;
      put(
        `lina-articles/articles/${A}/index.md`,
        Buffer.concat([Buffer.from(text), Buffer.from([0x93, 0xfa, 0x0a])]),
      );

      expect((await run()).description).toContain("UTF-8");
    });

    it("index.md がシンボリックリンクである", async () => {
      put("secret.md", "---\npublished: true\n---\n");
      mkdirSync(join(from, "articles", A));
      symlinkSync(
        join(root, "secret.md"),
        join(from, "articles", A, "index.md"),
      );

      expect((await run()).description).toContain("普通のファイル");
    });

    it("説明は 140 字に収め、ほかに問題のある記事の数を残す", async () => {
      putArticle(
        A,
        `title: a\ntags: [日記]\nemoji: ${"あ".repeat(9)}\n`,
        "a\n",
      );
      putArticle("20261225-cccccc", "title: a\n", "a\n");
      put(`lina-articles/articles/${A}/${"長".repeat(40)}.png`, photo);
      putArticle(
        "20261225-000000",
        FIELDS,
        `![](${"https://example.com/".repeat(9)})\n`,
      );

      const { description } = await run();

      expect([...description].length).toBeLessThanOrEqual(140);
      expect(description).toMatch(/ほか 2 本にも問題があります。$/);
    });
  });

  it("Node.js だけで動く（import に .ts が付いている）", () => {
    const { status, stdout } = spawnSync(
      process.execPath,
      [
        fileURLToPath(new URL("./main.ts", import.meta.url)),
        "--from",
        join(root, "none"),
      ],
      { encoding: "utf8" },
    );

    expect(JSON.parse(stdout).description).toBe("記事を取り込めませんでした。");
    expect(status).toBe(1);
  });

  it.each([
    ["記事のリポジトリでない場所", ["--from", "/nonexistent"]],
    ["知らない引数", ["--force"]],
  ])("%s では、理由を記録して失敗する", async (_name, args) => {
    const report = await run(...args);

    expect(report).toMatchObject({
      ok: false,
      description: "記事を取り込めませんでした。",
    });
    expect(report.log).not.toBe("");
  });
});
