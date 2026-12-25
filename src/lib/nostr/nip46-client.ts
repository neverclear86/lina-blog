/** A remote signer (NIP-46) asked many times over one connection. */
import type { EventTemplate, NostrEvent } from "nostr-tools/pure";
import {
  openLink,
  PUBKEY_PATTERN,
  type Reply,
  readPublicKey,
  readSignedEvent,
} from "./nip46-link";
import type { Nip46Result, Nip46Session } from "./nip46-message";
import { remoteReason } from "./remote-reason";

/** Time limit in milliseconds of opening the connection, and of each answer. */
const DEFAULT_TIMEOUT_MS = 10_000;

/** Result of {@link BunkerClient.getPublicKey}. `message` explains a failure for the log. */
export type PublicKeyResult = Nip46Result<{ pubkey: string }>;

/** Result of {@link BunkerClient.signEvent}. `message` explains a failure for the log. */
export type SignResult = Nip46Result<{ event: NostrEvent }>;

/**
 * A connection to a remote signer, made by {@link openBunkerClient}. Ask one thing at a time:
 * wait for a result before the next call. No function throws.
 */
export type BunkerClient = {
  /**
   * The user's public key, the one that {@link BunkerClient.signEvent} signs with. The signer is
   * asked once; `connect` is sent only when it does not know the client.
   */
  getPublicKey: () => Promise<PublicKeyResult>;
  /**
   * Has the signer sign an event, after {@link BunkerClient.getPublicKey}. It fails when the
   * signed event is not valid, is of another key, or is not the event that was asked for.
   */
  signEvent: (template: EventTemplate) => Promise<SignResult>;
  /** Closes the connection. Call it when done, also after a failure. */
  close: () => void;
};

/**
 * Opens one connection to the first relay of the bunker URL, for any number of asks.
 *
 * Once an ask gets no answer from the signer (the connection fails, the relay refuses the
 * request, or the time runs out), and when the public key cannot be read, every later call fails
 * at once with the same reason and sends nothing, so that a signer that is not running costs one
 * time limit and not one for each event. An error that the signer answers `sign_event` with
 * fails only that event.
 *
 * @param options.session From `openNip46Session`.
 * @param options.relays Relay URLs of the bunker URL, at least one. Only the first is used.
 * @param options.secret `secret` of the bunker URL, or `undefined` when it has none.
 * @param options.perms The permissions that `connect` asks for, such as `sign_event:30023`.
 * @param options.now Tells the current time, for the requests.
 * @param options.timeoutMs Time limit of the opening and of each answer.
 * @returns The client. A failure to connect is told by its first call.
 */
export function openBunkerClient(options: {
  session: Nip46Session;
  relays: string[];
  secret: string | undefined;
  perms: string;
  now: () => Date;
  timeoutMs?: number;
}): BunkerClient {
  const { session, relays, secret, perms, now } = options;
  const link = openLink(
    relays[0],
    session,
    now,
    options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );
  let stopped: string | undefined;
  let pubkey: string | undefined;

  const stop = (message: string): { ok: false; message: string } => {
    stopped = message;
    return { ok: false, message };
  };
  // The signer writes the text of its error, so only its first word is kept.
  const describe = (method: string, reply: Reply & { ok: false }) =>
    reply.bunkerError === undefined
      ? reply.message
      : `${method}: The signer answered an error (${remoteReason(reply.bunkerError)}).`;

  const getPublicKey = async (): Promise<PublicKeyResult> => {
    if (stopped !== undefined) return { ok: false, message: stopped };
    if (pubkey !== undefined) return { ok: true, pubkey };
    const opened = await link.opened;
    if (!opened.ok) return stop(opened.message);
    const reply = await readPublicKey(link, session, secret, perms);
    if (!reply.ok) return stop(describe("get_public_key", reply));
    if (!PUBKEY_PATTERN.test(reply.result)) {
      return stop("get_public_key: The result is not a public key");
    }
    pubkey = reply.result;
    return { ok: true, pubkey };
  };

  return {
    getPublicKey,
    signEvent: async (template) => {
      const author = await getPublicKey();
      if (!author.ok) return author;
      const reply = await link.call("sign_event", [JSON.stringify(template)]);
      if (!reply.ok) {
        const message = describe("sign_event", reply);
        return reply.bunkerError === undefined
          ? stop(message)
          : { ok: false, message };
      }
      const signed = readSignedEvent(reply.result, author.pubkey);
      if (!signed.ok) return signed;
      const { event } = signed;
      if (
        event.kind !== template.kind ||
        event.created_at !== template.created_at ||
        event.content !== template.content ||
        JSON.stringify(event.tags) !== JSON.stringify(template.tags)
      ) {
        return {
          ok: false,
          message: "sign_event: The signed event is not the one asked for",
        };
      }
      return signed;
    },
    close: link.close,
  };
}
