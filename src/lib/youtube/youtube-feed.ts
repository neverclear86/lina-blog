/**
 * Reads the channel's YouTube RSS feed and turns it into a list of videos for the top page, at
 * build time and when the page is opened (`newest-videos.ts`). Every failure is returned as a value,
 * so a feed that cannot be read never stops the build.
 */
import { thumbnailUrl } from "./featured-videos.ts";

/** RSS feed of the channel, which lists its newest uploads. */
const FEED_URL =
  "https://www.youtube.com/feeds/videos.xml?channel_id=UCxkOLgdNumvVIQqn5ps_bJA";

/** How long {@link fetchLatestVideos} and {@link hasLargeThumbnail} wait for an answer before they give up. */
const FEED_TIMEOUT_MS = 10_000;

/** Shape of a YouTube video ID, which is put into URLs as is. */
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/** A video or a finished stream from the channel's feed. */
export interface YouTubeVideo {
  /** The 11-character video ID. */
  id: string;
  /** The title as written on YouTube, with XML entities decoded. */
  title: string;
  /** When the video was published. */
  publishedAt: Date;
}

/**
 * Result of {@link fetchLatestVideos}. Every failure has `ok: false`, and `reason` tells the
 * failures apart:
 * - `unavailable`: the feed could not be reached, answered with a non-2xx status, or did not
 *   answer within the time limit.
 * - `invalid-feed`: the body is not a whole feed, such as a page of HTML or a feed that was cut off.
 */
export type YouTubeFeedResult =
  | { ok: true; videos: YouTubeVideo[] }
  | { ok: false; reason: "unavailable" | "invalid-feed" };

/** The characters that XML names. Every other one is written as itself or as a number. */
const NAMED_CHARACTERS: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/** Returns the text that `xml`, the content of an element without children, stands for. */
function decodeText(xml: string): string {
  return xml
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => {
      if (name !== undefined) return NAMED_CHARACTERS[name] ?? all;
      const code = dec ? Number(dec) : Number.parseInt(hex, 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : all;
    })
    .trim();
}

/** Returns the text of the first element `name` in `xml`, or an empty string when there is none. */
function textOf(xml: string, name: string): string {
  const text = xml.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1];
  return decodeText(text ?? "");
}

/**
 * Turns the text of a channel's RSS feed into its videos, newest first.
 *
 * It looks for the few elements that it needs, in the form in which YouTube writes them, and does
 * not read XML in general: an XML parser took more CPU time than the free plan of Workers allows
 * for a request.
 *
 * These entries are left out:
 * - Shorts, whose link is `/shorts/<id>`: they are upright and do not fit the windows of the page.
 * - Upcoming streams, which the feed shows with `views="0"` in `media:statistics`. Any other entry
 *   with no views yet, such as a video published minutes ago, is left out too. An entry without
 *   `media:statistics` is kept.
 * - Entries without a valid video ID, a non-empty title or a readable `published` date.
 *
 * @param xml The body of the feed.
 * @returns The videos, sorted by `publishedAt` from newest to oldest, or `null` when `xml` is not a
 *   whole feed: it has no `<feed>` element that ends, or an `<entry>` that does not end. A feed
 *   without entries gives an empty array.
 */
export function parseYouTubeFeed(xml: string): YouTubeVideo[] | null {
  const feed = xml.match(/<feed[\s>][\s\S]*<\/feed>\s*$/)?.[0];
  if (feed === undefined) return null;
  const entries = feed.split("<entry>").slice(1);
  if (!entries.every((entry) => entry.includes("</entry>"))) return null;

  const videos: YouTubeVideo[] = [];
  for (const entry of entries) {
    if (/<link [^>]*href="[^"]*\/shorts\//.test(entry)) continue;
    if (/<media:statistics [^>]*views="0"/.test(entry)) continue;
    const id = textOf(entry, "yt:videoId");
    const title = textOf(entry, "title");
    const publishedAt = new Date(textOf(entry, "published"));
    if (!VIDEO_ID.test(id) || title === "") continue;
    if (Number.isNaN(publishedAt.getTime())) continue;
    videos.push({ id, title, publishedAt });
  }
  return videos.sort(
    (a, b) => b.publishedAt.getTime() - a.publishedAt.getTime(),
  );
}

/**
 * Fetches the channel's RSS feed and returns its newest videos. It gives up after 10 seconds.
 *
 * The time is added to the URL of the feed, because the servers of YouTube each keep an answer for
 * 15 minutes: without it, a video that has just come out is in some answers and not in others.
 *
 * @param options.limit How many videos to return at most, zero or more, counted after Shorts
 *   and upcoming streams are left out.
 * @param fetchImpl The `fetch` to call. Tests pass a stub so that they never reach the network.
 * @returns `{ ok: true, videos }` with up to `limit` videos, newest first (empty when the feed
 *   has none), or one of the failures described in {@link YouTubeFeedResult}. It never throws.
 */
export async function fetchLatestVideos(
  { limit }: { limit: number },
  fetchImpl: typeof fetch = fetch,
): Promise<YouTubeFeedResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FEED_TIMEOUT_MS);
  let xml: string;
  try {
    const res = await fetchImpl(`${FEED_URL}&t=${Date.now()}`, {
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, reason: "unavailable" };
    }
    xml = await res.text();
  } catch {
    return { ok: false, reason: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
  const videos = parseYouTubeFeed(xml);
  return videos === null
    ? { ok: false, reason: "invalid-feed" }
    : { ok: true, videos: videos.slice(0, limit) };
}

/**
 * Tells whether YouTube has the thumbnail of 1280 × 720 of a video. It makes none for a video that
 * was uploaded smaller, and the smaller thumbnails are always there.
 *
 * @param id The ID of the video.
 * @param fetchImpl The `fetch` to call. Tests pass a stub so that they never reach the network.
 * @returns `false` also when YouTube could not be reached or did not answer within 10 seconds. It
 *   never throws.
 */
export async function hasLargeThumbnail(
  id: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const res = await fetchImpl(thumbnailUrl(id, "maxresdefault"), {
      method: "HEAD",
      signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
    });
    return res.ok;
  } catch {
    return false;
  }
}
