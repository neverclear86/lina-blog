/**
 * The slugs that this page makes: a day in Japan and 6 letters or digits, such as
 * `20261225-k3x9a2`. The day becomes that of the first publication when the article goes out, and
 * the letters stay, so they tell that two slugs are of the same article.
 */

import { isEmptyValue } from "../../../../src/lib/article/article-defaults";
import {
  getField,
  readArticle,
} from "../../../../src/lib/article/article-text";
import { isoJstDate } from "../../../../src/lib/jst-date";

const MADE_HERE =
  /^\d{4}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(-[a-z0-9]{6})$/;

/** The part of a slug after its day, or `null` for a slug that was given by hand. */
const endOf = (slug: string) => MADE_HERE.exec(slug)?.[1] ?? null;

/** The day in Japan as it is in a slug, such as `20261225`. */
export function slugDay(time: number): string {
  return isoJstDate(new Date(time)).replaceAll("-", "");
}

/**
 * Puts the day of the first publication into the slug of a draft. Only a slug that was made here
 * changes, and only as long as the article has never been out. `date` tells that, and so does
 * `published`, which stays as `false` after a withdrawal even when `date` was removed by hand.
 *
 * @param text The text of the draft.
 * @param day The day as {@link slugDay} gives it, or a word that stands for it.
 * @returns The new slug, or `slug` itself when it stays.
 */
export function slugOnDay(slug: string, text: string, day: string): string {
  const end = endOf(slug);
  const isNew =
    readArticle(text) !== null &&
    ["date", "published"].every((name) => isEmptyValue(getField(text, name)));
  return end !== null && isNew ? day + end : slug;
}

/** Whether two slugs are of one article, of which at most the day has changed. */
export function isSameArticle(a: string, b: string): boolean {
  return a === b || (endOf(a) !== null && endOf(a) === endOf(b));
}

/**
 * Finds the slug that an article has now.
 *
 * @param slugs The slugs that there are.
 * @returns `slug` itself when it is there, or else the only one of the same article. `null` when
 *   there is none, or when it cannot be told which one it is.
 */
export function findSlug(slug: string, slugs: Iterable<string>): string | null {
  const found = [...slugs].filter((it) => isSameArticle(it, slug));
  if (found.includes(slug)) return slug;
  return found.length === 1 ? (found[0] ?? null) : null;
}
