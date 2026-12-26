import { type PackedSend, TICK_MS } from "./pack";

/**
 * Returns a stream that hands out the sends of a show on time: curl writes what it gets straight to
 * the terminal, so the pauses between the sends are what makes the picture move.
 *
 * Each send waits until the reader has taken the one before. A client that is slow or gone, or a
 * `HEAD` request, therefore costs no timers and no memory.
 *
 * The free plan of Workers allows 10 ms of CPU time for a request, and waking up is what takes it, so
 * a show has to stay at 50 sends or fewer (`src/lib/curl-show/show.test.ts` checks it). For the same
 * reason this uses `IdentityTransformStream` and `scheduler.wait`, which only Workers has: a
 * `ReadableStream` with `setTimeout` took a quarter more (docs/curl.md).
 */
export function playShow(
  sends: readonly PackedSend[],
): ReadableStream<Uint8Array<ArrayBuffer>> {
  const { readable, writable } = new IdentityTransformStream();
  // Writing fails when the client is gone. Nobody is left to tell.
  writeOnTime(sends, writable.getWriter()).catch(() => {});
  return readable;
}

/** Writes the sends, each one after the send before it has stayed for its ticks. */
async function writeOnTime(
  sends: readonly PackedSend[],
  writer: WritableStreamDefaultWriter<Uint8Array>,
): Promise<void> {
  for (const [i, { bytes }] of sends.entries()) {
    if (i > 0) await scheduler.wait(sends[i - 1].ticks * TICK_MS);
    await writer.write(bytes);
  }
  await writer.close();
}
