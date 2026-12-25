/** Links of the site footer (`SiteFooter.astro`). */

import type { Locale } from "../../i18n/locales";
import { FEED_PATH } from "../../lib/blog/blog-rss";
import {
  type ExternalLinkAttrs,
  externalLinkAttrs,
  isExternalLink,
} from "../../lib/external-link";
import { PROFILE_LINKS } from "../../lib/profile-links";

/** Which link it is, for its icon: a profile, or the feed. */
export type FooterLinkId = (typeof PROFILE_LINKS)[number]["id"] | "rss";

export interface FooterLink extends ExternalLinkAttrs {
  id: FooterLinkId;
  /** Name of the link in the language of the page. */
  label: string;
  href: string;
  /** Whether the link leaves the site, so that its name is followed by `ExternalNote`. */
  external: boolean;
}

/**
 * Returns the links of the footer in order: the profiles of `PROFILE_LINKS`, then RSS. A profile
 * leaves the site, so it is `external` and gets `target="_blank"` and `rel="me noopener"`. RSS does
 * not and gets neither.
 *
 * @param site Astro's `site`, which decides which links leave the site.
 */
export function footerLinks(lang: Locale, site: URL): FooterLink[] {
  const link = (id: FooterLinkId, label: string, href: string) => ({
    id,
    label,
    href,
    external: isExternalLink(href, site),
    ...externalLinkAttrs(href, site, id === "rss" ? undefined : "me"),
  });
  return [
    ...PROFILE_LINKS.map((profile) =>
      link(profile.id, profile.label[lang], profile.url),
    ),
    link("rss", "RSS", FEED_PATH),
  ];
}
