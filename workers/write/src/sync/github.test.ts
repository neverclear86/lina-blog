import { describe, expect, it, vi } from "vitest";
import { FakeClock } from "./fake-page";
import { openGitHub } from "./github";
import type { GitHub, GitHubResult } from "./ports";

const ROOT = "https://api.github.com/repos/someone/articles";
const TOKEN = "github_pat_test";
const [A, B, C] = ["a", "b", "c"].map((it) => it.repeat(40)) as [
  string,
  string,
  string,
];

type Answer = () => Response | Promise<Response>;

const json = (body: unknown, init?: ResponseInit) => Response.json(body, init);
const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const utf8 = (text: string) => new TextEncoder().encode(text);

/** Opens a repository whose requests are answered by `"<METHOD> <path>"`, and 599 for others. */
function open(answers: Record<string, Answer> = {}) {
  const clock = new FakeClock();
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const path = String(input).slice(ROOT.length);
    const answer = answers[`${init?.method} ${path}`];
    return answer?.() ?? new Response("unknown", { status: 599 });
  });
  const github = openGitHub({
    token: TOKEN,
    repository: "someone/articles",
    clock,
    fetch,
  });
  /** The payload of the last request. */
  const sent = () => JSON.parse(String(fetch.mock.lastCall?.[1]?.body));
  return { github, clock, fetch, sent };
}

const value = <T>(result: GitHubResult<T>): T => {
  if (!result.ok) throw new Error(JSON.stringify(result.failure));
  return result.value;
};

describe("要求の形", () => {
  it("鍵を付け、キャッシュを使わずに main を読む", async () => {
    const { github, fetch } = open({
      "GET /git/ref/heads/main": () => json({ object: { sha: A } }),
    });
    expect(value(await github.readMain())).toBe(A);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe(`${ROOT}/git/ref/heads/main`);
    expect(init).toMatchObject({ method: "GET", cache: "no-store" });
    expect(new Headers(init?.headers).get("authorization")).toBe(
      `Bearer ${TOKEN}`,
    );
    expect(init?.body).toBeUndefined();
  });

  it("コミットの木と、木の全部のファイルを読む", async () => {
    const entry = (path: string, mode: string, type: string) => ({
      ...{ path, mode, type },
      sha: B,
    });
    const { github } = open({
      [`GET /git/commits/${A}`]: () => json({ sha: A, tree: { sha: B } }),
      [`GET /git/trees/${B}?recursive=1`]: () =>
        json({
          truncated: false,
          tree: [
            entry("articles", "040000", "tree"),
            entry("articles/a/index.md", "100644", "blob"),
            entry("articles/a/link.md", "120000", "blob"),
            entry("run.sh", "100755", "blob"),
            entry("module", "160000", "commit"),
          ],
        }),
    });
    expect(value(await github.readCommit(A))).toEqual({ tree: B });
    expect(value(await github.readTree(B))).toEqual([
      { path: "articles/a/index.md", sha: B, regular: true },
      { path: "articles/a/link.md", sha: B, regular: false },
      { path: "run.sh", sha: B, regular: true },
      { path: "module", sha: B, regular: false },
    ]);
  });

  it("途中で切られた木は、失敗にする", async () => {
    const { github } = open({
      [`GET /git/trees/${B}?recursive=1`]: () =>
        json({ truncated: true, tree: [] }),
    });
    expect(await github.readTree(B)).toMatchObject({
      ok: false,
      failure: { kind: "other" },
    });
  });

  it("画像を base64 で送り、読んだときに同じバイト列に戻す", async () => {
    const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 7) % 256);
    const lines = base64(bytes).replace(/.{60}/g, "$&\n");
    const { github, sent } = open({
      "POST /git/blobs": () => json({ sha: A }, { status: 201 }),
      [`GET /git/blobs/${A}`]: () =>
        json({ encoding: "base64", content: lines }),
    });
    expect(value(await github.createBlob(bytes))).toBe(A);
    expect(sent()).toEqual({ encoding: "base64", content: base64(bytes) });
    expect(value(await github.readBytes(A))).toEqual(bytes);
  });

  it.each([
    ["日本語と絵文字", "題🎬\r\n本文\n"],
    ["BOM", "\uFEFF---\n"],
    ["空", ""],
  ])("UTF-8 の文章をそのまま読む: %s", async (_, text) => {
    const { github } = open({
      [`GET /git/blobs/${A}`]: () =>
        json({ encoding: "base64", content: base64(utf8(text)) }),
    });
    expect(value(await github.readText(A))).toBe(text);
  });

  it("UTF-8 でない文章は null にし、読めなかったことにはしない", async () => {
    const { github } = open({
      [`GET /git/blobs/${A}`]: () =>
        json({ encoding: "base64", content: base64(new Uint8Array([0xff])) }),
    });
    expect(await github.readText(A)).toEqual({ ok: true, value: null });
  });

  it("木、コミットを作り、force を付けずに main を進める", async () => {
    const { github, sent } = open({
      "POST /git/trees": () => json({ sha: B }, { status: 201 }),
      "POST /git/commits": () => json({ sha: C }, { status: 201 }),
      "PATCH /git/refs/heads/main": () => json({ object: { sha: C } }),
    });
    const changes = [
      { path: "a.md", text: "題🎬\uD83C\n" },
      { path: "a.png", sha: A },
      { path: "b.md", sha: null },
    ];
    expect(value(await github.createTree(A, changes))).toBe(B);
    const blob = { mode: "100644", type: "blob" };
    expect(sent()).toEqual({
      base_tree: A,
      tree: [
        // Half of a surrogate pair cannot be written in UTF-8.
        { path: "a.md", ...blob, content: "題🎬\uFFFD\n" },
        { path: "a.png", ...blob, sha: A },
        { path: "b.md", ...blob, sha: null },
      ],
    });
    const commit = { message: "a\n", tree: B, parent: A };
    expect(value(await github.createCommit(commit))).toBe(C);
    expect(sent()).toEqual({ message: "a\n", tree: B, parents: [A] });
    expect(await github.moveMain(C)).toEqual({ ok: true, value: null });
    expect(sent()).toEqual({ sha: C, force: false });
  });

  it.each([
    ["identical", "same"],
    ["ahead", "ahead"],
    ["behind", "behind"],
    ["diverged", "diverged"],
  ])("2 つのコミットの前後: %s", async (status, order) => {
    const { github } = open({
      [`GET /compare/${A}...${B}?per_page=1`]: () => json({ status }),
    });
    expect(value(await github.compare(A, B))).toBe(order);
  });

  it("コミットの一覧と、ステータスを読む", async () => {
    const date = "2026-12-25T00:00:00Z";
    const status = {
      context: "site",
      state: "success",
      description: null,
      target_url: "https://example.com/run",
      created_at: date,
    };
    const { github } = open({
      [`GET /commits?sha=${A}&per_page=100&page=2`]: () =>
        json([{ sha: B, commit: { message: "a\n", committer: { date } } }]),
      [`GET /commits/${A}/status?per_page=100`]: () =>
        json({ state: "success", statuses: [status] }),
    });
    expect(value(await github.listCommits(A, 2))).toEqual([
      { sha: B, message: "a\n", date: Date.parse(date) },
    ]);
    expect(value(await github.readStatuses(A))).toEqual([
      {
        context: "site",
        state: "success",
        description: "",
        url: "https://example.com/run",
        date: Date.parse(date),
      },
    ]);
  });
});

describe("失敗の分け方", () => {
  const MAIN = "GET /git/ref/heads/main";
  const message = "Update is not a fast forward";

  it.each<[string, number, object]>([
    ["鍵が使えない", 401, { kind: "key" }],
    ["権限が無い", 403, { kind: "permission" }],
    ["断られた", 422, { kind: "refused", message }],
    ["GitHub の故障", 502, { kind: "other", status: 502, message }],
  ])("%s", async (_, status, failure) => {
    const { github } = open({ [MAIN]: () => json({ message }, { status }) });
    expect(await github.readMain()).toEqual({ ok: false, failure });
  });

  it("JSON でない失敗も、番号で分ける", async () => {
    const { github } = open({
      [MAIN]: () => new Response("<html>", { status: 503 }),
    });
    expect(await github.readMain()).toEqual({
      ok: false,
      failure: { kind: "other", status: 503, message: "" },
    });
  });

  it.each<[string, number, Record<string, string>, string, number]>([
    ["429 と待つ秒数", 429, { "retry-after": "120" }, "", 120],
    ["429 だけ", 429, {}, "", 60],
    ["待つ秒数のある 403", 403, { "retry-after": "0" }, "", 0],
    [
      "残り 0 の 403",
      403,
      { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "+600" },
      "",
      600,
    ],
    [
      "戻る時刻が過ぎている",
      403,
      { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "-600" },
      "",
      60,
    ],
    [
      "遠すぎる時刻",
      403,
      { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "+90000" },
      "",
      3600,
    ],
    [
      "本文にだけ書かれた上限",
      403,
      {},
      "You have exceeded a secondary rate limit.",
      60,
    ],
  ])("上限と、待つ時刻: %s", async (_, status, given, text, seconds) => {
    const headers = new Headers(given);
    const { github, clock } = open({
      [MAIN]: () => json({ message: text }, { status, headers }),
    });
    const reset = headers.get("x-ratelimit-reset");
    if (reset !== null) {
      const at = clock.now() / 1000 + Number(reset);
      headers.set("x-ratelimit-reset", String(at));
    }
    expect(await github.readMain()).toEqual({
      ok: false,
      failure: { kind: "limit", until: clock.now() + seconds * 1000 },
    });
  });

  it("404 は、リポジトリが見えるかで分ける", async () => {
    const lost = () => json({ message: "Not Found" }, { status: 404 });
    const path = `GET /git/commits/${A}`;
    const seen = open({ [path]: lost, "GET ": () => json({ id: 1 }) });
    expect(await seen.github.readCommit(A)).toEqual({
      ok: false,
      failure: { kind: "missing" },
    });
    const gone = open({ [path]: lost, "GET ": lost });
    expect(await gone.github.readCommit(A)).toEqual({
      ok: false,
      failure: { kind: "repository" },
    });
    const unclear = open({ [path]: lost });
    expect(await unclear.github.readCommit(A)).toMatchObject({
      failure: { kind: "other", status: 599 },
    });
  });

  it("届かなければ、投げずに伝える", async () => {
    const { github } = open({
      [MAIN]: () => Promise.reject(new TypeError("Failed to fetch")),
    });
    expect(await github.readMain()).toEqual({
      ok: false,
      failure: { kind: "unreachable" },
    });
  });

  it.each<[string, (github: GitHub) => Promise<unknown>, number]>([
    ["ふつうの要求", (github) => github.readMain(), 30_000],
    ["画像を送る", (github) => github.createBlob(new Uint8Array([1])), 60_000],
    ["画像を読む", (github) => github.readBytes(A), 60_000],
    ["文章を読む", (github) => github.readText(A), 30_000],
  ])("時間切れで打ち切る: %s", async (_, ask, ms) => {
    const { github, clock, fetch } = open();
    fetch.mockImplementation(
      (_, init) =>
        new Promise((_, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(init.signal?.reason),
          );
        }),
    );
    const ended = vi.fn();
    const asked = ask(github).then((result) => {
      ended();
      return result;
    });
    await clock.pass(ms - 1);
    expect(ended).not.toHaveBeenCalled();
    await clock.pass(1);
    expect(await asked).toEqual({
      ok: false,
      failure: { kind: "unreachable" },
    });
  });

  it("返事が来たら、時計を残さない", async () => {
    const { github, clock } = open({
      [MAIN]: () => json({ object: { sha: A } }),
    });
    await github.readMain();
    expect(clock.waiting).toEqual([]);
  });

  it.each<[string, Answer]>([
    ["JSON でない", () => new Response("<html>")],
    ["SHA が無い", () => json({ object: {} })],
    ["形が違う", () => json([])],
    ["SHA でない", () => json({ object: { sha: "main" } })],
  ])("読めない返事を、成功にしない: %s", async (_, answer) => {
    const { github } = open({ [MAIN]: answer });
    expect(await github.readMain()).toMatchObject({
      ok: false,
      failure: { kind: "other", status: null },
    });
  });

  it("失敗に、鍵を入れない", async () => {
    const { github } = open();
    expect(JSON.stringify(await github.readMain())).not.toContain(TOKEN);
  });
});
