/**
 * The search of the lists of posts: which posts a query finds. The build writes `searchText` of each
 * post in its row, and the page compares a query with it (`src/components/blog/post-search-form.ts`).
 */

/** From a katakana to its hiragana in Unicode. */
const KANA_SHIFT = 0x60;

/** Returns `text` in the form that is compared: without the case, the width and the kind of kana. */
export function searchText(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (kana) =>
      String.fromCharCode(kana.charCodeAt(0) - KANA_SHIFT),
    );
}

/** Tells whether `text`, made by `searchText`, has every word of `query`. An empty query finds all. */
export function matchesSearch(text: string, query: string): boolean {
  return searchText(query)
    .split(/\s+/)
    .every((word) => text.includes(word));
}
