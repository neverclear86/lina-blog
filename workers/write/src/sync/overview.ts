import { isEmptyValue } from "../../../../src/lib/article/article-defaults";
import {
  getField,
  isPublished,
} from "../../../../src/lib/article/article-text";
import type { DeskView } from "./desk";
import type { ReleaseKind, StoredArticle } from "./ports";
import { isUnsent } from "./settle";

/** An article in the list. */
export type ListedArticle = {
  slug: string;
  /** The title as it is written, or `null` when there is none or the frontmatter is broken. */
  title: string | null;
  /** The text as the storage has it. */
  text: string;
  /**
   * Whether it is out. It is GitHub that decides, and not the text here: while broken frontmatter
   * is edited as text, its `published` line comes and goes.
   *
   * - `draft`: not out. The buttons are "publish" and "delete".
   * - `published`: out, as it is here.
   * - `edited`: out, with changes here that wait for the button "update".
   */
  state: "draft" | "published" | "edited";
  /** Whether it has something that GitHub does not. Always so for `edited`. */
  unsent: boolean;
  /** The button whose outcome is not known yet. The article cannot be deleted or published. */
  checking: ReleaseKind | null;
  /** The article that it is a copy of, when the copy was made on this device. */
  copyOf: string | null;
};

const listed = new WeakMap<StoredArticle, ListedArticle>();

function listArticle(article: StoredArticle, text: string): ListedArticle {
  // Reading the YAML of every article for each change of the list would be slow. A record is
  // replaced when it changes, so what was made from it stays right.
  const known = listed.get(article);
  if (known !== undefined) return known;
  const { slug, base, held, copyOf } = article;
  const title = getField(text, "title");
  const unsent = isUnsent(article);
  const isOut = isPublished((held === null ? base : held.base) ?? "");
  const made: ListedArticle = {
    slug,
    title: isEmptyValue(title) ? null : String(title),
    text,
    state: isOut ? (unsent ? "edited" : "published") : "draft",
    unsent,
    checking: null,
    copyOf,
  };
  listed.set(article, made);
  return made;
}

/** The list of the articles of the device, in the order of their slugs, the newest first. */
export function listArticles({ articles, sending }: DeskView): ListedArticle[] {
  const release = sending?.release ?? null;
  const list: ListedArticle[] = [];
  for (const article of articles.values()) {
    if (article.text === null) continue;
    const item = listArticle(article, article.text);
    const isChecking = release?.slug === article.slug;
    list.push(isChecking ? { ...item, checking: release.kind } : item);
  }
  return list.sort((a, b) => (a.slug < b.slug ? 1 : -1));
}

/** How many articles have something that GitHub does not, those deleted here included. */
export function countUnsent({ articles }: DeskView): number {
  return [...articles.values()].filter(isUnsent).length;
}
