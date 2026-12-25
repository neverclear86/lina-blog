/** Links and variants of the site footer (`SiteFooter.astro`). */

import type { Locale } from "../../i18n/locales";
import type { UiKey } from "../../i18n/ui";
import { FEED_PATH } from "../../lib/blog/blog-rss";
import {
  type ExternalLinkAttrs,
  externalLinkAttrs,
  isExternalLink,
} from "../../lib/external-link";
import { CONTACT_EMAIL, PROFILE_LINKS } from "../../lib/profile-links";
import { homeSectionPath, topPagePath } from "./site-nav";

/**
 * Which footer a page shows: "full" has the name logo, the site and links columns and the band
 * with the copyright; "compact" has only the face mark, the copyright and the ways to get in touch,
 * for the page of an article.
 */
export type FooterVariant = "full" | "compact";

/** A link of the site column. */
export interface FooterSiteLink {
  /** Key of the link's text in `src/i18n/ui.ts`. */
  key: UiKey;
  href: string;
}

/**
 * Returns the links of the site column in order: the top page of `lang`, then its profile
 * section, the blog (`/blog/`, which has no locale prefix) and its contact section.
 */
export function footerSiteLinks(lang: Locale): FooterSiteLink[] {
  return [
    { key: "nav.top", href: topPagePath(lang) },
    { key: "nav.about", href: homeSectionPath(lang, "about") },
    { key: "nav.blog", href: "/blog/" },
    { key: "nav.contact", href: homeSectionPath(lang, "contact") },
  ];
}

/** A link of the links column. */
export interface FooterProfileLink extends ExternalLinkAttrs {
  label: string;
  href: string;
  /** Whether the link leaves the site, so that its name is followed by `ExternalNote`. */
  external: boolean;
  /**
   * Whether it is a way to get in touch, the email address or Twitter (self-proclaimed X), which
   * the footer of every page shows at every width.
   */
  contact: boolean;
}

/**
 * Returns the links of the links column in order: the email address, the profiles of
 * `PROFILE_LINKS`, then RSS. A profile leaves the site, so it is `external` and gets
 * `target="_blank"` and `rel="me noopener"`. The email address and RSS do not leave the site and get
 * none of them.
 *
 * @param site Astro's `site`, which decides which links leave the site.
 */
export function footerProfileLinks(
  lang: Locale,
  site: URL,
): FooterProfileLink[] {
  const link = (
    label: string,
    href: string,
    { rel, contact = false }: { rel?: string; contact?: boolean } = {},
  ) => ({
    label,
    href,
    contact,
    external: isExternalLink(href, site),
    ...externalLinkAttrs(href, site, rel),
  });
  return [
    link(CONTACT_EMAIL, `mailto:${CONTACT_EMAIL}`, { contact: true }),
    ...PROFILE_LINKS.map((profile) =>
      link(profile.label[lang], profile.url, {
        rel: "me",
        contact: profile.id === "twitter",
      }),
    ),
    link("RSS", FEED_PATH),
  ];
}
