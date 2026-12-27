import {
  type ArticleFinding,
  type ArticleNoteCode,
  type ArticleProblemCode,
  checkArticle,
} from "../../../../src/lib/article/article-check";
import { isEmptyValue } from "../../../../src/lib/article/article-defaults";
import { listLinkedSlugs } from "../../../../src/lib/article/article-syntax";
import {
  getField,
  isPublished,
  normalizeArticleText,
  setField,
  setPublished,
} from "../../../../src/lib/article/article-text";
import type { Desk, Shift } from "./desk";
import type { Write } from "./plan";
import type { Clock, GitHub, ReleaseKind, Screen, SentArticle } from "./ports";
import { type Problem, problemOf, stored } from "./problem";
import { canRename, type Repository } from "./repository";
import { isOut, normalize, splitRenamed } from "./settle";
import { isSameArticle, slugDay, slugOnDay } from "./slug";
import type { Sync, SyncResult } from "./sync";

/** What the author sees before confirming. */
export type ReleaseView = {
  slug: string;
  /**
   * The slug under which it goes out when the button is confirmed now. It differs from `slug` when
   * the article goes out for the first time, on another day than the one in its slug.
   */
  publicSlug: string;
  kind: ReleaseKind;
  /** The text that is out now, or `null` when the article is not out. */
  before: string | null;
  /** The text that goes out. `date` is still missing when the article goes out for the first time. */
  after: string;
  /** Why it cannot go out. Empty for a withdrawal. */
  problems: ArticleFinding<ArticleProblemCode>[];
  notes: ArticleFinding<ArticleNoteCode>[];
  /** Articles of this site that it links to and that are not out. */
  unpublishedLinks: string[];
};

/** Why nothing went out. */
export type ReleaseStop =
  /** No article is open. */
  | { reason: "no_article" }
  /** Another article was opened while the sync was running. */
  | { reason: "closed" }
  /** The sync before it did not end with `done`. */
  | { reason: "not_synced"; sync: SyncResult }
  /** The two versions clashed. The open article is the copy now. */
  | { reason: "copied" }
  /** The article was deleted on GitHub. */
  | { reason: "deleted" }
  /** A conversion kept the article from being merged. It may have ended since. */
  | { reason: "composing" }
  /** The file on GitHub is not UTF-8, or not a regular file. It has to be mended there. */
  | { reason: "unreadable" }
  /** It was published or withdrawn elsewhere, and the button now means something else. */
  | { reason: "turned"; published: boolean }
  | { reason: "problems"; view: ReleaseView }
  /** GitHub no longer has these images, and the device does not have them either. */
  | { reason: "image_missing"; names: string[] }
  /** Something else got into `main` after the check. The author looks at it and presses again. */
  | { reason: "moved" }
  | { reason: "failed"; problem: Problem };

/**
 * What became of a confirmed button.
 *
 * - `done`: `main` contains the commit, and the workflow starts. `renamedTo` is the new slug of the
 *   article when it got one.
 * - `unchanged`: GitHub has this text already.
 * - `checking`: no answer arrived. The next sync sends the same commit again and tells the outcome
 *   in {@link SyncResult}. Until then the article can be written but not deleted or published.
 * - `stopped`: nothing went out.
 */
export type ReleaseResult =
  | { kind: "done"; renamedTo?: string }
  | { kind: "unchanged" | "checking" }
  | { kind: "stopped"; stop: ReleaseStop };

/** An article that has been synced and checked, and waits for the author to confirm. */
export type Release = {
  view: ReleaseView;
  /**
   * Checks the text on the screen again, after the author has switched Zenn on or off in the
   * dialog. Nothing is read from GitHub.
   */
  recheck(): ReleaseView;
  /** Puts out the text of the last {@link ReleaseView}. Called once. */
  commit(): Promise<ReleaseResult>;
};

/**
 * The article as it was when the button was pressed. Whatever a sync makes of it from then on, also
 * one that was running already, must stop the button and not change what it means: the open article
 * can become a copy, and one that was withdrawn elsewhere would go out again.
 */
export type Pressed = { slug: string; wasOut: boolean };

export type Publisher = {
  /** Syncs and checks the article for which a button was pressed. */
  prepare(
    kind: ReleaseKind,
    pressed: Pressed,
  ): Promise<{ ok: true; release: Release } | { ok: false; stop: ReleaseStop }>;
  /** Makes a commit that changes nothing, which starts the workflow again. */
  rerun(): Promise<ReleaseResult>;
};

/** How often {@link Publisher.rerun} starts anew. Its commit is right on top of any `main`. */
const RERUN_ATTEMPTS = 3;

export function createPublisher(options: {
  github: GitHub;
  screen: Screen;
  clock: Clock;
  desk: Desk;
  repository: Repository;
  sync: Sync;
}): Publisher {
  const { github, screen, clock, desk, repository, sync } = options;

  const stopped = (stop: ReleaseStop): ReleaseResult => ({
    kind: "stopped",
    stop,
  });

  /**
   * Moves `main` to the recorded commit of a button. It is not made again when `main` has moved:
   * on top of the new `main` it could bring back an article that was just withdrawn.
   */
  async function deliver(
    shift: Shift,
    commit: string,
    articles: readonly SentArticle[],
  ): Promise<ReleaseResult> {
    const moved = await github.moveMain(commit);
    if (moved.ok) {
      // It is out, also when the device cannot write it down. The next sync does that then.
      await shift.settle(commit, articles);
      return { kind: "done" };
    }
    const { failure } = moved;
    if (failure.kind === "unreachable" || failure.kind === "other") {
      return { kind: "checking" };
    }
    try {
      let stop: ReleaseStop = {
        reason: "failed",
        problem: { from: "github", failure },
      };
      if (failure.kind === "refused") {
        const refusal = await sync.judgeRefusal(commit);
        if (refusal === "contained") {
          await shift.settle(commit, articles);
          return { kind: "done" };
        }
        if (refusal === "apart") stop = { reason: "moved" };
      }
      await sync.forget(shift, commit);
      return stopped(stop);
    } catch (error) {
      // The record is still there, so the next sync finds out.
      problemOf(error);
      return { kind: "checking" };
    }
  }

  async function prepare(
    kind: ReleaseKind,
    { slug, wasOut }: Pressed,
  ): Promise<
    { ok: true; release: Release } | { ok: false; stop: ReleaseStop }
  > {
    const stop = (it: ReleaseStop) => ({ ok: false, stop: it }) as const;
    const shift = desk.begin();
    const synced = await sync.sync();
    if (synced.kind !== "done") {
      return stop({ reason: "not_synced", sync: synced });
    }
    const { base, held, copyOf, at, open } = stored(
      await shift.update([slug], ({ articles, at }) => {
        const {
          base = null,
          held = null,
          copyOf = null,
        } = articles.get(slug) ?? {};
        return { base, held, copyOf, at, open: screen.read() };
      }),
    );
    if (open?.slug !== slug) {
      const now = open && desk.view().articles.get(open.slug);
      if (now?.copyOf && isSameArticle(now.copyOf, slug)) {
        return stop({ reason: "copied" });
      }
      if (now && isSameArticle(now.slug, slug)) {
        return stop({ reason: "turned", published: isOut(now) });
      }
      return stop({ reason: open === null ? "deleted" : "closed" });
    }
    if (held !== null || at === null) return stop({ reason: "composing" });
    const remote = await repository.read(shift.owner, at);
    if (remote.unreadable.has(slug)) return stop({ reason: "unreadable" });
    // The text on the screen is older than `main`. On top of it, it would undo what others wrote.
    // `held` alone does not tell: when the conversion ends after the sync has left the article out,
    // only what was held back is merged, which came from an earlier commit.
    if (normalize(remote.texts.get(slug) ?? null) !== base) {
      return stop({ reason: "composing" });
    }
    const published = base !== null && isPublished(base);
    if (published !== wasOut) return stop({ reason: "turned", published });
    /** The text of the author, and what is made of it. */
    let shown = normalizeArticleText(open.text);
    const write = (text: string): Write => ({ slug, text, copyOf });
    const files = await repository.filesFor(shift.owner, remote, write(shown));

    /** The slug under which `shown` goes out at a time. */
    const slugAt = (time: number): string => {
      if (kind !== "publish" || published) return slug;
      const next = slugOnDay(slug, shown, slugDay(time));
      const isFree =
        canRename(remote, slug, next) && !desk.view().articles.has(next);
      return isFree ? next : slug;
    };

    const look = (): ReleaseView => {
      const after = setPublished(shown, kind === "publish");
      const checked =
        kind === "publish"
          ? checkArticle({ slug, text: after, files, emptyDate: "assume" })
          : { problems: [], notes: [] };
      const links = kind === "publish" ? listLinkedSlugs(after) : [];
      return {
        slug,
        publicSlug: slugAt(clock.now()),
        kind,
        before: published ? base : null,
        after,
        ...checked,
        unpublishedLinks: links.filter((link) => {
          const text = remote.texts.get(link);
          return link !== slug && !(text !== undefined && isPublished(text));
        }),
      };
    };

    let view = look();
    if (view.problems.length > 0) return stop({ reason: "problems", view });

    const commit = async (): Promise<ReleaseResult> => {
      if (view.problems.length > 0)
        return stopped({ reason: "problems", view });
      const time = Math.floor(clock.now() / 1000) * 1000;
      const out = slugAt(time);
      const isRenamed = out !== slug;
      let text = view.after;
      if (kind === "publish" && isEmptyValue(getField(text, "date"))) {
        text = setField(text, "date", new Date(time));
      }
      const article = {
        slug: out,
        read: shown,
        sent: text,
        base: text,
        copy: null,
      };
      const articles = isRenamed ? splitRenamed(slug, article) : [article];
      try {
        if (remote.texts.get(slug) === text) {
          stored(await shift.settle(remote.commit, articles));
          return { kind: "unchanged" };
        }
        const made = await repository.commit(
          shift.owner,
          remote,
          [
            {
              ...write(text),
              slug: out,
              ...(isRenamed && { renamedFrom: slug }),
            },
          ],
          (it) => `${it}\n`,
        );
        if (kind === "publish" && made.missing.length > 0) {
          return stopped({ reason: "image_missing", names: made.missing });
        }
        stored(
          await shift.update([], (state) => {
            state.sending = {
              commit: made.commit,
              articles,
              release: { slug, kind },
            };
          }),
        );
        const result = await deliver(shift, made.commit, articles);
        return result.kind === "done" && isRenamed
          ? { ...result, renamedTo: out }
          : result;
      } catch (error) {
        return stopped({ reason: "failed", problem: problemOf(error) });
      }
    };

    const release: Release = {
      get view() {
        return view;
      },
      recheck() {
        const now = screen.read();
        if (now?.slug === slug) shown = normalizeArticleText(now.text);
        view = look();
        return view;
      },
      commit,
    };
    return { ok: true, release };
  }

  async function rerun(): Promise<ReleaseResult> {
    const shift = desk.begin();
    try {
      for (let attempt = 0; attempt < RERUN_ATTEMPTS; attempt++) {
        // It also settles a button whose answer is still open. The new commit would undo it.
        const synced = await sync.sync();
        if (synced.kind !== "done") {
          return stopped({ reason: "not_synced", sync: synced });
        }
        const at = stored(await shift.update([], (state) => state.at));
        if (at === null) break;
        const remote = await repository.read(shift.owner, at);
        const commit = await repository.commitNothing(remote, "rerun\n");
        const moved = await github.moveMain(commit);
        if (moved.ok) {
          await shift.settle(commit, []);
          return { kind: "done" };
        }
        if (moved.failure.kind !== "refused") {
          const problem = { from: "github", failure: moved.failure } as const;
          return stopped({ reason: "failed", problem });
        }
      }
      return stopped({ reason: "moved" });
    } catch (error) {
      return stopped({ reason: "failed", problem: problemOf(error) });
    }
  }

  return {
    async prepare(kind, pressed) {
      try {
        return await prepare(kind, pressed);
      } catch (error) {
        const problem = problemOf(error);
        return { ok: false, stop: { reason: "failed", problem } };
      }
    },
    rerun,
  };
}
