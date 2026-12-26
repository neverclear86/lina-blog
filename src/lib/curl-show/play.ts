import { type PackedSend, TICK_MS } from "./pack";

/**
 * Returns a stream that hands out the sends of a show on time: curl writes what it gets straight to
 * the terminal, so the pauses between the sends are what makes the picture move.
 *
 * Each send waits until the reader asks for it. A client that is slow or gone, or a `HEAD` request,
 * therefore costs no timers and no memory. The free plan of Workers allows 10 ms of CPU time for a
 * request, and waking up is what takes it (0.1 to 0.2 ms for each send, measured on Cloudflare), so
 * a show has to stay at 50 sends or fewer (`src/lib/curl-show/show.test.ts` checks it).
 */
export function playShow(
  sends: readonly PackedSend[],
): ReadableStream<Uint8Array<ArrayBuffer>> {
  let next = 0;
  let stopped = false;
  return new ReadableStream<Uint8Array<ArrayBuffer>>(
    {
      async pull(controller) {
        if (next > 0) {
          const pause = sends[next - 1].ticks * TICK_MS;
          await new Promise((resolve) => setTimeout(resolve, pause));
        }
        if (stopped) return;
        controller.enqueue(sends[next].bytes);
        next += 1;
        if (next === sends.length) controller.close();
      },
      cancel() {
        stopped = true;
      },
    },
    { highWaterMark: 0 },
  );
}
