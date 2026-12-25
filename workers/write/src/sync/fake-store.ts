import type {
  DeviceState,
  Store,
  StoredImage,
  StoreFailure,
  StoreResult,
} from "./ports";

type Contents = DeviceState & {
  owner: string | null;
  texts: Map<string, string | null>;
  files: Map<string, ReadonlyMap<string, string>>;
  images: Map<string, StoredImage>;
  bytes: Map<string, Uint8Array>;
};

/** What happens to one transaction, decided for each. */
export type Handling = {
  /** Waits before the transaction starts, and again before it is written. */
  turn(): Promise<void>;
  /** Why the transaction is not written, or `null`. */
  fails(): StoreFailure | null;
};

export const SMOOTH: Handling = {
  turn: () => Promise.resolve(),
  fails: () => null,
};

/** A transaction that has run but is not written yet. */
type Unwritten = { handling: Handling; write: () => void };

/**
 * The storage of a device in memory, for tests that run too often for IndexedDB. Like there, the
 * transactions of all screens run one after the other.
 */
export class FakeStorage {
  contents: Contents = {
    owner: null,
    articles: new Map(),
    at: null,
    sending: null,
    watched: null,
    texts: new Map(),
    files: new Map(),
    images: new Map(),
    bytes: new Map(),
  };

  #running: Unwritten | null = null;
  #waiting: { handling: Handling; start: () => void }[] = [];

  #next(): void {
    const next = this.#waiting.shift();
    this.#running = next ? { handling: next.handling, write: () => {} } : null;
    next?.start();
  }

  /** Whether a transaction has run but is not written yet. */
  get isBusy(): boolean {
    return this.#running !== null;
  }

  /** The end of a page. Its transaction that has run may still be written. */
  abandon(handling: Handling, isWritten: boolean): void {
    this.#waiting = this.#waiting.filter((it) => it.handling !== handling);
    if (this.#running?.handling !== handling) return;
    if (isWritten) this.#running.write();
    this.#next();
  }

  /** The storage as one screen uses it. */
  connect(handling: Handling = SMOOTH): Store {
    const transact = async <T>(
      owner: string | null,
      body: (contents: Contents) => T,
    ): Promise<StoreResult<T>> => {
      await handling.turn();
      await new Promise<void>((start) => {
        if (this.#running === null) start();
        else this.#waiting.push({ handling, start });
        this.#running ??= { handling, write: () => {} };
      });
      if (owner !== null && owner !== this.contents.owner) {
        this.#next();
        return { ok: false, failure: "not_owner" };
      }
      const { articles, texts, files, images, bytes } = this.contents;
      const next: Contents = {
        ...this.contents,
        articles: new Map(articles),
        texts: new Map(texts),
        files: new Map(files),
        images: new Map(images),
        bytes: new Map(bytes),
      };
      const value = body(next);
      const write = () => {
        this.contents = next;
      };
      this.#running = { handling, write };
      await handling.turn();
      const failure = handling.fails();
      if (failure === null) write();
      this.#next();
      return failure === null ? { ok: true, value } : { ok: false, failure };
    };

    return {
      take: (owner, change) =>
        transact(null, (contents) => {
          const previous = contents.owner;
          contents.owner = owner;
          return change(contents, previous);
        }),
      update: (owner, slugs, change) =>
        transact(owner, (contents) => {
          if (slugs === "all") return change(contents);
          const { articles } = contents;
          const asked = [...articles].filter(([slug]) => slugs.includes(slug));
          const state: DeviceState = { ...contents, articles: new Map(asked) };
          const value = change(state);
          for (const slug of slugs) articles.delete(slug);
          for (const [slug, it] of state.articles) articles.set(slug, it);
          contents.at = state.at;
          contents.sending = state.sending;
          contents.watched = state.watched;
          return value;
        }),
      add: (article) =>
        transact(null, ({ articles }) => {
          if (articles.has(article.slug)) throw new Error("It exists.");
          articles.set(article.slug, article);
          return null;
        }),
      readTexts: () => transact(null, ({ texts }) => new Map(texts)),
      writeTexts: (owner, texts, used) =>
        transact(owner, (contents) => {
          for (const sha of contents.texts.keys()) {
            if (!used.has(sha)) contents.texts.delete(sha);
          }
          for (const [sha, text] of texts) contents.texts.set(sha, text);
          return null;
        }),
      readImages: () =>
        transact(null, ({ files, images }) => ({
          files: new Map(files),
          images: new Map(images),
        })),
      readImageBytes: (key) =>
        transact(null, ({ bytes }) => bytes.get(key) ?? null),
      writeImage: (owner, image, added) =>
        transact(owner, ({ images, bytes }) => {
          images.set(image.key, image);
          if (added !== null) bytes.set(image.key, added);
          return null;
        }),
      writeFiles: (owner, added) =>
        transact(owner, ({ files, images }) => {
          for (const [slug, names] of added) {
            files.set(slug, new Map([...(files.get(slug) ?? []), ...names]));
            for (const [name, sha] of names) {
              for (const key of [name, sha]) {
                const image = images.get(key);
                if (image === undefined) continue;
                if (image.sha !== null && image.sha !== sha) continue;
                images.set(key, { ...image, sha, inMain: true });
              }
            }
          }
          return null;
        }),
    };
  }
}
