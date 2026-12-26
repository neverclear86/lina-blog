/**
 * The Worker of a build (`entrypoint` in `cloudflare.config.ts`): the routes of
 * `src/lib/server/api.ts` and nothing else. Every page is a file by then, so Astro, which would be
 * two thirds of the Worker and most of the time that it takes to start, is left out. `astro dev`
 * and the prerendering of a build make pages, and run `src/fetch.ts` instead.
 */
import { Hono } from "hono";
import api, { type ApiEnv } from "./lib/server/api";

const app = new Hono<ApiEnv>();

app.route("/", api);

// A path with no file is answered with the 404 page (`notFoundHandling` in `cloudflare.config.ts`),
// also when the request is not a GET. The answer is copied, because the headers of a fetched one
// cannot be changed, and `api` adds the security headers to it.
app.notFound(async (c) => {
  const page = await c.env.ASSETS.fetch(new URL(c.req.url));
  return new Response(page.body, page);
});

export default app;
