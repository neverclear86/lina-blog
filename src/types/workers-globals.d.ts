/**
 * Types of the globals of the Workers runtime that `src/lib/curl-show/play.ts` uses. No installed
 * package declares them for the site.
 */

/** Passes bytes on as they are. A write waits until the reader has taken the bytes. */
declare class IdentityTransformStream extends TransformStream<
  Uint8Array,
  Uint8Array<ArrayBuffer>
> {}

interface Scheduler {
  /** Resolves after `ms` milliseconds. */
  wait(ms: number): Promise<void>;
}
