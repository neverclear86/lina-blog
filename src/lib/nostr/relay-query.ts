import { type NostrEvent, validateEvent, verifyEvent } from "nostr-tools/pure";
import { type ConversationLimits, converse } from "./relay-conversation";
import { remoteReason } from "./remote-reason";

const DEFAULT_LIMITS: ConversationLimits = { idleMs: 10_000, totalMs: 60_000 };

/** Result of {@link queryAllEvents}. `message` tells why the relay could not be read. */
export type RelayQueryResult =
  { ok: true; events: NostrEvent[] } | { ok: false; message: string };

/**
 * Reads every event of a kind by an author from one relay, over one connection.
 *
 * A relay cuts a long answer without telling, so it is asked again with `until` set to the
 * oldest `created_at` received, as it is, until an answer has no new event. `until` includes the
 * events of that second, so none of them is skipped; more events of one second than the relay
 * returns at once cannot be read.
 *
 * Only an answer that ends with `EOSE` counts. When the relay closes the subscription, drops the
 * connection or stays silent, the read fails and the events so far are not returned, so that a
 * part is never taken for the whole. An event that is not of `pubkey` and `kind`, or whose
 * signature is not valid, is dropped.
 *
 * @param relay URL of the relay.
 * @param query.pubkey The author's public key in lowercase hex.
 * @param query.kind The kind of the events.
 * @param limits Time limits of the whole read; the silence is counted anew at each message.
 * @returns The events in the order received, each once, or a failure. It never throws.
 */
export function queryAllEvents(
  relay: string,
  { pubkey, kind }: { pubkey: string; kind: number },
  limits: ConversationLimits = DEFAULT_LIMITS,
): Promise<RelayQueryResult> {
  const events = new Map<string, NostrEvent>();
  let page = 0;
  let sizeBefore = 0;
  let oldest = Number.POSITIVE_INFINITY;
  const subscription = () => `read-${page}`;
  const filter = { authors: [pubkey], kinds: [kind] };
  return converse<RelayQueryResult>(
    relay,
    limits,
    (send) => send(["REQ", subscription(), filter]),
    (message, send) => {
      if (message[1] !== subscription()) return undefined;
      if (message[0] === "CLOSED") {
        return {
          ok: false,
          message: `The relay closed the subscription (${remoteReason(String(message[2] ?? ""))}).`,
        };
      }
      if (message[0] === "EVENT") {
        const event = readEvent(message[2], pubkey, kind, events);
        if (event !== undefined) {
          events.set(event.id, event);
          oldest = Math.min(oldest, event.created_at);
        }
        return undefined;
      }
      if (message[0] !== "EOSE") return undefined;
      if (events.size === sizeBefore) {
        return { ok: true, events: [...events.values()] };
      }
      sizeBefore = events.size;
      send(["CLOSE", subscription()]);
      page += 1;
      send(["REQ", subscription(), { ...filter, until: oldest }]);
      return undefined;
    },
    (reason) => ({ ok: false, message: reason }),
  );
}

/** Returns `value` as an event that is asked for and not in `known`, otherwise `undefined`. */
function readEvent(
  value: unknown,
  pubkey: string,
  kind: number,
  known: ReadonlyMap<string, NostrEvent>,
): NostrEvent | undefined {
  if (!validateEvent(value)) return undefined;
  const { id, sig, content, created_at, tags } = value as NostrEvent;
  if (value.pubkey !== pubkey || value.kind !== kind || known.has(id)) {
    return undefined;
  }
  const event = { id, pubkey, created_at, kind, tags, content, sig };
  return verifyEvent(event) ? event : undefined;
}
