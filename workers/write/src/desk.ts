/** Connects the screens to the part that saves and syncs. */

import { getField, readArticle } from "../../../src/lib/article/article-text";
import {
  type Connection,
  saveConnection,
  savedConnection,
  savedRepository,
  tryConnection,
} from "./key";
import { refusedText, stopReasons, syncTrouble } from "./messages";
import { browserClock } from "./sync/clock";
import { openGitHub } from "./sync/github";
import type { ListedArticle } from "./sync/overview";
import type { GitHub, Screen } from "./sync/ports";
import { DESTINATIONS } from "./sync/publication";
import type { ReleaseResult, ReleaseView } from "./sync/publish";
import { openStore } from "./sync/store";
import { createWriter } from "./sync/writer";
import type {
  ArticleRow,
  Checked,
  Desk,
  DeskState,
  Outcome,
  Publication,
  Trouble,
} from "./ui/desk";

/** How long the typing has to stop before the text is saved, and how long it can go on unsaved. */
const QUIET_MS = 300;
const LONGEST_MS = 2_000;
/** How often the results are asked for while a publishing is going on. */
const RESULTS_MS = 10_000;

/** The day in a slug that this page made, such as `20261225-k3x9a2`. */
const DAY_IN_SLUG = /^(\d{4})(\d\d)(\d\d)-/;

const rows = new WeakMap<ListedArticle, ArticleRow>();

function rowOf(article: ListedArticle): ArticleRow {
  const known = rows.get(article);
  if (known !== undefined) return known;
  const { slug, title, text, state, unsent, checking } = article;
  const published = state !== "draft";
  const date = published ? getField(text, "date") : null;
  const day = DAY_IN_SLUG.exec(slug);
  const written = day && new Date(`${day[1]}-${day[2]}-${day[3]}T00:00+09:00`);
  const broken = readArticle(text) === null;
  const series = getField(text, "series");
  const row: ArticleRow = {
    slug,
    title:
      title ?? (broken ? (/^title:(.*)$/m.exec(text)?.[1].trim() ?? "") : ""),
    broken,
    published,
    changed: state === "edited",
    unsent: !published && unsent,
    checking: checking !== null,
    series: typeof series === "string" ? series : "",
    date:
      date instanceof Date
        ? date
        : written && !Number.isNaN(written.getTime())
          ? written
          : null,
  };
  rows.set(article, row);
  return row;
}

function checkedOf(view: ReleaseView): Checked {
  const notes = view.notes.map((note) => note.message);
  for (const slug of view.unpublishedLinks) {
    notes.push(`リンク先の記事 ${slug} は、公開中ではありません。`);
  }
  return {
    slug: view.publicSlug,
    text: view.after,
    publicText: view.before ?? "",
    problems: view.problems.map((problem) => problem.message),
    notes,
  };
}

/** Asks the browser not to clear the storage by itself. It may say no to a page that is new to it. */
async function isPersisted(): Promise<boolean> {
  const { storage } = navigator;
  return (await storage.persisted()) || (await storage.persist());
}

/** Makes the {@link Desk} of this page. `takeOver` is called before anything else. */
export function openDesk(screen: Screen): Desk {
  const clock = browserClock();
  let connection = savedConnection();
  let github = connection && openGitHub({ ...connection, clock });

  const writer = createWriter({
    // The writer keeps its GitHub, but the author can change the key at any time. Without a key,
    // every request ends as it does with a wrong one, and nothing is sent.
    github: new Proxy({} as GitHub, {
      get:
        (_, name: keyof GitHub) =>
        (...values: unknown[]) =>
          github === null
            ? Promise.resolve({ ok: false, failure: { kind: "key" } })
            : (github[name] as (...values: unknown[]) => unknown)(...values),
    }),
    store: openStore(),
    screen,
    clock,
  });

  const listeners = new Set<() => void>();
  const tell = () => {
    for (const listener of [...listeners]) listener();
  };

  let isTaken = false;
  /** The last sync with the key before this one. Its trouble is over. */
  let outdatedSync: unknown = null;

  function trouble(): Trouble | null {
    const { isOwner, storage, lastSync } = writer.overview();
    if (isTaken && !isOwner) return { kind: "elsewhere" };
    if (storage !== null) return { kind: storage };
    if (connection === null || lastSync === outdatedSync) return null;
    return syncTrouble(lastSync);
  }

  // The results of a publishing.

  /** Set from the moment a commit went out until its own results were read. */
  let sentAt: string | null = null;
  let isReading = false;
  let readAgain = false;
  let resultsTimer: ReturnType<typeof setTimeout> | undefined;
  let seenSync: unknown = null;

  async function readResults(): Promise<void> {
    clearTimeout(resultsTimer);
    if (isReading) {
      readAgain = true;
      return;
    }
    if (connection === null || document.hidden) return;
    isReading = true;
    const sent = sentAt;
    const answer = await writer.checkPublication();
    isReading = false;
    if (answer.ok && sentAt === sent) sentAt = null;
    tell();
    if (readAgain) {
      readAgain = false;
      void readResults();
    } else if (sentAt !== null || !answer.ok || isWorking()) {
      resultsTimer = setTimeout(() => void readResults(), RESULTS_MS);
    }
  }

  function isWorking(): boolean {
    return writer.overview().publication?.state === "working";
  }

  function publicationNow(): Publication | null {
    if (sentAt !== null) {
      const state = "working" as const;
      const results = DESTINATIONS.map((place) => ({
        place,
        state,
        message: "",
      }));
      return { id: sentAt, results };
    }
    const { publication } = writer.overview();
    return (
      publication && {
        id: publication.commit,
        results: DESTINATIONS.map((place) => {
          const { state, description } = publication.destinations[place];
          return { place, state, message: description };
        }),
      }
    );
  }

  function outcomeOf(
    result: ReleaseResult | Awaited<ReturnType<typeof writer.rerun>>,
  ): Outcome {
    switch (result.kind) {
      case "done":
        sentAt = clock.newId();
        void readResults();
        return { state: "sent", renamedTo: result.renamedTo };
      case "unchanged":
        return {
          state: "stopped",
          reasons: ["出ている版と同じなので、送るものはありませんでした。"],
        };
      case "checking":
        return { state: "checking" };
      case "stopped":
        return { state: "stopped", reasons: stopReasons(result.stop) };
    }
  }

  writer.subscribe(() => {
    const { lastSync } = writer.overview();
    if (lastSync !== seenSync) {
      seenSync = lastSync;
      if (lastSync?.kind === "done") void readResults();
    }
    tell();
  });

  // Saving.

  let quietTimer: ReturnType<typeof setTimeout> | undefined;
  let longestTimer: ReturnType<typeof setTimeout> | undefined;

  async function save(): Promise<void> {
    clearTimeout(quietTimer);
    clearTimeout(longestTimer);
    longestTimer = undefined;
    await writer.save();
  }

  const syncNow = () => {
    if (isTaken) writer.wake();
  };

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void save();
    syncNow();
  });
  addEventListener("blur", () => void save());
  addEventListener("pagehide", () => void save());
  addEventListener("online", syncNow);

  return {
    rows: () => writer.overview().articles.map(rowOf),

    state(): DeskState {
      const { articles, unsent, activity, lastSync } = writer.overview();
      const waiting = articles.filter(({ state }) => state === "edited");
      return {
        connected: connection !== null,
        syncing: activity === "syncing" && connection !== null,
        unsent: unsent - waiting.length,
        trouble: trouble(),
        publication: publicationNow(),
        late: lastSync?.released ?? null,
      };
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    async open(slug) {
      const opened = await writer.open(slug);
      // Closing an article is a sign that the author is through with it for now.
      syncNow();
      return opened.ok;
    },

    create: async () => (await writer.create()).ok,

    async remove(slug, seen) {
      if (screen.read()?.text !== seen) return refusedText("changed");
      const removed = await writer.remove(slug);
      syncNow();
      return removed.ok ? null : refusedText(removed.reason);
    },

    typed() {
      clearTimeout(quietTimer);
      quietTimer = setTimeout(() => void save(), QUIET_MS);
      longestTimer ??= setTimeout(() => void save(), LONGEST_MS);
      writer.typed();
    },

    compositionEnded: () => void writer.compositionEnded(),

    save,

    async addPhoto(photo) {
      const bytes = new Uint8Array(await photo.arrayBuffer());
      const added = await writer.addImage(bytes);
      if (!added.ok) throw new Error(`The image was refused: ${added.reason}`);
      return added.name;
    },

    async loadPhoto(slug, name) {
      return (await writer.loadImage(slug, name)).image;
    },

    async prepare(slug, kind) {
      const article = writer.overview().articles.find((it) => it.slug === slug);
      if (article === undefined || screen.read()?.slug !== slug) {
        return { ok: false, reasons: stopReasons({ reason: "closed" }) };
      }
      const published = article.state !== "draft";
      if (published !== (kind !== "publish")) {
        const reasons = stopReasons({ reason: "turned", published });
        return { ok: false, reasons };
      }
      const prepared = await writer.prepareRelease(
        kind === "withdraw" ? "withdraw" : "publish",
      );
      if (!prepared.ok)
        return { ok: false, reasons: stopReasons(prepared.stop) };
      const { release } = prepared;
      return {
        ok: true,
        proposal: {
          get checked() {
            return checkedOf(release.view);
          },
          recheck: () => checkedOf(release.recheck()),
          confirm: async () => outcomeOf(await release.commit()),
          cancel: release.cancel,
        },
      };
    },

    async revert(slug, seen) {
      if (screen.read()?.text !== seen) return refusedText("changed");
      const reverted = await writer.revert(slug);
      return reverted.ok ? null : refusedText(reverted.reason);
    },

    retry: async () => outcomeOf(await writer.rerun()),

    syncNow,

    async takeOver() {
      void isPersisted();
      const taken = await writer.take();
      isTaken = true;
      tell();
      if (taken.ok) syncNow();
    },

    async resolveRebuilt(keep) {
      await writer.startOver(keep === "device" ? "send_mine" : "follow_github");
    },

    async connect(repository, token) {
      const next: Connection = { repository, token };
      const reasons = await tryConnection(next, clock);
      if (reasons.length > 0) return { ok: false, reasons };
      // What is on its way still belongs to the repository before.
      await writer.sync();
      saveConnection(next);
      connection = next;
      github = openGitHub({ ...next, clock });
      outdatedSync = writer.overview().lastSync;
      tell();
      syncNow();
      return { ok: true };
    },

    repository: () => connection?.repository ?? savedRepository(),

    persisted: isPersisted,
  };
}
