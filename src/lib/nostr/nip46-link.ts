/**
 * One WebSocket connection to the relay of a remote signer (NIP-46), and the steps that both of
 * its users share: `nip46-signer.ts` opens a connection for each ask, and `nip46-client.ts`
 * keeps one for many. No function here throws.
 */
import { type NostrEvent, validateEvent, verifyEvent } from "nostr-tools/pure";
import {
  buildNip46Request,
  type Nip46Result,
  type Nip46Session,
  readNip46Response,
} from "./nip46-message";

const SUBSCRIPTION_ID = "nip46";

/** A public key as `get_public_key` tells it. */
export const PUBKEY_PATTERN = /^[0-9a-f]{64}$/;

/** Key of the wait for the connection to open (a request `id` is never empty). */
const OPENING = "";

/** Answer to one request. `bunkerError` is set only when the signer answered with an error. */
export type Reply =
  | { ok: true; result: string }
  | { ok: false; message: string; bunkerError?: string };

/** A connection to the relay of a signer, made by {@link openLink}. */
export type Link = {
  opened: Promise<Reply>;
  call: (method: string, params: string[]) => Promise<Reply>;
  close: () => void;
};

/**
 * Asks `get_public_key`. When the signer answers with an error that starts with
 * `unauthorized`, it sends `connect` with the secret and `perms`, and asks `get_public_key`
 * again.
 */
export async function readPublicKey(
  link: Link,
  session: Nip46Session,
  secret: string | undefined,
  perms: string,
): Promise<Reply> {
  const first = await link.call("get_public_key", []);
  if (first.ok || !first.bunkerError?.startsWith("unauthorized")) return first;
  const connected = await link.call("connect", [
    session.signerPubkey,
    secret ?? "",
    perms,
  ]);
  if (!connected.ok) return connected;
  return link.call("get_public_key", []);
}

/** Checks the `result` of `sign_event`: a valid event of `pubkey`. */
export function readSignedEvent(
  text: string,
  pubkey: string,
): Nip46Result<{ event: NostrEvent }> {
  let event: unknown;
  try {
    event = JSON.parse(text);
  } catch {
    return fail("sign_event: The result is not JSON");
  }
  if (!validateEvent(event) || !verifyEvent(event as NostrEvent)) {
    return fail("sign_event: The signed event is not valid");
  }
  if (event.pubkey !== pubkey) {
    return fail(
      "sign_event: The event is signed by another key than get_public_key",
    );
  }
  return { ok: true, event: event as NostrEvent };
}

/**
 * Opens the connection to `relay` and subscribes once it is open. A request waits for its
 * response, one at a time. Once the link has failed, closed, or run out of time, every wait fails
 * with the first reason.
 *
 * @param relay URL of the relay.
 * @param session From `openNip46Session`.
 * @param now Tells the time that each request is created.
 * @param timeoutMs Time limit in milliseconds.
 * @param limit What `timeoutMs` limits: the `whole` link from its opening, or each `wait`, that
 *   is, the opening and each request on its own.
 */
export function openLink(
  relay: string,
  session: Nip46Session,
  now: () => Date,
  timeoutMs: number,
  limit: "whole" | "wait" = "whole",
): Link {
  let waiting:
    | { key: string; eventId: string; resolve: (reply: Reply) => void }
    | undefined;
  let down: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const startTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(
      () => breakLink(`Timed out after ${timeoutMs} ms.`),
      timeoutMs,
    );
  };
  const wait = (key: string, eventId = ""): Promise<Reply> =>
    new Promise((resolve) => {
      if (down === undefined) {
        waiting = { key, eventId, resolve };
        if (limit === "wait") startTimer();
      } else resolve({ ok: false, message: down });
    });
  const answer = (key: string, reply: Reply) => {
    if (waiting?.key !== key) return;
    const { resolve } = waiting;
    waiting = undefined;
    if (limit === "wait") clearTimeout(timer);
    resolve(reply);
  };
  const breakLink = (message: string) => {
    down ??= message;
    if (waiting !== undefined) {
      answer(waiting.key, { ok: false, message: down });
    }
  };
  if (limit === "whole") startTimer();
  let socket: WebSocket | undefined;
  try {
    socket = new WebSocket(relay);
  } catch {
    breakLink("Invalid relay URL.");
  }
  const opened = wait(OPENING);
  socket?.addEventListener("open", () => {
    socket?.send(
      JSON.stringify([
        "REQ",
        SUBSCRIPTION_ID,
        {
          kinds: [24133],
          authors: [session.signerPubkey],
          "#p": [session.clientPubkey],
        },
      ]),
    );
    answer(OPENING, { ok: true, result: "" });
  });
  socket?.addEventListener("message", (event) => {
    let message: unknown;
    try {
      message = JSON.parse(String(event.data));
    } catch {
      return;
    }
    if (!Array.isArray(message)) return;
    if (message[0] === "CLOSED" && message[1] === SUBSCRIPTION_ID) {
      breakLink(
        `The relay closed the subscription: ${String(message[2] ?? "")}`,
      );
    } else if (
      message[0] === "OK" &&
      message[2] === false &&
      waiting !== undefined &&
      message[1] === waiting.eventId
    ) {
      answer(waiting.key, {
        ok: false,
        message: `The relay did not accept the request: ${String(message[3] ?? "")}`,
      });
    } else if (message[0] === "EVENT" && message[1] === SUBSCRIPTION_ID) {
      const read = readNip46Response(session, message[2]);
      if (!read.ok) return;
      const { id, result, error } = read.response;
      answer(
        id,
        error === undefined
          ? { ok: true, result: result ?? "" }
          : { ok: false, message: error, bunkerError: error },
      );
    }
  });
  socket?.addEventListener("error", () => breakLink("Connection failed."));
  socket?.addEventListener("close", () => breakLink("Connection closed."));
  return {
    opened,
    call: async (method, params) => {
      const id = crypto.randomUUID();
      const built = buildNip46Request(session, { id, method, params }, now());
      if (!built.ok) {
        return { ok: false, message: `${method}: ${built.message}` };
      }
      const reply = wait(id, built.event.id);
      if (down === undefined) {
        try {
          socket?.send(JSON.stringify(["EVENT", built.event]));
        } catch {
          breakLink("Connection failed.");
        }
      }
      const settled = await reply;
      return settled.ok
        ? settled
        : { ...settled, message: `${method}: ${settled.message}` };
    },
    close: () => {
      clearTimeout(timer);
      try {
        socket?.close();
      } catch {
        // The socket may already be closed or never opened.
      }
    },
  };
}

function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}
