import { afterEach, describe, expect, it, vi } from "vitest";
import { tryConnection } from "./key";

const clock = { now: () => 0, after: () => () => {} };
const connection = { repository: "someone/articles", token: "github_pat_x" };

/** Answers every request that works, except those whose path ends with a key of `refused`. */
function stubGitHub(refused: Record<string, number> = {}) {
  const sent: string[] = [];
  vi.stubGlobal("fetch", async (address: string) => {
    const path = address.replace(/^.*\/repos\/someone\/articles/, "");
    sent.push(path);
    const status = Object.entries(refused).find(([end]) =>
      path.endsWith(end),
    )?.[1];
    if (status !== undefined) return Response.json({ message: "" }, { status });
    const body = {
      ref: "refs/heads/main",
      sha: "a".repeat(40),
      object: { type: "commit", sha: "a".repeat(40) },
      tree: { sha: "b".repeat(40) },
      statuses: [],
    };
    return Response.json(body);
  });
  return sent;
}

afterEach(() => vi.unstubAllGlobals());

describe("tryConnection", () => {
  it("全部できる鍵には、直す所が無い", async () => {
    stubGitHub();

    expect(await tryConnection(connection, clock)).toEqual([]);
  });

  it("鍵が違うと、それだけを出す", async () => {
    stubGitHub({ "": 401 });

    expect(await tryConnection(connection, clock)).toEqual([
      "鍵が違います。GitHub で作った鍵を、もう一度写してください。",
    ]);
  });

  it("リポジトリが見えないと、名前を出す", async () => {
    stubGitHub({ "": 404 });

    const [reason] = await tryConnection(connection, clock);

    expect(reason).toContain("someone/articles が見えません");
  });

  it("main ブランチが無いと、準備を求める", async () => {
    stubGitHub({ "/heads/main": 409 });

    const [reason] = await tryConnection(connection, clock);

    expect(reason).toContain("main ブランチがありません");
  });

  it("足りない権限を、両方とも出す", async () => {
    stubGitHub({ "/git/blobs": 403, "per_page=100": 403 });

    expect(await tryConnection(connection, clock)).toEqual([
      "書き込めません。Contents を Read and write にしてください。",
      "公開の結果を読めません。Commit statuses を Read-only にしてください。",
    ]);
  });

  it.each([
    ["リポジトリの形が違う", { ...connection, repository: "articles" }],
    ["鍵に全角の文字がある", { ...connection, token: "github＿pat" }],
  ])("%s ときは、何も送らない", async (_name, wrong) => {
    const sent = stubGitHub();

    expect(await tryConnection(wrong, clock)).toHaveLength(1);
    expect(sent).toEqual([]);
  });
});
