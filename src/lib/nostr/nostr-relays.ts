/** Finding the relays that the author writes to, from the author's relay list (kind 10002). */
import type { NostrEvent } from "nostr-tools/pure";
import type { ConversationLimits } from "./relay-conversation";
import { queryAllEvents } from "./relay-query";

/** Relays that the relay list is read from when `NOSTR_INDEX_RELAYS` is not set. */
export const DEFAULT_INDEX_RELAYS = [
  "wss://purplepag.es",
  "wss://relay.damus.io",
  "wss://yabu.me",
];

/** Kind of a relay list (NIP-65). */
const RELAY_LIST_KIND = 10002;

/** Result of {@link fetchWriteRelays}. `message` explains a failure for the log. */
export type WriteRelaysResult =
  { ok: true; relays: string[] } | { ok: false; message: string };

/**
 * Reads the relays to read the relay list from, as `NOSTR_INDEX_RELAYS` holds them.
 *
 * @param value Comma-separated relay URLs. Spaces around each URL and empty items are dropped.
 * @returns The URLs, or {@link DEFAULT_INDEX_RELAYS} when `value` is unset or has no URL.
 */
export function parseRelayUrls(value: string | undefined): string[] {
  const urls = (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
  return urls.length > 0 ? urls : DEFAULT_INDEX_RELAYS;
}

/**
 * Finds the author's write relays in their newest relay list (kind 10002, NIP-65).
 *
 * Asks every relay in `relays` at once with {@link queryAllEvents}, which drops an event without a
 * valid signature of the author, so that no relay can name the relays that the articles go to. A
 * relay that cannot be read is passed over. The newest event is the one with the largest
 * `created_at`, and on a tie the one with the smallest `id`. An `r` tag is a write relay when it
 * has no third item or the third item is `write`, and its URL starts with `wss://` or `ws://`.
 * Duplicate URLs are kept once, in the order of the tags.
 *
 * @param pubkey Author's public key in lowercase hex.
 * @param relays Relays to read from.
 * @param limits Time limits of each connection; those of {@link queryAllEvents} when not given.
 * @returns The write relays (possibly none), or a failure when no relay returned a relay list.
 *   It never throws.
 */
export async function fetchWriteRelays(
  pubkey: string,
  relays: string[],
  limits?: ConversationLimits,
): Promise<WriteRelaysResult> {
  const answers = await Promise.all(
    relays.map((relay) =>
      queryAllEvents(relay, { pubkey, kind: RELAY_LIST_KIND }, limits),
    ),
  );
  const [newest] = answers
    .flatMap((answer) => (answer.ok ? answer.events : []))
    .sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? -1 : 1));
  if (newest === undefined) {
    return {
      ok: false,
      message: `No relay list (kind 10002) found for ${pubkey}.`,
    };
  }
  return { ok: true, relays: writeRelaysOf(newest) };
}

function writeRelaysOf(event: NostrEvent): string[] {
  const urls = event.tags
    .filter(
      ([name, url = "", use]) =>
        name === "r" &&
        (use === undefined || use === "write") &&
        /^wss?:\/\//.test(url),
    )
    .map(([, url]) => url);
  return [...new Set(urls)];
}
