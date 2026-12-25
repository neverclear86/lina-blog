/** Skips the sub-blocks of a GIF that start at `at`, and returns the place behind them. */
function skipSubBlocks(bytes: Uint8Array, at: number): number {
  let next = at;
  while (next < bytes.length && bytes[next] !== 0) next += bytes[next] + 1;
  return next + 1;
}

/** The size in bytes of the color table that the flags of a GIF block announce. */
function colorTableSize(flags: number): number {
  return (flags & 0x80) === 0 ? 0 : 3 * 2 ** ((flags & 0x07) + 1);
}

function isAnimatedGif(bytes: Uint8Array): boolean {
  let frames = 0;
  let at = 13 + colorTableSize(bytes[10]);
  while (at < bytes.length) {
    if (bytes[at] === 0x21) {
      at = skipSubBlocks(bytes, at + 2);
    } else if (bytes[at] === 0x2c) {
      frames++;
      if (frames > 1) return true;
      at = skipSubBlocks(bytes, at + 11 + colorTableSize(bytes[at + 9]));
    } else {
      return false;
    }
  }
  return false;
}

/**
 * Tells whether an image moves: a GIF with more than one frame, or a WebP that says so. Drawing it
 * on a canvas would leave one frame.
 */
export function isAnimated(bytes: Uint8Array): boolean {
  const ascii = (from: number, to: number) =>
    String.fromCharCode(...bytes.subarray(from, to));
  if (ascii(0, 4) === "GIF8") return isAnimatedGif(bytes);
  return (
    ascii(0, 4) === "RIFF" &&
    ascii(8, 16) === "WEBPVP8X" &&
    (bytes[20] & 0x02) !== 0
  );
}
