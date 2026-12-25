/**
 * Reads the texts of the posts from disk, for the fonts that `astro.config.mjs` orders with only the
 * characters they need: the titles and descriptions for the font of the top page, and the titles
 * and headings for the font of the headings of the blog. Node only (`node:fs`); pages read the
 * posts with `getCollection` instead.
 */
import { readdirSync, readFileSync } from "node:fs";
import { parse } from "yaml";

/** What the font needs of a post. */
interface PostTexts {
  /** When the post was published, in milliseconds, or 0 when it does not say. */
  date: number;
  /** Its title and description. */
  texts: string[];
  /** Its title, the name of its series, and the lines of its body that are headings (`## …`). */
  headings: string[];
}

/** The directory of the posts, and the one of the sample posts. */
const POSTS = new URL("../../content/blog/", import.meta.url);
const SAMPLE_POSTS = new URL("../../content/blog-dev/", import.meta.url);

/**
 * How many posts are read, the newest ones: more than the top page lists (`TOP_ARTICLES_SHOWN` in
 * `./top-articles`), in case it chooses between posts of the same time in another way.
 */
export const NEWEST_POSTS_READ = 10;

/**
 * A heading of Markdown. A line of a code block that starts with `#` matches as well, which only
 * adds a few characters to the font.
 */
const HEADING = /^ {0,3}#{1,6}\s.*$/gm;

/** The YAML between the two `---` lines at the top of a post. */
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---/;

/**
 * Returns the date, the title and the description in the frontmatter of the Markdown `text`, and its
 * headings. A title or a description that is missing or not a text is left out; whether a post is
 * valid is checked by `blogSchema` when the page is built.
 */
export function postTexts(text: string): PostTexts {
  const source = FRONTMATTER.exec(text)?.[1];
  const data: unknown = source === undefined ? undefined : parse(source);
  const headings = text.match(HEADING) ?? [];
  if (typeof data !== "object" || data === null)
    return { date: 0, texts: [], headings };
  const { title, series, description, date } = data as Record<string, unknown>;
  return {
    date: Date.parse(String(date)) || 0,
    texts: [title, description].filter((value) => typeof value === "string"),
    headings: [title, series, ...headings].filter(
      (value) => typeof value === "string",
    ),
  };
}

/** Returns `postTexts` of every `.md` file under `directory`, or nothing when there is no such directory. */
export function readPostTexts(directory: URL): PostTexts[] {
  let files: string[];
  try {
    files = readdirSync(directory, { recursive: true, encoding: "utf8" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  return files
    .filter((file) => file.endsWith(".md"))
    .map((file) =>
      postTexts(
        readFileSync(new URL(file.replaceAll("\\", "/"), directory), "utf8"),
      ),
    );
}

/**
 * Returns the titles and descriptions of the newest posts in `src/content/blog/`, and with `dev` also
 * of the sample posts in `src/content/blog-dev/`.
 *
 * @param dev Whether the sample posts are read (`devPagesEnabled` in `src/dev/dev-pages.ts`).
 */
export function loadPostTexts(dev: boolean): string[] {
  return (dev ? [POSTS, SAMPLE_POSTS] : [POSTS])
    .flatMap(readPostTexts)
    .sort((a, b) => b.date - a.date)
    .slice(0, NEWEST_POSTS_READ)
    .flatMap((post) => post.texts);
}

/** The article of `/dev/markdown/`, whose page exists only when the sample posts do. */
const SAMPLE_ARTICLE = new URL("../../markdown/sample.md", import.meta.url);

/**
 * Returns the titles and headings of every post in `src/content/blog/`, and with `dev` also of the
 * sample posts and of the sample article.
 *
 * @param dev Whether the sample posts are read (`devPagesEnabled` in `src/dev/dev-pages.ts`).
 */
export function loadHeadingTexts(dev: boolean): string[] {
  return [
    ...(dev ? [POSTS, SAMPLE_POSTS] : [POSTS]).flatMap(readPostTexts),
    ...(dev ? [postTexts(readFileSync(SAMPLE_ARTICLE, "utf8"))] : []),
  ].flatMap((post) => post.headings);
}
