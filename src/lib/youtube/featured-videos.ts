/**
 * The videos that the top page shows: the newest ones of the channel, newest first, the first of
 * them in the large window. The videos chosen by hand stand in for them when the feed of the
 * channel cannot be read, and Mia names the first of those when asked what to watch.
 */
import { formatJstDate } from "../jst-date.ts";
import type { YouTubeVideo } from "./youtube-feed";

/** How many videos the page shows: one in the large window and three in the list beside it. */
export const SHOWN_VIDEOS = 4;

/** What stands on the picture of the newest video. */
const NEW = "NEW";

/** A video on the top page. */
export interface TopVideo {
  /** The 11-character video ID. */
  id: string;
  /** What the video is, shorter than its title on YouTube where that one is long. In Japanese, like the videos. */
  title: string;
  /**
   * What stands on its picture: `NEW` for the newest one, the day it came out for the others, such
   * as `12.13`, and the length for a video chosen by hand, as YouTube writes it.
   */
  mark: string;
}

/** The video for someone who has not seen any yet. Mia names it when asked what to watch. */
export const FIRST_VIDEO: TopVideo = {
  id: "64sbOymnjkg",
  title: "様子がおかしいほど自由すぎるVRプラットフォーム",
  mark: "19:58",
};

/**
 * Videos chosen by hand, `FIRST_VIDEO` first. One that is among the newest is shown under the title
 * written here.
 */
export const CHOSEN_VIDEOS: readonly TopVideo[] = [
  FIRST_VIDEO,
  {
    id: "Ml7q6w7j5GY",
    title: "解説しながら関数型で農業をやりたかった",
    mark: "4:27:45",
  },
  {
    id: "h7qJo8TzvGw",
    title: "Pietで名前を出力できるまで終われない",
    mark: "3:06:34",
  },
  {
    id: "AeM-GCX-S1E",
    title: "イキリプログラマのLT001「KusoCode入門」",
    mark: "3:42",
  },
];

/** Returns a title without the hashtags after it (`… #linatx`) and the spaces inside `【 】`. */
function plainTitle(title: string): string {
  return title
    .replace(/\s+#\S+/gu, "")
    .replace(/【\s+/gu, "【")
    .replace(/\s+】/gu, "】")
    .trim();
}

/**
 * Returns the videos of the page: `newest` in its order, and after them, if there are fewer than
 * `SHOWN_VIDEOS`, those of `CHOSEN_VIDEOS` that are not among them.
 *
 * @param newest The newest videos of the channel, newest first; empty when its feed could not be
 * read.
 */
export function topVideos(newest: readonly YouTubeVideo[]): TopVideo[] {
  const fresh = newest.map(
    ({ id, title, publishedAt }, index): TopVideo => ({
      id,
      title:
        CHOSEN_VIDEOS.find((video) => video.id === id)?.title ??
        plainTitle(title),
      // The year is left out of 2026.12.13
      mark: index === 0 ? NEW : formatJstDate(publishedAt).slice(5),
    }),
  );
  const rest = CHOSEN_VIDEOS.filter(
    (video) => !fresh.some(({ id }) => id === video.id),
  );
  return [...fresh, ...rest].slice(0, SHOWN_VIDEOS);
}

/** Returns the watch page of the video `id`. */
export function watchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

/** The pictures of a video by their names on YouTube: 1280 × 720, 480 × 360 with a black band above and below, and 320 × 180. */
export type ThumbnailSize = "maxresdefault" | "hqdefault" | "mqdefault";

/**
 * Returns the thumbnail of the video `id`. It is the JPEG, because the WebP of a new video may not
 * be there yet. Every video has the two smaller ones; see `hasLargeThumbnail` for the largest.
 */
export function thumbnailUrl(id: string, size: ThumbnailSize): string {
  return `https://i.ytimg.com/vi/${id}/${size}.jpg`;
}
