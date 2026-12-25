import { glyphs } from "virtual:lina-stage";
import { type Context, Hono } from "hono";
import { cache } from "hono/cache";
import { secureHeaders } from "hono/secure-headers";
import type { Locale } from "../../i18n/locales";
import { negotiateLocale } from "../../i18n/negotiate";
import { fetchNewestVideos, type NewestVideos } from "../youtube/newest-videos";
import { isCommandLineClient } from "./user-agent";

/**
 * Hono environment of the site Worker. `src/fetch.ts` passes the Worker's `env`.
 */
export type ApiEnv = {
  Bindings: {
    /** Workers Static Assets, serving the files that `astro build` writes to the build output. */
    ASSETS: { fetch(input: URL): Promise<Response> };
  };
};

/**
 * Routes that the Worker handles itself, mounted by `src/fetch.ts` before the Astro handlers.
 * Kept separate from the Astro pipeline so it can be tested with `app.request()`; tests pass
 * the bindings as its third argument.
 */
const api = new Hono<ApiEnv>();

// A `_headers` file applies to static assets only, not to responses from this Worker, so
// `secureHeaders()` adds the security headers to every response of `/` and `/api/*`. The values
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
api.use("/api/*", securityHeaders);

api.get("/api/health", (c) => c.json({ ok: true }));

// The newest videos for the top page. Each data center keeps an answer for five minutes, under one
// key whatever the query, so YouTube is not asked more often than that. A failure is not kept, and
// the page then goes on showing the videos of the build. `wait` is needed because `src/fetch.ts`
// passes no execution context.
api.get(
  "/api/videos",
  cache({
    cacheName: "videos",
    keyGenerator: () => "newest",
    wait: true,
    onCacheNotAvailable: false,
  }),
  async (c) => {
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

/** Path of the text art that `/` shows command-line clients above the text version. */
const ANSI_ART_PATH = "/ansi/color.txt";

/**
 * Returns the body of the static asset at `path`, fetched through the `ASSETS` binding with the
 * origin of the request. Returns `undefined` when the response is not 2xx or the fetch throws,
 * and logs the path with the status or the error name.
 */
async function fetchAsset(
  c: Context<ApiEnv>,
  path: string,
): Promise<string | undefined> {
  try {
    const res = await c.env.ASSETS.fetch(new URL(path, c.req.url));
    if (!res.ok) {
      console.error(`root: ${path} answered ${res.status}`);
      return undefined;
    }
    return await res.text();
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
 * Answers command-line clients at `/` with `text/plain`: the text art at `ANSI_ART_PATH`, a
 * blank line, then the text version `/text/<locale>.txt` in the locale that `Accept-Language`
 * prefers (see `negotiateLocale`), both fetched by `fetchAsset`. Without the text art, the text
 * version alone is returned with 200. Without the text version, `TEXT_UNAVAILABLE` is returned
 * with 503.
 */
async function serveText(c: Context<ApiEnv>): Promise<Response> {
  const locale = negotiateLocale(c.req.header("Accept-Language"));
  const [art, text] = await Promise.all([
    fetchAsset(c, ANSI_ART_PATH),
    fetchAsset(c, `/text/${locale}.txt`),
  ]);
  if (text === undefined) {
    return c.text(
      TEXT_UNAVAILABLE[locale](new URL(`/${locale}/`, c.req.url).href),
      503,
    );
  }
  return c.text(art === undefined ? text : `${art}\n${text}`);
}

/**
 * Answers `/`. Command-line clients such as curl (see `isCommandLineClient`) get `serveText`,
 * and other clients are redirected by `redirectToLocale`. The response depends on both request
 * headers, so it carries `Vary: User-Agent, Accept-Language`.
 */
async function serveRoot(c: Context<ApiEnv>): Promise<Response> {
  c.header("Vary", "User-Agent, Accept-Language");
  if (isCommandLineClient(c.req.header("User-Agent"))) {
    return await serveText(c);
  }
  return redirectToLocale(c);
}

// `/` must not have a page in `src/pages/`: the adapter would serve it before this route.
api.get("/", serveRoot);

export default api;
