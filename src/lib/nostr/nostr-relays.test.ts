import { finalizeEvent, type NostrEvent } from "nostr-tools/pure";
import { hexToBytes } from "nostr-tools/utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTHOR_KEY, AUTHOR_PUBKEY, SIGNER_KEY } from "./fake-nostr";
import {
  DEFAULT_INDEX_RELAYS,
  fetchWriteRelays,
  parseRelayUrls,
} from "./nostr-relays";

/**
 * Stand-in for the global `WebSocket` that never reaches the network. A relay answers a `REQ` with
 * the events registered for its URL in `lists` and `EOSE`; one that is not registered stays
 * silent, and a URL containing `broken` fails with `error`.
 */
class FakeIndexSocket extends EventTarget {
  static lists = new Map<string, unknown[]>();
  static urls: string[] = [];
  static openCount = 0;

  private closed = false;

  constructor(readonly url: string) {
    super();
    FakeIndexSocket.urls.push(url);
    FakeIndexSocket.openCount += 1;
    const type = url.includes("broken") ? "error" : "open";
    queueMicrotask(() => this.dispatchEvent(new Event(type)));
  }

  send(data: string): void {
    const [type, subscription] = JSON.parse(data);
    const events = FakeIndexSocket.lists.get(this.url);
    if (type !== "REQ" || events === undefined) return;
    for (const event of events) this.reply(["EVENT", subscription, event]);
    this.reply(["EOSE", subscription]);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    FakeIndexSocket.openCount -= 1;
  }

  private reply(message: unknown): void {
    const event = new MessageEvent("message", {
      data: JSON.stringify(message),
    });
    queueMicrotask(() => this.dispatchEvent(event));
  }
}

const INDEX = "wss://index.example";
const LIMITS = { idleMs: 50, totalMs: 1000 };

/** A signed relay list (kind 10002), of the author unless another key is given. */
function relayList(
  tags: string[][],
  { createdAt = 100, key = AUTHOR_KEY, kind = 10002 } = {},
): NostrEvent {
  return finalizeEvent(
    { kind, created_at: createdAt, tags, content: "" },
    hexToBytes(key),
  );
}

function serve(url: string, ...events: unknown[]): void {
  FakeIndexSocket.lists.set(url, events);
}

const fetchFrom = (...relays: string[]) =>
  fetchWriteRelays(AUTHOR_PUBKEY, relays, LIMITS);

beforeEach(() => {
  FakeIndexSocket.lists = new Map();
  FakeIndexSocket.urls = [];
  FakeIndexSocket.openCount = 0;
  vi.stubGlobal("WebSocket", FakeIndexSocket);
});

afterEach(() => {
  expect(FakeIndexSocket.openCount).toBe(0);
  vi.unstubAllGlobals();
});

describe("parseRelayUrls", () => {
  it.each([undefined, "", " , "])("%j なら既定の読み出し先を返す", (value) => {
    expect(parseRelayUrls(value)).toEqual(DEFAULT_INDEX_RELAYS);
  });

  it("カンマで区切り、前後の空白と空の項目を落とす", () => {
    expect(parseRelayUrls(" wss://a.example ,,wss://b.example ")).toEqual([
      "wss://a.example",
      "wss://b.example",
    ]);
  });
});

describe("fetchWriteRelays", () => {
  it("r タグの第 3 要素が無いか write のものだけを、重複を除いて返す", async () => {
    serve(
      INDEX,
      relayList([
        ["r", "wss://a.example"],
        ["r", "wss://read.example", "read"],
        ["r", "ws://c.example", "write"],
        ["r", "wss://a.example", "write"],
        ["r", "https://x.example/wss://"],
        ["r"],
        ["p", "wss://p.example"],
      ]),
    );

    expect(await fetchFrom(INDEX)).toEqual({
      ok: true,
      relays: ["wss://a.example", "ws://c.example"],
    });
  });

  it("複数のリレーのうち created_at が最も新しいイベントを使う", async () => {
    serve(
      "wss://first.example",
      relayList([["r", "wss://new.example"]], { createdAt: 200 }),
    );
    serve("wss://second.example", relayList([["r", "wss://old.example"]]));

    expect(
      await fetchFrom("wss://first.example", "wss://second.example"),
    ).toEqual({ ok: true, relays: ["wss://new.example"] });
    expect(FakeIndexSocket.urls).toHaveLength(2);
  });

  it("created_at が同じなら id の小さいイベントを使う", async () => {
    const lists = ["wss://one.example", "wss://two.example"].map((url) =>
      relayList([["r", url]]),
    );
    serve(INDEX, ...lists);
    const [smallest] = lists.toSorted((a, b) => (a.id < b.id ? -1 : 1));

    expect(await fetchFrom(INDEX)).toEqual({
      ok: true,
      relays: [smallest.tags[0][1]],
    });
  });

  it("署名の合わないもの、ほかの人のもの、違う kind のもの、形の違うものは、新しくても使わない", async () => {
    const bad = [["r", "wss://bad.example"]];
    serve(
      INDEX,
      relayList([["r", "wss://ok.example"]]),
      { ...relayList(bad), created_at: 200 },
      { ...relayList([]), tags: bad },
      relayList(bad, { createdAt: 300, key: SIGNER_KEY }),
      {
        ...relayList(bad, { createdAt: 300, key: SIGNER_KEY }),
        pubkey: AUTHOR_PUBKEY,
      },
      relayList(bad, { createdAt: 300, kind: 3 }),
      null,
    );

    expect(await fetchFrom(INDEX)).toEqual({
      ok: true,
      relays: ["wss://ok.example"],
    });
  });

  it("write の r タグが無ければ成功と空の一覧を返す", async () => {
    serve(INDEX, relayList([["r", "wss://read.example", "read"]]));

    expect(await fetchFrom(INDEX)).toEqual({ ok: true, relays: [] });
  });

  it("どのリレーにも kind 10002 が無ければ失敗を返す", async () => {
    serve("wss://empty.example");

    expect(
      await fetchFrom("wss://empty.example", "wss://broken.example"),
    ).toEqual({
      ok: false,
      message: `No relay list (kind 10002) found for ${AUTHOR_PUBKEY}.`,
    });
  });

  it("応答しないリレーは時間の上限で閉じ、ほかのリレーの結果を使う", async () => {
    serve(INDEX, relayList([["r", "wss://write.example"]]));

    expect(await fetchFrom("wss://silent.example", INDEX)).toEqual({
      ok: true,
      relays: ["wss://write.example"],
    });
  });
});
