import type { ChangeSpec } from "@codemirror/state";
import { diffIndices } from "node-diff3";

/**
 * Works out what to change in the editor to turn one text into another. Only the parts of the lines
 * that differ are named, so that the cursor and the lines around them stay in place.
 *
 * @param from The text in the editor.
 * @param to The text to show.
 */
export function textChanges(from: string, to: string): ChangeSpec[] {
  if (from === to) return [];
  const before = from.split("\n");
  const after = to.split("\n");
  // Where each line starts. Behind the last line is one more place, as if a line followed.
  const starts = [0];
  for (const line of before) {
    starts.push(starts[starts.length - 1] + line.length + 1);
  }

  return diffIndices(before, after).map((hunk) => {
    const [start, count] = hunk.buffer1;
    const old = before.slice(start, start + count);
    const now = after.slice(hunk.buffer2[0], hunk.buffer2[0] + hunk.buffer2[1]);
    let at = starts[start];
    let end = starts[start + count];
    let insert = now.map((line) => `${line}\n`).join("");
    let removed = old.map((line) => `${line}\n`).join("");
    if (end > from.length) {
      // The hunk reaches the last line, which has no line break of its own.
      end = from.length;
      insert = insert.slice(0, -1);
      if (at > from.length) {
        // Lines are added below the last one.
        at = from.length;
        insert = `\n${insert}`;
      } else if (now.length === 0) {
        // The last lines go, with the line break above them.
        at -= 1;
        removed = `\n${removed}`;
      }
      removed = removed.slice(0, -1);
    }

    let same = 0;
    const shorter = Math.min(insert.length, removed.length);
    while (same < shorter && insert[same] === removed[same]) same++;
    let sameEnd = 0;
    while (
      sameEnd < shorter - same &&
      insert[insert.length - 1 - sameEnd] ===
        removed[removed.length - 1 - sameEnd]
    ) {
      sameEnd++;
    }
    return {
      from: at + same,
      to: end - sameEnd,
      insert: insert.slice(same, insert.length - sameEnd),
    };
  });
}
