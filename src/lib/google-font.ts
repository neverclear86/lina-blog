/**
 * Reads fonts from the Google Fonts CSS API as TrueType files. The API answers a request without a
 * browser `User-Agent` with one unsplit file for each weight, and with only the characters that the
 * request names, if it names any.
 */

/**
 * Finds the URL of the first TrueType file in the `src` of a Google Fonts stylesheet.
 *
 * @param css The body of a Google Fonts CSS API response.
 * @returns The URL of the first `url(...) format('truetype')`, or `null` when there is none,
 *   such as in a stylesheet for browsers that lists only WOFF2 files.
 */
export function truetypeUrlFromCss(css: string): string | null {
  return (
    css.match(/url\(([^)\s]+)\)\s*format\(['"]truetype['"]\)/)?.[1] ?? null
  );
}

/**
 * Downloads one weight of a family as one TrueType file.
 *
 * @param face.family The family as Google Fonts names it, with its spaces.
 * @param face.weight The weight, such as 700.
 * @param face.text The characters that the font has to have. Without it, the font has all of them.
 * @param fetchImpl The `fetch` to use; tests pass a stub.
 * @throws Error when the stylesheet or the font answers with a non-2xx status, or when the
 *   stylesheet lists no TrueType file.
 */
export async function loadTrueType(
  { family, weight, text }: { family: string; weight: number; text?: string },
  fetchImpl: typeof fetch = fetch,
): Promise<ArrayBuffer> {
  const url =
    `https://fonts.googleapis.com/css2?family=${family.replaceAll(" ", "+")}:wght@${weight}` +
    (text ? `&text=${encodeURIComponent(text)}` : "");
  const cssResponse = await fetchImpl(url);
  if (!cssResponse.ok) {
    throw new Error(`Google Fonts answered ${cssResponse.status} for ${url}`);
  }
  const fontUrl = truetypeUrlFromCss(await cssResponse.text());
  if (fontUrl === null) {
    throw new Error(`Google Fonts listed no TrueType file for ${url}`);
  }
  const fontResponse = await fetchImpl(fontUrl);
  if (!fontResponse.ok) {
    throw new Error(
      `Google Fonts answered ${fontResponse.status} for ${fontUrl}`,
    );
  }
  return await fontResponse.arrayBuffer();
}
