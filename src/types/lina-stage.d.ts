/** Types of what `linaStage()` in `astro.config.mjs` works out for the stage of the top page. */
declare module "virtual:lina-stage" {
  /** Version of the files under `public/stage/`, made from their contents. */
  export const stageVersion: string;
  /** The newest video of the channel, or `undefined` when the feed gave none. */
  export const newestVideo:
    | import("../lib/youtube/youtube-feed").YouTubeVideo
    | undefined;
}
