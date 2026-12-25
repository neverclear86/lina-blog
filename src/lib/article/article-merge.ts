import { diff3Merge } from "node-diff3";
import {
  type Article,
  type ArticleField,
  getField,
  joinArticle,
  normalizeArticleText,
  readArticle,
  removeField,
  removePublished,
  setField,
} from "./article-text";

/**
 * Result of {@link mergeArticle}: the merged text (`null` when the article is deleted), or
 * `ok: false` when both sides changed the same place and the caller has to make a copy.
 */
export type MergeResult = { ok: true; text: string | null } | { ok: false };

/** The fields that take the version of GitHub when both sides changed them. */
const THEIRS_WINS = new Set(["date", "published"]);

const COPY_MARK = "（控え）";

/** Merges three texts line by line, or gives `null` when they clash. */
function mergeLines(base: string, mine: string, theirs: string): string | null {
  const merged: string[] = [];
  const regions = diff3Merge(
    mine.split("\n"),
    base.split("\n"),
    theirs.split("\n"),
    { excludeFalseConflicts: true },
  );
  for (const region of regions) {
    if (region.ok === undefined) return null;
    merged.push(...region.ok);
  }
  return merged.join("\n");
}

/** Merges three versions of one value that is taken whole. */
function mergeWhole<T>(
  base: T,
  mine: T,
  theirs: T,
): { ok: true; value: T } | { ok: false } {
  if (mine === theirs || mine === base) return { ok: true, value: theirs };
  if (theirs === base) return { ok: true, value: mine };
  return { ok: false };
}

/** The text of a field that the versions are compared by. */
function fieldText(field: ArticleField | undefined): string | undefined {
  return field && field.comments + field.lines;
}

/**
 * Merges the frontmatters field by field, in the order of `theirs` with the fields that only
 * `mine` has below them, or gives `null` when they clash.
 */
function mergeFields(
  base: Article,
  mine: Article,
  theirs: Article,
): Pick<Article, "fields" | "tail"> | null {
  const find = (article: Article, name: string) =>
    article.fields.find((field) => field.name === name);
  const names = new Set(
    [...theirs.fields, ...mine.fields].map((field) => field.name),
  );
  const fields: ArticleField[] = [];
  for (const name of names) {
    const [b, m, t] = [base, mine, theirs].map((side) => find(side, name));
    const merged = mergeWhole(fieldText(b), fieldText(m), fieldText(t));
    if (!merged.ok && !THEIRS_WINS.has(name)) return null;
    const useTheirs = !merged.ok || merged.value === fieldText(t);
    const field = useTheirs ? t : m;
    if (field !== undefined) {
      fields.push({ ...field, gap: (t ?? field).gap });
    }
  }
  // Blank lines alone are not a change.
  const [b, m, t] = [base, mine, theirs].map((side) => side.tail.trim());
  const tail = mergeWhole(b, m, t);
  if (!tail.ok) return null;
  return { fields, tail: tail.value === t ? theirs.tail : mine.tail };
}

/**
 * Merges the versions of one article: the text that this device last saw on GitHub (`base`), the
 * text on this device (`mine`) and the text now on GitHub (`theirs`). `null` means that there is
 * no article. The texts are normalized before they are compared, and so is the result.
 *
 * - When only one side changed or deleted the article, that side is the result.
 * - When both changed it, the frontmatters are merged field by field and the bodies line by line.
 *   `date` and `published` are those of `theirs` when both changed them. When a frontmatter is
 *   broken, the whole texts are merged line by line.
 * - When one side deleted what the other changed, the changed text stays. If it was deleted on
 *   GitHub, `published` is removed, so that it comes back as a draft.
 * - Two different articles without a base clash.
 */
export function mergeArticle(
  base: string | null,
  mine: string | null,
  theirs: string | null,
): MergeResult {
  const [b, m, t] = [base, mine, theirs].map((text) =>
    text === null ? null : normalizeArticleText(text),
  );
  const whole = mergeWhole(b, m, t);
  if (whole.ok) return { ok: true, text: whole.value };
  if (m === null) return { ok: true, text: t };
  if (t === null) return { ok: true, text: removePublished(m) };
  if (b === null) return { ok: false };

  const [baseArticle, mineArticle, theirArticle] = [b, m, t].map(readArticle);
  if (baseArticle === null || mineArticle === null || theirArticle === null) {
    const text = mergeLines(b, m, t);
    return text === null
      ? { ok: false }
      : { ok: true, text: normalizeArticleText(text) };
  }
  const head = mergeFields(baseArticle, mineArticle, theirArticle);
  const body = mergeLines(
    baseArticle.body,
    mineArticle.body,
    theirArticle.body,
  );
  if (head === null || body === null) return { ok: false };
  const text = joinArticle({ ...theirArticle, ...head, body });
  // An alias can lose its anchor when the two come from different sides.
  if (readArticle(text) === null) return { ok: false };
  return { ok: true, text: normalizeArticleText(text) };
}

/**
 * Makes the copy that keeps this device's version of an article that clashed: （控え） is added to
 * the title, once however often a copy is copied, and `date` and `published` are removed. In a
 * broken article, only the `published:` lines are removed.
 */
export function makeCopy(text: string): string {
  const article = readArticle(text);
  if (article === null) return removePublished(text);
  const draft = removePublished(removeField(text, "date"));
  const value = getField(draft, "title") ?? "";
  // YAML reads a title such as 2026 as a number, so the title is taken as it is written.
  const title =
    typeof value === "string"
      ? value
      : (article.fields
          .find((field) => field.name === "title")
          ?.lines.replace(/^title:\s*|\s+#.*|\s+$/g, "") ?? "");
  return title.endsWith(COPY_MARK)
    ? draft
    : setField(draft, "title", title + COPY_MARK);
}
