/**
 * Bringing the articles of the device forward after their new versions are on GitHub: the text on
 * the screen, the text in the storage and the base change together, in one transaction.
 */

import {
  makeCopy,
  mergeArticle,
} from "../../../../src/lib/article/article-merge";
import {
  isPublished,
  joinArticle,
  normalizeArticleText,
  readArticle,
} from "../../../../src/lib/article/article-text";
import type {
  Clock,
  DeviceState,
  Forward,
  Screen,
  SentArticle,
  StoredArticle,
} from "./ports";

type Slugs = Pick<Clock, "newSlug">;

/** {@link normalizeArticleText} for a text that can be missing. */
export function normalize(text: string | null): string | null {
  return text === null ? null : normalizeArticleText(text);
}

/** Makes a slug that `taken` does not have. */
export function freshSlug(
  clock: Slugs,
  taken: (slug: string) => boolean,
): string {
  for (;;) {
    const slug = clock.newSlug();
    if (!taken(slug)) return slug;
  }
}

/**
 * What the main field of the screen holds. When the frontmatter is broken, that is the whole text,
 * because there are no fields to show it in.
 */
export function mainText(text: string | null): string | null {
  return text === null ? null : (readArticle(text)?.body ?? text);
}

/** The text of an article as it is now: on the screen when it is open there. */
export function currentText(
  state: DeviceState,
  screen: Screen,
  slug: string,
): string | null {
  const open = screen.read();
  return open?.slug === slug
    ? open.text
    : (state.articles.get(slug)?.text ?? null);
}

/** Lets the text of the device live on as a copy, and gives the article the version of GitHub. */
function keepAsCopy(
  state: DeviceState,
  screen: Screen,
  from: string,
  copy: { slug: string; base: string | null },
  theirs: string | null,
): void {
  const mine = currentText(state, screen, from);
  const text = mine === null ? null : makeCopy(mine);
  state.articles.set(copy.slug, {
    slug: copy.slug,
    text,
    base: copy.base,
    held: null,
    copyOf: from,
  });
  if (theirs === null) {
    state.articles.delete(from);
  } else {
    const copyOf = state.articles.get(from)?.copyOf ?? null;
    const article = { slug: from, text: theirs, base: theirs, held: null };
    state.articles.set(from, { ...article, copyOf });
  }
  // The author goes on in the copy: what is typed next belongs to the text on the screen.
  if (text !== null && screen.read()?.slug === from) {
    screen.show({ slug: copy.slug, text }, "copied");
  }
}

/**
 * Writes down that an article gets another slug: as one that goes and one that comes. `settle` puts
 * the two together again.
 *
 * @param from The slug before.
 * @param article What is to become of the article, under its new slug.
 */
export function splitRenamed(
  from: string,
  { slug, read, sent, base, copy }: SentArticle,
): SentArticle[] {
  return [
    // The copy is here, because the text that it keeps is.
    { slug: from, read, sent: null, base: null, copy, renamedTo: slug },
    { slug, read: null, sent, base, copy: null },
  ];
}

/**
 * Gives an article of the device its new slug, with its text and base as they are.
 *
 * @returns Whether it was done. It is not when the article is gone or the slug is taken.
 */
function rename(
  state: DeviceState,
  screen: Screen,
  from: string,
  to: string,
): boolean {
  const article = state.articles.get(from);
  if (article === undefined || state.articles.has(to)) return false;
  state.articles.delete(from);
  state.articles.set(to, { ...article, slug: to });
  for (const copy of [...state.articles.values()]) {
    if (copy.copyOf !== from) continue;
    state.articles.set(copy.slug, { ...copy, copyOf: to });
  }
  const open = screen.read();
  if (open?.slug === from) {
    screen.show({ slug: to, text: open.text }, "renamed");
  }
  return true;
}

/** Brings one article forward by what the sync made of the text that it had read. */
function forward(
  state: DeviceState,
  screen: Screen,
  clock: Slugs,
  slug: string,
  step: Forward,
): void {
  const { read, sent, base } = step;
  const raw = currentText(state, screen, slug);
  const now = normalize(raw);
  // Without a change since then, `sent` is right as it is, also where a merge would clash.
  const merged =
    now === read
      ? ({ ok: true, text: sent } as const)
      : mergeArticle(read, now, sent);
  if (!merged.ok) {
    const copy = freshSlug(clock, (taken) => state.articles.has(taken));
    keepAsCopy(state, screen, slug, { slug: copy, base: null }, base);
    return;
  }

  const { text } = merged;
  const stored = state.articles.get(slug);
  const copyOf = stored?.copyOf ?? null;
  const isOpen = screen.read()?.slug === slug;
  if (
    isOpen &&
    raw !== null &&
    screen.isComposing() &&
    mainText(text) !== mainText(now)
  ) {
    // The base stays behind with the text. Merged anew from the old base, the text that was sent
    // from here and what was typed after it would clash.
    const held = { read, sent, base };
    const old = stored?.base ?? null;
    state.articles.set(slug, { slug, text: raw, base: old, held, copyOf });
    return;
  }
  const put = (next: string | null) =>
    state.articles.set(slug, { slug, text: next, base, held: null, copyOf });

  if (text === null) {
    if (base === null) state.articles.delete(slug);
    else put(null);
    if (isOpen) screen.show(null, "deleted");
    return;
  }
  if (!isOpen || raw === null) {
    put(text);
    return;
  }
  if (text === now) {
    // Only line breaks differ. The screen is left alone.
    put(raw);
    return;
  }
  const next = readArticle(text);
  const shown = readArticle(raw);
  if (next !== null && shown !== null && next.body === mainText(now)) {
    const fields = joinArticle({ ...next, body: shown.body });
    screen.replace(fields, "fields");
    put(fields);
  } else {
    screen.replace(text, "all");
    put(text);
  }
}

/**
 * Brings forward the articles that were waiting for the end of a conversion, but not the one that
 * is still being converted. The browser does not tell the end of a conversion when the page dies,
 * so this is also done when a screen is opened and at the start of a sync.
 */
export function resumeHeld(
  state: DeviceState,
  screen: Screen,
  clock: Slugs,
): void {
  for (const article of [...state.articles.values()]) {
    const { slug, held } = article;
    if (held === null) continue;
    if (screen.isComposing() && screen.read()?.slug === slug) continue;
    state.articles.set(slug, { ...article, held: null });
    forward(state, screen, clock, slug, held);
  }
}

/**
 * Brings the articles forward to what is on GitHub now. What was typed while the sync was running is
 * merged into it, and becomes a copy when that is not possible.
 */
export function settle(
  state: DeviceState,
  screen: Screen,
  clock: Slugs,
  articles: readonly SentArticle[],
): void {
  resumeHeld(state, screen, clock);
  /** What was written down under the old slugs, by the new ones. */
  const renamed = new Map<string, SentArticle>();
  for (const old of articles) {
    const { slug, renamedTo } = old;
    if (renamedTo === undefined) continue;
    if (rename(state, screen, slug, renamedTo)) renamed.set(renamedTo, old);
  }
  for (const { slug, renamedTo, sent, base, ...own } of articles) {
    if (renamedTo !== undefined && renamed.has(renamedTo)) continue;
    const { read, copy } = renamed.get(slug) ?? own;
    const step = { read, sent, base };
    if (copy !== null) {
      const { slug: copySlug, text } = copy;
      const target = { slug: copySlug, base: text };
      keepAsCopy(state, screen, slug, target, step.base);
    } else if (state.articles.get(slug)?.held == null) {
      forward(state, screen, clock, slug, step);
    }
  }
}

/** Whether GitHub has an article published, as far as the device knows. */
export function isOut({ base, held }: StoredArticle): boolean {
  return isPublished((held === null ? base : held.base) ?? "");
}

/** Whether an article has something that GitHub does not. */
export function isUnsent({ text, base, held }: StoredArticle): boolean {
  return normalize(text) !== (held === null ? base : held.read);
}
