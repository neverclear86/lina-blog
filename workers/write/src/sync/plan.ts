import {
  makeCopy,
  mergeArticle,
} from "../../../../src/lib/article/article-merge";
import { isPublished } from "../../../../src/lib/article/article-text";
import type { Clock, SentArticle, StoredArticle } from "./ports";
import { freshSlug, normalize, splitRenamed } from "./settle";
import { findSlug } from "./slug";

/** One commit to make: the new text of an article, or `null` to delete it. */
export type Write = {
  slug: string;
  text: string | null;
  /** The article whose images the text may use too, when it is a copy. */
  copyOf: string | null;
  /** The slug that the article has in `main` until now, when this commit gives it another one. */
  renamedFrom?: string;
};

/** What a sync does: the commits, and what they mean for the articles of the device. */
export type SyncPlan = { writes: Write[]; articles: SentArticle[] };

/**
 * Finds the articles that got another slug on GitHub when they were published: the one of the device
 * is gone, and one of the same article is there that the device does not have. When it has both, or
 * when there are several, that cannot be told, and the article counts as deleted.
 *
 * @returns The slugs of the device by those on GitHub.
 */
function findRenamed(
  mine: ReadonlyMap<string, StoredArticle>,
  there: ReadonlySet<string>,
): Map<string, string> {
  const renamed = new Map<string, string>();
  const added = [...there].filter((slug) => !mine.has(slug));
  for (const [slug, { base, held }] of mine) {
    // GitHub never had an article without a base.
    if (there.has(slug) || (base ?? held?.base ?? null) === null) continue;
    const next = findSlug(slug, added);
    if (next !== null) renamed.set(next, slug);
  }
  return renamed;
}

/**
 * Merges each article of the device with the one on GitHub.
 *
 * An article that is published is never written, neither when GitHub has it published nor when the
 * merged text says so. Looking only at the merged text would withdraw an article at the moment when
 * its `published` line is incomplete, while its broken frontmatter is edited as text.
 *
 * @param mine The articles of the device with their current texts.
 * @param theirs The texts of the articles in `main`, as they are.
 * @param unreadable The slugs whose file is not UTF-8. They are left alone on both sides.
 */
export function planSync(
  mine: ReadonlyMap<string, StoredArticle>,
  theirs: ReadonlyMap<string, string>,
  unreadable: ReadonlySet<string>,
  clock: Pick<Clock, "newSlug">,
): SyncPlan {
  const plan: SyncPlan = { writes: [], articles: [] };
  const copies = new Set<string>();
  const renamed = findRenamed(mine, new Set([...theirs.keys(), ...unreadable]));
  const old = new Set(renamed.values());
  for (const slug of new Set([...theirs.keys(), ...mine.keys()])) {
    // It is merged under its new slug.
    if (old.has(slug)) continue;
    const from = renamed.get(slug) ?? slug;
    const isRenamed = from !== slug;
    const add = (it: SentArticle) =>
      plan.articles.push(...(isRenamed ? splitRenamed(from, it) : [it]));
    const article = mine.get(from);
    if (unreadable.has(slug)) continue;
    // It waits for the end of a conversion. It must not even be a part of what is recorded: merged
    // again from its old base, it would clash with what was sent from here.
    if (article !== undefined && article.held !== null) continue;

    const read = normalize(article?.text ?? null);
    const known = article?.base ?? null;
    const raw = theirs.get(slug) ?? null;
    const base = normalize(raw);
    const merged = mergeArticle(known, read, base);
    const isOut = base !== null && isPublished(base);

    if (!merged.ok) {
      const copy = {
        slug: freshSlug(
          clock,
          (taken) => mine.has(taken) || theirs.has(taken) || copies.has(taken),
        ),
        // Only two texts can clash.
        text: makeCopy(read ?? ""),
      };
      copies.add(copy.slug);
      add({ slug, read, sent: base, base, copy });
      if (!isOut && base !== raw) {
        plan.writes.push({ slug, text: base, copyOf: null });
      }
      plan.writes.push({ slug: copy.slug, text: copy.text, copyOf: slug });
      continue;
    }

    let { text } = merged;
    if (isOut || (text !== null && isPublished(text))) {
      // Only the button puts out an article that GitHub does not have.
      if (base === null) continue;
      // Only a withdrawn article can be deleted.
      text ??= base;
      if (text !== read || base !== known || isRenamed) {
        add({ slug, read, sent: text, base, copy: null });
      }
      continue;
    }
    if (text !== raw) {
      const copyOf = article?.copyOf ?? null;
      plan.writes.push({ slug, text, copyOf });
    }
    // An article that was deleted on both sides leaves the device too.
    if (text !== read || text !== known || text === null || isRenamed) {
      add({ slug, read, sent: text, base: text, copy: null });
    }
  }
  return plan;
}
