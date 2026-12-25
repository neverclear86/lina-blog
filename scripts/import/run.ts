/**
 * The import of the published articles: reads them from a clone of their repository, checks them,
 * and writes the posts to `src/content/blog/` and their images to `public/img/`.
 */

import { createHash } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { stringify } from "yaml";
import { applyArticleDefaults } from "../../src/lib/article/article-defaults.ts";
import {
  imageFileName,
  listLinkedSlugs,
  replaceImages,
} from "../../src/lib/article/article-syntax.ts";
import { readArticle } from "../../src/lib/article/article-text.ts";
import { parseFrontmatterYaml } from "../../src/lib/article/frontmatter-yaml.ts";
import {
  type BlogFrontmatter,
  blogSchema,
} from "../../src/lib/blog/blog-schema.ts";
import { type Finding, readArticles, type SourceArticle } from "./articles.ts";
import { toSiteImage } from "./images.ts";
import { findForbiddenOutput } from "./rendered.ts";

/** Where the images are, for every reader of the article: the site, RSS, Nostr and Zenn. */
const SITE = "https://ikili.pro";

/** The most characters of the description of a commit status on GitHub. */
const DESCRIPTION_LENGTH = 140;

/** What the import tells the workflow, which shows `description` in the editor. */
export type ImportReport = { ok: boolean; description: string };

export type ImportOptions = {
  /** A clone of the repository of the articles. It is only read. */
  from: string;
  /** The root of this repository. */
  to: string;
  /** Leaves the host out of the URLs of the images, so that `astro dev` shows them. */
  local: boolean;
  /** Takes the lines for the log. */
  log: (line: string) => void;
};

/** A file to write, by its path from the root of this repository. */
type Output = Map<string, string | Uint8Array>;

function report(ok: boolean, description: string): ImportReport {
  const characters = [...description];
  return {
    ok,
    description:
      characters.length > DESCRIPTION_LENGTH
        ? `${characters.slice(0, DESCRIPTION_LENGTH - 1).join("")}…`
        : description,
  };
}

/** Describes the first problem, and how many articles have one. */
function describe(problems: Finding[]): string {
  const [first] = problems;
  const others = new Set(problems.map(({ slug }) => slug)).size - 1;
  const more = others > 0 ? `ほか ${others} 本にも問題があります。` : "";
  // The message is cut before the count, so that the count is always there.
  const text = [...`${first?.slug}: ${first?.message}`];
  const room = DESCRIPTION_LENGTH - [...more].length;
  return text.length > room
    ? `${text.slice(0, room - 1).join("")}…${more}`
    : text.join("") + more;
}

/**
 * Writes the frontmatter of a post. Every string is quoted: a title such as `2026-12-25` would
 * otherwise be read as a date and stop the build.
 *
 * @returns The YAML, or `null` when the site would not read the same values from it.
 */
function writeFrontmatter(
  frontmatter: BlogFrontmatter,
  zenn: boolean,
): string | null {
  const written = {
    ...frontmatter,
    date: frontmatter.date.toISOString(),
    // The schema does not have it; the delivery to Zenn reads it.
    ...(zenn && { zenn }),
  };
  const yaml = stringify(written, {
    defaultKeyType: "PLAIN",
    defaultStringType: "QUOTE_DOUBLE",
    doubleQuotedAsJSON: true,
    lineWidth: 0,
  });
  const read = parseFrontmatterYaml(yaml) as { zenn?: unknown };
  const parsed = blogSchema.safeParse(read);
  const same =
    isDeepStrictEqual(parsed.data, frontmatter) &&
    (read.zenn === true) === zenn;
  return same ? yaml : null;
}

/**
 * Makes the post and the images of one article.
 *
 * An image is named after the original and not after the converted file: with a new version of the
 * converter the URL would change, and Nostr and Zenn would lose the image.
 */
async function convert(
  { slug, text, images }: SourceArticle,
  base: string,
  output: Output,
): Promise<string[]> {
  const problems: string[] = [];
  const urls = new Map<string, string>();
  for (const [name, bytes] of images) {
    const hash = createHash("sha256").update(bytes).digest("hex");
    const path = `img/${hash}.webp`;
    urls.set(name, `${base}/${path}`);
    if (output.has(`public/${path}`)) continue;
    try {
      output.set(`public/${path}`, await toSiteImage(bytes));
    } catch {
      problems.push(
        `画像「${name}」を読めません。壊れていないかを確かめて、貼り直してください。`,
      );
    }
  }

  const article = readArticle(text);
  if (article === null) throw new Error("The article has not been checked.");
  const values = Object.fromEntries(
    article.fields.map(({ name, value }) => [name, value]),
  );
  const frontmatter = blogSchema.parse(
    applyArticleDefaults({ ...values, slug }, article.body),
  );
  const body = replaceImages(article.body, (name) => urls.get(name) ?? name);
  const known = new Set(urls.values());
  for (const found of findForbiddenOutput(body, (url) => known.has(url))) {
    problems.push(
      imageFileName(found) === null
        ? `本文の「${found.slice(0, 60)}」は使えません。消すか、書き方を確かめてください。`
        : `画像「${found}」の書き方を読めません。書き方を確かめてください。`,
    );
  }
  const yaml = writeFrontmatter(frontmatter, values.zenn === true);
  if (yaml === null) {
    problems.push(
      "先頭の設定を、サイトが読める形に書けません。日付などの値を確かめてください。",
    );
    return problems;
  }
  output.set(`src/content/blog/${slug}.md`, `---\n${yaml}---\n${body}`);
  return problems;
}

/**
 * Imports the published articles. When any of them has a problem, nothing is written: the site
 * would otherwise lose that article without a word. Otherwise the two directories are emptied first,
 * so that they hold exactly the published articles.
 */
export async function importArticles(
  options: ImportOptions,
): Promise<ImportReport> {
  const { from, to, local, log } = options;
  const { articles, problems, notes } = await readArticles(from);
  const published = new Set([
    ...articles.map(({ slug }) => slug),
    ...problems.map(({ slug }) => slug),
  ]);
  const output: Output = new Map();
  for (const article of articles) {
    const { slug, text } = article;
    for (const linked of listLinkedSlugs(text)) {
      if (!published.has(linked)) {
        const message = `リンク先の記事 ${linked} は公開中ではありません。`;
        notes.push({ slug, message });
      }
    }
    for (const message of await convert(article, local ? "" : SITE, output)) {
      problems.push({ slug, message });
    }
  }
  for (const { slug, message } of notes) log(`${slug}: ${message}`);
  if (problems.length > 0) {
    for (const { slug, message } of problems) {
      log(`${slug}: 公開できません。${message}`);
    }
    return report(false, describe(problems));
  }

  for (const directory of ["src/content/blog", "public/img"]) {
    await rm(join(to, directory), { recursive: true, force: true });
    await mkdir(join(to, directory), { recursive: true });
  }
  for (const [path, content] of output) {
    await writeFile(join(to, path), content);
  }
  for (const { slug } of articles) log(`${slug}: 取り込みました。`);
  return report(true, `記事 ${articles.length} 本を取り込みました。`);
}

/**
 * Runs `bun run import:articles`.
 *
 * @param args `--from <clone of the articles repository>`, and `--local` for `astro dev`.
 * @param to The root of this repository.
 * @returns The report as one line of JSON, and the exit code.
 */
export async function importCommand(
  args: string[],
  to: string,
  log: (line: string) => void,
): Promise<{ output: string; exitCode: number }> {
  let result: ImportReport;
  try {
    const { values } = parseArgs({
      args,
      options: { from: { type: "string" }, local: { type: "boolean" } },
    });
    if (values.from === undefined) {
      throw new Error("--from <clone of the articles repository> is missing.");
    }
    const { from, local = false } = values;
    result = await importArticles({ from, to, local, log });
  } catch (error) {
    log(error instanceof Error ? (error.stack ?? error.message) : `${error}`);
    result = report(false, "記事を取り込めませんでした。");
  }
  return { output: `${JSON.stringify(result)}\n`, exitCode: result.ok ? 0 : 1 };
}
