/** The texts that the delivery shows: the descriptions of its results and the lines of its log. */

/** Longest description, the limit of a commit status of GitHub. */
export const MAX_DESCRIPTION = 140;

/** What happened at one destination. `description` is at most {@link MAX_DESCRIPTION} long. */
export type Report = { ok: boolean; description: string };

/** One thing to tell: a sentence, or a label with the slugs or relays that it is about. */
export type Note = string | { label: string; items: readonly string[] };

function noteText(note: Note, shown: number): string {
  if (typeof note === "string") return note;
  const rest = note.items.length - shown;
  const items = note.items.slice(0, shown).join("、");
  return `${note.label}: ${items}${rest > 0 ? ` ほか${rest}件` : ""}`;
}

/**
 * Joins notes into a description. When it would be too long, the longest lists of items are cut
 * to `ほかN件` first, down to one item each, and then the end of the text is cut.
 *
 * @param notes What to tell, the most important first. A list without items is left out.
 * @returns The text, at most {@link MAX_DESCRIPTION} long.
 */
export function describe(notes: readonly Note[]): string {
  const told = notes.filter(
    (note) => typeof note === "string" || note.items.length > 0,
  );
  const shown = told.map((note) =>
    typeof note === "string" ? 0 : note.items.length,
  );
  const text = () =>
    oneLine(told.map((note, i) => noteText(note, shown[i])).join("。"));
  while (text().length > MAX_DESCRIPTION) {
    const most = Math.max(...shown);
    if (most <= 1) return `${text().slice(0, MAX_DESCRIPTION - 1)}…`;
    shown[shown.lastIndexOf(most)] -= 1;
  }
  return text();
}

/** `text` with every control character and line separator replaced by a space. */
export function oneLine(text: string): string {
  return text.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ");
}

/** Name of a relay to show: its host, because a query may hold a key. */
export function relayName(relay: string): string {
  return URL.canParse(relay) ? new URL(relay).host : "（URL でないもの）";
}

/**
 * Makes a function that hides secrets in a text, as the last guard of everything printed.
 *
 * @param secrets The secrets; those not set are skipped.
 * @returns A function that replaces each secret in its argument with `***`.
 */
export function redactor(
  secrets: readonly (string | undefined)[],
): (text: string) => string {
  const hidden = secrets
    .map((secret) => secret?.trim() ?? "")
    .filter((secret) => secret !== "")
    .sort((a, b) => b.length - a.length);
  return (text) =>
    hidden.reduce((rest, secret) => rest.replaceAll(secret, "***"), text);
}
