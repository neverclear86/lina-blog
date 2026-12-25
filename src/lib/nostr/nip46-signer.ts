/**
 * Asking the remote signer of a bunker URL (NIP-46) for the user's public key or to sign an
 * event: each ask uses one WebSocket connection to its relay, over which the requests built by
 * `nip46-message.ts` go out and the responses come back. The connection is closed when the
 * result is returned, when anything fails, and when the time limit runs out, and no function
 * here throws.
 */
import type { EventTemplate, NostrEvent } from "nostr-tools/pure";
import {
  type Link,
  openLink,
  PUBKEY_PATTERN,
  readPublicKey,
  readSignedEvent,
} from "./nip46-link";
import type { Nip46Result, Nip46Session } from "./nip46-message";

/** Time limit of one signing in milliseconds, from opening the connection to the result. */
const DEFAULT_TIMEOUT_MS = 10_000;

/** Result of {@link signEventWithBunker}. `message` explains a failure for the error body. */
export type SignResult = Nip46Result<{ event: NostrEvent }>;

/**
 * Has the remote signer sign an event, over the relay of the bunker URL.
 *
 * Connects to the first relay only, because a signer answers on every relay it listens to and
 * each extra connection would bring a duplicate of every response to verify. Subscribes to the
 * signer's responses to the client, then asks `get_public_key` for the user's public key and
 * `sign_event` for the signature. When the signer answers `get_public_key` with an error that
 * starts with `unauthorized`, it does not know this client yet: sends `connect` with the secret
 * and `options.perms`, and asks `get_public_key` again. A client that the signer already knows
 * is never sent `connect`.
 *
 * A response that is not from the signer, is not valid, or answers another request is skipped.
 * A failure is returned when the connection or the relay fails, the signer answers with an
 * error (also a `connect` that needs approval), the time runs out, or the signed event is not
 * a valid event of the public key from `get_public_key`.
 *
 * @param template The event to sign, without `pubkey`, `id` and `sig`. It is sent as it is, so
 *   its JSON must fit one NIP-46 request (65535 bytes).
 * @param options.session From `openNip46Session`; it holds the signer's public key.
 * @param options.relays Relay URLs of the bunker URL, at least one. Only the first is used.
 * @param options.secret `secret` of the bunker URL, or `undefined` when it has none.
 * @param options.perms The permissions that `connect` asks for, such as `sign_event:30023`. A
 *   signer keeps the permissions of a client's first `connect`.
 * @param options.now The time the requests are created, within 10 minutes past and 60 seconds
 *   ahead of the signer's clock.
 * @param options.timeoutMs Time limit of the whole signing.
 * @returns The signed event, or a failure.
 */
export async function signEventWithBunker(
  template: EventTemplate,
  options: {
    session: Nip46Session;
    relays: string[];
    secret: string | undefined;
    perms: string;
    now: Date;
    timeoutMs?: number;
  },
): Promise<SignResult> {
  const { session, relays, secret, perms, now } = options;
  const link = openLink(
    relays[0],
    session,
    () => now,
    options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );
  try {
    const result = await signOver(link, template, session, secret, perms);
    return result.ok ? result : fail(result.message);
  } finally {
    link.close();
  }
}

/** Result of {@link getBunkerPublicKey}. `message` explains a failure for the error body. */
export type PublicKeyResult = Nip46Result<{ pubkey: string }>;

/**
 * Asks the remote signer of the bunker URL for the user's public key, over one connection to
 * the first relay, as {@link signEventWithBunker} does before it signs: `connect` for `perms`
 * is sent only when the signer does not know the client. The key is the one `sign_event`
 * signs with, and it can differ from the signer's own key in the bunker URL.
 *
 * @param options The same as those of {@link signEventWithBunker}.
 * @returns The public key in 64 lowercase hex digits, or a failure as in
 *   {@link signEventWithBunker}, also when the answer is not a public key.
 */
export async function getBunkerPublicKey(options: {
  session: Nip46Session;
  relays: string[];
  secret: string | undefined;
  perms: string;
  now: Date;
  timeoutMs?: number;
}): Promise<PublicKeyResult> {
  const { session, relays, secret, perms, now } = options;
  const link = openLink(
    relays[0],
    session,
    () => now,
    options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );
  try {
    const opened = await link.opened;
    if (!opened.ok) return fail(opened.message);
    const pubkey = await readPublicKey(link, session, secret, perms);
    if (!pubkey.ok) return fail(pubkey.message);
    if (!PUBKEY_PATTERN.test(pubkey.result)) {
      return fail("get_public_key: The result is not a public key");
    }
    return { ok: true, pubkey: pubkey.result };
  } finally {
    link.close();
  }
}

/** The requests of {@link signEventWithBunker}. */
async function signOver(
  link: Link,
  template: EventTemplate,
  session: Nip46Session,
  secret: string | undefined,
  perms: string,
): Promise<SignResult> {
  const opened = await link.opened;
  if (!opened.ok) return opened;
  const pubkey = await readPublicKey(link, session, secret, perms);
  if (!pubkey.ok) return pubkey;
  const signed = await link.call("sign_event", [JSON.stringify(template)]);
  if (!signed.ok) return signed;
  return readSignedEvent(signed.result, pubkey.result);
}

function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}
