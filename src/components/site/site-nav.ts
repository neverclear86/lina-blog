/**
 * Link targets of the site: the navigation and the language switch of the site header
 * (`SiteHeader.astro`), the top page and its sections, the contact page, and which section of a post
 * the reader is in.
 */
import { LOCALES, type Locale } from "../../i18n/locales";
import { localizedPath } from "../../i18n/paths";

/**
 * A section of the top page that the header or the footer links to, used as the fragment of the
 * link: the `id` of a `StageSection` in `src/components/home/`.
 */
export type HomeSection = "about" | "watch" | "mia";

/** Path of the blog, which has no locale prefix. */
const BLOG_PATH = "/blog/";

/** Whether `pathname` is the page at `path`, with or without the slash that `path` ends with. */
function isPage(pathname: string, path: string): boolean {
  return pathname === path || pathname === path.slice(0, -1);
}

/** Whether `pathname` is the blog (`/blog` or `/blog/`) or a page under it. */
function isBlogPath(pathname: string): boolean {
  return isPage(pathname, BLOG_PATH) || pathname.startsWith(BLOG_PATH);
}

/** Returns the path of the top page of `lang`, such as `/ja/`. */
export function topPagePath(lang: Locale): string {
  return `/${lang}/`;
}

/** Returns the link to `section` of the top page of `lang`, such as `/ja/#about`. */
export function homeSectionPath(lang: Locale, section: HomeSection): string {
  return `${topPagePath(lang)}#${section}`;
}

/** Returns the path of the contact page of `lang`, such as `/ja/contact/`. */
export function contactPagePath(lang: Locale): string {
  return `/${lang}/contact/`;
}

/** Value of `aria-current` of the item of the page: "page" or "true". */
export type NavCurrent = "page" | "true";

export interface NavLink {
  /** Text of the item, such as `about`. It is the same in every language. */
  label: string;
  href: string;
  /** Value of `aria-current` for the page at `pathname`, or undefined when not current. */
  current: NavCurrent | undefined;
}

/**
 * Returns the items of the main navigation in order: `about`, `blog`, `watch`, `mia` and `contact`,
 * as in the bar of the top page (`src/components/home/TopBar.astro`).
 *
 * `blog` links to the blog (`/blog/`) and `contact` to the contact page of `lang`
 * (`contactPagePath`), because these two have a page of their own. The others link to their section
 * of the top page of `lang`, such as `/ja/#about`.
 *
 * `blog` is current with "page" on `/blog/` itself and with "true" on the pages under it, such as an
 * article or a list of a tag. `contact` is current with "page" on the contact page of `lang`. The
 * items of a section are never current.
 */
export function navLinks(lang: Locale, pathname: string): NavLink[] {
  const section = (label: HomeSection): NavLink => ({
    label,
    href: homeSectionPath(lang, label),
    current: undefined,
  });
  const contactPath = contactPagePath(lang);
  const blogCurrent: NavCurrent | undefined = isPage(pathname, BLOG_PATH)
    ? "page"
    : isBlogPath(pathname)
      ? "true"
      : undefined;
  return [
    section("about"),
    { label: "blog", href: BLOG_PATH, current: blogCurrent },
    section("watch"),
    section("mia"),
    {
      label: "contact",
      href: contactPath,
      current: isPage(pathname, contactPath) ? "page" : undefined,
    },
  ];
}

export interface LanguageLink {
  locale: Locale;
  href: string;
  /** Whether `locale` is the language of the page, for `aria-current="page"`. */
  current: boolean;
}

/**
 * Returns a link for each locale in `LOCALES`, in that order. The link of `lang` points to
 * `pathname` itself and is current; the others point to the same page in their locale
 * (`localizedPath`), which is their top page when `pathname` has no locale prefix. A page of
 * the blog (`/blog/` and the pages under it) is only in Japanese and has no counterpart, so
 * this returns the link of `lang` alone.
 */
export function languageLinks(lang: Locale, pathname: string): LanguageLink[] {
  const current: LanguageLink = { locale: lang, href: pathname, current: true };
  if (isBlogPath(pathname)) return [current];
  return LOCALES.map((locale) =>
    locale === lang
      ? current
      : { locale, href: localizedPath(pathname, locale), current: false },
  );
}

/**
 * Distance from the top of the viewport above which a section counts as the one the reader is
 * in. It is more than the height of the sticky header (`--header-h` in `global.css`) and the
 * distance from the top at which a link to a section lands (`scroll-padding` in `global.css`),
 * so the section of a clicked item is the current one.
 */
export const SECTION_LINE = 160;

/**
 * Returns the index of the section that the reader is in. `tops` has, for each section in order,
 * the distance from the top of the viewport to its top, or `null` when the page has no such
 * section. The sections are the `h2` of a post (`currentHeadingIndex` in
 * `../article/reading-progress`), for its table of contents. The section is the one whose top is
 * nearest to `line` among those above it, whatever the order of the sections in the page; of two
 * with the same top, the later one. It is 0 when no section is above `line`.
 */
export function currentSectionIndex(
  tops: readonly (number | null)[],
  line: number = SECTION_LINE,
): number {
  let current = 0;
  let nearest = Number.NEGATIVE_INFINITY;
  tops.forEach((top, index) => {
    if (top !== null && top < line && top >= nearest) {
      current = index;
      nearest = top;
    }
  });
  return current;
}
