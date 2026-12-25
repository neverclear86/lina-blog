import { openDatabase, resultOf, transact } from "./indexed-db";
import type {
  DeviceState,
  Store,
  StoredArticle,
  StoredImage,
  StoreResult,
} from "./ports";

const VERSION = 1;

/** The key of the only record of the object store `device`. */
const DEVICE = "device";

/** Everything about the device but its articles: who writes, and how far the sync has come. */
type DeviceRecord = Omit<DeviceState, "articles"> & { owner: string | null };

const NEW_DEVICE: DeviceRecord = {
  owner: null,
  at: null,
  sending: null,
  watched: null,
};

/** Thrown in a transaction to end it without writing. */
class NotOwner extends Error {}

function createStores(database: IDBDatabase): void {
  database.createObjectStore("device");
  database.createObjectStore("articles", { keyPath: "slug" });
  // The texts of GitHub by the SHA of their blobs.
  database.createObjectStore("texts");
  // The names and SHAs of the files next to an article, by its slug.
  database.createObjectStore("files");
  // Apart from the bytes, so that the list of images can be read without them.
  database.createObjectStore("images", { keyPath: "key" });
  database.createObjectStore("imageBytes");
}

/**
 * Opens the {@link Store} of this device in IndexedDB.
 *
 * When there is no room, the bytes of the images that can be read from GitHub again are dropped and
 * the transaction is tried once more. An image that `main` does not contain is never dropped.
 *
 * @param options.name The name of the database.
 * @param options.factory `indexedDB` when it is not given. Tests pass another one.
 */
export function openStore(
  options: { name?: string; factory?: IDBFactory } = {},
): Store {
  const { name = "lina-write", factory = indexedDB } = options;
  let connection: Promise<IDBDatabase> | null = null;

  function connect(): Promise<IDBDatabase> {
    if (connection !== null) return connection;
    const opened = openDatabase(factory, name, VERSION, createStores);
    connection = opened;
    const forget = () => {
      if (connection === opened) connection = null;
    };
    opened.then((database) => {
      // The browser closes it, for example when the author clears the data of the site.
      database.onclose = forget;
      // A newer version of this page waits until every connection is closed.
      database.onversionchange = () => {
        database.close();
        forget();
      };
    }, forget);
    return opened;
  }

  /** It does not look at the owner: what it drops can be read again, by every screen. */
  async function dropCopies(): Promise<boolean> {
    try {
      const database = await connect();
      return await transact(
        database,
        ["images", "imageBytes"],
        "readwrite",
        async (transaction) => {
          const images = transaction.objectStore("images");
          const bytes = transaction.objectStore("imageBytes");
          const all: StoredImage[] = await resultOf(images.getAll());
          const copies = all.filter(({ inMain }) => inMain);
          for (const { key } of copies) {
            images.delete(key);
            bytes.delete(key);
          }
          return copies.length > 0;
        },
      );
    } catch {
      return false;
    }
  }

  /** Runs a transaction, a second time when the connection was closed or room could be made. */
  async function run<T>(
    stores: readonly string[],
    mode: IDBTransactionMode,
    body: (transaction: IDBTransaction) => Promise<T>,
  ): Promise<StoreResult<T>> {
    for (let last = false; ; last = true) {
      let started = false;
      try {
        const database = await connect();
        const value = await transact(database, stores, mode, (transaction) => {
          started = true;
          return body(transaction);
        });
        return { ok: true, value };
      } catch (error) {
        if (error instanceof NotOwner) {
          return { ok: false, failure: "not_owner" };
        }
        if (!(error instanceof DOMException)) throw error;
        if (error.name === "QuotaExceededError") {
          if (!last && (await dropCopies())) continue;
          return { ok: false, failure: "full" };
        }
        connection = null;
        if (!last && !started) continue;
        return { ok: false, failure: "broken" };
      }
    }
  }

  async function readDevice(
    transaction: IDBTransaction,
  ): Promise<DeviceRecord> {
    const record: DeviceRecord | undefined = await resultOf(
      transaction.objectStore("device").get(DEVICE),
    );
    return record ?? NEW_DEVICE;
  }

  /** Runs a transaction that writes only when `owner` is the owner. */
  function write<T>(
    owner: string,
    stores: readonly string[],
    body: (transaction: IDBTransaction) => Promise<T>,
  ): Promise<StoreResult<T>> {
    return run(["device", ...stores], "readwrite", async (transaction) => {
      const device = await readDevice(transaction);
      if (device.owner !== owner) throw new NotOwner();
      return body(transaction);
    });
  }

  async function readArticles(
    transaction: IDBTransaction,
    slugs: readonly string[] | "all",
  ): Promise<Map<string, StoredArticle>> {
    const store = transaction.objectStore("articles");
    const found: (StoredArticle | undefined)[] =
      slugs === "all"
        ? await resultOf(store.getAll())
        : await Promise.all(slugs.map((slug) => resultOf(store.get(slug))));
    return new Map(
      found
        .filter((article) => article !== undefined)
        .map((article) => [article.slug, article]),
    );
  }

  /** The transaction of `take` and `update`. `check` gets the owner and may end it. */
  function changeState<T>(
    slugs: readonly string[] | "all",
    nextOwner: string,
    check: (owner: string | null) => void,
    change: (state: DeviceState, previous: string | null) => T,
  ): Promise<StoreResult<T>> {
    // `change` also changes the screen, so it is not called again for a second try. What it made is
    // still right then, unless another screen has become the owner in between.
    let made: {
      value: T;
      previous: string | null;
      write: (transaction: IDBTransaction) => void;
    } | null = null;
    return run(["device", "articles"], "readwrite", async (transaction) => {
      const { owner, ...rest } = await readDevice(transaction);
      if (made === null) {
        check(owner);
        const articles = await readArticles(transaction, slugs);
        const before = new Map(articles);
        const state: DeviceState = { ...rest, articles };
        const value = change(state, owner);
        const { articles: after, ...device } = state;
        made = {
          value,
          previous: owner,
          write: (current) => {
            const record: DeviceRecord = { ...device, owner: nextOwner };
            current.objectStore("device").put(record, DEVICE);
            const store = current.objectStore("articles");
            for (const [slug, article] of after) {
              if (article !== before.get(slug)) store.put(article);
            }
            for (const slug of before.keys()) {
              if (!after.has(slug)) store.delete(slug);
            }
          },
        };
      } else if (made.previous !== owner) {
        throw new NotOwner();
      }
      made.write(transaction);
      return made.value;
    });
  }

  return {
    take: (owner, change) => changeState("all", owner, () => {}, change),

    update: (owner, slugs, change) =>
      changeState(
        slugs,
        owner,
        (current) => {
          if (current !== owner) throw new NotOwner();
        },
        change,
      ),

    add: (article) =>
      run(["articles"], "readwrite", async (transaction) => {
        transaction.objectStore("articles").add(article);
        return null;
      }),

    readTexts: () =>
      run(["texts"], "readonly", async (transaction) => {
        const store = transaction.objectStore("texts");
        const [shas, texts] = await Promise.all([
          resultOf(store.getAllKeys()),
          resultOf(store.getAll()),
        ]);
        return new Map(shas.map((sha, i) => [String(sha), texts[i]]));
      }),

    writeTexts: (owner, texts, used) =>
      write(owner, ["texts"], async (transaction) => {
        const store = transaction.objectStore("texts");
        for (const sha of await resultOf(store.getAllKeys())) {
          if (!used.has(String(sha))) store.delete(sha);
        }
        for (const [sha, text] of texts) store.put(text, sha);
        return null;
      }),

    readImages: () =>
      run(["files", "images"], "readonly", async (transaction) => {
        const files = transaction.objectStore("files");
        const [slugs, names, images] = await Promise.all([
          resultOf(files.getAllKeys()),
          resultOf(files.getAll()),
          resultOf<StoredImage[]>(transaction.objectStore("images").getAll()),
        ]);
        return {
          files: new Map(slugs.map((slug, i) => [String(slug), names[i]])),
          images: new Map(images.map((image) => [image.key, image])),
        };
      }),

    readImageBytes: (key) =>
      run(["imageBytes"], "readonly", async (transaction) => {
        const store = transaction.objectStore("imageBytes");
        return (await resultOf(store.get(key))) ?? null;
      }),

    writeImage: (owner, image, bytes) =>
      write(owner, ["images", "imageBytes"], async (transaction) => {
        transaction.objectStore("images").put(image);
        if (bytes !== null) {
          transaction.objectStore("imageBytes").put(bytes, image.key);
        }
        return null;
      }),

    writeFiles: (owner, files) =>
      write(owner, ["files", "images"], async (transaction) => {
        const store = transaction.objectStore("files");
        // By name, and by themselves for the images that were read from GitHub.
        const inMain = new Map<string, string>();
        for (const [slug, names] of files) {
          const known: ReadonlyMap<string, string> | undefined = await resultOf(
            store.get(slug),
          );
          const isNew = [...names].some(
            ([name, sha]) => known?.get(name) !== sha,
          );
          if (isNew) store.put(new Map([...(known ?? []), ...names]), slug);
          for (const [name, sha] of names) inMain.set(name, sha).set(sha, sha);
        }
        const images = transaction.objectStore("images");
        for (const image of await resultOf<StoredImage[]>(images.getAll())) {
          const sha = inMain.get(image.key);
          if (sha === undefined || image.inMain) continue;
          // An image that has the name but not the content is not this one.
          if (image.sha !== null && image.sha !== sha) continue;
          images.put({ ...image, sha, inMain: true });
        }
        return null;
      }),
  };
}
