/** What the screen calls: the articles of the device, their sync with GitHub, and the buttons. */

import { isPublished } from "../../../../src/lib/article/article-text";
import { createDesk } from "./desk";
import { findImage, nameImage } from "./images";
import { countUnsent, type ListedArticle, listArticles } from "./overview";
import type {
  Clock,
  DeviceState,
  GitHub,
  ReleaseKind,
  Screen,
  Store,
  StoredArticle,
  StoreFailure,
} from "./ports";
import { type Problem, problemOf } from "./problem";
import { checkPublication, type Publication } from "./publication";
import {
  createPublisher,
  type Release,
  type ReleaseResult,
  type ReleaseStop,
} from "./publish";
import { createRepository, type LoadedImage } from "./repository";
import { createSchedule, type Sent } from "./schedule";
import { freshSlug, resumeHeld } from "./settle";
import { createSync, type StartOver, type SyncResult } from "./sync";

/** How long changes are collected before the listeners are told. */
const TELL_MS = 50;

const NEW_ARTICLE = "---\ntitle:\ntags:\n---\n";

/** Everything that the screen shows around the text. */
export type Overview = {
  articles: ListedArticle[];
  /** How many articles GitHub does not have as they are here, those deleted here included. */
  unsent: number;
  /**
   * Whether this screen writes. When it is `false` before `take`, nothing is wrong. After it,
   * another screen was opened: stop the input, and offer to `take` it back.
   */
  isOwner: boolean;
  /** Why the text cannot be written on the device: `full` or `broken`. */
  storage: Exclude<StoreFailure, "not_owner"> | null;
  activity: "idle" | "syncing" | "releasing";
  /** How the last sync ended, or `null` when there was none. */
  lastSync: SyncResult | null;
  /** When the next try after a failure is, in milliseconds of the epoch. */
  retryAt: number | null;
  /** What {@link Writer.checkPublication} read last. */
  publication: Publication | null;
};

/**
 * Why an operation on an article did nothing.
 *
 * - `not_owner`, `full`, `broken`: the storage refused.
 * - `gone`: there is no such article.
 * - `published`: it is out, so it has to be withdrawn first.
 * - `not_published`: it is not out, so there is nothing to go back to.
 * - `checking`: the outcome of a button is not known yet.
 * - `busy`: the dialog of a button is open for it.
 * - `composing`: a conversion of Japanese is going on.
 * - `changed`: its text is no longer the one that the author saw. Nothing is given up unseen.
 */
export type Refused = {
  ok: false;
  reason:
    | StoreFailure
    | "gone"
    | "published"
    | "not_published"
    | "checking"
    | "busy"
    | "composing"
    | "changed";
};

export type Done = { ok: true } | Refused;

/** A {@link Release} that keeps the sync from running until it is committed or cancelled. */
export type OpenRelease = Release & {
  /** Closes the dialog without publishing. Nothing happens after `commit`. */
  cancel(): void;
};

export type Writer = {
  /** The state for the list and the notices. The same object until something changes. */
  overview(): Overview;
  /**
   * Calls `listener` after {@link Writer.overview} has changed, at most every 50 milliseconds.
   *
   * @returns A function that ends it.
   */
  subscribe(listener: () => void): () => void;

  /**
   * Becomes the screen that writes, with the newest texts of the device. It is called once when the
   * page is opened, and when the author wants to go on here after another screen was opened. A text
   * on the screen that was not written yet is kept, as a copy when another screen has written since.
   */
  take(): Promise<Done>;
  /**
   * Writes the text on the screen. When another screen has become the owner, a text that was not
   * written yet is kept as a copy.
   */
  save(): Promise<Done>;
  /** Shows an article, or none. The one that was open is saved first. */
  open(slug: string | null): Promise<Done>;
  /** Makes an article and shows it. */
  create(text?: string): Promise<{ ok: true; slug: string } | Refused>;
  /** Deletes an article that is not out. */
  remove(slug: string): Promise<Done>;
  /** Goes back to the text that is out, and drops the changes that were not published. */
  revert(slug: string): Promise<Done>;
  /**
   * Keeps an image on the device. The reference is put into the text only after this has ended.
   *
   * @returns The file name to refer to, or `not_image` for bytes in a format that cannot be used.
   */
  addImage(
    bytes: Uint8Array,
  ): Promise<
    | { ok: true; name: string }
    | { ok: false; reason: StoreFailure | "not_image" }
  >;
  /**
   * Loads an image that an article refers to: from the device, or from GitHub. It is then kept on
   * the device as long as there is room.
   */
  loadImage(slug: string, name: string): Promise<LoadedImage>;
  /**
   * Shows what was held back while Japanese was being converted. It is called once after
   * `compositionend`, when `isComposing` of the screen is `false`.
   */
  compositionEnded(): Promise<Done>;

  /** Tells that the author has typed. A sync comes when the typing stops. */
  typed(): void;
  /** Syncs now: the page was opened, hidden or shown again, or the network came back. */
  wake(): void;
  /**
   * Syncs, and waits for it. A sync that is running already is waited for instead.
   *
   * @returns `null` when a button is being carried out, which has the sync to itself.
   */
  sync(): Promise<SyncResult | null>;
  /**
   * Goes on after a sync that ended with `recreated`.
   *
   * @returns `null` when a button is being carried out or a conversion is going on.
   */
  startOver(choice: StartOver): Promise<SyncResult | null>;

  /**
   * Prepares the open article for the dialog of a button. No other sync runs until `commit` has
   * ended or `cancel` is called, and the screen takes no input while the dialog is open.
   */
  prepareRelease(
    kind: ReleaseKind,
  ): Promise<
    | { ok: true; release: OpenRelease }
    | { ok: false; stop: ReleaseStop | { reason: "busy" } }
  >;
  /** Starts the workflow again, with a commit that changes nothing. */
  rerun(): Promise<
    ReleaseResult | { kind: "stopped"; stop: { reason: "busy" } }
  >;
  /** Reads how the last publication went, and puts it into the overview. */
  checkPublication(): Promise<
    | { ok: true; publication: Publication | null }
    | { ok: false; problem: Problem }
  >;

  /**
   * Saves and ends for good. It is for a new token: once this has ended, another {@link Writer} can
   * be made for the same screen, and `take` is called there. A page that is hidden or left needs
   * {@link Writer.save} and {@link Writer.wake} instead.
   */
  close(): Promise<Done>;
};

/** What the schedule does after a sync. */
function sentOf(result: SyncResult | null): Sent {
  if (result === null || result.kind === "later") {
    return { again: true, notBefore: null };
  }
  if (result.kind !== "failed" || result.problem.from === "storage") {
    return { again: false, notBefore: null };
  }
  const { failure } = result.problem;
  if (failure.kind === "limit") {
    return { again: true, notBefore: failure.until };
  }
  // The author has to do something about the token first.
  const again = !["key", "permission", "repository"].includes(failure.kind);
  return { again, notBefore: null };
}

/**
 * Makes the {@link Writer} of a page. `take` is called before anything else.
 */
export function createWriter(options: {
  github: GitHub;
  store: Store;
  screen: Screen;
  clock: Clock;
}): Writer {
  const { github, store, screen, clock } = options;
  const listeners = new Set<() => void>();
  let overview: Overview | null = null;
  let telling = false;

  let running: Promise<SyncResult | null> | null = null;
  /** Set while a button has the sync to itself. */
  let releasing: { slug: string | null } | null = null;
  let lastSync: SyncResult | null = null;
  let retryAt: number | null = null;
  let publication: Publication | null = null;
  let isOwner = false;

  function changed(): void {
    overview = null;
    if (telling) return;
    telling = true;
    clock.after(TELL_MS, () => {
      telling = false;
      for (const listener of [...listeners]) listener();
    });
  }

  const desk = createDesk({
    store,
    screen,
    clock,
    changed() {
      const { failure } = desk.view();
      if (failure === null) isOwner = true;
      else if (failure === "not_owner") isOwner = false;
      changed();
    },
  });
  const repository = createRepository({
    github,
    store,
    articles: () => desk.view().articles,
  });
  const engine = createSync({ github, store, screen, clock, desk, repository });
  const publisher = createPublisher({
    github,
    screen,
    clock,
    desk,
    repository,
    sync: {
      ...engine,
      sync: async () => {
        const result = await engine.sync();
        lastSync = result;
        changed();
        return result;
      },
    },
  });

  /** Runs a sync unless a button has it to itself. */
  async function runSync(
    work: () => Promise<SyncResult | null>,
  ): Promise<SyncResult | null> {
    if (releasing !== null) return null;
    if (running !== null) return running;
    running = work();
    changed();
    try {
      const result = await running;
      if (result !== null) lastSync = result;
      return result;
    } finally {
      running = null;
      changed();
    }
  }

  const schedule = createSchedule({
    clock,
    send: async () => sentOf(await runSync(engine.sync)),
    planned(at) {
      retryAt = at;
      changed();
    },
  });

  /** Waits for the sync that is running, and then keeps others from starting. */
  async function reserve(slug: string | null): Promise<boolean> {
    if (releasing !== null) return false;
    releasing = { slug };
    changed();
    await running?.catch(() => {});
    return true;
  }

  function free(): void {
    releasing = null;
    changed();
  }

  /** One change of the articles that can be refused. */
  async function edit(
    slugs: readonly string[],
    change: (state: DeviceState) => Refused["reason"] | null,
  ): Promise<Done> {
    const result = await desk.update(slugs, change);
    if (!result.ok) return { ok: false, reason: result.failure };
    return result.value === null
      ? { ok: true }
      : { ok: false, reason: result.value };
  }

  /** Why an article must be left as it is until a button is through. */
  function refusal(
    { sending }: DeviceState,
    slug: string,
  ): Refused["reason"] | null {
    if (releasing?.slug === slug) return "busy";
    return sending?.release?.slug === slug ? "checking" : null;
  }

  /**
   * The text that the author sees when an article is given up. By the time of the transaction it can
   * be another one: a sync may have brought in what others wrote, or moved the text to a copy.
   */
  function shownText(slug: string): string | null | undefined {
    const open = screen.read();
    return open?.slug === slug
      ? open.text
      : desk.view().articles.get(slug)?.text;
  }

  /** Whether GitHub has the article published, as far as the device knows. */
  function isOut({ base, held }: StoredArticle): boolean {
    return isPublished((held === null ? base : held.base) ?? "");
  }

  return {
    overview() {
      if (overview !== null) return overview;
      const view = desk.view();
      const storage = view.failure === "not_owner" ? null : view.failure;
      overview = {
        articles: listArticles(view),
        unsent: countUnsent(view),
        isOwner,
        storage,
        activity:
          releasing !== null
            ? "releasing"
            : running !== null
              ? "syncing"
              : "idle",
        lastSync,
        retryAt,
        publication,
      };
      return overview;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    async take() {
      const taken = await desk.take();
      return taken.ok ? { ok: true } : { ok: false, reason: taken.failure };
    },

    save: () => edit([], () => null),

    open: (slug) =>
      edit(slug === null ? [] : [slug], (state) => {
        const text = slug && (state.articles.get(slug)?.text ?? null);
        if (slug !== null && text === null) return "gone";
        screen.show(
          slug === null || text === null ? null : { slug, text },
          "opened",
        );
        resumeHeld(state, screen, clock);
        return null;
      }),

    async create(text = NEW_ARTICLE) {
      let slug = "";
      const made = await edit([], ({ articles }) => {
        const { articles: known } = desk.view();
        slug = freshSlug(clock, (it) => articles.has(it) || known.has(it));
        const article = { slug, text, base: null, held: null, copyOf: null };
        articles.set(slug, article);
        screen.show({ slug, text }, "opened");
        return null;
      });
      return made.ok ? { ok: true, slug } : made;
    },

    remove(slug) {
      const seen = shownText(slug);
      return edit([slug], (state) => {
        const article = state.articles.get(slug);
        if (article === undefined || article.text === null) return "gone";
        if (isOut(article)) return "published";
        if (article.text !== seen) return "changed";
        const refused = refusal(state, slug);
        if (refused !== null) return refused;
        if (screen.read()?.slug === slug) screen.show(null, "opened");
        state.articles.set(slug, { ...article, text: null });
        // What others have changed in it comes back.
        resumeHeld(state, screen, clock);
        return null;
      });
    },

    revert(slug) {
      const seen = shownText(slug);
      return edit([slug], (state) => {
        const refused = refusal(state, slug);
        if (refused !== null) return refused;
        const isOpen = screen.read()?.slug === slug;
        if (isOpen && screen.isComposing()) return "composing";
        if (state.articles.get(slug)?.text !== seen) return "changed";
        resumeHeld(state, screen, clock);
        const article = state.articles.get(slug);
        if (article === undefined) return "gone";
        const { base } = article;
        if (base === null || !isOut(article)) return "not_published";
        state.articles.set(slug, { ...article, text: base });
        if (screen.read()?.slug === slug) screen.replace(base, "all");
        return null;
      });
    },

    async addImage(bytes) {
      const name = await nameImage(bytes);
      if (name === null) return { ok: false, reason: "not_image" };
      const index = await store.readImages();
      if (!index.ok) return { ok: false, reason: index.failure };
      if (!index.value.images.has(name)) {
        const sha = findImage(index.value, [], name)?.sha ?? null;
        const image = { key: name, sha, inMain: false };
        const added = await store.writeImage(desk.owner, image, bytes);
        if (!added.ok) return { ok: false, reason: added.failure };
      }
      return { ok: true, name };
    },

    loadImage: (slug, name) => repository.loadImage(desk.owner, slug, name),

    compositionEnded: () =>
      edit([], (state) => {
        resumeHeld(state, screen, clock);
        return null;
      }),

    typed: schedule.typed,
    wake: schedule.now,
    sync: () => runSync(engine.sync),
    async startOver(choice) {
      // The outcome of a sync that is running must not take the place of what was chosen.
      while (running !== null) await running.catch(() => {});
      return runSync(() => engine.startOver(choice));
    },

    async prepareRelease(kind) {
      const slug = screen.read()?.slug;
      if (slug === undefined) {
        return { ok: false, stop: { reason: "no_article" } };
      }
      const article = desk.view().articles.get(slug);
      const wasOut = article !== undefined && isOut(article);
      if (!(await reserve(slug))) {
        return { ok: false, stop: { reason: "busy" } };
      }
      let isOpen = false;
      try {
        const prepared = await publisher.prepare(kind, { slug, wasOut });
        if (!prepared.ok) return prepared;
        isOpen = true;
        const { release } = prepared;
        return {
          ok: true,
          release: {
            get view() {
              return release.view;
            },
            recheck: () => release.recheck(),
            async commit() {
              if (!isOpen) {
                return { kind: "stopped", stop: { reason: "closed" } };
              }
              isOpen = false;
              try {
                return await release.commit();
              } finally {
                free();
              }
            },
            cancel() {
              if (isOpen) free();
              isOpen = false;
            },
          },
        };
      } finally {
        if (!isOpen) free();
      }
    },

    async rerun() {
      if (!(await reserve(null))) {
        return { kind: "stopped", stop: { reason: "busy" } };
      }
      try {
        return await publisher.rerun();
      } finally {
        free();
      }
    },

    async checkPublication() {
      try {
        publication = await checkPublication({ github, desk, clock });
        changed();
        return { ok: true, publication };
      } catch (error) {
        return { ok: false, problem: problemOf(error) };
      }
    },

    async close() {
      schedule.stop();
      const closed = await desk.close();
      return closed.ok ? { ok: true } : { ok: false, reason: closed.failure };
    },
  };
}
