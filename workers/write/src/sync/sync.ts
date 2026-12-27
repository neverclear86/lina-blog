import {
  readArticle,
  removePublished,
} from "../../../../src/lib/article/article-text";
import type { Desk, Shift } from "./desk";
import { planSync } from "./plan";
import type {
  Clock,
  DeviceState,
  GitHub,
  ReleaseKind,
  Screen,
  Sending,
  Store,
} from "./ports";
import {
  answered,
  Interrupted,
  type Problem,
  problemOf,
  stored,
} from "./problem";
import type { Repository } from "./repository";
import { resumeHeld } from "./settle";

/** How often a sync starts anew because `main` has moved, before it is left to the next one. */
const ATTEMPTS = 5;

/** What became of a button whose answer had not arrived. */
export type LateRelease = {
  /** The slug that the article has now. */
  slug: string;
  kind: ReleaseKind;
  /** Whether it took effect. */
  out: boolean;
};

/**
 * How a sync ended.
 *
 * - `done`: the device and GitHub are in line, except for the changes of published articles.
 * - `later`: `main` moved again and again. The next sync goes on.
 * - `recreated`: the commit of the last sync is not in the repository. Nothing was merged, because
 *   every article would look deleted. The author decides (`startOver`).
 * - `failed`: see `problem`. Everything is still on the device.
 *
 * `released` is set when the sync found out what became of a button, whatever happened after it.
 */
export type SyncResult = { released: LateRelease | null } & (
  | { kind: "done" | "later" | "recreated" }
  | { kind: "failed"; problem: Problem }
);

/** What the author wants when the repository has been made anew. */
export type StartOver = "send_mine" | "follow_github";

/** What became of a commit that GitHub refused to move `main` to. */
export type Refusal = "contained" | "apart" | "unclear";

export type Sync = {
  sync(): Promise<SyncResult>;
  /**
   * Goes on after `recreated`. `send_mine` sends every article of the device as a draft, also those
   * that were published. `follow_github` takes the articles of GitHub, but keeps an article with
   * changes that were never sent.
   *
   * @returns `null` when a conversion is going on, which has to end first.
   */
  startOver(choice: StartOver): Promise<SyncResult | null>;
  /** Looks at `main` after it could not be moved to `commit`. @throws {Interrupted} */
  judgeRefusal(commit: string): Promise<Refusal>;
  /** Drops the record of a commit that did not get into `main`. @throws {Interrupted} */
  forget(shift: Shift, commit: string): Promise<void>;
};

/**
 * How `main` stands to a commit.
 *
 * - `contains`: it is that commit, or follows it.
 * - `older`: it comes before that commit, so the answer of GitHub was an old one.
 * - `apart`: the two have branched.
 * - `gone`: the commit is not in the repository, or its whole history is another one.
 * - `unclear`: GitHub does not know the `main` that it has just given.
 */
type Relation = "contains" | "older" | "apart" | "gone" | "unclear";

export function createSync(options: {
  github: GitHub;
  store: Store;
  screen: Screen;
  clock: Clock;
  desk: Desk;
  repository: Repository;
}): Sync {
  const { github, store, screen, clock, desk, repository } = options;

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      clock.after(ms, resolve);
    });

  /**
   * Writes the text on the screen and reads the device. The sync only works with what the storage
   * has: a text that was sent but never written would, after the page has died, look as if it had
   * been deleted here.
   */
  const readDevice = async (shift: Shift): Promise<DeviceState> =>
    stored(
      await shift.update("all", (state) => {
        resumeHeld(state, screen, clock);
        return { ...state, articles: new Map(state.articles) };
      }),
    );

  async function relate(commit: string, main: string): Promise<Relation> {
    if (commit === main) return "contains";
    const compared = await github.compare(commit, main);
    if (compared.ok) {
      const { value } = compared;
      if (value === "same" || value === "ahead") return "contains";
      return value === "behind" ? "older" : "apart";
    }
    if (compared.failure.kind !== "missing") answered(compared);
    // One of the two is not there, or they have nothing in common.
    for (const [sha, relation] of [
      [commit, "gone"],
      [main, "unclear"],
    ] as const) {
      const read = await github.readCommit(sha);
      if (read.ok) continue;
      if (read.failure.kind === "missing") return relation;
      answered(read);
    }
    return "gone";
  }

  async function judgeRefusal(commit: string): Promise<Refusal> {
    const relation = await relate(commit, answered(await github.readMain()));
    if (relation === "contains") return "contained";
    // An answer that is older than the commit tells nothing.
    return relation === "older" || relation === "unclear" ? "unclear" : "apart";
  }

  async function forget(shift: Shift, commit: string): Promise<void> {
    stored(
      await shift.update([], (state) => {
        if (state.sending?.commit === commit) state.sending = null;
      }),
    );
  }

  /** Moves `main` to a recorded commit. @returns Whether `main` contains it now. */
  async function deliver(
    shift: Shift,
    { commit, articles }: Sending,
  ): Promise<boolean> {
    const moved = await github.moveMain(commit);
    if (!moved.ok) {
      const { kind } = moved.failure;
      if (kind !== "refused" && kind !== "missing") answered(moved);
      const refusal = await judgeRefusal(commit);
      if (refusal === "unclear") answered(moved);
      if (refusal === "apart") {
        await forget(shift, commit);
        return false;
      }
    }
    stored(await shift.settle(commit, articles));
    return true;
  }

  /** The commit to merge with, or `null` when the repository does not know the last one. */
  async function findHead(at: string | null): Promise<string | null> {
    const main = answered(await github.readMain());
    if (at === null) return main;
    const relation = await relate(at, main);
    if (relation === "gone") return null;
    if (relation === "unclear") {
      throw new Interrupted({ from: "github", failure: { kind: "missing" } });
    }
    return relation === "older" ? at : main;
  }

  async function run(
    shift: Shift,
    report: (released: LateRelease) => void,
  ): Promise<"done" | "later" | "recreated"> {
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      if (attempt > 0) await wait(1000 * 2 ** (attempt - 1));
      let { at, sending } = await readDevice(shift);
      if (sending !== null) {
        // The same commit again: it does no harm when `main` contains it already.
        const out = await deliver(shift, sending);
        const { release, articles } = sending;
        if (release !== null) {
          const sent = articles.find(({ slug }) => slug === release.slug);
          const slug = (out && sent?.renamedTo) || release.slug;
          report({ slug, kind: release.kind, out });
        }
        ({ at, sending } = await readDevice(shift));
      }

      const head = await findHead(at);
      if (head === null) return "recreated";
      const remote = await repository.read(shift.owner, head);
      const { articles } = await readDevice(shift);
      const plan = planSync(articles, remote.texts, remote.unreadable, clock);
      if (plan.writes.length === 0) {
        stored(await shift.settle(head, plan.articles));
        return "done";
      }
      const { commit } = await repository.commit(
        shift.owner,
        remote,
        plan.writes,
        (slug) => `${slug}\n\n[skip ci]\n`,
      );
      const next: Sending = { commit, articles: plan.articles, release: null };
      stored(
        await shift.update([], (state) => {
          state.sending = next;
        }),
      );
      if (await deliver(shift, next)) return "done";
    }
    return "later";
  }

  async function sync(): Promise<SyncResult> {
    let released: LateRelease | null = null;
    try {
      const kind = await run(desk.begin(), (late) => {
        released = late;
      });
      return { kind, released };
    } catch (error) {
      return { kind: "failed", problem: problemOf(error), released };
    }
  }

  async function startOver(choice: StartOver): Promise<SyncResult | null> {
    const shift = desk.begin();
    try {
      const { at } = await readDevice(shift);
      if (at !== null && (await findHead(at)) === null) {
        // The new repository may have none of the images, so the device must not drop its own.
        const { images } = stored(await store.readImages());
        for (const image of images.values()) {
          const kept = { ...image, inMain: false };
          stored(await store.writeImage(shift.owner, kept, null));
        }
        const ready = stored(
          await shift.update("all", (state) => {
            resumeHeld(state, screen, clock);
            const articles = [...state.articles.values()];
            if (articles.some(({ held }) => held !== null)) return false;
            state.at = null;
            state.sending = null;
            if (choice === "follow_github") return true;
            for (const { slug, text, copyOf } of articles) {
              if (text === null) {
                state.articles.delete(slug);
                continue;
              }
              // Without a base, the sync takes the article for a new one. Only a button publishes.
              const draft = removePublished(text);
              const article = { slug, text: draft, base: null, held: null };
              state.articles.set(slug, { ...article, copyOf });
              if (screen.read()?.slug === slug && draft !== text) {
                const isSound = readArticle(text) !== null;
                screen.replace(draft, isSound ? "fields" : "all");
              }
            }
            return true;
          }),
        );
        if (!ready) return null;
      }
    } catch (error) {
      return { kind: "failed", problem: problemOf(error), released: null };
    }
    return sync();
  }

  return { sync, startOver, judgeRefusal, forget };
}
