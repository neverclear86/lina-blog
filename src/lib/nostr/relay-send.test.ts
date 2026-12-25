import { finalizeEvent, type NostrEvent } from "nostr-tools/pure";
import { hexToBytes } from "nostr-tools/utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTHOR_KEY, FakeNostrSocket, FakeStore, nostr } from "./fake-nostr";
import { sendEvents } from "./relay-send";

const RELAY = "wss://store.example";
const LIMITS = { idleMs: 50, totalMs: 1000 };

function post(slug: string, createdAt: number): NostrEvent {
  return finalizeEvent(
    { kind: 30023, created_at: createdAt, tags: [["d", slug]], content: slug },
    hexToBytes(AUTHOR_KEY),
  );
}

beforeEach(() => {
  nostr.reset();
  vi.stubGlobal("WebSocket", FakeNostrSocket);
});

afterEach(() => {
  expect(nostr.open).toBe(0);
  vi.unstubAllGlobals();
});

describe("sendEvents", () => {
  it("1 本の接続で全部を送り、断られたものだけを accepted: false にする", async () => {
    const store = new FakeStore();
    store.posts = [post("b", 500)];
    nostr.stores[RELAY] = store;
    const events = [post("a", 100), post("b", 200), post("c", 300)];
    const results = await sendEvents(RELAY, events, LIMITS);
    expect(results.map(({ accepted }) => accepted)).toEqual([
      true,
      false,
      true,
    ]);
    expect(results[1].message).toBe("The relay refused the event (replaced).");
    expect(nostr.urls).toEqual([RELAY]);
  });

  it("もう持っていると答えたリレーは、受け取ったとみなす", async () => {
    nostr.accepts[RELAY] = false;
    nostr.okMessages[RELAY] = "duplicate: already have this event";
    const [result] = await sendEvents(RELAY, [post("a", 100)], LIMITS);
    expect(result.accepted).toBe(true);
  });

  it("答えないリレーには 1 件だけ送り、残りも失敗にする", async () => {
    nostr.stores[RELAY] = new FakeStore({ hangs: true });
    const results = await sendEvents(
      RELAY,
      [post("a", 100), post("b", 200)],
      LIMITS,
    );
    expect(results).toMatchObject([
      { accepted: false, message: "No answer for 50 ms." },
      { accepted: false, message: "No answer for 50 ms." },
    ]);
    expect(nostr.posted).toHaveLength(1);
  });

  it("送るものが無ければ、つながない", async () => {
    expect(await sendEvents(RELAY, [], LIMITS)).toEqual([]);
    expect(nostr.urls).toEqual([]);
  });
});
