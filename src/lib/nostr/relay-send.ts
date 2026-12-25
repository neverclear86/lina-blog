import type { NostrEvent } from "nostr-tools/pure";
import { type ConversationLimits, converse } from "./relay-conversation";
import { remoteReason } from "./remote-reason";

const DEFAULT_LIMITS: ConversationLimits = { idleMs: 10_000, totalMs: 120_000 };

/** What a relay did with one event. `message` tells why it was not accepted, or is empty. */
export type SendResult = { id: string; accepted: boolean; message: string };

/**
 * Sends signed events to one relay over one connection, one after another, each after the `OK`
 * of the one before.
 *
 * An event counts as accepted when the relay answers `OK` with `true`, or says that it already
 * has the event (`duplicate:`). When the connection fails or an answer does not come in time, the
 * event and all after it are not accepted, and the rest is not sent.
 *
 * @param relay URL of the relay.
 * @param events The events to send, in this order.
 * @param limits Time limits; the silence is counted anew at each message.
 * @returns A result for each event, in the order of `events`. It never throws.
 */
export function sendEvents(
  relay: string,
  events: readonly NostrEvent[],
  limits: ConversationLimits = DEFAULT_LIMITS,
): Promise<SendResult[]> {
  if (events.length === 0) return Promise.resolve([]);
  const results: SendResult[] = [];
  return converse<SendResult[]>(
    relay,
    limits,
    (send) => send(["EVENT", events[0]]),
    (message, send) => {
      const { id } = events[results.length];
      if (message[0] !== "OK" || message[1] !== id) return undefined;
      const reason = remoteReason(String(message[3] ?? ""));
      const accepted = message[2] === true || reason === "duplicate";
      results.push({
        id,
        accepted,
        message: accepted ? "" : `The relay refused the event (${reason}).`,
      });
      if (results.length === events.length) return results;
      send(["EVENT", events[results.length]]);
      return undefined;
    },
    (reason) => [
      ...results,
      ...events
        .slice(results.length)
        .map(({ id }) => ({ id, accepted: false, message: reason })),
    ],
  );
}
