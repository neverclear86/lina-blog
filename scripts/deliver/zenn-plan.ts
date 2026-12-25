/**
 * The rules of the delivery to Zenn: which files of zenn-contents to change so that it holds the
 * public articles that ask for it. Nothing here talks to GitHub.
 */

import { articleUrl } from "../../src/lib/article/article-url";
import {
  buildZennArticle,
  isZennTarget,
  zennArticlePath,
} from "../../src/lib/article/zenn-article";
import { convertToZennSyntax } from "../../src/lib/article/zenn-syntax";
import type { CommitFile } from "../../src/lib/github/github-commit";
import type { Article } from "./articles";

// The files that Zenn reads as articles; Zenn has the same rule for a slug as this site.
const ZENN_ARTICLE = /^articles\/([a-z0-9_-]{12,50})\.md$/;

// The `published` line of a frontmatter: the key, the value, and the blanks after it.
const PUBLISHED_LINE = /^(published:[ \t]*)(true|false)([ \t\r]*)$/;

/** An article file of zenn-contents. */
export type ZennFile = { slug: string; text: string };

/** What {@link planZenn} decides. */
export type ZennPlan = {
  /** The files to write, in one commit. */
  files: CommitFile[];
  /** The slugs that `files` writes as public articles. */
  copied: string[];
  /** The slugs that `files` turns to `published: false`. */
  withdrawn: string[];
  /** Articles whose file name is taken by an article written by hand. */
  collided: string[];
  /** Copies to withdraw that have no `published` line to change. */
  unreadable: string[];
};

/** The slug of an article file of zenn-contents, or `undefined` for any other path. */
export function zennSlug(path: string): string | undefined {
  return ZENN_ARTICLE.exec(path)?.[1];
}

/**
 * Builds the file that each article should have on Zenn. Only an article with `zenn: true` and
 * the tag 技術 goes there.
 *
 * @param articles The public articles.
 * @returns The whole text of the files by slug, and the slugs of the articles that cannot be
 *   written in the syntax of Zenn.
 */
export function desiredZennFiles(articles: readonly Article[]): {
  texts: Map<string, string>;
  failed: string[];
} {
  const texts = new Map<string, string>();
  const failed: string[] = [];
  for (const { slug, frontmatter, body, zenn } of articles) {
    if (!zenn || !isZennTarget(frontmatter.tags)) continue;
    const converted = convertToZennSyntax(body);
    if (!converted.ok) {
      failed.push(slug);
      continue;
    }
    texts.set(
      slug,
      buildZennArticle({
        frontmatter,
        body: converted.markdown,
        originalUrl: articleUrl(slug),
        published: true,
      }),
    );
  }
  return { texts, failed };
}

function lastLine(text: string): string {
  return text.trimEnd().split("\n").at(-1) ?? "";
}

/**
 * Whether a file was written by this site: its last line is the one that `buildZennArticle`
 * ends a copy with, and links to the article of the file's own name. A link to this site
 * elsewhere in the text does not count.
 */
export function isCopy({ slug, text }: ZennFile): boolean {
  const sample = buildZennArticle({
    frontmatter: { title: "", emoji: "" },
    body: "",
    originalUrl: articleUrl(slug),
    published: true,
  });
  return lastLine(text) === lastLine(sample);
}

/**
 * Sets `published: false` in the frontmatter of an article file, and keeps the rest as it is.
 *
 * @param text The whole text of the file.
 * @returns The new text, the same text when it already is `false`, or `null` when the
 *   frontmatter has no line `published: true` or `published: false`.
 */
export function markUnpublished(text: string): string | null {
  const lines = text.split("\n");
  if (lines[0].trimEnd() !== "---") return null;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trimEnd() === "---") return null;
    const match = PUBLISHED_LINE.exec(lines[i]);
    if (match) {
      lines[i] = `${match[1]}false${match[3]}`;
      return lines.join("\n");
    }
  }
  return null;
}

/**
 * Decides which files to write.
 *
 * - An article whose file is missing or differs is written, unless the file was written by hand.
 * - A copy of an article that should not be on Zenn any more is kept, and only its `published`
 *   becomes `false`, because Zenn does not take an article down when its file is deleted.
 * - A file that is not a copy made by this site is never changed.
 *
 * @param options.texts From {@link desiredZennFiles}.
 * @param options.failed The articles that cannot be converted; their files are left as they are.
 * @param options.files The article files of zenn-contents.
 */
export function planZenn(options: {
  texts: ReadonlyMap<string, string>;
  failed: readonly string[];
  files: readonly ZennFile[];
}): ZennPlan {
  const { texts, files } = options;
  const failed = new Set(options.failed);
  const plan: ZennPlan = {
    files: [],
    copied: [],
    withdrawn: [],
    collided: [],
    unreadable: [],
  };
  const present = new Map(files.map((file) => [file.slug, file]));
  for (const [slug, text] of texts) {
    const file = present.get(slug);
    if (file !== undefined && !isCopy(file)) {
      plan.collided.push(slug);
    } else if (file?.text !== text) {
      plan.files.push({ path: zennArticlePath(slug), content: text });
      plan.copied.push(slug);
    }
  }
  for (const file of files) {
    const { slug, text } = file;
    if (texts.has(slug) || failed.has(slug) || !isCopy(file)) continue;
    const next = markUnpublished(text);
    if (next === null) {
      plan.unreadable.push(slug);
    } else if (next !== text) {
      plan.files.push({ path: zennArticlePath(slug), content: next });
      plan.withdrawn.push(slug);
    }
  }
  return plan;
}
