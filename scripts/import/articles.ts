import { isUtf8 } from "node:buffer";
import type { Dirent } from "node:fs";
import { open, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type ArticleFileKind,
  checkArticle,
} from "../../src/lib/article/article-check.ts";
import { listImageNames } from "../../src/lib/article/article-syntax.ts";
import {
  getField,
  hasLostPublished,
  isPublished,
  normalizeArticleText,
  readArticle,
} from "../../src/lib/article/article-text.ts";
import {
  detectImageKind,
  IMAGE_HEAD_LENGTH,
} from "../../src/lib/article/image-kind.ts";

/** A published article that has passed the check. */
export type SourceArticle = {
  slug: string;
  /** The normalized text of `index.md`. */
  text: string;
  /** The image files that the article uses, by name. */
  images: Map<string, Uint8Array>;
};

/** Something the author has to know about one article. */
export type Finding = { slug: string; message: string };

/** The published articles of a repository, with why some of them cannot be published. */
export type SourceArticles = {
  articles: SourceArticle[];
  problems: Finding[];
  notes: Finding[];
};

async function readHead(path: string): Promise<Uint8Array> {
  const file = await open(path);
  try {
    const { buffer, bytesRead } = await file.read({
      buffer: new Uint8Array(IMAGE_HEAD_LENGTH),
    });
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

async function fileKind(
  directory: string,
  entry: Dirent,
): Promise<ArticleFileKind> {
  if (entry.isSymbolicLink()) return "symlink";
  if (!entry.isFile()) return "other";
  return detectImageKind(await readHead(join(directory, entry.name)));
}

/**
 * Reads the published articles in `<root>/articles/<slug>/index.md` and checks them with the check
 * of the editor. Drafts are passed over whatever is wrong with them, with a note when their
 * frontmatter cannot be read. When such an article looks as if it was meant to be published, or when
 * `published` is neither `true` nor `false`, that is a problem: it would otherwise leave the site,
 * Nostr and Zenn because of a typing error. Nothing under `root` is changed, and symbolic links are
 * not followed.
 *
 * @param root A clone of the repository of the articles. Without a directory `articles` it has no
 *   article: Git does not keep an empty one, so it is not there before the first article.
 * @throws {Error} When `root` or `<root>/articles` cannot be read.
 */
export async function readArticles(root: string): Promise<SourceArticles> {
  const result: SourceArticles = { articles: [], problems: [], notes: [] };
  if (!(await readdir(root)).includes("articles")) return result;
  const parent = join(root, "articles");
  const entries = await readdir(parent, { withFileTypes: true });
  for (const { name: slug } of entries
    .filter((entry) => entry.isDirectory())
    .sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const directory = join(parent, slug);
    const files = await readdir(directory, { withFileTypes: true });
    const index = files.find((file) => file.name === "index.md");
    if (index === undefined) continue;
    if (!index.isFile()) {
      // Whether it is published cannot be told without following it.
      const message = "index.md が普通のファイルではありません。";
      result.problems.push({ slug, message });
      continue;
    }
    const bytes = await readFile(join(directory, index.name));
    const text = normalizeArticleText(bytes.toString("utf8"));
    if (!isPublished(text)) {
      const published = getField(text, "published") ?? false;
      if (typeof published !== "boolean") {
        const message =
          "published は true か false と、引用符なしで書いてください。";
        result.problems.push({ slug, message });
      } else if (hasLostPublished(text)) {
        const message =
          "先頭の --- の書き方が崩れています。1 行目を --- だけにし、「名前: 値」の行を字下げせずに書いて、--- だけの行で閉じてください。";
        result.problems.push({ slug, message });
      } else if (readArticle(text) === null) {
        const message = "先頭の設定を読めないので、下書きとして扱いました。";
        result.notes.push({ slug, message });
      }
      continue;
    }
    if (!isUtf8(bytes)) {
      const message = "index.md の文字コードが UTF-8 ではありません。";
      result.problems.push({ slug, message });
      continue;
    }

    const kinds = new Map<string, ArticleFileKind>();
    for (const file of files) {
      if (!file.isDirectory()) {
        kinds.set(file.name, await fileKind(directory, file));
      }
    }
    const checked = checkArticle({
      slug,
      text,
      files: kinds,
      emptyDate: "reject",
    });
    result.problems.push(
      ...checked.problems.map(({ message }) => ({ slug, message })),
    );
    result.notes.push(
      ...checked.notes.map(({ message }) => ({ slug, message })),
    );
    if (checked.problems.length > 0) continue;
    const images = new Map<string, Uint8Array>();
    for (const name of listImageNames(text)) {
      images.set(name, await readFile(join(directory, name)));
    }
    result.articles.push({ slug, text, images });
  }
  return result;
}
