/** Limits of one conversation with a relay, in milliseconds. */
export type ConversationLimits = {
  /** Longest silence of the relay, also before the connection opens. */
  idleMs: number;
  /** Longest time of the whole conversation. */
  totalMs: number;
};

/**
 * Talks to one relay over one connection until `onMessage` returns a value. Unlike the single
 * exchange in `nostr-relays.ts`, it may send many messages, and a relay that keeps answering is
 * not cut before `totalMs`.
 *
 * @param relay URL of the relay.
 * @param limits The time limits.
 * @param onOpen Called once the connection is open, with a function that sends a message.
 * @param onMessage Called with every JSON array the relay sends, and the same function.
 * @param onEnd Makes the value when the connection fails, closes or runs out of time first,
 *   from the reason.
 * @returns The value. The connection is closed by then. It never throws.
 */
export function converse<T>(
  relay: string,
  limits: ConversationLimits,
  onOpen: (send: (message: unknown[]) => void) => void,
  onMessage: (
    message: unknown[],
    send: (message: unknown[]) => void,
  ) => T | undefined,
  onEnd: (reason: string) => T,
): Promise<T> {
  return new Promise((resolve) => {
    let socket: WebSocket | undefined;
    let done = false;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: T) => {
      if (done) return;
      done = true;
      clearTimeout(idle);
      clearTimeout(total);
      try {
        socket?.close();
      } catch {
        // The socket may already be closed or never opened.
      }
      resolve(value);
    };
    const end = (reason: string) => {
      if (!done) finish(onEnd(reason));
    };
    const heard = () => {
      clearTimeout(idle);
      idle = setTimeout(
        () => end(`No answer for ${limits.idleMs} ms.`),
        limits.idleMs,
      );
    };
    const send = (message: unknown[]) => {
      try {
        socket?.send(JSON.stringify(message));
      } catch {
        end("Connection failed.");
      }
    };
    const total = setTimeout(
      () => end(`Not finished after ${limits.totalMs} ms.`),
      limits.totalMs,
    );
    heard();
    try {
      socket = new WebSocket(relay);
    } catch {
      end("Invalid relay URL.");
      return;
    }
    socket.addEventListener("open", () => {
      if (done) return;
      heard();
      onOpen(send);
    });
    socket.addEventListener("message", (event) => {
      if (done) return;
      heard();
      let message: unknown;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (!Array.isArray(message)) return;
      const value = onMessage(message, send);
      if (value !== undefined) finish(value);
    });
    socket.addEventListener("error", () => end("Connection failed."));
    socket.addEventListener("close", () => end("Connection closed."));
  });
}
