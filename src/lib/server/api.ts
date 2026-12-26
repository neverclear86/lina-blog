import { glyphs } from "virtual:lina-stage";
import { type Context, Hono } from "hono";
import { cache } from "hono/cache";
import { secureHeaders } from "hono/secure-headers";
import type { Locale } from "../../i18n/locales";
import { negotiateLocale } from "../../i18n/negotiate";
import { unpackShow } from "../curl-show/pack";
import { playShow } from "../curl-show/play";
import { cardPath, drawTier, showPath } from "../curl-show/tiers";
import type { NewestVideos } from "../youtube/newest-videos";
import { isCommandLineClient, isCurl } from "./user-agent";

/**
 * Hono environment of the site Worker. In `astro dev`, `src/fetch.ts` passes the `env` of the Worker.
 */
export type ApiEnv = {
  Bindings: {
    /** Workers Static Assets, serving the files that `astro build` writes to the build output. */
    ASSETS: { fetch(input: URL): Promise<Response> };
  };
};

/**
 * Routes that the Worker handles itself. They are all that the Worker of a build has
 * (`src/worker.ts`), and `src/fetch.ts` mounts them before the Astro handlers. Tests call them with
 * `app.request()` and pass the bindings as its third argument.
 */
const api = new Hono<ApiEnv>();

// A `_headers` file applies to static assets only, not to responses from this Worker, so
// `secureHeaders()` adds the security headers to every response of `/`, `/still` and `/api/*`. The values
// of `Content-Security-Policy`, `X-Frame-Options`, `Referrer-Policy`, `X-Content-Type-Options`,
// `Permissions-Policy` and `Strict-Transport-Security` are those of the `/*` rule in
// `public/_headers`; `Strict-Transport-Security` and the other headers keep Hono's defaults.
// It is registered before the routes, because a route that answers without calling `next()`
// skips the middleware registered after it.
const securityHeaders = secureHeaders({
  contentSecurityPolicy: { frameAncestors: ["'none'"] },
  xFrameOptions: "DENY",
  referrerPolicy: "strict-origin-when-cross-origin",
  permissionsPolicy: {
    accelerometer: [],
    camera: [],
    geolocation: [],
    gyroscope: [],
    magnetometer: [],
    microphone: [],
    payment: [],
    usb: [],
  },
});
api.use("/", securityHeaders);
api.use("/still", securityHeaders);
api.use("/api/*", securityHeaders);

api.get("/api/health", (c) => c.json({ ok: true }));

// The newest videos for the top page. Each data center keeps an answer for five minutes, under one
// key whatever the query, so YouTube is not asked more often than that. A failure is not kept, and
// the page then goes on showing the videos of the build. `wait` is needed because `src/fetch.ts`
// passes no execution context. The module is loaded here and not at the top, because it brings an XML
// parser that no other route needs and that is more than half of the Worker.
api.get(
  "/api/videos",
  cache({
    cacheName: "videos",
    keyGenerator: () => "newest",
    wait: true,
    onCacheNotAvailable: false,
  }),
  async (c) => {
    const { fetchNewestVideos } = await import("../youtube/newest-videos");
    const newest = await fetchNewestVideos(glyphs);
    if (newest === null) {
      console.error("videos: the YouTube feed could not be read");
      return c.json({ ok: false, error: "unavailable" }, 503);
    }
    c.header("Cache-Control", "public, max-age=60, s-maxage=300");
    return c.json<NewestVideos>(newest);
  },
);

/**
 * Redirects to `/<locale>/`, the top page of the locale that the request's `Accept-Language`
 * prefers (see `negotiateLocale`). `serveRoot` sets the `Vary` header of the response.
 */
function redirectToLocale(c: Context): Response {
  return c.redirect(`/${negotiateLocale(c.req.header("Accept-Language"))}/`);
}

/**
 * Reads the static asset at `path` with `read`, fetched through the `ASSETS` binding with the
 * origin of the request. Returns `undefined` when the response is not 2xx or when the fetch or
 * `read` throws, and logs the path with the status or the error name.
 */
async function fetchAsset<T>(
  c: Context<ApiEnv>,
  path: string,
  read: (res: Response) => Promise<T>,
): Promise<T | undefined> {
  try {
    const res = await c.env.ASSETS.fetch(new URL(path, c.req.url));
    if (!res.ok) {
      console.error(`root: ${path} answered ${res.status}`);
      return undefined;
    }
    return await read(res);
  } catch (error) {
    console.error(
      `root: ${path} failed (${error instanceof Error ? error.name : typeof error})`,
    );
    return undefined;
  }
}

/** Text that `/` returns with 503 when the text version cannot be fetched, by locale. */
const TEXT_UNAVAILABLE: Record<Locale, (top: string) => string> = {
  ja: (top) =>
    `ikili.pro\nテキスト版を表示できませんでした。ブラウザで ${top} を開いてください。\n`,
  en: (top) =>
    `ikili.pro\nThe text version is unavailable. Open ${top} in a browser.\n`,
};

/**
 * Answers curl with a show in the terminal: draws an outcome, then sends the file that the build
 * made for it a piece at a time (see `playShow`). Returns `undefined` when the file cannot be read.
 *
 * Every request draws again, so the response is not stored. `no-transform` keeps a proxy from
 * compressing it, which would hold the pieces back.
 */
async function serveShow(
  c: Context<ApiEnv>,
  locale: Locale,
): Promise<Response | undefined> {
  const sends = await fetchAsset(
    c,
    showPath(locale, drawTier(Math.random())),
    async (res) => unpackShow(await res.arrayBuffer()),
  );
  if (sends === undefined) return undefined;
  return c.body(playShow(sends), 200, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store, no-transform",
  });
}

/**
 * Answers with the card that does not move, `/ansi/card/<locale>.txt`. Without the card, the text
 * version `/text/<locale>.txt` is returned, and without that too, `TEXT_UNAVAILABLE` with 503.
 */
async function serveCard(
  c: Context<ApiEnv>,
  locale: Locale,
): Promise<Response> {
  const text = (res: Response) => res.text();
  const body =
    (await fetchAsset(c, cardPath(locale), text)) ??
    (await fetchAsset(c, `/text/${locale}.txt`, text));
  if (body === undefined) {
    const top = new URL(`/${locale}/`, c.req.url).href;
    return c.text(TEXT_UNAVAILABLE[locale](top), 503);
  }
  return c.text(body);
}

/**
 * Answers `/` and `/still`. Browsers are redirected by `redirectToLocale`. Command-line clients (see
 * `isCommandLineClient`) get the card of `serveCard` in the locale that `Accept-Language` prefers
 * (see `negotiateLocale`), and curl at `/` gets the show of `serveShow` instead. `/still` is for
 * those who do not want the picture to move, or who save the answer to a file. The response depends
 * on both request headers, so it carries `Vary: User-Agent, Accept-Language`.
 */
async function serveRoot(c: Context<ApiEnv>): Promise<Response> {
  c.header("Vary", "User-Agent, Accept-Language");
  const userAgent = c.req.header("User-Agent");
  if (!isCommandLineClient(userAgent)) return redirectToLocale(c);
  const locale = negotiateLocale(c.req.header("Accept-Language"));
  const show =
    c.req.path === "/" && isCurl(userAgent)
      ? await serveShow(c, locale)
      : undefined;
  return show ?? (await serveCard(c, locale));
}

// `/` must not have a page in `src/pages/`: the adapter would serve it before this route.
api.get("/", serveRoot);
api.get("/still", serveRoot);

export default api;
