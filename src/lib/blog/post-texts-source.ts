/**
 * Reads the titles and descriptions of the posts from disk, for the subset of the font of the top
 * page that `astro.config.mjs` orders. Node only (`node:fs`); pages read the posts with
 * `getCollection` instead.
 */
import { readdirSync, readFileSync } from "node:fs";
import { parse } from "yaml";

/** What the font needs of a post. */
interface PostTexts {
  /** When the post was published, in milliseconds, or 0 when it does not say. */
  date: number;
  /** Its title and description. */
  texts: string[];
}

/** The directory of the posts, and the one of the sample posts. */
const POSTS = new URL("../../content/blog/", import.meta.url);
const SAMPLE_POSTS = new URL("../../content/blog-dev/", import.meta.url);

/**
 * How many posts are read, the newest ones: more than the top page lists (`TOP_ARTICLES_SHOWN` in
 * `./top-articles`), in case it chooses between posts of the same time in another way.
 */
export const NEWEST_POSTS_READ = 10;

/** The YAML between the two `---` lines at the top of a post. */
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---/;

/**
 * Returns the date, the title and the description in the frontmatter of the Markdown `text`. A title
 * or a description that is missing or not a text is left out; whether a post is valid is checked by
 * `blogSchema` when the page is built.
 */
export function postTexts(text: string): PostTexts {
  const source = FRONTMATTER.exec(text)?.[1];
  const data: unknown = source === undefined ? undefined : parse(source);
  if (typeof data !== "object" || data === null) return { date: 0, texts: [] };
  const { title, description, date } = data as Record<string, unknown>;
  return {
    date: Date.parse(String(date)) || 0,
    texts: [title, description].filter((value) => typeof value === "string"),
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
