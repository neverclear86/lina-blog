/**
 * Where the readers can send money. The buttons at the end of every article
 * (`src/components/article/ArticleSupport.astro`) are made from these: each value that is written here
 * gets its button at the next build, and while both are `undefined` an article shows nothing about it.
 */

/**
 * The Lightning address that zaps go to, such as `user@example.com`. A value shows the "Zap" button,
 * and one that is not a Lightning address stops the build (`lightningUri`).
 */
export const LIGHTNING_ADDRESS: string | undefined =
  "hatefulmuscle556@walletofsatoshi.com";

/**
 * The URL of the page on GitHub Sponsors, such as `https://github.com/sponsors/user`. A value shows
 * the "Sponsor" button.
 */
export const GITHUB_SPONSORS_URL: string | undefined =
  "https://github.com/sponsors/neverclear86";
