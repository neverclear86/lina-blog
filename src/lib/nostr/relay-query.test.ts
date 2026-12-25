import { finalizeEvent, type NostrEvent } from "nostr-tools/pure";
import { hexToBytes } from "nostr-tools/utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AUTHOR_KEY,
  AUTHOR_PUBKEY,
  FakeNostrSocket,
  FakeStore,
  type FakeStoreOptions,
  nostr,
  SIGNER_KEY,
} from "./fake-nostr";
import { queryAllEvents } from "./relay-query";

const RELAY = "wss://store.example";
const LIMITS = { idleMs: 50, totalMs: 1000 };

function post(slug: string, createdAt: number, key = AUTHOR_KEY): NostrEvent {
  return finalizeEvent(
    { kind: 30023, created_at: createdAt, tags: [["d", slug]], content: slug },
    hexToBytes(key),
  );
}

function serve(posts: NostrEvent[], options: FakeStoreOptions = {}): FakeStore {
  const store = new FakeStore(options);
  store.posts = posts;
  nostr.stores[RELAY] = store;
  return store;
}

const read = (kind = 30023) =>
  queryAllEvents(RELAY, { pubkey: AUTHOR_PUBKEY, kind }, LIMITS);

async function readSlugs(): Promise<string[]> {
  const result = await read();
  if (!result.ok) throw new Error(result.message);
  return result.events.map((event) => event.content).sort();
}

beforeEach(() => {
  nostr.reset();
  vi.stubGlobal("WebSocket", FakeNostrSocket);
});

afterEach(() => {
  expect(nostr.open).toBe(0);
  vi.unstubAllGlobals();
});

describe("queryAllEvents", () => {
  it("件数を黙って切るリレーからも、until で続きを読んで全部を返す", async () => {
    const store = serve(
      ["a", "b", "c", "d", "e"].map((slug, i) => post(slug, 100 + i)),
      { pageSize: 2 },
    );
    expect(await readSlugs()).toEqual(["a", "b", "c", "d", "e"]);
    expect(store.reads).toBeGreaterThan(2);
    expect(nostr.urls).toEqual([RELAY]);
  });

  it("until には、受け取った中で最も古い created_at をそのまま入れる", async () => {
    serve([post("a", 100), post("b", 200)]);
    await readSlugs();
    expect(nostr.queries.map(({ filter }) => filter.until)).toEqual([
      undefined,
      100,
    ]);
  });

  it("切れ目で同じ秒の投稿が分かれても、取りこぼさない", async () => {
    serve([post("a", 100), post("b", 100), post("c", 200)], { pageSize: 2 });
    expect(await readSlugs()).toEqual(["a", "b", "c"]);
  });

  it("投稿が無いリレーは、空で読めたとする", async () => {
    serve([]);
    expect(await read()).toEqual({ ok: true, events: [] });
  });

  it.each([
    ["CLOSED", { closes: true }, "auth-required"],
    ["途中の切断", { drops: true }, "Connection closed."],
    ["EOSE が来ないままの沈黙", { hangs: true }, "No answer for 50 ms."],
  ])("%s は失敗にし、途中までの投稿を返さない", async (_, options, reason) => {
    serve([post("a", 100)], options);
    const result = await read();
    expect(result).toEqual({
      ok: false,
      message: expect.stringContaining(reason),
    });
  });

  it("2 回目の答えの途中で切れたときも失敗にする", async () => {
    const store = serve([post("a", 100), post("b", 200)], { pageSize: 1 });
    const answer = store.answer.bind(store);
    store.answer = (filter) => {
      store.options.drops = store.reads === 1;
      return answer(filter);
    };
    expect((await read()).ok).toBe(false);
  });

  it("署名の合わない投稿、ほかの人の投稿、違う kind の投稿を捨てる", async () => {
    const forged = { ...post("forged", 300), content: "changed" };
    const others = post("others", 300, SIGNER_KEY);
    const store = serve([]);
    const note = finalizeEvent(
      { kind: 1, created_at: 300, tags: [], content: "note" },
      hexToBytes(AUTHOR_KEY),
    );
    store.answer = () => [forged, others, note, post("mine", 100)];
    expect(await readSlugs()).toEqual(["mine"]);
  });

  it("終わらない答えは、全体の時間で打ち切って失敗にする", async () => {
    vi.stubGlobal(
      "WebSocket",
      class extends FakeNostrSocket {
        // A wait between the pages lets the timers run.
        override send(data: string): void {
          setTimeout(() => super.send(data), 1);
        }
      },
    );
    const store = serve([]);
    let at = 1_000_000;
    store.answer = () => [post(`p${at}`, at--)];
    const result = await queryAllEvents(
      RELAY,
      { pubkey: AUTHOR_PUBKEY, kind: 30023 },
      { idleMs: 50, totalMs: 100 },
    );
    expect(result).toEqual({
      ok: false,
      message: "Not finished after 100 ms.",
    });
  });

  it("URL でないリレーは、投げずに失敗にする", async () => {
    const result = await queryAllEvents(
      "not a url",
      { pubkey: AUTHOR_PUBKEY, kind: 5 },
      LIMITS,
    );
    expect(result).toEqual({ ok: false, message: "Invalid relay URL." });
  });
});
