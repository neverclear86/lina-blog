/**
 * Builds the card that `/` shows curl and other command-line clients: the text art of Lina, and
 * beside it who she is, the two latest posts and where to find her. It has 24 lines of 80 columns, so
 * that it fits in one screen of a terminal. `src/pages/ansi/[lang].txt.ts` calls it for each locale.
 * The text version (`text-site.ts`) has the rest: every link, five posts and the feed.
 */

import type { Locale } from "../i18n/locales";
import { translate } from "../i18n/ui";
import { ANSI_ART_COLUMNS } from "./ansi-art/ansi-art";
import { rssItemTitle } from "./blog/blog-rss";
import { newestPosts } from "./blog/latest-posts";
import { formatJstDate } from "./jst-date";
import { CONTACT_EMAIL, profileLink } from "./profile-links";
import { displayWidth, fitWidth, type TextSitePost } from "./text-site";

/** Terminal columns between the art and the text. */
const GAP = 2;

/** Terminal columns of the text, which ends at the 80th column. */
const TEXT_WIDTH = 80 - ANSI_ART_COLUMNS - GAP;

/** Terminal columns of what a line starts with: the name of a value or the date of a post. */
const LABEL_WIDTH = 7;

const LATEST_POSTS_LIMIT = 2;

/** Text of the card that no page has, in each locale. */
const STRINGS = {
  ja: {
    name: ["創好リナ", "（Tsukusu Lina）"],
    languages: "言語",
    links: "リンク",
    contact: "お仕事の依頼",
    noPosts: "まだ記事はありません。",
  },
  en: {
    name: ["Tsukusu Lina", " (創好リナ)"],
    languages: "Langs",
    links: "Links",
    contact: "Work with me",
    noPosts: "No posts yet.",
  },
} as const satisfies Record<Locale, unknown>;

/** Puts an escape sequence (SGR) around `text`. */
const style = (sgr: string) => (text: string) => `\x1b[${sgr}m${text}\x1b[0m`;

// The orange of the brand is readable on a dark and on a light ground. The other two leave the color
// to the terminal, whose ground is not known here.
const accent = style("38;2;232;115;26");
const faint = style("2");
const address = style("94");

/** Returns `text` with spaces up to `width` terminal columns. */
const pad = (text: string, width: number) =>
  text + " ".repeat(Math.max(0, width - displayWidth(text)));

/** Breaks a list such as `a / b / c` after a slash into lines of at most `width` columns. */
function wrapList(list: string, width: number): string[] {
  const lines: string[] = [];
  for (const item of list.split(" / ")) {
    const last = lines.at(-1);
    if (last !== undefined && displayWidth(`${last} / ${item} /`) <= width) {
      lines[lines.length - 1] = `${last} / ${item}`;
    } else {
      if (last !== undefined) lines[lines.length - 1] = `${last} /`;
      lines.push(item);
    }
  }
  return lines;
}

/** Lines of a value whose name stands before the first one. */
const field = (name: string, value: string): string[] =>
  wrapList(value, TEXT_WIDTH - LABEL_WIDTH).map(
    (line, index) => faint(pad(index === 0 ? name : "", LABEL_WIDTH)) + line,
  );

/** The address without its scheme and `www.`, as people write it. */
const short = (url: string) =>
  address(url.replace(/^https:\/\/(?:www\.)?/, ""));

/**
 * Returns the card in `locale`, ending with one newline. A title that is too wide is cut with `...`.
 * An address is never cut: that of a post fits when its slug has at most 21 characters, as those that
 * the writing page makes do.
 *
 * @param locale Language of the text; the post titles stay in Japanese.
 * @param posts Posts of the `blog` collection, in any order.
 * @param site Astro's `site`, the origin of the addresses of the posts.
 * @param art Text art whose lines are `ANSI_ART_COLUMNS` columns wide.
 * @throws When `site` is undefined, because `astro.config.mjs` does not set it.
 */
export function buildTextCard(
  locale: Locale,
  posts: readonly TextSitePost[],
  site: URL | undefined,
  art: string,
): string {
  if (site === undefined) {
    throw new Error(
      "The card for terminals needs `site` in astro.config.mjs for addresses",
    );
  }
  const strings = STRINGS[locale];
  const [name, reading] = strings.name;
  const latest = newestPosts(posts, LATEST_POSTS_LIMIT).flatMap(({ data }) => {
    const monthAndDay = formatJstDate(data.date).slice(5);
    const title = fitWidth(rssItemTitle(data), TEXT_WIDTH - LABEL_WIDTH);
    return [
      faint(pad(monthAndDay, LABEL_WIDTH)) + title,
      " ".repeat(LABEL_WIDTH) +
        short(new URL(`/blog/${data.slug}/`, site).href),
    ];
  });
  const text = [
    accent(name) + reading,
    translate(locale, "top.hero.role"),
    "",
    ...field(
      translate(locale, "top.about.job"),
      translate(locale, "top.about.jobValue"),
    ),
    ...field(
      translate(locale, "top.about.tools"),
      translate(locale, "top.about.toolsValue"),
    ),
    ...field(strings.languages, translate(locale, "top.about.topic3Body")),
    "",
    accent(translate(locale, "top.blog.title")),
    ...(latest.length > 0 ? latest : [strings.noPosts]),
    "",
    accent(translate(locale, "top.watch.title")),
    short(profileLink("youtube").url),
    "",
    accent(strings.links),
    ...(["twitter", "github", "zenn"] as const).map((id) =>
      short(profileLink(id).url),
    ),
    "",
    accent(strings.contact),
    address(CONTACT_EMAIL),
  ];
  const picture = art.trimEnd().split("\n");
  const blank = " ".repeat(ANSI_ART_COLUMNS);
  return Array.from(
    { length: Math.max(picture.length, text.length) },
    (_, index) =>
      `${picture[index] ?? blank}${" ".repeat(GAP)}${text[index] ?? ""}`.trimEnd(),
  )
    .join("\n")
    .concat("\n");
}
