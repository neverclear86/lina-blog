/**
 * Test double for the global `WebSocket`: a NIP-46 bunker and the relays of Nostr, none of
 * which reach the network. Tests install {@link FakeNostrSocket} with
 * `vi.stubGlobal("WebSocket", FakeNostrSocket)`, call `nostr.reset()` before each test, and
 * read what happened from {@link nostr}. The Worker never imports this file.
 *
 * The relay {@link BUNKER_RELAY} is the bunker's: it answers `connect`, and `get_public_key`
 * with the author's key, and signs `sign_event` with it, so the author's key differs from the
 * remote signer's.
 * Every other relay answers a `REQ` of kind 10002 with the author's relay list and an `EVENT`
 * with `OK`. A relay in `nostr.stores` also keeps events, as {@link FakeStore} says.
 */
import { decrypt, encrypt, getConversationKey } from "nostr-tools/nip44";
import {
  compareEvents,
  type EventTemplate,
  finalizeEvent,
  getPublicKey,
  type NostrEvent,
} from "nostr-tools/pure";
import { hexToBytes } from "nostr-tools/utils";

/** The Worker's NIP-46 client key (`NOSTR_CLIENT_KEY`). */
export const CLIENT_KEY = "01".repeat(32);
/** The key of the remote signer in the bunker URL. */
export const SIGNER_KEY = "02".repeat(32);
/** The key that signs the articles, which `get_public_key` tells. */
export const AUTHOR_KEY = "03".repeat(32);
export const CLIENT_PUBKEY = getPublicKey(hexToBytes(CLIENT_KEY));
export const SIGNER_PUBKEY = getPublicKey(hexToBytes(SIGNER_KEY));
export const AUTHOR_PUBKEY = getPublicKey(hexToBytes(AUTHOR_KEY));

/** The relay of the bunker URL. */
export const BUNKER_RELAY = "wss://bunker.example";

/** The bunker URL that the Worker is configured with in tests. */
export const BUNKER_URL = `bunker://${SIGNER_PUBKEY}?relay=${BUNKER_RELAY}&secret=s3cret`;

/** The author's write relays that a test starts with. */
export const WRITE_RELAYS = ["wss://write-a.example", "wss://write-b.example"];

const CONVERSATION_KEY = getConversationKey(
  hexToBytes(SIGNER_KEY),
  CLIENT_PUBKEY,
);

/** How a {@link FakeStore} departs from a relay that behaves. */
export type FakeStoreOptions = {
  /** The most events of one answer; the rest is cut without telling. */
  pageSize?: number;
  /** Answers every `REQ` for the events with `CLOSED`. */
  closes?: boolean;
  /** Drops the connection instead of `EOSE`, after the events. */
  drops?: boolean;
  /** Sends the events but never `EOSE`, nor any `OK`. */
  hangs?: boolean;
  /** Refuses every event. */
  refuses?: boolean;
  /** Keeps the posts that it was asked to delete. */
  keeps?: boolean;
  /** Reads only the `e` tags of a deletion request, as nostr-rs-relay does. */
  idsOnly?: boolean;
};

/**
 * The events of a fake relay. It takes them by the rules of a real one: a post replaces the one
 * with the same `d` only when it is newer, a post that a deletion request covers is refused, and
 * a deletion request removes the posts that it names by ID and those of its `a` up to its time.
 */
export class FakeStore {
  posts: NostrEvent[] = [];
  deletions: NostrEvent[] = [];
  /** How many `REQ`s for the events were received. */
  reads = 0;

  constructor(public options: FakeStoreOptions = {}) {}

  /** Takes an event, and returns the message of the refusal or `null`. */
  take(event: NostrEvent): string | null {
    if (this.options.refuses) return "blocked: not a member";
    if (event.kind === 5) {
      this.deletions.push(event);
      if (!this.options.keeps) {
        this.posts = this.posts.filter((post) => !this.isDeleted(post));
      }
      return null;
    }
    const d = dTag(event);
    const other = this.posts.find((post) => dTag(post) === d);
    if (other && compareEvents(other, event) <= 0) {
      return "replaced: have newer event";
    }
    if (this.isDeleted(event)) {
      return "deleted: user requested deletion";
    }
    this.posts = [...this.posts.filter((post) => post !== other), event];
    return null;
  }

  /** The newest events of a filter, as many as one answer holds. */
  answer(filter: { kinds?: number[]; until?: number }): NostrEvent[] {
    this.reads += 1;
    return [...this.posts, ...this.deletions]
      .filter((event) => filter.kinds?.includes(event.kind))
      .filter((event) => event.created_at <= (filter.until ?? Infinity))
      .sort(compareEvents)
      .slice(0, this.options.pageSize);
  }

  private isDeleted(post: NostrEvent): boolean {
    const address = `30023:${post.pubkey}:${dTag(post)}`;
    return this.deletions.some(({ created_at, tags }) =>
      tags.some(
        ([name, value]) =>
          (name === "e" && value === post.id) ||
          (name === "a" &&
            !this.options.idsOnly &&
            value === address &&
            created_at >= post.created_at),
      ),
    );
  }
}

function dTag(event: NostrEvent): string {
  return event.tags.find((tag) => tag[0] === "d")?.[1] ?? "";
}

/** What the fake bunker and relays are told to do, and what they saw. */
class NostrState {
  /** Write relays of the author's relay list, or `null` when no relay has a list. */
  writeRelays: string[] | null = WRITE_RELAYS;
  /** Whether a relay accepts the event, by URL; a relay not listed accepts. */
  accepts: Record<string, boolean> = {};
  /** Message of the `OK` a relay answers an event with, by URL. */
  okMessages: Record<string, string> = {};
  /** The bunker answers `sign_event` with this error. */
  signError: string | undefined;
  /** Error that the bunker answers `get_public_key` with, instead of the author's key. */
  publicKeyError: string | undefined;
  /** The key that the bunker tells for `get_public_key`. */
  publicKey = AUTHOR_PUBKEY;
  /** Whether the bunker knows the client; when not, it answers `unauthorized` until `connect`. */
  known = true;
  /** `params` of each `connect` that the bunker received. */
  connects: string[][] = [];
  /** URLs of the sockets in the order they were opened. */
  urls: string[] = [];
  /** The `REQ` filters that the relays were asked with, by URL. */
  queries: { relay: string; filter: Record<string, unknown> }[] = [];
  /** The events that the relays received, in order. */
  posted: { relay: string; event: NostrEvent }[] = [];
  /** The methods that the bunker received, in order. */
  methods: string[] = [];
  /** How many sockets are open now. */
  open = 0;
  /** The most sockets that were open at once. */
  peak = 0;
  /** The relays that keep events, by URL. */
  stores: Record<string, FakeStore> = {};
  /** How many requests the bunker answers before it goes silent. */
  answersLeft = Number.POSITIVE_INFINITY;
  /** Changes the event that the bunker is asked to sign before it signs it. */
  alterSigned: ((template: EventTemplate) => EventTemplate) | undefined;
  /** Called when a relay receives an event to post. */
  onPost: (() => void) | undefined;

  reset(): void {
    this.writeRelays = WRITE_RELAYS;
    this.accepts = {};
    this.okMessages = {};
    this.signError = undefined;
    this.publicKeyError = undefined;
    this.publicKey = AUTHOR_PUBKEY;
    this.known = true;
    this.connects = [];
    this.urls = [];
    this.queries = [];
    this.posted = [];
    this.methods = [];
    this.open = 0;
    this.peak = 0;
    this.stores = {};
    this.answersLeft = Number.POSITIVE_INFINITY;
    this.alterSigned = undefined;
    this.onPost = undefined;
  }
}

export const nostr = new NostrState();

export class FakeNostrSocket extends EventTarget {
  readonly url: string;
  closed = false;

  constructor(url: string) {
    super();
    if (!/^wss?:\/\//.test(url)) {
      throw new SyntaxError(`Invalid URL: ${url}`);
    }
    this.url = url;
    nostr.urls.push(url);
    nostr.open += 1;
    nostr.peak = Math.max(nostr.peak, nostr.open);
    queueMicrotask(() => this.dispatchEvent(new Event("open")));
  }

  send(data: string): void {
    const request = JSON.parse(data) as unknown[];
    if (this.url === BUNKER_RELAY) {
      this.serveBunker(request);
    } else {
      this.serveRelay(request);
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    nostr.open -= 1;
  }

  private reply(message: unknown): void {
    queueMicrotask(() => {
      if (!this.closed) {
        this.dispatchEvent(
          new MessageEvent("message", { data: JSON.stringify(message) }),
        );
      }
    });
  }

  private serveRelay(request: unknown[]): void {
    const store = nostr.stores[this.url];
    if (request[0] === "REQ") {
      const filter = request[2] as { authors?: string[]; kinds?: number[] };
      nostr.queries.push({ relay: this.url, filter });
      if (store !== undefined && !filter.kinds?.includes(10002)) {
        this.serveStore(store, String(request[1]), filter);
        return;
      }
      if (nostr.writeRelays !== null && filter.authors?.[0] === AUTHOR_PUBKEY) {
        this.reply([
          "EVENT",
          request[1],
          {
            id: "1".repeat(64),
            pubkey: AUTHOR_PUBKEY,
            created_at: 100,
            kind: 10002,
            tags: nostr.writeRelays.map((relay) => ["r", relay]),
          },
        ]);
      }
      this.reply(["EOSE", request[1]]);
    } else if (request[0] === "EVENT") {
      const event = request[1] as NostrEvent;
      nostr.posted.push({ relay: this.url, event });
      nostr.onPost?.();
      if (store !== undefined) {
        if (store.options.hangs) return;
        const refusal = store.take(event);
        this.reply(["OK", event.id, refusal === null, refusal ?? ""]);
        return;
      }
      this.reply([
        "OK",
        event.id,
        nostr.accepts[this.url] ?? true,
        nostr.okMessages[this.url] ?? "",
      ]);
    }
  }

  private serveStore(
    store: FakeStore,
    subscription: string,
    filter: { kinds?: number[]; until?: number },
  ): void {
    if (store.options.closes) {
      this.reply(["CLOSED", subscription, "auth-required: members only"]);
      return;
    }
    for (const event of store.answer(filter)) {
      this.reply(["EVENT", subscription, event]);
    }
    if (store.options.hangs) return;
    if (store.options.drops) {
      queueMicrotask(() => this.dispatchEvent(new Event("close")));
      return;
    }
    this.reply(["EOSE", subscription]);
  }

  private serveBunker(request: unknown[]): void {
    if (request[0] !== "EVENT") return;
    const event = request[1] as NostrEvent;
    this.reply(["OK", event.id, true, ""]);
    const call = JSON.parse(decrypt(event.content, CONVERSATION_KEY)) as {
      id: string;
      method: string;
      params: string[];
    };
    nostr.methods.push(call.method);
    if (nostr.answersLeft <= 0) return;
    nostr.answersLeft -= 1;
    let body: { result?: string; error?: string };
    if (call.method === "connect") {
      nostr.connects.push(call.params);
      nostr.known = true;
      body = { result: "ack" };
    } else if (!nostr.known) {
      body = { error: "unauthorized: send connect first" };
    } else if (call.method === "get_public_key") {
      body =
        nostr.publicKeyError === undefined
          ? { result: nostr.publicKey }
          : { error: nostr.publicKeyError };
    } else if (nostr.signError !== undefined) {
      body = { error: nostr.signError };
    } else {
      const template = JSON.parse(call.params[0]) as EventTemplate;
      const signed = finalizeEvent(
        nostr.alterSigned?.(template) ?? template,
        hexToBytes(AUTHOR_KEY),
      );
      body = { result: JSON.stringify(signed) };
    }
    this.reply([
      "EVENT",
      "nip46",
      finalizeEvent(
        {
          kind: 24133,
          created_at: 1_700_000_001,
          tags: [["p", CLIENT_PUBKEY]],
          content: encrypt(
            JSON.stringify({ id: call.id, ...body }),
            CONVERSATION_KEY,
          ),
        },
        hexToBytes(SIGNER_KEY),
      ),
    ]);
  }
}
