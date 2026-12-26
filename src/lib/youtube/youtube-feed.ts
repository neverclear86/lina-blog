/**
 * Reads the channel's YouTube RSS feed and turns it into a list of videos for the top page, at
 * build time and when the page is opened (`newest-videos.ts`). Every failure is returned as a value,
 * so a feed that cannot be read never stops the build.
 */
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { thumbnailUrl } from "./featured-videos.ts";

/** RSS feed of the channel, which lists its newest uploads. */
const FEED_URL =
  "https://www.youtube.com/feeds/videos.xml?channel_id=UCxkOLgdNumvVIQqn5ps_bJA";

/** How long {@link fetchLatestVideos} and {@link hasLargeThumbnail} wait for an answer before they give up. */
const FEED_TIMEOUT_MS = 10_000;

/** Shape of a YouTube video ID, which is put into URLs as is. */
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/** A video, a finished stream or a Short from the channel's feed. */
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
 * - `invalid-feed`: the body is not well-formed XML, is rejected by the parser, or has no
 *   `<feed>` element.
 */
export type YouTubeFeedResult =
  | { ok: true; videos: YouTubeVideo[] }
  | { ok: false; reason: "unavailable" | "invalid-feed" };

/**
 * Reads `key` of a node parsed by fast-xml-parser, or `undefined` when `node` is not an object.
 */
function child(node: unknown, key: string): unknown {
  if (typeof node !== "object" || node === null) {
    return undefined;
  }
  return (node as Record<string, unknown>)[key];
}

/**
 * Turns the text of a channel's RSS feed into its videos, newest first.
 *
 * An entry whose `media:statistics` has `views="0"` is left out, because that is how the feed
 * shows an upcoming stream. Any other entry with no views yet, such as a video published
 * minutes before the build, is left out too. An entry without `media:statistics` is kept.
 * Entries without a valid video ID, a non-empty title or a readable `published` date are
 * skipped.
 *
 * @param xml The body of the feed.
 * @returns The videos, sorted by `publishedAt` from newest to oldest, or `null` when `xml` is not
 *   well-formed, is rejected by the parser (such as a DOCTYPE with an external entity or a reserved
 *   element name), or has no `<feed>` element. A feed without entries gives an empty array.
 */
export function parseYouTubeFeed(xml: string): YouTubeVideo[] | null {
  if (XMLValidator.validate(xml) !== true) {
    return null;
  }
  // Keeps text and attributes as strings (a title such as "2026", `views="0"`) and reads
  // `entry` as an array even when the feed has only one.
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@",
    parseTagValue: false,
    parseAttributeValue: false,
    isArray: (_name, jpath) => jpath === "feed.entry",
  });
  // The parser throws on some input that the validator accepts, such as a second DOCTYPE.
  let doc: unknown;
  try {
    doc = parser.parse(xml);
  } catch {
    return null;
  }
  const feed = child(doc, "feed");
  if (feed === undefined) {
    return null;
  }

  const videos: YouTubeVideo[] = [];
  const entries = child(feed, "entry");
  for (const e of Array.isArray(entries) ? entries : []) {
    const id = child(e, "yt:videoId");
    const title = child(e, "title");
    const published = child(e, "published");
    if (typeof id !== "string" || !VIDEO_ID.test(id)) continue;
    if (typeof title !== "string" || title === "") continue;
    if (typeof published !== "string") continue;
    const publishedAt = new Date(published);
    if (Number.isNaN(publishedAt.getTime())) continue;
    const stats = child(
      child(child(e, "media:group"), "media:community"),
      "media:statistics",
    );
    if (child(stats, "@views") === "0") continue;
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
 * @param options.limit How many videos to return at most, zero or more, counted after upcoming
 *   streams are left out.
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
