/**
 * The file format of a show: what is sent, cut into sends, and how long each one stays.
 *
 * The first line is ASCII, one `<bytes>:<ticks>` per send, separated by commas. The bytes of all
 * sends follow it without a gap. The Worker only cuts the file at these lengths, which keeps its
 * CPU time low.
 */

/** Length of a tick in milliseconds: the show is drawn at 24 frames a second. */
export const TICK_MS = 1000 / 24;

/** One send of a show. */
export interface Send {
  /** The escape sequences and characters that turn the previous picture into this one. */
  text: string;
  /** How many ticks this picture stays before the next send. */
  ticks: number;
}

/** One send as the Worker writes it. */
export interface PackedSend {
  bytes: Uint8Array<ArrayBuffer>;
  ticks: number;
}

/** Returns the file of a show. */
export function packShow(sends: readonly Send[]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const bodies = sends.map((send) => encoder.encode(send.text));
  const head = encoder.encode(
    `${sends.map((send, i) => `${bodies[i].length}:${send.ticks}`).join(",")}\n`,
  );
  const file = new Uint8Array(
    bodies.reduce((sum, body) => sum + body.length, head.length),
  );
  file.set(head);
  let at = head.length;
  for (const body of bodies) {
    file.set(body, at);
    at += body.length;
  }
  return file;
}

/**
 * Cuts the file of a show into its sends, which are views of `file`.
 *
 * @throws When the first line is not a list of lengths and ticks, or when the lengths do not add up
 * to the rest of the file, so that a cut-off or wrong file is not sent to a terminal.
 */
export function unpackShow(file: ArrayBuffer): PackedSend[] {
  const all = new Uint8Array(file);
  const end = all.indexOf(0x0a);
  const head = new TextDecoder().decode(all.subarray(0, Math.max(0, end)));
  if (!/^\d+:\d+(,\d+:\d+)*$/.test(head)) {
    throw new Error("the show has no list of its sends");
  }
  let at = end + 1;
  const sends = head.split(",").map((entry) => {
    const [length, ticks] = entry.split(":").map(Number);
    const bytes = all.subarray(at, at + length);
    at += length;
    return { bytes, ticks };
  });
  if (at !== all.length) {
    throw new Error(`the show has ${all.length} bytes, its list says ${at}`);
  }
  return sends;
}
