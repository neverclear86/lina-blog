import type { Clock } from "./ports";

const LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789";
const SUFFIX_LENGTH = 6;
const JAPAN_MS = 9 * 60 * 60_000;

/**
 * Makes a slug: the date in Japan and 6 letters or digits, such as `20261225-k3x9a2`.
 *
 * @param now Milliseconds of the epoch.
 * @param random Gives that many random bytes.
 */
export function makeSlug(
  now: number,
  random: (count: number) => Uint8Array,
): string {
  const day = new Date(now + JAPAN_MS).toISOString().slice(0, 10);
  let suffix = "";
  while (suffix.length < SUFFIX_LENGTH) {
    for (const byte of random(SUFFIX_LENGTH)) {
      // The bytes above the last multiple of 36 would make the first letters more frequent.
      if (byte >= 252 || suffix.length === SUFFIX_LENGTH) continue;
      suffix += LETTERS[byte % LETTERS.length];
    }
  }
  return `${day.replaceAll("-", "")}-${suffix}`;
}

/** The {@link Clock} of the browser. */
export function browserClock(): Clock {
  const random = (count: number) =>
    crypto.getRandomValues(new Uint8Array(count));
  return {
    now: () => Date.now(),
    after(ms, callback) {
      const timer = setTimeout(callback, ms);
      return () => clearTimeout(timer);
    },
    newId: () => crypto.randomUUID(),
    newSlug: () => makeSlug(Date.now(), random),
  };
}
