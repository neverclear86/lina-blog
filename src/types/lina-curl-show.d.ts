/** Types of what the `linaCurlShow()` Vite plugin in `astro.config.mjs` draws for the terminal. */
declare module "virtual:lina-curl-show" {
  import type { Locale } from "../i18n/locales";
  import type { Send } from "../lib/curl-show/pack";

  /** The shows by `<locale>-<tier>`, the name of their file under `/ansi/show/`. */
  export const shows: Record<string, Send[]>;
  /** The card that does not move, by locale. */
  export const cards: Record<Locale, string>;
}
