import {
  makeCopy,
  mergeArticle,
} from "../../../../src/lib/article/article-merge";
import type {
  Clock,
  DeviceState,
  OpenArticle,
  Screen,
  Sending,
  SentArticle,
  Store,
  StoredArticle,
  StoreFailure,
  StoreResult,
} from "./ports";
import { freshSlug, resumeHeld, settle } from "./settle";
import { findSlug } from "./slug";

/** What the desk has last seen in the storage, for the list of the articles. */
export type DeskView = {
  articles: ReadonlyMap<string, StoredArticle>;
  sending: Sending | null;
  /** Why the last write failed, or `null` when it did not. */
  failure: StoreFailure | null;
};

/**
 * The screen and the storage of the device, changed only together. Every function runs one after
 * the other, so that none sees the screen of one moment with the storage of another.
 */
export type Desk = {
  /** The number of this screen, which tells it from the others of the device. */
  readonly owner: string;
  view(): DeskView;
  /** Becomes the screen that writes, and shows the open article anew from the storage. */
  take(): Promise<StoreResult<null>>;
  /** Writes the text on the screen. See {@link Desk.update} for a screen that is not the owner. */
  save(): Promise<StoreResult<null>>;
  /**
   * Changes articles in one transaction. The text on the screen is written first, so
   * `state.articles` has it already. When `change` changes the open article, it changes the screen
   * at the same time. When the storage refuses, the screen is put back; and when that is because
   * another screen has become the owner, a text that was not written yet is kept as a copy.
   */
  update<T>(
    slugs: readonly string[] | "all",
    change: (state: DeviceState) => T,
  ): Promise<StoreResult<T>>;
  /** Starts a sync or a button. */
  begin(): Shift;
  /**
   * Saves, and leaves the screen and the storage alone from then on, so that another desk can take
   * over the same screen. Every function then answers `not_owner`. Only {@link Writer.close} calls
   * it, which the page itself does not use.
   */
  close(): Promise<StoreResult<null>>;
};

/**
 * The desk for work that takes a while. It is bound to the number that the screen had at the start.
 * When another screen writes in between and this one then becomes the owner again, the work must not
 * go on: it would combine what it has read before with what the other screen has written.
 */
export type Shift = Pick<Desk, "owner" | "update"> & {
  /** Brings the articles forward to a commit that `main` contains. */
  settle(
    commit: string,
    articles: readonly SentArticle[],
  ): Promise<StoreResult<null>>;
};

/** Whether two records say the same, so that the older one can be kept. */
function isSame(a: StoredArticle | undefined, b: StoredArticle): boolean {
  return (
    a !== undefined &&
    a.text === b.text &&
    a.base === b.base &&
    a.copyOf === b.copyOf &&
    a.held?.read === b.held?.read &&
    a.held?.sent === b.held?.sent &&
    a.held?.base === b.held?.base
  );
}

/**
 * Makes the {@link Desk} of a screen. It writes nothing until {@link Desk.take} is called.
 *
 * @param options.changed Called when {@link Desk.view} gives something else than before.
 */
export function createDesk(options: {
  store: Store;
  screen: Screen;
  clock: Clock;
  changed: () => void;
}): Desk {
  const { store, screen, clock, changed } = options;
  let owner = clock.newId();
  let articles: ReadonlyMap<string, StoredArticle> = new Map();
  let sending: Sending | null = null;
  let failure: StoreFailure | null = null;
  /** The text on the screen that the storage has. */
  let saved: OpenArticle | null = null;
  let last: Promise<unknown> = Promise.resolve();
  let closed = false;

  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = last.then(work);
    last = result.catch(() => {});
    return result;
  }

  function isSaved(open: OpenArticle | null): boolean {
    return (
      open === null || (open.slug === saved?.slug && open.text === saved.text)
    );
  }

  function remember(state: DeviceState, slugs: readonly string[] | "all") {
    const next = new Map(slugs === "all" ? [] : articles);
    if (slugs !== "all") for (const slug of slugs) next.delete(slug);
    for (const [slug, article] of state.articles) {
      const old = articles.get(slug);
      next.set(slug, old !== undefined && isSame(old, article) ? old : article);
    }
    articles = next;
    sending = state.sending;
  }

  /**
   * Puts the screen back to `before`, for a transaction that failed after the screen had changed to
   * `after`. The storage may have neither text, so what was typed in between is added to `before`
   * and never replaces it.
   *
   * @param made The state that was not written.
   */
  function putBack(
    before: OpenArticle,
    after: OpenArticle | null,
    made: DeviceState,
  ): void {
    const now = screen.read();
    let { slug, text } = before;
    if (now !== null && after !== null && now.text !== after.text) {
      // A copy of it, or the article itself with another slug.
      const isSuccessor =
        !articles.has(after.slug) &&
        (made.articles.get(after.slug)?.copyOf === slug ||
          !made.articles.has(slug));
      const merged =
        after.slug === slug || isSuccessor
          ? mergeArticle(after.text, now.text, text)
          : null;
      if (merged?.ok && merged.text !== null) {
        text = merged.text;
      } else {
        // Another article was shown, or the two clash.
        const known = new Set(after.text.split("\n"));
        const typed = now.text.split("\n").filter((line) => !known.has(line));
        if (typed.length > 0) text = `${text}\n${typed.join("\n")}\n`;
      }
    }
    screen.show({ slug, text }, "restored");
  }

  /** Keeps the text on the screen as a copy when the storage does not have it. */
  async function keepUnsaved(): Promise<void> {
    const open = screen.read();
    if (open === null || isSaved(open)) return;
    const added = await store.add({
      slug: clock.newSlug(),
      text: makeCopy(open.text),
      base: null,
      held: null,
      copyOf: open.slug,
    });
    if (added.ok) saved = open;
  }

  type Start<T> = (
    slugs: readonly string[] | "all",
    change: (state: DeviceState, previous: string | null) => T,
  ) => Promise<StoreResult<T>>;

  /** One transaction with the screen in it. It is called in turn. */
  async function transact<T>(
    start: Start<T>,
    slugs: readonly string[] | "all",
    change: (state: DeviceState, previous: string | null) => T,
  ): Promise<StoreResult<T>> {
    if (closed) return { ok: false, failure: "not_owner" };
    const open = screen.read();
    const scope =
      slugs === "all" || open === null ? slugs : [...slugs, open.slug];
    let before: OpenArticle | null = null;
    let after: OpenArticle | null = null;
    let seen: DeviceState | null = null;
    const result = await start(scope, (state, previous) => {
      before = screen.read();
      const value = change(state, previous);
      after = screen.read();
      seen = state;
      return value;
    });
    failure = result.ok ? null : result.failure;
    if (result.ok) {
      if (seen !== null) remember(seen, scope);
      saved = after;
    } else {
      const was = before as OpenArticle | null;
      const became = after as OpenArticle | null;
      if (
        seen !== null &&
        was !== null &&
        (was.slug !== became?.slug || was.text !== became.text)
      ) {
        putBack(was, became, seen);
      }
      if (result.failure === "not_owner") await keepUnsaved();
    }
    changed();
    return result;
  }

  /** Writes the text on the screen into the state. */
  function saveInto(state: DeviceState): void {
    const open = screen.read();
    if (open === null) return;
    const stored = state.articles.get(open.slug);
    if (stored?.text === open.text) return;
    const { slug, text } = open;
    const none = { base: null, held: null, copyOf: null };
    state.articles.set(slug, { ...none, ...stored, slug, text });
  }

  const asOwner =
    <T>(): Start<T> =>
    (slugs, change) =>
      store.update(owner, slugs, (state) => change(state, owner));

  function update<T>(
    slugs: readonly string[] | "all",
    change: (state: DeviceState) => T,
  ): Promise<StoreResult<T>> {
    return transact(asOwner<T>(), slugs, (state) => {
      saveInto(state);
      return change(state);
    });
  }

  return {
    get owner() {
      return owner;
    },

    view: () => ({ articles, sending, failure }),

    take: () =>
      inTurn(async () => {
        const mine = owner;
        const next = clock.newId();
        const taken = await transact<null>(
          (_, change) => store.take(next, change),
          "all",
          (state, previous) => {
            const open = screen.read();
            // Another screen may have published it, which can change its slug.
            const slug =
              open && (findSlug(open.slug, state.articles.keys()) ?? open.slug);
            const stored = slug === null ? null : state.articles.get(slug);
            if (open !== null && !isSaved(open) && stored?.text !== open.text) {
              if (previous === mine) {
                saveInto(state);
              } else {
                const copy = {
                  slug: freshSlug(clock, (it) => state.articles.has(it)),
                  text: makeCopy(open.text),
                  copyOf: slug,
                };
                state.articles.set(copy.slug, {
                  ...copy,
                  base: null,
                  held: null,
                });
              }
            }
            const text = slug && (state.articles.get(slug)?.text ?? null);
            if (open !== null && (slug !== open.slug || text !== open.text)) {
              screen.show(
                slug === null || text === null ? null : { slug, text },
                "opened",
              );
            }
            resumeHeld(state, screen, clock);
            return null;
          },
        );
        if (taken.ok) owner = next;
        return taken;
      }),

    save: () => inTurn(() => update([], () => null)),

    update: (slugs, change) => inTurn(() => update(slugs, change)),

    close: () =>
      inTurn(async () => {
        const saved = await update([], () => null);
        closed = true;
        return saved;
      }),

    begin() {
      const mine = owner;
      const whileMine = <T>(work: () => Promise<StoreResult<T>>) =>
        inTurn<StoreResult<T>>(async () =>
          mine === owner ? work() : { ok: false, failure: "not_owner" },
        );
      return {
        owner: mine,
        update: (slugs, change) => whileMine(() => update(slugs, change)),
        settle: (commit, sent) =>
          whileMine(() =>
            transact(asOwner<null>(), "all", (state) => {
              settle(state, screen, clock, sent);
              // Last, because the open article may be another one now.
              saveInto(state);
              state.at = commit;
              state.sending = null;
              return null;
            }),
          ),
      };
    },
  };
}
