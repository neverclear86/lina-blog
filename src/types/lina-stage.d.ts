/** Types of what `linaStage()` in `astro.config.mjs` works out for the stage of the top page. */
declare module "virtual:lina-stage" {
  /** Version of the files under `public/stage/`, made from their contents. */
  export const stageVersion: string;
  /** The characters that the font of the page has (`--font-stage`). */
  export const glyphs: string;
  /** The videos of the page at the time of the build, the one in the large window first. */
  export const videos: readonly import("../lib/youtube/featured-videos").TopVideo[];
  /** Whether the first of them has the thumbnail of 1280 × 720. */
  export const largeThumbnail: boolean;
}
