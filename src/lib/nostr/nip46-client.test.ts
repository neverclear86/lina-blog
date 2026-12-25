import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AUTHOR_PUBKEY,
  BUNKER_RELAY,
  CLIENT_KEY,
  FakeNostrSocket,
  nostr,
  SIGNER_PUBKEY,
} from "./fake-nostr";
import { type BunkerClient, openBunkerClient } from "./nip46-client";
import { openNip46Session } from "./nip46-message";

const template = (content: string) => ({
  kind: 30023,
  created_at: 1_700_000_000,
  tags: [["d", "hello"]],
  content,
});

let client: BunkerClient;

function open(): BunkerClient {
  const opened = openNip46Session(CLIENT_KEY, SIGNER_PUBKEY);
  if (!opened.ok) throw new Error(opened.message);
  client = openBunkerClient({
    session: opened.session,
    relays: [BUNKER_RELAY],
    secret: "s3cret",
    perms: "sign_event:30023",
    now: () => new Date(1_700_000_000_000),
    timeoutMs: 50,
  });
  return client;
}

beforeEach(() => {
  nostr.reset();
  vi.stubGlobal("WebSocket", FakeNostrSocket);
});

afterEach(() => {
  client.close();
  expect(nostr.open).toBe(0);
  vi.unstubAllGlobals();
});

describe("openBunkerClient", () => {
  it("1 本の接続で何度も署名し、公開鍵は 1 回だけ聞く", async () => {
    open();
    expect(await client.getPublicKey()).toEqual({
      ok: true,
      pubkey: AUTHOR_PUBKEY,
    });
    for (const content of ["a", "b", "c"]) {
      expect(await client.signEvent(template(content))).toMatchObject({
        ok: true,
        event: { ...template(content), pubkey: AUTHOR_PUBKEY },
      });
    }
    expect(nostr.urls).toEqual([BUNKER_RELAY]);
    expect(nostr.methods).toEqual([
      "get_public_key",
      "sign_event",
      "sign_event",
      "sign_event",
    ]);
  });

  it("署名役がこのクライアントを知らなければ、connect してから聞き直す", async () => {
    nostr.known = false;
    expect((await open().signEvent(template("a"))).ok).toBe(true);
    expect(nostr.connects).toEqual([
      [SIGNER_PUBKEY, "s3cret", "sign_event:30023"],
    ]);
  });

  it("最初の 1 件に応答が無ければ、残りは頼まずに失敗にする", async () => {
    nostr.answersLeft = 0;
    open();
    const results = [
      await client.getPublicKey(),
      await client.signEvent(template("a")),
      await client.signEvent(template("b")),
    ];
    expect(results.map(({ ok }) => ok)).toEqual([false, false, false]);
    expect(nostr.methods).toEqual(["get_public_key"]);
  });

  it("途中で応答が無くなっても、残りは頼まない", async () => {
    nostr.answersLeft = 2;
    open();
    expect((await client.signEvent(template("a"))).ok).toBe(true);
    expect((await client.signEvent(template("b"))).ok).toBe(false);
    expect((await client.signEvent(template("c"))).ok).toBe(false);
    expect(nostr.methods).toHaveLength(3);
  });

  it("公開鍵を断られたら、署名は頼まない", async () => {
    nostr.publicKeyError = "rejected: no";
    open();
    expect((await client.getPublicKey()).ok).toBe(false);
    expect((await client.signEvent(template("a"))).ok).toBe(false);
    expect(nostr.methods).toEqual(["get_public_key"]);
  });

  it("時間の限りは応答ごとに数え、全体では数えない", async () => {
    open();
    for (let i = 0; i < 4; i++) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      expect((await client.signEvent(template(String(i)))).ok).toBe(true);
    }
  });

  it("署名役がエラーを返した投稿だけを失敗にし、エラーの文は写さない", async () => {
    open();
    nostr.signError = "rejected: 本文の写し";
    expect(await client.signEvent(template("a"))).toEqual({
      ok: false,
      message: "sign_event: The signer answered an error (rejected).",
    });
    nostr.signError = undefined;
    expect((await client.signEvent(template("b"))).ok).toBe(true);
  });

  it("頼んだものと違う投稿に署名して返したら、失敗にする", async () => {
    nostr.alterSigned = (event) => ({ ...event, created_at: 1 });
    expect(await open().signEvent(template("a"))).toEqual({
      ok: false,
      message: "sign_event: The signed event is not the one asked for",
    });
  });
});
