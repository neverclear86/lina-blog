/** The least that is needed to use IndexedDB with promises. */

/** The result of a request, for use inside {@link transact}. */
export function resultOf<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Opens a database.
 *
 * @param upgrade Makes the object stores when the database is new or older than `version`.
 */
export function openDatabase(
  factory: IDBFactory,
  name: string,
  version: number,
  upgrade: (database: IDBDatabase) => void,
): Promise<IDBDatabase> {
  const request = factory.open(name, version);
  request.onupgradeneeded = () => upgrade(request.result);
  return resultOf(request);
}

/**
 * Runs `body` in one transaction and waits until it is written.
 *
 * @param body Awaits nothing but {@link resultOf} of requests of this transaction: IndexedDB ends a
 *   transaction as soon as it has no request left. The writes need no `await`; when one of them
 *   fails, the whole transaction does.
 * @returns What `body` returned.
 * @throws The error of the transaction or of `body`. Nothing has been written then.
 */
export async function transact<T>(
  database: IDBDatabase,
  stores: readonly string[],
  mode: IDBTransactionMode,
  body: (transaction: IDBTransaction) => Promise<T>,
): Promise<T> {
  const transaction = database.transaction([...stores], mode);
  const written = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () =>
      reject(transaction.error ?? new DOMException("Aborted", "AbortError"));
  });
  // `body` may fail first, and its error is the one to report.
  written.catch(() => {});
  let value: T;
  try {
    value = await body(transaction);
    // Without this, a page that is being hidden may be frozen before the browser commits.
    transaction.commit();
  } catch (error) {
    try {
      transaction.abort();
    } catch {
      // It has ended by itself.
    }
    await written.catch(() => {});
    // When a write has failed, `body` only sees that the request after it was aborted.
    throw transaction.error ?? error;
  }
  await written;
  return value;
}
