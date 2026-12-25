import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { npubEncode } from "nostr-tools/nip19";
import { finalizeEvent, verifyEvent } from "nostr-tools/pure";
import { hexToBytes } from "nostr-tools/utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AUTHOR_KEY,
  AUTHOR_PUBKEY,
  BUNKER_URL,
  CLIENT_KEY,
  FakeNostrSocket,
  FakeStore,
  nostr,
  SIGNER_PUBKEY,
} from "../../src/lib/nostr/fake-nostr";
import { articleText, FakeZenn } from "./fake-deliver";
import { type DeliverEnv, type DeliverOptions, deliverCommand } from "./run";

const A = "20261225-aaaaaa";
const B = "20261225-bbbbbb";
const TOKEN = "zenn-t0ken";
const BODY = "公開する前の本文";
const HTTP_ERROR = 500;

const ENV: DeliverEnv = {
  NOSTR_BUNKER_URL: BUNKER_URL,
  NOSTR_CLIENT_KEY: CLIENT_KEY,
  NOSTR_INDEX_RELAYS: "wss://index.example",
  ZENN_GITHUB_TOKEN: TOKEN,
};

let root: string;
let articles: string;
let known: string;
let zenn: FakeZenn;
let x: FakeStore;
let y: FakeStore;
let clock: number;
let log: string[];

function publish(
  slug: string,
  options?: Parameters<typeof articleText>[1],
): void {
  writeFileSync(
    join(articles, `${slug}.md`),
    articleText(slug, { body: BODY, ...options }),
  );
}

const withdraw = (slug: string) => rmSync(join(articles, `${slug}.md`));

async function command(
  argv: string[],
  env: DeliverEnv = ENV,
  options: DeliverOptions = {},
) {
  clock += 60;
  const { output, exitCode } = await deliverCommand(argv, env, {
    articles,
    npub: npubEncode(AUTHOR_PUBKEY),
    fetchImpl: zenn.fetch,
    limits: { timeoutMs: 50, relay: { idleMs: 50, totalMs: 2000 } },
    now: () => new Date(clock * 1000),
    log: (line) => log.push(line),
    ...options,
  });
  expect(output).toMatch(/^[^\n]+\n$/);
  // Nothing printed holds a secret or the text of an article.
  for (const text of [output, ...log]) {
    for (const secret of [BUNKER_URL, "s3cret", CLIENT_KEY, TOKEN, BODY]) {
      expect(text).not.toContain(secret);
    }
  }
  return { ...JSON.parse(output), exitCode };
}

const run = (env?: DeliverEnv, options?: DeliverOptions) =>
  command(["run", "--known", known], env, options);

const contents = (store: FakeStore) =>
  store.posts.map((event) => event.tags[0][1]).sort();

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "deliver-run-"));
  articles = join(root, "blog");
  mkdirSync(articles);
  known = join(root, "known.txt");
  writeFileSync(known, `${A}\n${B}\n`);
  zenn = new FakeZenn();
  clock = 1_800_000_000;
  log = [];
  nostr.reset();
  nostr.writeRelays = ["wss://x.example", "wss://y.example"];
  x = new FakeStore();
  y = new FakeStore();
  nostr.stores = { "wss://x.example": x, "wss://y.example": y };
  vi.stubGlobal("WebSocket", FakeNostrSocket);
});

afterEach(() => {
  expect(nostr.open).toBe(0);
  vi.unstubAllGlobals();
  rmSync(root, { recursive: true, force: true });
});

describe("run", () => {
  it("公開、更新、取り下げを Nostr と Zenn に揃え、変わりが無ければ何も送らない", async () => {
    publish(A, { zenn: true });
    publish(B);
    expect(await run()).toEqual({
      nostr: { ok: true, description: "4 件を送りました" },
      zenn: {
        ok: true,
        description: "Zenn に送りました（転載 1、非公開 0）",
      },
      exitCode: 0,
    });
    expect(contents(x)).toEqual([A, B]);
    expect(contents(y)).toEqual([A, B]);
    expect(x.posts.every(verifyEvent)).toBe(true);
    expect(Object.keys(zenn.files)).toEqual([`articles/${A}.md`]);

    const posted = nostr.posted.length;
    nostr.methods = [];
    zenn.requests = [];
    const nothing = { ok: true, description: "変わりはありません" };
    expect(await run()).toEqual({ nostr: nothing, zenn: nothing, exitCode: 0 });
    expect(nostr.posted).toHaveLength(posted);
    expect(nostr.methods).toEqual([]);
    expect(zenn.requests.filter((request) => !/^GET/.test(request))).toEqual(
      [],
    );
    // A file that is as it should be is not read.
    expect(zenn.requests.filter((request) => /blobs/.test(request))).toEqual(
      [],
    );

    withdraw(A);
    expect((await run()).exitCode).toBe(0);
    expect(contents(x)).toEqual([B]);
    expect(zenn.files[`articles/${A}.md`]).toContain("published: false");
    expect(zenn.commits).toHaveLength(2);

    publish(A, { zenn: true });
    expect((await run()).exitCode).toBe(0);
    expect(contents(y)).toEqual([A, B]);
    expect(zenn.files[`articles/${A}.md`]).toContain("published: true");
  });

  it("e タグだけを見るリレーからも消える", async () => {
    y.options.idsOnly = true;
    publish(A);
    publish(B);
    await run();
    withdraw(A);
    expect((await run()).nostr.ok).toBe(true);
    expect(contents(x)).toEqual([B]);
    expect(contents(y)).toEqual([B]);
  });

  it("ほかの道具で編集された投稿があっても、ほかのリレーからは消し、残ることを知らせる", async () => {
    publish(A);
    await run();
    const edited = finalizeEvent(
      { kind: 30023, created_at: clock + 1, tags: [["d", A]], content: "" },
      hexToBytes(AUTHOR_KEY),
    );
    expect(y.take(edited)).toBeNull();
    withdraw(A);
    const { nostr: report } = await run();
    expect(report).toEqual({
      ok: true,
      description: `取り下げた後も、ほかの道具の投稿が残る記事: ${A}。1 件を送りました`,
    });
    expect(x.posts).toEqual([]);
    expect(y.posts).toEqual([edited]);
    expect(y.deletions).toEqual([]);
  });

  it("書き込み先が 5 つより多くても、全部に送る", async () => {
    nostr.stores = Object.fromEntries(
      Array.from({ length: 7 }, (_, i) => [
        `wss://r${i}.example`,
        new FakeStore(),
      ]),
    );
    nostr.writeRelays = Object.keys(nostr.stores);
    publish(A);
    await run();
    expect(Object.values(nostr.stores).map(contents)).toEqual(
      Array.from({ length: 7 }, () => [A]),
    );
  });

  it("署名役には 1 本の接続で頼む", async () => {
    publish(A);
    publish(B);
    await run();
    expect(
      nostr.urls.filter((url) => url === "wss://bunker.example"),
    ).toHaveLength(1);
    expect(nostr.methods).toEqual([
      "get_public_key",
      "sign_event",
      "sign_event",
    ]);
  });

  it("後から足したリレーには、署名役が止まっていても署名済みの投稿を送る", async () => {
    nostr.writeRelays = ["wss://x.example"];
    publish(A);
    await run();
    nostr.writeRelays = ["wss://x.example", "wss://y.example"];
    nostr.answersLeft = 0;
    expect((await run()).nostr.ok).toBe(true);
    expect(y.posts).toEqual(x.posts);
  });

  it("件数を切るリレーでも、古い記事まで読んで二重に送らない", async () => {
    x.options.pageSize = 2;
    for (const slug of [A, B, "20261225-cccccc"]) publish(slug);
    await run();
    const posted = nostr.posted.length;
    await run();
    expect(nostr.posted).toHaveLength(posted);
  });

  it("読めないリレーと断るリレーと消さないリレーを知らせ、1 つに出ていれば成功にする", async () => {
    nostr.stores["wss://closed.example"] = new FakeStore({ closes: true });
    nostr.stores["wss://no.example"] = new FakeStore({ refuses: true });
    y.options.keeps = true;
    nostr.writeRelays = Object.keys(nostr.stores);
    publish(A);
    publish(B);
    await run();
    withdraw(B);
    await run();
    const { nostr: report } = await run();
    expect(report.ok).toBe(true);
    expect(report.description).toContain("読めなかったリレー: closed.example");
    expect(report.description).toContain("断ったリレー: no.example");
    expect(report.description).toContain("消さないリレー: y.example");
    expect(
      nostr.posted.some(({ relay }) => relay === "wss://closed.example"),
    ).toBe(false);
  });

  it.each([[{ closes: true }], [{ drops: true }], [{ hangs: true }]])(
    "どのリレーも読めなければ（%j）、何も送らずに失敗にする",
    async (options) => {
      x.options = options;
      y.options = options;
      publish(A, { zenn: true });
      const report = await run();
      expect(report.nostr.ok).toBe(false);
      expect(report.zenn.ok).toBe(true);
      expect(report.exitCode).toBe(1);
      expect(nostr.posted).toEqual([]);
    },
  );

  it("どのリレーも受け取らなければ、記事の slug を出して失敗にする", async () => {
    x.options.refuses = true;
    y.options.refuses = true;
    publish(A);
    const { nostr: report } = await run();
    expect(report).toEqual({
      ok: false,
      description: `どのリレーにも出せていない記事: ${A}。断ったリレー: x.example、y.example`,
    });
  });

  it("署名役が答えなければ Nostr だけを失敗にし、Zenn には送る", async () => {
    nostr.answersLeft = 0;
    publish(A, { zenn: true });
    publish(B);
    const report = await run();
    expect(report).toMatchObject({
      nostr: { ok: false },
      zenn: { ok: true },
      exitCode: 1,
    });
    expect(nostr.methods).toEqual(["get_public_key"]);
    expect(nostr.posted).toEqual([]);
  });

  it("署名役の公開鍵がサイトの npub と違えば、署名を頼まずに失敗にする", async () => {
    nostr.publicKey = SIGNER_PUBKEY;
    publish(A);
    const { nostr: report } = await run();
    expect(report.ok).toBe(false);
    expect(report.description).toContain("公開鍵が、サイトの npub と違います");
    expect(nostr.methods).toEqual(["get_public_key"]);
  });

  it("GitHub が断っても、Nostr には送る", async () => {
    zenn.intercept = () => new Response(BODY, { status: HTTP_ERROR });
    publish(A, { zenn: true });
    expect(await run()).toMatchObject({
      nostr: { ok: true },
      zenn: { ok: false },
      exitCode: 1,
    });
  });

  it("読んだ後に zenn-contents が進んだら、書かずに失敗にする", async () => {
    zenn.intercept = (request) =>
      request.startsWith("PATCH")
        ? new Response("", { status: 422 })
        : undefined;
    publish(A, { zenn: true });
    const { zenn: report } = await run();
    expect(report.ok).toBe(false);
    expect(report.description).toContain("ほかの変更と重なり");
    expect(zenn.files).toEqual({});
  });

  it("手で書いた Zenn の記事と slug が重なったら、その記事だけを失敗にする", async () => {
    const byHand = "---\npublished: true\n---\n手で書いた\n";
    zenn.files = { [`articles/${A}.md`]: byHand };
    publish(A, { zenn: true });
    publish(B, { zenn: true });
    const { zenn: report } = await run();
    expect(report.ok).toBe(false);
    expect(report.description).toContain(`slug が重なった記事: ${A}`);
    expect(zenn.files[`articles/${A}.md`]).toBe(byHand);
    expect(zenn.files[`articles/${B}.md`]).toContain("published: true");
  });

  it("履歴に無い記事を消すことになるときは、どちらにも何も送らない", async () => {
    publish(A);
    await run();
    const posted = nostr.posted.length;
    withdraw(A);
    publish(B, { zenn: true });
    writeFileSync(known, `${B}\n`);
    const report = await run();
    expect(report.nostr).toEqual(report.zenn);
    expect(report.nostr.ok).toBe(false);
    expect(report.nostr.description).toContain(A);
    expect(nostr.posted).toHaveLength(posted);
    expect(zenn.files).toEqual({});
  });

  it("一覧のファイルが無ければ、空の履歴とみなさずに失敗にする", async () => {
    rmSync(known);
    const report = await run();
    expect(report.exitCode).toBe(1);
    expect(nostr.urls).toEqual([]);
  });

  it("記事が読めなければ、その名前だけを出して何も送らない", async () => {
    writeFileSync(join(articles, `${A}.md`), `---\n${BODY}: [\n---\n`);
    const report = await run();
    expect(report.nostr).toEqual({
      ok: false,
      description: `読めない記事: ${A}`,
    });
    expect(nostr.urls).toEqual([]);
  });

  it("予期しないエラーも JSON で返し、エラーの文は出さない", async () => {
    publish(A);
    const report = await run(ENV, {
      now: () => {
        throw new Error(BODY);
      },
    });
    expect(report.nostr.ok).toBe(false);
    expect(report.zenn.ok).toBe(true);
  });
});

describe("鍵の設定", () => {
  const SKIPPED = { ok: true, description: "まだ設定されていません" };

  it.each([[{}], [{ NOSTR_BUNKER_URL: "", ZENN_GITHUB_TOKEN: "" }]])(
    "鍵が無ければ（%j）、つながずに飛ばして成功にする",
    async (env) => {
      publish(A, { zenn: true });
      expect(await run(env)).toEqual({
        nostr: SKIPPED,
        zenn: SKIPPED,
        exitCode: 0,
      });
      expect(nostr.urls).toEqual([]);
      expect(zenn.requests).toEqual([]);
    },
  );

  it.each([
    [{ NOSTR_BUNKER_URL: BUNKER_URL }, "NOSTR_CLIENT_KEY"],
    [{ NOSTR_CLIENT_KEY: CLIENT_KEY }, "NOSTR_BUNKER_URL"],
    [
      { NOSTR_CLIENT_KEY: CLIENT_KEY, NOSTR_BUNKER_URL: "bunker://x" },
      "NOSTR_BUNKER_URL",
    ],
    [{ NOSTR_CLIENT_KEY: "x", NOSTR_BUNKER_URL: BUNKER_URL }, "鍵の形"],
  ])("Nostr の片方だけか、形の違う設定は失敗にする", async (env, words) => {
    publish(A);
    const report = await run(env);
    expect(report.nostr.ok).toBe(false);
    expect(report.nostr.description).toContain(words);
    expect(report.zenn).toEqual(SKIPPED);
    expect(nostr.posted).toEqual([]);
  });
});

describe("check", () => {
  let clone: string;
  const check = (env?: DeliverEnv) =>
    command(["check", "--history", clone, "--known", known], env);

  beforeEach(() => {
    clone = join(root, "clone");
    mkdirSync(join(clone, "articles", A), { recursive: true });
    writeFileSync(join(clone, "articles", A, "index.md"), "a");
    const git = (...args: string[]) =>
      execFileSync("git", ["-C", clone, ...args], { stdio: "ignore" });
    git("init");
    git("add", "-A");
    git(
      ...["-c", "user.name=test", "-c", "user.email=test@example.com"],
      ...["-c", "commit.gpgsign=false", "commit", "-m", "first"],
    );
    rmSync(known);
  });

  it("何も送らずに一覧を書き、取り下げる記事を知らせる", async () => {
    writeFileSync(known, `${A}\n`);
    publish(A, { zenn: true });
    await run();
    const posted = nostr.posted.length;
    withdraw(A);
    zenn.requests = [];
    expect(await check()).toEqual({
      ok: true,
      description: `取り下げる記事: ${A}`,
      exitCode: 0,
    });
    expect(readFileSync(known, "utf8")).toBe(`${A}\n`);
    expect(nostr.posted).toHaveLength(posted);
    expect(zenn.requests.filter((request) => !/^GET/.test(request))).toEqual(
      [],
    );
  });

  it.each([
    ["Nostr", { ...ENV, ZENN_GITHUB_TOKEN: "" }],
    ["Zenn", { ZENN_GITHUB_TOKEN: TOKEN }],
  ])("%s に履歴に無い記事が出ていれば失敗にする", async (_, env) => {
    writeFileSync(known, "");
    publish(B, { zenn: true });
    await run();
    withdraw(B);
    const report = await check(env);
    expect(report).toMatchObject({ ok: false, exitCode: 1 });
    expect(report.description).toContain(B);
  });

  it("鍵がどれも無くても、サイトを止めない", async () => {
    const report = await check({
      NOSTR_BUNKER_URL: "",
      NOSTR_CLIENT_KEY: "",
      ZENN_GITHUB_TOKEN: "",
    });
    expect(report).toMatchObject({ ok: true, exitCode: 0 });
    expect(readFileSync(known, "utf8")).toBe(`${A}\n`);
    expect(nostr.urls).toEqual([]);
    expect(zenn.requests).toEqual([]);
  });

  it("Nostr と Zenn が読めなくても、サイトを止めない", async () => {
    x.options.closes = true;
    y.options.closes = true;
    zenn.intercept = () => new Response("", { status: 500 });
    const report = await check();
    expect(report).toMatchObject({ ok: true, exitCode: 0 });
    expect(report.description).toContain("Nostr は確かめられませんでした");
    expect(report.description).toContain("Zenn は確かめられませんでした");
  });

  it("履歴が読めなければ失敗にし、一覧を書かない", async () => {
    clone = join(root, "none");
    expect(await check()).toMatchObject({ ok: false, exitCode: 1 });
    expect(() => readFileSync(known)).toThrow();
  });
});

describe("引数", () => {
  it.each([
    [[]],
    [["check", "--known", "k"]],
    [["check", "--history", "h"]],
    [["deliver", "--known", "k"]],
    [["check", "--unknown"]],
  ])("%j は使い方を記録に出して失敗にする", async (argv) => {
    expect(await command(argv)).toMatchObject({ ok: false, exitCode: 1 });
    expect(log.join()).toContain("使い方");
  });

  it("run の引数が違うときは、run の形で返す", async () => {
    expect(await command(["run"])).toMatchObject({
      nostr: { ok: false },
      zenn: { ok: false },
      exitCode: 1,
    });
  });
});
