/**
 * Builds `/llms.txt`, a Markdown summary of the site for LLMs (https://llmstxt.org/).
 * `src/pages/llms.txt.ts` calls it when `/llms.txt` is rendered, so every build writes the file
 * from the locales in `src/i18n/locales.ts`, the Japanese description of the site in
 * `src/i18n/ui.ts` and the Japanese labels of `PROFILE_LINKS` in `src/lib/profile-links.ts`.
 */
import { contactPagePath } from "../components/site/site-nav";
import { LOCALES, type Locale } from "../i18n/locales";
import { translate } from "../i18n/ui";
import { FEED_PATH } from "./blog/blog-rss";
import { PROFILE_LINKS } from "./profile-links";

/** Link text of each locale's top page. The type requires one for every locale. */
const TOP_PAGE_LABELS: Record<Locale, string> = {
  ja: "トップ（日本語）",
  en: "トップ（英語）",
};

/** Link text of each locale's contact page. The type requires one for every locale. */
const CONTACT_PAGE_LABELS: Record<Locale, string> = {
  ja: "お問い合わせ（日本語）",
  en: "お問い合わせ（英語）",
};

/**
 * Returns the `/llms.txt` text: the site name, the Japanese description of the site
 * (`site.description` in `src/i18n/ui.ts`) as a quote, the top page and the contact page of each
 * locale, the blog and its feed as absolute URLs under `site`, and the profile links, ending with
 * one newline.
 *
 * @param site Astro's `site`, the origin of the absolute URLs.
 * @throws When `site` is undefined, because `astro.config.mjs` does not set it.
 */
export function buildLlmsTxt(site: URL | undefined): string {
  if (site === undefined) {
    throw new Error(
      "llms.txt needs `site` in astro.config.mjs for absolute URLs",
    );
  }
  return [
    "# ikili.pro",
    "",
    `> ${translate("ja", "site.description")}`,
    "",
    "名前の由来はLinux。サイトは日本語と英語で公開している。",
    "",
    "## ページ",
    "",
    ...LOCALES.map(
      (locale) =>
        `- [${TOP_PAGE_LABELS[locale]}](${new URL(`/${locale}/`, site).toString()})`,
    ),
    ...LOCALES.map(
      (locale) =>
        `- [${CONTACT_PAGE_LABELS[locale]}](${new URL(contactPagePath(locale), site).toString()})`,
    ),
    `- [ブログ](${new URL("/blog/", site).toString()})`,
    `- [ブログのRSS](${new URL(FEED_PATH, site).toString()})`,
    "",
    "## リンク",
    "",
    ...PROFILE_LINKS.map(
      ({ label, url, note }) => `- [${label.ja}](${url}): ${note.ja}`,
    ),
    "",
  ].join("\n");
}
