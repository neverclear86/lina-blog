import { describe, expect, it, vi } from "vitest";
import { readBlobText, readTreeFiles } from "./github-read";

const REPO = "neverclear86/zenn-contents";
const GIT = `https://api.github.com/repos/${REPO}/git`;
const COMMIT = "1".repeat(40);
const TREE = "2".repeat(40);
const BLOB = "3".repeat(40);

const stub = (answers: Record<string, unknown>) =>
  vi.fn<typeof fetch>(async (input) => {
    const body = answers[String(input).replace(GIT, "")];
    return body === undefined
      ? new Response("no", { status: 500 })
      : Response.json(body);
  });

const entry = (path: string, mode = "100644", type = "blob") => ({
  path,
  mode,
  type,
  sha: BLOB,
});

const tree = (body: unknown) =>
  stub({
    [`/commits/${COMMIT}`]: { tree: { sha: TREE } },
    [`/trees/${TREE}?recursive=1`]: body,
  });

const source = { token: "t0ken", repo: REPO };

describe("readTreeFiles", () => {
  it("普通のファイルだけを返し、ディレクトリとシンボリックリンクは除く", async () => {
    const fetchImpl = tree({
      truncated: false,
      tree: [
        entry("articles", "040000", "tree"),
        entry("articles/a.md"),
        entry("articles/link.md", "120000"),
      ],
    });
    expect(
      await readTreeFiles({ ...source, commit: COMMIT }, fetchImpl),
    ).toEqual({ ok: true, files: [{ path: "articles/a.md", sha: BLOB }] });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["途中で切れた一覧", { truncated: true, tree: [] }],
    ["一覧の無い答え", {}],
    ["失敗した答え", undefined],
  ])("%s は失敗にする", async (_, body) => {
    const result = await readTreeFiles(
      { ...source, commit: COMMIT },
      tree(body),
    );
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("t0ken");
  });
});

describe("readBlobText", () => {
  it("改行の入った base64 を UTF-8 の文章に戻す", async () => {
    const base64 = Buffer.from("日本語の本文\n").toString("base64");
    const fetchImpl = stub({
      [`/blobs/${BLOB}`]: {
        encoding: "base64",
        content: `${base64.slice(0, 8)}\n${base64.slice(8)}\n`,
      },
    });
    expect(await readBlobText({ ...source, sha: BLOB }, fetchImpl)).toEqual({
      ok: true,
      text: "日本語の本文\n",
    });
  });

  it("base64 でない答えは失敗にする", async () => {
    const fetchImpl = stub({
      [`/blobs/${BLOB}`]: { encoding: "none", content: "" },
    });
    expect((await readBlobText({ ...source, sha: BLOB }, fetchImpl)).ok).toBe(
      false,
    );
  });
});
