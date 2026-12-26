/**
 * The newest videos of the channel as the top page asks for them when it is opened
 * (`GET /api/videos` in `src/lib/server/api.ts`). A video that comes out after the build is not in
 * the page, and the browser cannot read the feed itself, because YouTube does not allow the pages
 * of other sites to.
 */
import { loadTrueType } from "../google-font";
import { SHOWN_VIDEOS, type TopVideo, topVideos } from "./featured-videos";
import { fetchLatestVideos, hasLargeThumbnail } from "./youtube-feed";

/** A font with the characters that new titles bring and the font of the page does not have. */
export interface TitleFont {
  weight: number;
  /** Its characters, as `unicode-range` in CSS writes them. */
  range: string;
  /** The TrueType file in base64. */
  data: string;
}

/** JSON body of `GET /api/videos`. */
export interface NewestVideos {
  /** The videos, the one in the large window first. */
  videos: TopVideo[];
  /** Whether that one has the thumbnail of 1280 × 720. */
  large: boolean;
  /** One for each weight of the titles, or none when the font of the page has every character. */
  fonts: TitleFont[];
}

/** The weights of the titles: in the list, and in the large window (`src/stage/css/contents.css`). */
const TITLE_WEIGHTS = [700, 900];

/**
 * Downloads the fonts for the characters of `titles` that are not in `glyphs`. Returns none when
 * Google Fonts does not answer: the characters are then drawn with a font of the reader's system.
 */
async function titleFonts(
  titles: readonly string[],
  glyphs: string,
  fetchImpl: typeof fetch,
): Promise<TitleFont[]> {
  const known = new Set(glyphs);
  const missing = [...new Set(titles.join(""))].filter(
    (character) => !known.has(character),
  );
  if (missing.length === 0) return [];
  const range = missing
    .map((character) => `U+${character.codePointAt(0)?.toString(16)}`)
    .join();
  try {
    return await Promise.all(
      TITLE_WEIGHTS.map(async (weight) => {
        const file = await loadTrueType(
          { family: "Zen Kaku Gothic New", weight, text: missing.join("") },
          fetchImpl,
        );
        const data = btoa(String.fromCharCode(...new Uint8Array(file)));
        return { weight, range, data };
      }),
    );
  } catch {
    return [];
  }
}

/**
 * Fetches the newest videos of the channel and what the page needs to show them.
 *
 * @param glyphs The characters that the font of the page has (`glyphs` of `virtual:lina-stage`).
 * @param fetchImpl The `fetch` to call. Tests pass a stub so that they never reach the network.
 * @returns `null` when the feed of the channel could not be read. It never throws.
 */
export async function fetchNewestVideos(
  glyphs: string,
  fetchImpl: typeof fetch = fetch,
): Promise<NewestVideos | null> {
  const feed = await fetchLatestVideos({ limit: SHOWN_VIDEOS }, fetchImpl);
  if (!feed.ok) return null;
  const videos = topVideos(feed.videos);
  const [large, fonts] = await Promise.all([
    hasLargeThumbnail(videos[0].id, fetchImpl),
    titleFonts(
      videos.map(({ title }) => title),
      glyphs,
      fetchImpl,
    ),
  ]);
  return { videos, large, fonts };
}
