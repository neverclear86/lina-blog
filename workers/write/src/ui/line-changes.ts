import { diffIndices } from "node-diff3";

export type ChangedLine = { kind: "removed" | "added" | "gap"; text: string };

/**
 * Lists the lines that differ between two texts, for the author to look over before an update. A
 * `gap` stands for the lines between two places. Blank lines are left out: they say nothing here.
 */
export function lineChanges(from: string, to: string): ChangedLine[] {
  const lines: ChangedLine[] = [];
  for (const hunk of diffIndices(from.split("\n"), to.split("\n"))) {
    const written = (kind: "removed" | "added", texts: readonly string[]) =>
      texts
        .filter((text) => text.trim() !== "")
        .map((text): ChangedLine => ({ kind, text }));
    const changed = [
      ...written("removed", hunk.buffer1Content),
      ...written("added", hunk.buffer2Content),
    ];
    if (changed.length === 0) continue;
    if (lines.length > 0) lines.push({ kind: "gap", text: "" });
    lines.push(...changed);
  }
  return lines;
}
