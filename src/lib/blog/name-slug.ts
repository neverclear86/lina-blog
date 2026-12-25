/**
 * The slugs of the names that an author writes freely, a series or a topic, in the paths of their
 * pages. Two names with the same slug are the same series or topic, so a difference in case, in width
 * (`Ｍinecraft`) or in symbols does not split one in two.
 */

/** Names of the symbols that tell one name from another, as in `C`, `C++` and `C#`. */
const SYMBOLS = new Map([
  ["+", "plus"],
  ["#", "sharp"],
]);

/**
 * Returns the slug of `name`: its letters, digits and `_` in lower case, with a `-` for each run of
 * other characters between them. A name without any of these, such as an emoji, gives the numbers of
 * its characters. It is never empty and is safe as the name of a directory, but it is not encoded for
 * a URL.
 */
export function nameSlug(name: string): string {
  const text = name.normalize("NFKC").toLowerCase();
  const slug = text
    .replace(/[+#]/g, (symbol) => SYMBOLS.get(symbol) ?? "")
    .replace(/[^\p{L}\p{M}\p{N}_]+/gu, "-")
    .replace(/^-|-$/g, "");
  return (
    slug ||
    Array.from(text, (character) =>
      character.codePointAt(0)?.toString(16),
    ).join("-")
  );
}
