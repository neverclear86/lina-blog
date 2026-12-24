/**
 * The videos that the top page shows: the one to watch first in the large window, which is chosen
 * by hand, and three others in the list beside it, which are the newest one of the channel and two
 * or three chosen by hand.
 */
import type { YouTubeVideo } from "./youtube-feed";

/** How many videos the list beside the large window shows. */
const LISTED = 3;

/** What the newest video has in the place of its length, which the feed of the channel does not tell. */
const NEW = "NEW";

/** A video on the top page. */
export interface FeaturedVideo {
  /** The 11-character video ID. */
  id: string;
  /** What the video is, shorter than its title on YouTube where that one is long. In Japanese, like the videos. */
  title: string;
  /** Length as YouTube writes it, such as `4:27:45`, or `NEW` for the newest video. */
  length: string;
  /** Key of what Mia says about it (`notes` in `src/stage/lines-types.ts`), or none. */
  note?: string;
}

/** The video in the large window, for someone who has not seen any yet. */
export const FIRST_VIDEO: FeaturedVideo = {
  id: "64sbOymnjkg",
  title: "様子がおかしいほど自由すぎるVRプラットフォーム",
  length: "19:58",
  note: "resonite",
};

/** The videos chosen for the list, in the order shown. */
export const MORE_VIDEOS: readonly FeaturedVideo[] = [
  {
    id: "Ml7q6w7j5GY",
    title: "解説しながら関数型で農業をやりたかった",
    length: "4:27:45",
    note: "farm",
  },
  {
    id: "h7qJo8TzvGw",
    title: "Pietで名前を出力できるまで終われない",
    length: "3:06:34",
    note: "piet",
  },
  {
    id: "AeM-GCX-S1E",
    title: "イキリプログラマのLT001「KusoCode入門」",
    length: "3:42",
    note: "lt",
  },
];

/**
 * Returns the videos of the list: `newest`, if there is one and it is not chosen by hand already,
 * then those of `MORE_VIDEOS` up to three videos in all. The title of `newest` loses the hashtags
 * after it (`… #linatx`).
 *
 * @param newest The newest video of the channel, or `undefined` when its feed could not be read.
 */
export function topVideos(
  newest: Pick<YouTubeVideo, "id" | "title"> | undefined,
): FeaturedVideo[] {
  const chosen = [FIRST_VIDEO, ...MORE_VIDEOS];
  const first =
    newest === undefined || chosen.some((video) => video.id === newest.id)
      ? []
      : [
          {
            id: newest.id,
            title: newest.title.replace(/\s+#\S+/gu, "").trim(),
            length: NEW,
          },
        ];
  return [...first, ...MORE_VIDEOS].slice(0, LISTED);
}

/** Returns the watch page of the video `id`. */
export function watchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

/**
 * Returns the thumbnail of `video`: `maxresdefault` (1280 × 720) or `mqdefault` (320 × 180). It is
 * WebP for the videos chosen by hand, and JPEG for the newest one, whose WebP may not be there yet.
 */
export function thumbnailUrl(
  { id, length }: Pick<FeaturedVideo, "id" | "length">,
  size: "maxresdefault" | "mqdefault",
): string {
  return length === NEW
    ? `https://i.ytimg.com/vi/${id}/${size}.jpg`
    : `https://i.ytimg.com/vi_webp/${id}/${size}.webp`;
}
