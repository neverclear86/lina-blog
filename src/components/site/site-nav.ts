/**
 * Link targets of the site: the navigation of the site header (`SiteHeader.astro`), the language
 * switch of the top page, and the top page and its sections.
 */
import { LOCALES, type Locale } from "../../i18n/locales";
import { localizedPath } from "../../i18n/paths";
import { BLOG_INDEX_PATH } from "../../lib/blog/blog-pages";

/**
 * A section of the top page that the header links to, used as the fragment of the link: the `id`
 * of a `StageSection` in `src/components/home/`.
 */
export type HomeSection = "about" | "watch" | "mia" | "contact";

/** Whether `pathname` is the page at `path`, with or without the slash that `path` ends with. */
function isPage(pathname: string, path: string): boolean {
  return pathname === path || pathname === path.slice(0, -1);
}

/** Returns the path of the top page of `lang`, such as `/ja/`. */
export function topPagePath(lang: Locale): string {
  return `/${lang}/`;
}

/** Returns the link to `section` of the top page of `lang`, such as `/ja/#about`. */
export function homeSectionPath(lang: Locale, section: HomeSection): string {
  return `${topPagePath(lang)}#${section}`;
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
 * `blog` links to the blog (`/blog/`), because it has a page of its own. The others link to their
 * section of the top page of `lang`, such as `/ja/#about`.
 *
 * `blog` is current with "page" on `/blog/` itself and with "true" on the pages under it, such as an
 * article or a list of a tag. The items of a section are never current.
 */
export function navLinks(lang: Locale, pathname: string): NavLink[] {
  const section = (label: HomeSection): NavLink => ({
    label,
    href: homeSectionPath(lang, label),
    current: undefined,
  });
  const blogCurrent: NavCurrent | undefined = isPage(pathname, BLOG_INDEX_PATH)
    ? "page"
    : pathname.startsWith(BLOG_INDEX_PATH)
      ? "true"
      : undefined;
  return [
    section("about"),
    { label: "blog", href: BLOG_INDEX_PATH, current: blogCurrent },
    section("watch"),
    section("mia"),
    section("contact"),
  ];
}

/** A link to the page in another language. */
export interface LanguageLink {
  locale: Locale;
  href: string;
}

/**
 * Returns the links from the page at `pathname`, which is in `lang`, to the same page in every other
 * locale (`localizedPath`).
 */
export function languageLinks(lang: Locale, pathname: string): LanguageLink[] {
  return LOCALES.filter((locale) => locale !== lang).map((locale) => ({
    locale,
    href: localizedPath(pathname, locale),
  }));
}
