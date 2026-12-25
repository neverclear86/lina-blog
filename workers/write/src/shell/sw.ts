/**
 * The service worker. It keeps the files of the page, so that the page opens without a network, and
 * takes the photos that Android shares with it. It never touches the articles: only the page saves
 * and sends them.
 *
 * A new version waits until every window of the old one is closed, so that the page is never loaded
 * again in the middle of writing. The page asks for it earlier only before it publishes
 * (`version.ts`).
 */

/** The parts of the service worker API used here. The DOM types of the project leave them out. */
type ExtendableEvent = Event & { waitUntil(done: Promise<unknown>): void };
type WorkerFetchEvent = ExtendableEvent & {
  request: Request;
  respondWith(response: Response | Promise<Response>): void;
};
type WorkerMessageEvent = MessageEvent<unknown>;
type WorkerScope = {
  /** Written in front of this file by build/app-shell.ts. */
  SHELL: { version: string; files: string[] };
  skipWaiting(): Promise<void>;
  addEventListener(
    type: "install" | "activate",
    listener: (event: ExtendableEvent) => void,
  ): void;
  addEventListener(
    type: "fetch",
    listener: (event: WorkerFetchEvent) => void,
  ): void;
  addEventListener(
    type: "message",
    listener: (event: WorkerMessageEvent) => void,
  ): void;
};

const scope = self as unknown as WorkerScope;
const { version, files } = scope.SHELL;
const PREFIX = "shell-";
/**
 * The cache of the shared photos, which shared-photos.ts reads. The name is written in both files:
 * a service worker that imports a module does not start in every browser, and build/app-shell.ts
 * refuses one.
 */
const SHARED_CACHE = "shared-photos";
const SHELL_CACHE = `${PREFIX}${version}`;

/** Keeps the shared photos for the page, which asks where they should go. */
async function receiveShared(request: Request): Promise<Response> {
  const form = await request.formData();
  const cache = await caches.open(SHARED_CACHE);
  const photos = form
    .getAll("photos")
    .filter((value): value is File => value instanceof File && value.size > 0);
  await Promise.all(
    photos.map((photo) =>
      cache.put(
        `/shared/${crypto.randomUUID()}`,
        new Response(photo, {
          headers: {
            "Content-Type": photo.type,
            "X-Name": encodeURIComponent(photo.name),
          },
        }),
      ),
    ),
  );
  return Response.redirect("/", 303);
}

async function fromShell(request: Request): Promise<Response> {
  const cache = await caches.open(SHELL_CACHE);
  const key = request.mode === "navigate" ? "/" : request;
  return (await cache.match(key)) ?? fetch(request);
}

scope.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      // `reload` goes past the HTTP cache, which could mix files of two versions.
      .then((cache) =>
        cache.addAll(
          files.map((file) => new Request(file, { cache: "reload" })),
        ),
      ),
  );
});

scope.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith(PREFIX) && name !== SHELL_CACHE)
            .map((name) => caches.delete(name)),
        ),
      ),
  );
});

scope.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") void scope.skipWaiting();
});

scope.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (request.method === "POST" && url.pathname === "/share") {
    event.respondWith(receiveShared(request));
  } else if (request.method === "GET" && url.pathname !== "/version.json") {
    event.respondWith(fromShell(request));
  }
});
