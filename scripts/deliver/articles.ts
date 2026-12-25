import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseFrontmatterYaml } from "../../src/lib/article/frontmatter-yaml";
import {
  type BlogFrontmatter,
  blogSchema,
} from "../../src/lib/blog/blog-schema";

// The frontmatter as the importer writes it: the lines between a first line `---` and the next.
const FRONTMATTER = /^---\n((?:(?!---|\+\+\+)[^\n]*\n)*)---(?:\n|$)/;

/** A public article, read from `src/content/blog/<slug>.md`. */
export type Article = {
  slug: string;
  frontmatter: BlogFrontmatter;
  /** The Markdown after the frontmatter, in the syntax of this site. */
  body: string;
  /** Whether the frontmatter has `zenn: true`, which `blogSchema` drops. */
  zenn: boolean;
};

/** Result of {@link readArticles}. `broken` has the names of the files that cannot be read. */
export type ReadArticlesResult =
  { ok: true; articles: Article[] } | { ok: false; broken: string[] };

/** Public URL of an article, which its copies on Nostr and on Zenn point to. */
export function articleUrl(slug: string): string {
  return `https://ikili.pro/blog/${slug}`;
}

/**
 * Reads one article.
 *
 * @param slug The name of its file without `.md`, which its `slug` must equal.
 * @param text The whole text of the file.
 * @returns The article, or `null` when the frontmatter cannot be read, does not match
 *   `blogSchema`, or has another slug.
 */
export function parseArticle(slug: string, text: string): Article | null {
  const markdown = text.replaceAll("\r\n", "\n");
  const match = FRONTMATTER.exec(markdown);
  if (match === null) return null;
  let data: unknown;
  try {
    data = parseFrontmatterYaml(match[1]);
  } catch {
    // The message of a YAML error has lines of the article, so it is not passed on.
    return null;
  }
  const parsed = blogSchema.safeParse(data);
  if (!parsed.success || parsed.data.slug !== slug) return null;
  return {
    slug,
    frontmatter: parsed.data,
    body: markdown.slice(match[0].length),
    zenn: (data as { zenn?: unknown }).zenn === true,
  };
}

/**
 * Reads the public articles: every `.md` file directly in a directory. An article that has no
 * file there is not public.
 *
 * @param directory The directory, `src/content/blog/`. A directory that does not exist is a
 *   failure and not zero articles, because zero articles withdraw everything.
 * @returns The articles in the order of their slugs, or the files that cannot be read. `broken`
 *   is empty when the directory itself cannot be read.
 */
export async function readArticles(
  directory: string,
): Promise<ReadArticlesResult> {
  let names: string[];
  try {
    names = (await readdir(directory)).filter((name) => name.endsWith(".md"));
  } catch {
    return { ok: false, broken: [] };
  }
  const articles: Article[] = [];
  const broken: string[] = [];
  for (const name of names.sort()) {
    const slug = name.slice(0, -".md".length);
    const text = await readFile(join(directory, name), "utf8").catch(() => "");
    const article = parseArticle(slug, text);
    if (article === null) broken.push(slug);
    else articles.push(article);
  }
  return broken.length > 0 ? { ok: false, broken } : { ok: true, articles };
}
